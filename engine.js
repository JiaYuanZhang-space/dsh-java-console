import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { connect } from 'node:net'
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
const discoveries = new Map()
const runtimes = new Map()
let buildTail = Promise.resolve()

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

function findInPath(names) {
  const pathValue = process.env.PATH ?? process.env.Path ?? ''
  for (const dir of pathValue.split(delimiter)) {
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

function locateJavaHome() {
  const candidates = []
  if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME)
  const fromPath = findInPath([process.platform === 'win32' ? 'java.exe' : 'java'])
  if (fromPath) {
    const bin = dirname(fromPath)
    if (basename(bin).toLowerCase() === 'bin') candidates.push(dirname(bin))
  }
  if (process.env.USERPROFILE) {
    candidates.push(
      join(process.env.USERPROFILE, '.jdks', 'ms-21.0.8'),
      join(process.env.USERPROFILE, '.jdks', 'corretto-17.0.17'),
    )
  }
  candidates.push(
    'D:\\MySoft\\Environment\\jdk\\jdk1.8.0_382',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-8.0.492.9-hotspot',
    'D:\\MySoft\\Program\\Tools\\jdk1.8.0_382',
  )
  for (const candidate of candidates) {
    if (!candidate) continue
    const java = join(candidate, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    if (existsSync(java)) return candidate
  }
  return undefined
}

function locateMavenCmd() {
  const candidates = []
  if (process.env.MAVEN_HOME) candidates.push(join(process.env.MAVEN_HOME, 'bin', process.platform === 'win32' ? 'mvn.cmd' : 'mvn'))
  if (process.env.M2_HOME) candidates.push(join(process.env.M2_HOME, 'bin', process.platform === 'win32' ? 'mvn.cmd' : 'mvn'))
  const fromPath = findInPath([process.platform === 'win32' ? 'mvn.cmd' : 'mvn', process.platform === 'win32' ? 'mvn.bat' : 'mvn'])
  if (fromPath) candidates.push(fromPath)
  candidates.push('D:\\MySoft\\Program\\Tools\\apache-maven-3.8.6\\bin\\mvn.cmd')
  return firstExisting(candidates)
}

export function toolchainInfo() {
  const javaHome = locateJavaHome()
  const maven = locateMavenCmd()
  return {
    javaHome: javaHome ?? '',
    javaExe: javaHome ? join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : '',
    mavenCmd: maven ?? '',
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

function withBuildLock(task) {
  const run = buildTail.then(task, task)
  buildTail = run.then(() => undefined, () => undefined)
  return run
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

function mavenSpawnCommand(mavenCmd, service) {
  // The local Maven path contains no spaces. Passing this bare argv through
  // cmd.exe avoids nested-quote failures from quoted Windows batch paths.
  return `${mavenCmd} -B -pl ${service.moduleDirRel} -am -DskipTests -Dmaven.test.skip=true package`
}

function runMavenBuild(runtime, service, token) {
  const info = toolchainInfo()
  if (!info.mavenCmd) throw new Error('未找到 Maven（mvn.cmd）')
  const command = mavenSpawnCommand(info.mavenCmd, service)
  meta(runtime, `构建: ${command}`)
  return new Promise((resolveBuild, rejectBuild) => {
    let settled = false
    let child
    try {
      child = spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', command], {
        cwd: runtime.service.projectRoot || service.moduleDir,
        env: childEnv(info.javaHome),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      rejectBuild(error)
      return
    }
    runtime.buildChild = child
    child.stdout.on('data', (chunk) => appendBuildChunk(runtime, chunk))
    child.stderr.on('data', (chunk) => appendBuildChunk(runtime, chunk))
    child.once('error', (error) => {
      if (settled) return
      settled = true
      runtime.buildChild = null
      rejectBuild(error)
    })
    child.once('exit', (code) => {
      if (runtime.token !== token) {
        if (!settled) {
          settled = true
          runtime.buildChild = null
          resolveBuild({ cancelled: true, code })
        }
        return
      }
      if (settled) return
      settled = true
      runtime.buildChild = null
      flushBuildRest(runtime)
      resolveBuild({ cancelled: false, code })
    })
  })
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
  await withBuildLock(async () => {
    if (runtime.token !== token) return
    runtime.status = 'building'
    const buildStarted = Date.now()
    let build
    try {
      build = await runMavenBuild(runtime, service, token)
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
    if (runtime.token !== token || build.cancelled) return
    if (build.code !== 0) {
      emitBuildFailure(runtime, build.code)
      return
    }
    meta(runtime, `构建完成（${((Date.now() - buildStarted) / 1000).toFixed(1)} 秒）`)
  })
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
  const info = toolchainInfo()
  if (!info.javaExe) {
    runtime.status = 'failed'
    runtime.error = '未找到可用的 JDK（java.exe）'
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
  if (runtime.status === 'stopped' && !runtime.child && !runtime.buildChild) return { ok: true }
  runtime.token += 1
  runtime.stopping = true
  if (runtime.buildChild) killTree(runtime.buildChild)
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
    toolchain: toolchainInfo(),
  }
}

export function disposeAll() {
  for (const runtime of runtimes.values()) {
    runtime.token += 1
    runtime.stopping = true
    if (runtime.buildChild) killTree(runtime.buildChild)
    if (runtime.child) killTree(runtime.child)
    closeLog(runtime)
  }
  runtimes.clear()
  discoveries.clear()
}

export { ROUTE, isPortOpen }
