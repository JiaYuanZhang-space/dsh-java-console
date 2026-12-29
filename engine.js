import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { connect } from 'node:net'
import { cpus } from 'node:os'
import { basename, delimiter, dirname, join, relative, resolve, sep } from 'node:path'

const ROUTE = '/api/dsh-java-console'
const MAX_LOG_LINES = 5000
const READY_TIMEOUT_MS = 120_000
const DISCOVERY_MAX_AGE_MS = 5 * 60_000

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'target',
  'build',
  'dist',
  'out',
  'logs',
  'tmp',
  'temp',
  '.git',
  '.idea',
  '.vscode',
  '.gradle',
  '.mvn',
  '.dsh',
  '.worktrees',
  '.claude',
  '.cache',
  '.next',
  '.nuxt',
  'coverage',
])

const ANSI_RE = /\u001b\[[0-?]*[ -/]*[@-~]/g
const LOG_DIR_REL = join('.dsh', 'java-console', 'logs')
const GROUPS_FILE_REL = join('.dsh', 'java-console', 'groups.json')
const SETTINGS_FILE_REL = join('.dsh', 'java-console', 'settings.json')
const discoveries = new Map()
const runtimes = new Map()
const BUILD_BATCH_WINDOW_MS = 180
let pendingBuildJobs = []
let buildBatchTimer = null
const activeBuildKeys = new Set()

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function isSkippedDir(name) {
  const lower = name.toLowerCase()
  return name.startsWith('.') || SKIP_DIR_NAMES.has(lower)
}

function cleanAnsi(text) {
  return String(text).replace(ANSI_RE, '')
}

function stripJavaComments(text) {
  return String(text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '')
}

function stableId(value) {
  return createHash('sha1').update(value).digest('hex').slice(0, 12)
}

function safeFileName(name) {
  return String(name).replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '') || 'service'
}

function unquote(value) {
  let v = String(value ?? '').trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1)
  }
  return v
}

function numericScalar(raw) {
  const value = unquote(raw)
  if (/^\d{1,5}$/.test(value)) return Number(value)
  const placeholder = /^\$\{[^}:]+:([^}]+)\}$/.exec(value)
  if (placeholder && /^\d{1,5}$/.test(placeholder[1])) return Number(placeholder[1])
  return undefined
}

function profileScalar(raw) {
  const value = unquote(raw)
  if (value === '' || value.startsWith('${')) {
    const placeholder = /^\$\{[^}:]+:([^}]+)\}$/.exec(value)
    return placeholder ? unquote(placeholder[1]) : ''
  }
  return value
}

function stripYamlComment(line) {
  // Values we read are plain port numbers or ${...:default}; a # after
  // whitespace starts a comment in the configs this trial targets.
  return line.replace(/\s+#.*$/, '')
}

function yamlTopLevelReason(text) {
  // Nothing to parse here; kept as a small named helper for readability of
  // the two indentation-aware readers below.
  return text
}

function portFromYaml(text) {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    const flat = /^\s*server\.port\s*:\s*(.+)$/.exec(stripYamlComment(raw))
    if (flat) {
      const port = numericScalar(flat[1])
      if (port) return port
    }
    const server = /^(\s*)server\s*:\s*(?:#.*)?$/.exec(raw)
    if (!server) continue
    const baseIndent = server[1].length
    for (let j = i + 1; j < lines.length; j++) {
      const child = lines[j]
      if (!child.trim() || child.trimStart().startsWith('#')) continue
      const indent = child.match(/^\s*/)[0].length
      if (indent <= baseIndent) break
      const portLine = /^\s*port\s*:\s*(.+)$/.exec(stripYamlComment(child))
      if (portLine) {
        const port = numericScalar(portLine[1])
        if (port) return port
      }
    }
  }
  return undefined
}

function profileFromYaml(text) {
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    const m = /^\s*active\s*:\s*(.+)$/.exec(stripYamlComment(raw))
    if (!m) continue
    const value = profileScalar(m[1])
    if (value) return value
  }
  return undefined
}

function portFromProperties(text) {
  const m = /^\s*server\.port\s*[=:]\s*(.+)$/m.exec(text)
  return m ? numericScalar(m[1]) : undefined
}

function profileFromProperties(text) {
  const m = /^\s*spring\.profiles\.active\s*[=:]\s*(.+)$/m.exec(text)
  return m ? profileScalar(m[1]) : undefined
}

function readSpringConfig(moduleDir) {
  const resources = join(moduleDir, 'src', 'main', 'resources')
  let names = []
  try {
    names = readdirSync(resources).filter((name) =>
      /^(application|bootstrap)(?:-[^.]+)?\.(?:ya?ml|properties)$/i.test(name),
    )
  } catch {
    return { port: undefined, profile: undefined }
  }
  const rank = (name) => {
    const lower = name.toLowerCase()
    let score = lower.startsWith('bootstrap') ? 20 : 10
    if (!/^(application|bootstrap)-/.test(lower)) score -= 1
    if (lower.endsWith('.properties')) score += 2
    return score
  }
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  let port
  let profile
  for (const name of names) {
    let text
    try {
      text = readFileSync(join(resources, name), 'utf8')
    } catch {
      continue
    }
    const isYaml = /\.ya?ml$/i.test(name)
    const candidatePort = isYaml ? portFromYaml(text) : portFromProperties(text)
    const candidateProfile = isYaml ? profileFromYaml(text) : profileFromProperties(text)
    if (port === undefined && candidatePort !== undefined) port = candidatePort
    if (profile === undefined && candidateProfile !== undefined) profile = candidateProfile
    if (port !== undefined && profile !== undefined) break
  }
  return { port, profile }
}

function nearestPomDir(root, startDir, cache) {
  let dir = startDir
  const stop = resolve(root)
  while (true) {
    const key = dir.toLowerCase()
    if (cache?.has(key)) return cache.get(key)
    if (existsSync(join(dir, 'pom.xml'))) {
      cache?.set(key, dir)
      return dir
    }
    if (resolve(dir) === stop) break
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  cache?.set(startDir.toLowerCase(), undefined)
  return undefined
}

function scanSpringBootApps(root) {
  const found = []
  const seen = new Set()
  const pomCache = new Map()
  const stack = [root]
  let visitedDirs = 0
  while (stack.length > 0 && visitedDirs < 6000) {
    const dir = stack.pop()
    visitedDirs += 1
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!isSkippedDir(entry.name)) stack.push(full)
        continue
      }
      if (!entry.isFile() || !entry.name.endsWith('.java')) continue
      if (!full.includes(`${sep}src${sep}main${sep}java${sep}`)) continue
      let text
      try {
        text = readFileSync(full, 'utf8')
      } catch {
        continue
      }
      if (!text.includes('@SpringBootApplication') && !text.includes('@EnableAutoConfiguration')) continue
      const code = stripJavaComments(text)
      const isBoot =
        /@(?:[A-Za-z_][A-Za-z0-9_]*\.)*SpringBootApplication\b/.test(code) ||
        /@(?:[A-Za-z_][A-Za-z0-9_]*\.)*EnableAutoConfiguration\b/.test(code)
      if (!isBoot) continue
      const moduleDir = nearestPomDir(root, dirname(full), pomCache)
      if (!moduleDir) continue
      const packageName = /^\s*package\s+([A-Za-z_][\w.]*)\s*;/m.exec(text)?.[1]
      const className = entry.name.slice(0, -'.java'.length)
      const mainClass = packageName ? `${packageName}.${className}` : className
      const key = `${moduleDir}#${mainClass}`
      if (seen.has(key)) continue
      seen.add(key)
      const config = readSpringConfig(moduleDir)
      const moduleRel = relative(root, moduleDir).split(sep).join('/')
      found.push({
        id: stableId(`${resolve(moduleDir)}#${mainClass}`),
        name: className,
        mainClass,
        moduleDir: resolve(moduleDir),
        moduleDirRel: moduleRel === '' ? '.' : moduleRel,
        port: config.port ?? 8080,
        profile: config.profile ?? '',
      })
    }
  }
  found.sort((a, b) => a.moduleDirRel.localeCompare(b.moduleDirRel) || a.name.localeCompare(b.name))
  return found
}

function projectCandidate(root) {
  if (!root || !isDirectory(root) || !existsSync(join(root, 'pom.xml'))) return undefined
  const apps = scanSpringBootApps(root)
  if (apps.length === 0) return undefined
  return { root: resolve(root), name: basename(root), apps }
}

function findProjectCandidates(workspace) {
  const root = resolve(workspace)
  const found = []
  const seen = new Set()
  const add = (dir) => {
    const key = dir.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const hit = projectCandidate(dir)
    if (hit) found.push(hit)
  }

  add(root)
  let entries = []
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || isSkippedDir(entry.name)) continue
    add(join(root, entry.name))
  }
  if (found.length > 0) return found

  // A workspace is not always the direct parent of its Maven project. Fall
  // back to a bounded walk, still excluding snapshot/worktree/cache folders.
  const queue = entries
    .filter((entry) => entry.isDirectory() && !isSkippedDir(entry.name))
    .map((entry) => ({ dir: join(root, entry.name), depth: 1 }))
  while (queue.length > 0) {
    const item = queue.shift()
    if (!item || item.depth >= 4) continue
    for (const entry of entriesOf(item.dir)) {
      if (!entry.isDirectory() || isSkippedDir(entry.name)) continue
      const child = join(item.dir, entry.name)
      add(child)
      if (found.length === 0) queue.push({ dir: child, depth: item.depth + 1 })
    }
  }
  return found
}

function entriesOf(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

export function invalidate(workspace) {
  discoveries.delete(resolve(workspace))
}

export function discover(workspace, force = false) {
  const root = resolve(workspace)
  const cached = discoveries.get(root)
  if (!force && cached && Date.now() - cached.at < DISCOVERY_MAX_AGE_MS) return cached
  const candidates = findProjectCandidates(root)
  candidates.sort((a, b) => b.apps.length - a.apps.length || a.name.localeCompare(b.name))
  const best = candidates[0]
  const isNested = (candidateRoot, parentRoot) => {
    const rel = relative(resolve(parentRoot), resolve(candidateRoot))
    return rel !== '' && !rel.startsWith('..') && !rel.includes(`..${sep}`)
  }
  const result = best
    ? {
        workspace: root,
        projectRoot: best.root,
        projectName: best.name,
        services: best.apps.map((app) => ({ ...app, projectRoot: best.root, projectName: best.name })),
        otherProjects: candidates
          .slice(1)
          .filter((item) => !isNested(item.root, best.root))
          .map((item) => ({ root: item.root, name: item.name, count: item.apps.length })),
        at: Date.now(),
      }
    : {
        workspace: root,
        projectRoot: '',
        projectName: '',
        services: [],
        otherProjects: [],
        at: Date.now(),
      }
  discoveries.set(root, result)
  return result
}

function groupsFilePath(workspace) {
  return join(resolve(workspace), GROUPS_FILE_REL)
}

function defaultGroups(services) {
  return [{ id: 'common', name: '常用模块', serviceIds: services.map((service) => service.id) }]
}

/**
 * Groups are folders: a service belongs to at most one group. Older data from
 * the localStorage prototype could contain duplicates; when that happens the
 * earlier folder keeps the service.
 */
function sanitizeGroups(rawGroups, services) {
  if (!Array.isArray(rawGroups)) return []
  const validServiceIds = new Set(services.map((service) => service.id))
  const assigned = new Set()
  const usedIds = new Set()
  const groups = []
  for (let index = 0; index < rawGroups.length && groups.length < 80; index += 1) {
    const item = rawGroups[index]
    if (!item || typeof item !== 'object') continue
    const name = typeof item.name === 'string' ? item.name.trim().replace(/\s+/g, ' ').slice(0, 40) : ''
    if (!name) continue
    let id = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : ''
    if (!id) id = `g-${stableId(`${index}:${name}`).slice(0, 8)}`
    let candidate = id
    let suffix = 2
    while (usedIds.has(candidate)) {
      candidate = `${id}-${suffix}`
      suffix += 1
    }
    usedIds.add(candidate)
    const serviceIds = []
    for (const rawId of Array.isArray(item.serviceIds) ? item.serviceIds : []) {
      if (typeof rawId !== 'string' || !validServiceIds.has(rawId) || assigned.has(rawId)) continue
      assigned.add(rawId)
      serviceIds.push(rawId)
    }
    groups.push({ id: candidate, name, serviceIds })
  }
  return groups
}

export function readGroups(workspace, discoveredServices) {
  const file = groupsFilePath(workspace)
  if (!existsSync(file)) return { groups: defaultGroups(discoveredServices), persisted: false }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    const raw = Array.isArray(parsed) ? parsed : parsed?.groups
    if (!Array.isArray(raw)) throw new Error('invalid groups file')
    return { groups: sanitizeGroups(raw, discoveredServices), persisted: true }
  } catch {
    return { groups: defaultGroups(discoveredServices), persisted: false }
  }
}

export function saveGroups(workspace, rawGroups) {
  if (!Array.isArray(rawGroups)) throw new Error('groups 必须是数组')
  const found = discover(workspace)
  const groups = sanitizeGroups(rawGroups, found.services)
  const file = groupsFilePath(workspace)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), groups }, null, 2)}\n`,
    'utf8',
  )
  return groups
}

function normalizeToolPreference(value) {
  if (typeof value !== 'string') return 'auto'
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'auto') return 'auto'
  return trimmed
}

export function readToolchainSettings(workspace) {
  try {
    const parsed = JSON.parse(readFileSync(join(resolve(workspace), SETTINGS_FILE_REL), 'utf8'))
    return {
      jdk: normalizeToolPreference(parsed?.jdk),
      maven: normalizeToolPreference(parsed?.maven),
    }
  } catch {
    return { jdk: 'auto', maven: 'auto' }
  }
}

export function saveToolchainSettings(workspace, raw) {
  const settings = {
    jdk: normalizeToolPreference(raw?.jdk),
    maven: normalizeToolPreference(raw?.maven),
  }
  const file = join(resolve(workspace), SETTINGS_FILE_REL)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), ...settings }, null, 2)}\n`, 'utf8')
  return settings
}

function addUnique(list, value) {
  if (value && !list.includes(value)) list.push(value)
}

function findInPath(names, options = {}) {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const pathValue = env.PATH ?? env.Path ?? env.path ?? ''
  // node:path's delimiter follows the build platform. Tests can pass another
  // target platform, so derive the separator from that platform explicitly.
  const separator = platform === 'win32' ? ';' : ':'
  for (const part of pathValue.split(separator)) {
    const dir = unquote(part)
    if (!dir) continue
    for (const name of names) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

function firstExisting(paths) {
  for (const path of paths) {
    if (path && existsSync(path)) return path
  }
  return undefined
}

function homeDirectory(env) {
  if (env.HOME) return env.HOME
  if (env.USERPROFILE) return env.USERPROFILE
  if (env.HOMEDRIVE && env.HOMEPATH) return `${env.HOMEDRIVE}${env.HOMEPATH}`
  return ''
}

function expandUserPath(value, env) {
  const path = unquote(value)
  if (!path) return ''
  const home = homeDirectory(env)
  if (home && path === '~') return home
  if (home && (path.startsWith('~/') || path.startsWith('~\\'))) return join(home, path.slice(2))
  return path
}

function extraToolDirs(platform, env) {
  const dirs = []
  const add = (value) => addUnique(dirs, value)
  if (platform === 'win32') return dirs

  // A desktop app launched from Finder/Dock often gets a reduced PATH that
  // omits the shell's Homebrew/SDKMAN setup. Check those standard locations.
  if (env.HOMEBREW_PREFIX) add(join(expandUserPath(env.HOMEBREW_PREFIX, env), 'bin'))
  if (platform === 'darwin') {
    add('/opt/homebrew/bin')
    add('/usr/local/bin')
    add('/opt/local/bin')
  } else {
    add('/usr/local/bin')
  }
  const home = homeDirectory(env)
  if (home) {
    add(join(home, '.sdkman', 'candidates', 'maven', 'current', 'bin'))
    add(join(home, '.sdkman', 'candidates', 'java', 'current', 'bin'))
    add(join(home, '.asdf', 'shims'))
    add(join(home, '.local', 'share', 'mise', 'shims'))
    add(join(home, '.local', 'bin'))
  }
  return dirs
}

function candidateJavaHomes(platform, env) {
  const homes = []
  const add = (value) => addUnique(homes, value)
  const home = homeDirectory(env)
  if (platform === 'darwin') {
    const libraries = ['/Library/Java/JavaVirtualMachines', '/System/Library/Java/JavaVirtualMachines']
    if (home) libraries.push(join(home, 'Library', 'Java', 'JavaVirtualMachines'))
    for (const library of libraries) {
      for (const entry of entriesOf(library)) add(join(library, entry.name, 'Contents', 'Home'))
    }
    const prefixes = []
    if (env.HOMEBREW_PREFIX) addUnique(prefixes, expandUserPath(env.HOMEBREW_PREFIX, env))
    addUnique(prefixes, '/opt/homebrew')
    addUnique(prefixes, '/usr/local')
    for (const prefix of prefixes) {
      for (const entry of entriesOf(join(prefix, 'opt'))) {
        if (/^openjdk(?:@\d+)?$/.test(entry.name)) add(join(prefix, 'opt', entry.name))
      }
    }
    if (home) {
      add(join(home, '.sdkman', 'candidates', 'java', 'current'))
      // SDKMAN keeps every installed JDK beside `current`; enumerate them so
      // a project pinned to Java 8 can still pick its matching JDK when the
      // shell's current choice is 17 or 21.
      for (const entry of entriesOf(join(home, '.sdkman', 'candidates', 'java'))) {
        add(join(home, '.sdkman', 'candidates', 'java', entry.name))
      }
      for (const entry of entriesOf(join(home, '.asdf', 'installs', 'java'))) {
        add(join(home, '.asdf', 'installs', 'java', entry.name))
      }
      for (const entry of entriesOf(join(home, '.local', 'share', 'mise', 'installs', 'java'))) {
        add(join(home, '.local', 'share', 'mise', 'installs', 'java', entry.name))
      }
    }
    for (const base of ['/Applications', ...(home ? [join(home, 'Applications')] : [])]) {
      for (const entry of entriesOf(base)) {
        if (/^IntelliJ IDEA.*\.app$/.test(entry.name)) add(join(base, entry.name, 'Contents', 'jbr', 'Contents', 'Home'))
      }
    }
  } else if (platform === 'win32') {
    const profile = env.USERPROFILE || homeDirectory(env)
    const roots = []
    if (profile) roots.push(join(profile, '.jdks'))
    const programFiles = env.ProgramFiles || env.PROGRAMFILES
    if (programFiles) {
      roots.push(join(programFiles, 'Eclipse Adoptium'), join(programFiles, 'Java'), join(programFiles, 'Microsoft'))
    }
    for (const root of roots) {
      for (const entry of entriesOf(root)) add(join(root, entry.name))
    }
  } else {
    for (const entry of entriesOf('/usr/lib/jvm')) add(join('/usr/lib/jvm', entry.name))
  }
  return homes
}

function javaHomeOfExecutable(executable) {
  const bin = dirname(executable)
  return basename(bin).toLowerCase() === 'bin' ? dirname(bin) : ''
}

export function isMacSystemJavaLauncher(executable) {
  // On macOS /usr/bin/java is the system launcher/stub, not a JDK home.
  // Its realpath is under JavaVM.framework, so checking only the lexical
  // /usr/bin/java path is not enough; callers pass both forms here.
  return typeof executable === 'string' &&
    (executable === '/usr/bin/java' || executable.startsWith('/System/Library/Frameworks/JavaVM.framework/'))
}

function javaLabelFor(javaHome) {
  if (!javaHome) return ''
  let path = javaHome
  if (basename(path).toLowerCase() === 'current') {
    try {
      path = realpathSync(path)
    } catch {
      /* retain the symlink path when it cannot be resolved */
    }
  }
  const parts = path.split(/[\\/]+/).filter(Boolean)
  if (parts.length === 0) return ''
  const leaf = parts[parts.length - 1]
  if (leaf === 'Home' && parts[parts.length - 2] === 'Contents' && parts.length >= 3) {
    return parts[parts.length - 3].replace(/\.jdk$/i, '')
  }
  return leaf
}

function parseJavaMajor(value) {
  const text = unquote(value).trim()
  const match = /^(\d+)(?:\.(\d+))?/.exec(text)
  if (!match) return undefined
  const first = Number(match[1])
  // Java 8 and earlier use the "1.8" form; 9+ use the major directly.
  return first === 1 && match[2] !== undefined ? Number(match[2]) : first
}

function projectJavaRequirement(projectRoot) {
  if (!projectRoot) return undefined
  let pom
  try {
    pom = readFileSync(join(projectRoot, 'pom.xml'), 'utf8')
  } catch {
    return undefined
  }
  for (const name of ['maven.compiler.release', 'java.version', 'maven.compiler.source', 'maven.compiler.target']) {
    const escaped = name.replace(/\./g, '\\.')
    const value = new RegExp(`<${escaped}>\\s*([^<]+?)\\s*</${escaped}>`).exec(pom)?.[1]
    const major = parseJavaMajor(value ?? '')
    if (major !== undefined) return major
  }
  return undefined
}

function javaMajorFromLabel(label) {
  if (!label) return undefined
  const compact = label.replace(/^openjdk@/i, '')
  const direct = parseJavaMajor(compact)
  if (direct !== undefined) return direct
  const match =
    /(?:jdk|java|openjdk|temurin|zulu|corretto|jbr|graalvm|liberica|semeru|oracle|ms)[@_-]?(\d+(?:\.\d+)?)/i.exec(label)
  return match ? parseJavaMajor(match[1]) : undefined
}

function javaMajorForHome(javaHome) {
  try {
    const release = readFileSync(join(javaHome, 'release'), 'utf8')
    const version = /^\s*JAVA_VERSION\s*=\s*"?([^"\r\n]+)"?/m.exec(release)?.[1]
    const major = parseJavaMajor(version ?? '')
    if (major !== undefined) return major
  } catch {
    /* some minimal JDKs omit release; fall back to the directory name */
  }
  return javaMajorFromLabel(javaLabelFor(javaHome))
}

function availableJavaHomes(options = {}) {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const javaName = platform === 'win32' ? 'java.exe' : 'java'
  const candidates = []

  if (env.JAVA_HOME) addUnique(candidates, expandUserPath(env.JAVA_HOME, env))
  const fromPath = findInPath([javaName], { platform, env })
  if (fromPath) {
    let resolved = fromPath
    try {
      resolved = realpathSync(fromPath)
    } catch {
      /* a PATH entry can disappear between discovery and use */
    }
    // Never treat macOS's system Java launcher as a JDK. A real JDK is found
    // below via JAVA_HOME, Homebrew/SDKMAN links or JavaVirtualMachines.
    const isMacLauncher =
      platform === 'darwin' && (isMacSystemJavaLauncher(fromPath) || isMacSystemJavaLauncher(resolved))
    if (!isMacLauncher) {
      addUnique(candidates, javaHomeOfExecutable(resolved))
      addUnique(candidates, javaHomeOfExecutable(fromPath))
    }
  }

  if (platform === 'win32') {
    const profile = env.USERPROFILE || homeDirectory(env)
    if (profile) {
      addUnique(candidates, join(profile, '.jdks', 'ms-21.0.8'))
      addUnique(candidates, join(profile, '.jdks', 'corretto-17.0.17'))
    }
    addUnique(candidates, 'D:\\MySoft\\Environment\\jdk\\jdk1.8.0_382')
    addUnique(candidates, 'C:\\Program Files\\Eclipse Adoptium\\jdk-8.0.492.9-hotspot')
    addUnique(candidates, 'D:\\MySoft\\Program\\Tools\\jdk1.8.0_382')
  }
  for (const home of candidateJavaHomes(platform, env)) addUnique(candidates, home)

  const available = []
  const seen = new Set()
  for (const candidate of candidates) {
    if (!candidate) continue
    if (!existsSync(join(candidate, 'bin', javaName))) continue
    let home = candidate
    if (basename(candidate).toLowerCase() === 'current') {
      try {
        home = realpathSync(candidate)
      } catch {
        /* the current symlink still points at an existing bin/java */
      }
    }
    let key = resolve(home)
    try {
      key = realpathSync(home)
    } catch {
      /* an installed JDK normally resolves; the lexical key is still unique */
    }
    if (seen.has(key)) continue
    seen.add(key)
    available.push({ home, label: javaLabelFor(home), major: javaMajorForHome(home) })
  }
  return available
}

function availableMavenCmds(options = {}) {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const names = platform === 'win32' ? ['mvn.cmd', 'mvn.bat'] : ['mvn']
  const candidates = []

  for (const key of ['MAVEN_HOME', 'M2_HOME']) {
    if (env[key]) addUnique(candidates, join(expandUserPath(env[key], env), 'bin', names[0]))
  }
  const fromPath = findInPath(names, { platform, env })
  if (fromPath) addUnique(candidates, fromPath)
  for (const dir of extraToolDirs(platform, env)) {
    for (const name of names) addUnique(candidates, join(dir, name))
  }
  if (platform === 'darwin') {
    const home = homeDirectory(env)
    for (const base of ['/Applications', ...(home ? [join(home, 'Applications')] : [])]) {
      for (const entry of entriesOf(base)) {
        if (/^IntelliJ IDEA.*\.app$/.test(entry.name)) {
          addUnique(candidates, join(base, entry.name, 'Contents', 'plugins', 'maven', 'lib', 'maven3', 'bin', 'mvn'))
        }
      }
    }
  }
  if (platform === 'win32') addUnique(candidates, 'D:\\MySoft\\Program\\Tools\\apache-maven-3.8.6\\bin\\mvn.cmd')
  const available = []
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) addUnique(available, candidate)
  }
  return available
}

export function toolchainInfo(options = {}) {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const settings = options.settings ?? {}
  const javaName = platform === 'win32' ? 'java.exe' : 'java'
  const mavenNames = platform === 'win32' ? ['mvn.cmd', 'mvn.bat'] : ['mvn']
  const required = options.requiredJavaMajor ?? projectJavaRequirement(options.projectRoot)
  const available = availableJavaHomes({ platform, env })
  const matched = required === undefined ? undefined : available.find((item) => item.major === required)

  let chosen
  let javaSelection = 'auto'
  let javaPreferenceInvalid = false
  const javaPreference = normalizeToolPreference(settings.jdk)
  if (javaPreference !== 'auto') {
    const preferredHome = expandUserPath(javaPreference, env)
    const existing = available.find((item) => resolve(item.home) === resolve(preferredHome))
    if (existing) {
      chosen = existing
      javaSelection = 'manual'
    } else if (existsSync(join(preferredHome, 'bin', javaName))) {
      chosen = { home: preferredHome, label: javaLabelFor(preferredHome), major: javaMajorForHome(preferredHome) }
      javaSelection = 'manual'
    } else {
      javaPreferenceInvalid = true
    }
  }
  if (!chosen) chosen = matched ?? available[0]

  const mavenCommands = availableMavenCmds({ platform, env })
  let maven = mavenCommands[0]
  let mavenSelection = 'auto'
  let mavenPreferenceInvalid = false
  const mavenPreference = normalizeToolPreference(settings.maven)
  if (mavenPreference !== 'auto') {
    let preferred = expandUserPath(mavenPreference, env)
    try {
      if (existsSync(preferred) && statSync(preferred).isDirectory()) preferred = join(preferred, mavenNames[0])
    } catch {
      /* treat an unreadable path as an invalid manual preference */
    }
    if (existsSync(preferred)) {
      maven = preferred
      mavenSelection = 'manual'
    } else {
      mavenPreferenceInvalid = true
    }
  }

  return {
    javaHome: chosen?.home ?? '',
    javaLabel: chosen?.label ?? '',
    javaExe: chosen ? join(chosen.home, 'bin', javaName) : '',
    javaMajor: chosen?.major ?? null,
    javaRequired: required ?? null,
    javaCompatible: required === undefined ? Boolean(chosen) : Boolean(chosen && chosen.major === required),
    javaSelection,
    javaPreferenceInvalid,
    javaOptions: available.map((item) => ({ home: item.home, label: item.label, major: item.major })),
    mavenCmd: maven ?? '',
    mavenSelection,
    mavenPreferenceInvalid,
    mavenOptions: mavenCommands,
  }
}

function childEnv(javaHome) {
  const env = { ...process.env }
  if (javaHome) {
    env.JAVA_HOME = javaHome
    const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH'
    env[pathKey] = [join(javaHome, 'bin'), env[pathKey] ?? ''].filter(Boolean).join(delimiter)
  }
  return env
}

function runtimeKey(workspace, id) {
  return `${resolve(workspace)}::${id}`
}

function ensureRuntime(workspace, service) {
  const key = runtimeKey(workspace, service.id)
  let runtime = runtimes.get(key)
  if (!runtime) {
    runtime = {
      workspace: resolve(workspace),
      service,
      status: 'stopped',
      token: 0,
      logs: [],
      epoch: 0,
      stdoutRest: '',
      stderrRest: '',
      buildRest: '',
      buildLines: [],
      logStream: null,
      logFile: '',
      historyLoaded: false,
      fromHistory: false,
      pid: undefined,
      exitCode: undefined,
      error: undefined,
      startedAt: undefined,
      readyAt: undefined,
      endedAt: undefined,
      buildChild: null,
      buildBatch: null,
      child: null,
      readyPoll: false,
      stopping: false,
      debug: false,
      debugPort: undefined,
      debugListening: false,
    }
    runtimes.set(key, runtime)
  }
  runtime.service = service
  return runtime
}

function logDirectory(workspace) {
  return join(resolve(workspace), LOG_DIR_REL)
}

function logFilesFor(workspace, service) {
  const dir = logDirectory(workspace)
  try {
    const prefix = `${safeFileName(service.name)}-`
    return readdirSync(dir)
      .filter((name) => name.startsWith(prefix) && name.endsWith('.log'))
      .map((name) => ({ path: join(dir, name), mtime: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
  } catch {
    return []
  }
}

function loadHistoryIfAny(runtime) {
  if (runtime.historyLoaded) return
  runtime.historyLoaded = true
  const latest = logFilesFor(runtime.workspace, runtime.service)[0]
  if (!latest) return
  try {
    const raw = readFileSync(latest.path, 'utf8').replace(/\r\n/g, '\n')
    const lines = raw.split('\n')
    if (lines[lines.length - 1] === '') lines.pop()
    runtime.logs = lines.slice(-MAX_LOG_LINES)
    runtime.logFile = latest.path
    runtime.fromHistory = true
  } catch {
    /* an unreadable old log must not break discovery */
  }
}

function pushLine(runtime, line) {
  runtime.logs.push(line)
  if (runtime.logs.length > MAX_LOG_LINES) runtime.logs.splice(0, runtime.logs.length - MAX_LOG_LINES)
  if (runtime.logStream) runtime.logStream.write(`${line}\n`)
}

function meta(runtime, text) {
  if (!runtime || !text) return
  for (const raw of String(text).split(/\r?\n/)) {
    if (raw === '') continue
    pushLine(runtime, `[java-console] ${raw}`)
  }
}

function appendChunk(runtime, channel, data) {
  if (!runtime || !data) return
  const text = cleanAnsi(data.toString('utf8')).replace(/\r\n/g, '\n')
  const restKey = channel === 'stderr' ? 'stderrRest' : 'stdoutRest'
  runtime[restKey] += text
  let index = runtime[restKey].indexOf('\n')
  while (index !== -1) {
    const line = runtime[restKey].slice(0, index).replace(/\r$/, '')
    runtime[restKey] = runtime[restKey].slice(index + 1)
    pushLine(runtime, line)
    index = runtime[restKey].indexOf('\n')
  }
}

function flushRest(runtime) {
  for (const key of ['stdoutRest', 'stderrRest']) {
    if (runtime[key]) {
      pushLine(runtime, runtime[key].replace(/\r$/, ''))
      runtime[key] = ''
    }
  }
}

/**
 * Maven chatter is useful when a build fails, but would bury the application
 * console on success. Keep it out of the visible log until we know which case
 * happened; the Spring Boot log then starts at line one like an IDE console.
 */
function appendBuildChunk(runtime, data) {
  if (!runtime || !data) return
  runtime.buildRest += cleanAnsi(data.toString('utf8')).replace(/\r\n/g, '\n')
  let index = runtime.buildRest.indexOf('\n')
  while (index !== -1) {
    runtime.buildLines.push(runtime.buildRest.slice(0, index).replace(/\r$/, ''))
    runtime.buildRest = runtime.buildRest.slice(index + 1)
    if (runtime.buildLines.length > 2000) runtime.buildLines.shift()
    index = runtime.buildRest.indexOf('\n')
  }
}

function flushBuildRest(runtime) {
  if (runtime.buildRest) {
    runtime.buildLines.push(runtime.buildRest.replace(/\r$/, ''))
    runtime.buildRest = ''
  }
}

function emitBuildFailure(runtime, code) {
  const lines = runtime.buildLines
  if (lines.length > 0) {
    const tail = lines.slice(-120)
    meta(runtime, `Maven 构建输出末尾（最近 ${tail.length} 行）：`)
    for (const line of tail) pushLine(runtime, line)
  }
  runtime.status = 'failed'
  runtime.error = `Maven 构建失败（退出码 ${code}）`
  runtime.exitCode = code
  runtime.endedAt = Date.now()
  meta(runtime, runtime.error)
  flushRest(runtime)
  closeLog(runtime)
}

function closeLog(runtime) {
  try {
    runtime.logStream?.end()
  } catch {
    /* stream may already be closed after a failed start */
  }
  runtime.logStream = null
}

function createLogFile(runtime) {
  closeLog(runtime)
  const dir = logDirectory(runtime.workspace)
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = join(dir, `${safeFileName(runtime.service.name)}-${stamp}.log`)
  runtime.logFile = file
  runtime.logStream = createWriteStream(file, { flags: 'a', encoding: 'utf8' })
  runtime.logStream.on('error', () => {
    /* Log persistence is best-effort; the in-memory console must keep working. */
  })
  runtime.fromHistory = false
}

function beginRun(runtime, options = {}) {
  closeLog(runtime)
  runtime.token += 1
  runtime.epoch += 1
  runtime.logs = []
  runtime.stdoutRest = ''
  runtime.stderrRest = ''
  runtime.buildRest = ''
  runtime.buildLines = []
  runtime.exitCode = undefined
  runtime.error = undefined
  runtime.pid = undefined
  runtime.startedAt = undefined
  runtime.readyAt = undefined
  runtime.endedAt = undefined
  runtime.stopping = false
  runtime.debug = options.debug === true
  runtime.debugPort = runtime.debug ? options.debugPort : undefined
  runtime.debugListening = false
  runtime.status = 'queued'
  runtime.historyLoaded = true
  createLogFile(runtime)
  meta(runtime, '已加入启动队列')
  return runtime.token
}

function killTree(child) {
  if (!child || !child.pid) return
  try {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      killer.unref()
      killer.on('error', () => {})
    } else {
      child.kill('SIGTERM')
    }
  } catch {
    /* the caller still observes the child's exit or times out */
  }
}

function isPortOpen(port, timeoutMs = 450) {
  if (!Number.isInteger(port) || port <= 0) return Promise.resolve(false)
  return new Promise((resolvePort) => {
    const socket = connect({ host: '127.0.0.1', port })
    let settled = false
    const finish = (open) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolvePort(open)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

async function allocateDebugPort(workspace, service) {
  const configured = discover(workspace).services.map((item) => item.port)
  const reserved = new Set(configured)
  const preferred = service.port + 5000
  for (let offset = 0; offset < 80; offset += 1) {
    const candidate = preferred + offset
    if (candidate > 65535 || candidate === service.port || reserved.has(candidate)) continue
    if (!(await isPortOpen(candidate, 250))) return candidate
  }
  throw new Error(`无法为 ${service.name} 分配空闲的 JDWP 调试端口`)
}

function mavenExecutableName(platform = process.platform) {
  return platform === 'win32' ? 'mvn.cmd' : 'mvn'
}

export function missingMavenMessage(platform = process.platform) {
  const name = mavenExecutableName(platform)
  const hint =
    platform === 'darwin'
      ? '请先运行 brew install maven；若已安装，请把它的 bin 目录加入 PATH 或设置 MAVEN_HOME（桌面应用可能没有继承终端 PATH）。'
      : '请确认已安装 Maven 并加入 PATH，或设置 MAVEN_HOME。'
  return `未找到 Maven（${name}）。${hint}`
}

export function missingJdkMessage(platform = process.platform, requiredJava) {
  const name = platform === 'win32' ? 'java.exe' : 'java'
  const requirement = requiredJava ? `（项目需要 JDK ${requiredJava}）` : ''
  return `未找到可用的 JDK（${name}）${requirement}。请安装匹配的 JDK 并设置 JAVA_HOME，或把它的 bin 目录加入 PATH。`
}

export function incompatibleJavaMessage(info) {
  if (!info.javaRequired || info.javaCompatible) return ''
  const current = info.javaLabel ? `JDK ${info.javaMajor ?? '?'}（${info.javaLabel}）` : '未找到 JDK'
  return `项目要求 JDK ${info.javaRequired}，但当前选中 ${current}。请安装 JDK ${info.javaRequired} 后重新加载插件，或把 JAVA_HOME 指向对应的 JDK。`
}

export function mavenBuildInvocation(mavenCmd, servicesOrService, options = {}) {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const services = Array.isArray(servicesOrService) ? servicesOrService : [servicesOrService]
  const modules = [...new Set(services.map((service) => service.moduleDirRel).filter(Boolean))]
  const args = ['-B']
  const threads = Math.max(1, Math.min(8, Number(options.threads) || 1))
  if (threads > 1) args.push('-T', String(threads))
  args.push('-pl', modules.join(','), '-am', '-DskipTests', '-Dmaven.test.skip=true', 'package')
  if (platform === 'win32') {
    // cmd.exe is still needed to execute the .cmd launcher on Windows. Keep
    // the bare command shape that is known to work with Maven install paths
    // without spaces.
    const command = `${mavenCmd} ${args.join(' ')}`
    return { file: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', command], display: command }
  }
  // macOS/Linux Maven is an executable shell script; passing an argv array
  // directly avoids cmd.exe entirely and preserves spaces in install paths.
  return { file: mavenCmd, args, display: `${mavenCmd} ${args.join(' ')}` }
}

function parallelBuildThreads(jobCount) {
  if (jobCount <= 1) return 1
  const cores = typeof cpus === 'function' ? cpus().length : 2
  return Math.max(2, Math.min(4, cores - 1))
}

function buildBatchKey(info, service) {
  return `${resolve(service.projectRoot || service.moduleDir)}::${info.mavenCmd}::${info.javaHome}`
}

function enqueueMavenBuild(job) {
  return new Promise((resolveJob, rejectJob) => {
    job.resolve = resolveJob
    job.reject = rejectJob
    pendingBuildJobs.push(job)
    if (!buildBatchTimer) {
      buildBatchTimer = setTimeout(() => {
        buildBatchTimer = null
        pumpBuildQueue()
      }, BUILD_BATCH_WINDOW_MS)
    }
  })
}

function runMavenBatch(jobs, state) {
  return new Promise((resolveBatch, rejectBatch) => {
    const activeJobs = jobs.filter((job) => job.runtime.token === job.token)
    if (activeJobs.length === 0) {
      resolveBatch({ cancelled: true })
      return
    }
    const info = activeJobs[0].info
    const threads = parallelBuildThreads(activeJobs.length)
    const invocation = mavenBuildInvocation(
      info.mavenCmd,
      activeJobs.map((job) => job.service),
      { threads },
    )
    const label =
      activeJobs.length > 1
        ? `并行构建（${activeJobs.length} 个服务，Maven 线程 ${threads}）: ${invocation.display}`
        : `构建: ${invocation.display}`
    for (const job of activeJobs) {
      job.startedAt = Date.now()
      job.runtime.status = 'building'
      meta(job.runtime, label)
    }

    let child
    try {
      child = spawn(invocation.file, invocation.args, {
        cwd: activeJobs[0].projectRoot,
        env: childEnv(info.javaHome),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      rejectBatch(error)
      return
    }
    state.child = child
    const broadcast = (chunk) => {
      for (const job of activeJobs) {
        if (job.runtime.token === job.token) appendBuildChunk(job.runtime, chunk)
      }
    }
    child.stdout.on('data', broadcast)
    child.stderr.on('data', broadcast)

    let settled = false
    const settle = (callback) => {
      if (settled) return
      settled = true
      state.child = null
      callback()
    }
    child.once('error', (error) => {
      settle(() => rejectBatch(error))
    })
    child.once('exit', (code) => {
      settle(() => {
        for (const job of activeJobs) {
          if (job.runtime.token === job.token) flushBuildRest(job.runtime)
        }
        resolveBatch({ cancelled: false, code: code ?? -1 })
      })
    })
  })
}

function pumpBuildQueue() {
  if (pendingBuildJobs.length === 0) return
  const groups = new Map()
  const waiting = []
  for (const job of pendingBuildJobs) {
    if (job.runtime.token !== job.token) {
      job.resolve({ cancelled: true })
      continue
    }
    if (activeBuildKeys.has(job.batchKey)) {
      waiting.push(job)
      continue
    }
    const group = groups.get(job.batchKey)
    if (group) group.push(job)
    else groups.set(job.batchKey, [job])
  }
  pendingBuildJobs = waiting

  for (const [key, jobs] of groups) {
    activeBuildKeys.add(key)
    const state = { child: null }
    state.cancel = () => {
      const stillWaiting = jobs.some((job) => job.runtime.token === job.token)
      if (!stillWaiting && state.child) killTree(state.child)
    }
    for (const job of jobs) {
      job.runtime.buildBatch = state
      job.runtime.buildChild = null
    }
    runMavenBatch(jobs, state)
      .then((result) => {
        for (const job of jobs) {
          if (job.runtime.buildBatch === state) job.runtime.buildBatch = null
          job.resolve(result)
        }
      })
      .catch((error) => {
        for (const job of jobs) {
          if (job.runtime.buildBatch === state) job.runtime.buildBatch = null
          job.reject(error)
        }
      })
      .finally(() => {
        activeBuildKeys.delete(key)
        pumpBuildQueue()
      })
  }
}

function findBootJar(service) {
  const target = join(service.moduleDir, 'target')
  let files = []
  try {
    files = readdirSync(target, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.jar'))
      .filter((entry) => !/(?:^|\.)(?:original|sources|tests|javadoc)\.jar$/i.test(entry.name))
      .map((entry) => {
        const path = join(target, entry.name)
        return { path, size: statSync(path).size }
      })
      .sort((a, b) => b.size - a.size)
  } catch {
    return undefined
  }
  return files[0]?.path
}

function waitForReady(runtime, token, port) {
  if (runtime.readyPoll) return
  runtime.readyPoll = true
  void (async () => {
    const deadline = Date.now() + READY_TIMEOUT_MS
    try {
      while (runtime.token === token && runtime.status === 'starting') {
        if (await isPortOpen(port, 450)) {
          if (runtime.token !== token || runtime.status !== 'starting') return
          runtime.status = 'running'
          runtime.readyAt = Date.now()
          meta(runtime, `端口 ${port} 已就绪，服务运行中`)
          return
        }
        if (Date.now() >= deadline) {
          if (runtime.token === token && runtime.status === 'starting') {
            runtime.error = `等待端口 ${port} 就绪超时（${Math.round(READY_TIMEOUT_MS / 1000)} 秒）`
            meta(runtime, runtime.error)
          }
          return
        }
        await sleep(500)
      }
    } finally {
      runtime.readyPoll = false
    }
  })()
}

async function startJob(workspace, service, runtime, token) {
  try {
    const info = toolchainInfo({
      projectRoot: service.projectRoot || service.moduleDir,
      settings: readToolchainSettings(runtime.workspace),
    })
    if (!info.mavenCmd) throw new Error(missingMavenMessage(process.platform))
    if (!info.javaExe) throw new Error(missingJdkMessage(process.platform, info.javaRequired))
    if (!info.javaCompatible && info.javaSelection !== 'manual') throw new Error(incompatibleJavaMessage(info))
    if (!info.javaCompatible && info.javaSelection === 'manual') {
      meta(runtime, `提示：项目声明 Java ${info.javaRequired}，当前手动选择的 JDK ${info.javaMajor ?? '?'} 可能编译失败`)
    }
    const job = {
      runtime,
      service,
      token,
      info,
      projectRoot: service.projectRoot || service.moduleDir,
      batchKey: buildBatchKey(info, service),
    }
    const result = await enqueueMavenBuild(job)
    if (runtime.token !== token || result.cancelled) return
    if (result.code !== 0) {
      emitBuildFailure(runtime, result.code)
      return
    }
    meta(runtime, `构建完成（${((Date.now() - (job.startedAt || Date.now())) / 1000).toFixed(1)} 秒）`)
  } catch (error) {
    if (runtime.token === token) {
      runtime.status = 'failed'
      runtime.error = `构建失败：${error instanceof Error ? error.message : String(error)}`
      runtime.endedAt = Date.now()
      meta(runtime, runtime.error)
      flushRest(runtime)
      closeLog(runtime)
    }
    return
  }
  if (runtime.token !== token) return
  if (runtime.status !== 'building') return
  const jar = findBootJar(service)
  if (!jar) {
    runtime.status = 'failed'
    runtime.error = '构建完成但未找到 Spring Boot 可执行 JAR'
    runtime.endedAt = Date.now()
    meta(runtime, runtime.error)
    closeLog(runtime)
    return
  }
  const info = toolchainInfo({
    projectRoot: service.projectRoot || service.moduleDir,
    settings: readToolchainSettings(runtime.workspace),
  })
  if (!info.javaExe) {
    runtime.status = 'failed'
    runtime.error = missingJdkMessage(process.platform, info.javaRequired)
    runtime.endedAt = Date.now()
    meta(runtime, runtime.error)
    closeLog(runtime)
    return
  }

  const args = [
    '-Dfile.encoding=UTF-8',
    '-Dsun.stdout.encoding=UTF-8',
    '-Dsun.stderr.encoding=UTF-8',
    `-Dserver.port=${service.port}`,
  ]
  if (runtime.debug && runtime.debugPort) {
    args.push(`-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=127.0.0.1:${runtime.debugPort}`)
  }
  args.push('-jar', jar)
  meta(runtime, `运行: java${runtime.debug ? ` [Debug JDWP:${runtime.debugPort}]` : ''} -jar ${basename(jar)} （端口 ${service.port}）`)
  let child
  try {
    child = spawn(info.javaExe, args, {
      cwd: service.moduleDir,
      env: childEnv(info.javaHome),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    runtime.status = 'failed'
    runtime.error = `无法启动 JVM：${error instanceof Error ? error.message : String(error)}`
    runtime.endedAt = Date.now()
    meta(runtime, runtime.error)
    closeLog(runtime)
    return
  }
  runtime.child = child
  runtime.pid = child.pid
  runtime.startedAt = Date.now()
  runtime.endedAt = undefined
  runtime.exitCode = undefined
  runtime.error = undefined
  runtime.status = 'starting'
  meta(runtime, `JVM 已启动，PID=${child.pid}`)
  child.stdout.on('data', (chunk) => appendChunk(runtime, 'stdout', chunk))
  child.stderr.on('data', (chunk) => appendChunk(runtime, 'stderr', chunk))
  child.once('error', (error) => {
    if (runtime.child !== child) return
    appendChunk(runtime, 'stderr', `JVM 启动错误: ${error.message}`)
    flushRest(runtime)
    runtime.child = null
    runtime.pid = undefined
    runtime.exitCode = -1
    runtime.endedAt = Date.now()
    runtime.debugListening = false
    runtime.status = 'failed'
    runtime.error = `JVM 启动错误：${error.message}`
    runtime.debug = false
    runtime.debugPort = undefined
    meta(runtime, runtime.error)
    closeLog(runtime)
  })
  child.once('exit', (code, signal) => {
    if (runtime.child !== child) return
    runtime.child = null
    runtime.pid = undefined
    flushRest(runtime)
    runtime.exitCode = code ?? -1
    runtime.endedAt = Date.now()
    runtime.debugListening = false
    const current = runtime.token === token
    if (current) {
      if (runtime.stopping) {
        runtime.status = 'stopped'
        runtime.error = undefined
      } else if (code === 0) {
        runtime.status = 'stopped'
      } else {
        runtime.status = 'failed'
        runtime.error = runtime.error || `Java 进程退出，退出码 ${code ?? signal ?? '未知'}`
      }
    }
    runtime.debug = false
    runtime.debugPort = undefined
    meta(runtime, runtime.stopping ? 'Java 进程已停止' : `Java 进程退出，exitCode=${code ?? '?'}`)
    closeLog(runtime)
  })
  waitForReady(runtime, token, service.port)
}

export async function startService(workspace, id, options = {}) {
  const found = discover(workspace)
  const service = found.services.find((item) => item.id === id || item.name === id)
  if (!service) return { ok: false, error: '未找到该服务，请重新扫描' }
  const runtime = ensureRuntime(workspace, service)
  if (['queued', 'building', 'starting', 'running'].includes(runtime.status)) {
    return { ok: true, already: true }
  }
  if (await isPortOpen(service.port)) {
    runtime.status = 'blocked'
    runtime.error = `端口 ${service.port} 已被占用，未启动新进程`
    runtime.endedAt = undefined
    return { ok: false, error: runtime.error }
  }
  let debugPort
  if (options.debug === true) {
    try {
      debugPort = await allocateDebugPort(workspace, service)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }
  const token = beginRun(runtime, { debug: options.debug === true, debugPort })
  meta(runtime, `准备启动 ${service.name}（端口 ${service.port}）`)
  if (runtime.debug) meta(runtime, `调试模式：JDWP 监听 127.0.0.1:${debugPort}（等待调试器附加）`)
  void startJob(workspace, service, runtime, token).catch((error) => {
    if (runtime.token === token) {
      runtime.status = 'failed'
      runtime.error = error instanceof Error ? error.message : String(error)
      runtime.endedAt = Date.now()
      meta(runtime, `启动异常：${runtime.error}`)
      closeLog(runtime)
    }
  })
  return { ok: true }
}

export async function stopService(workspace, id) {
  const found = discover(workspace)
  const service = found.services.find((item) => item.id === id || item.name === id)
  if (!service) return { ok: false, error: '未找到该服务' }
  const runtime = ensureRuntime(workspace, service)
  if (runtime.status === 'stopped' && !runtime.child && !runtime.buildChild && !runtime.buildBatch) return { ok: true }
  runtime.token += 1
  runtime.stopping = true
  if (runtime.buildChild) killTree(runtime.buildChild)
  if (runtime.buildBatch) {
    runtime.buildBatch.cancel()
    runtime.buildBatch = null
  }
  if (runtime.child) killTree(runtime.child)
  runtime.status = 'stopped'
  runtime.error = undefined
  runtime.endedAt = runtime.endedAt ?? Date.now()
  const deadline = Date.now() + 6000
  while ((runtime.child || runtime.buildChild) && Date.now() < deadline) await sleep(100)
  if (runtime.child) {
    // Last-resort direct kill; still never touches a process we did not spawn.
    try { runtime.child.kill('SIGKILL') } catch {}
  }
  runtime.pid = undefined
  runtime.exitCode = undefined
  runtime.debugListening = false
  runtime.debug = false
  runtime.debugPort = undefined
  meta(runtime, '已停止服务')
  closeLog(runtime)
  return { ok: true }
}

export async function restartService(workspace, id) {
  const found = discover(workspace)
  const service = found.services.find((item) => item.id === id || item.name === id)
  if (!service) return { ok: false, error: '未找到该服务' }
  const prior = ensureRuntime(workspace, service)
  const keepDebug = prior.debug === true && (prior.status === 'running' || prior.status === 'starting')
  const stop = await stopService(workspace, id)
  if (!stop.ok) return stop
  return startService(workspace, id, { debug: keepDebug })
}

function publicService(workspace, service) {
  const runtime = ensureRuntime(workspace, service)
  return {
    id: service.id,
    name: service.name,
    mainClass: service.mainClass,
    moduleDir: service.moduleDir,
    moduleDirRel: service.moduleDirRel,
    port: service.port,
    profile: service.profile,
    status: runtime.status,
    debug: runtime.debug === true && (runtime.status === 'starting' || runtime.status === 'running'),
    debugPort: runtime.debug ? runtime.debugPort ?? null : null,
    pid: runtime.pid ?? null,
    exitCode: runtime.exitCode ?? null,
    error: runtime.error ?? '',
    startedAt: runtime.startedAt ?? null,
    readyAt: runtime.readyAt ?? null,
    endedAt: runtime.endedAt ?? null,
    logFile: runtime.logFile || '',
    fromHistory: runtime.fromHistory === true,
    hasLogs: runtime.logs.length > 0,
  }
}

export function getState(workspace, preferredId) {
  const found = discover(workspace)
  const toolchainSettings = readToolchainSettings(workspace)
  const services = found.services.map((service) => publicService(workspace, service))
  const storedGroups = readGroups(workspace, found.services)
  const active = services.find((service) => ['running', 'starting', 'building', 'queued'].includes(service.status))
  const wanted = typeof preferredId === 'string' && preferredId !== '' ? services.find((service) => service.id === preferredId) : undefined
  const selected = wanted ?? active ?? services[0]
  let logs = []
  let selectedRuntime
  if (selected) {
    const original = found.services.find((service) => service.id === selected.id)
    const runtime = ensureRuntime(workspace, original)
    selectedRuntime = runtime
    if (!runtime.historyLoaded && runtime.status === 'stopped') loadHistoryIfAny(runtime)
    logs = runtime.logs.slice(-MAX_LOG_LINES)
    // The service rows were snapshotted before a persisted history was
    // hydrated; keep the selected row consistent with the console payload.
    selected.hasLogs = runtime.logs.length > 0
    selected.logFile = runtime.logFile || ''
    selected.fromHistory = runtime.fromHistory === true
  }
  return {
    ok: true,
    workspace: resolve(workspace),
    projectRoot: found.projectRoot,
    projectName: found.projectName,
    otherProjects: found.otherProjects ?? [],
    services,
    groups: storedGroups.groups,
    groupsPersisted: storedGroups.persisted,
    selectedId: selected?.id ?? null,
    logs,
    logFile: selectedRuntime?.logFile ?? selected?.logFile ?? '',
    fromHistory: selectedRuntime?.fromHistory === true,
    toolchainSettings,
    toolchain: toolchainInfo({ projectRoot: found.projectRoot, settings: toolchainSettings }),
  }
}

export function disposeAll() {
  const buildChildren = new Set()
  if (buildBatchTimer) {
    clearTimeout(buildBatchTimer)
    buildBatchTimer = null
  }
  for (const job of pendingBuildJobs) job.resolve({ cancelled: true })
  pendingBuildJobs = []
  activeBuildKeys.clear()
  for (const runtime of runtimes.values()) {
    runtime.token += 1
    runtime.stopping = true
    if (runtime.buildChild) buildChildren.add(runtime.buildChild)
    if (runtime.buildBatch && runtime.buildBatch.child) buildChildren.add(runtime.buildBatch.child)
    runtime.buildBatch = null
    if (runtime.child) killTree(runtime.child)
    closeLog(runtime)
  }
  for (const child of buildChildren) killTree(child)
  runtimes.clear()
  discoveries.clear()
}

export { ROUTE, isPortOpen }
