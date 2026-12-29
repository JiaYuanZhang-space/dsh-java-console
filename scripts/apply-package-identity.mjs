// Normalize the official npm package identity before packaging a release.
// The GitHub repository owns the package under its lowercase npm scope.
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const OLD = '@local/dsh-java-console'
const OFFICIAL = '@jiayuanzhang-space/dsh-java-console'
const VERSION = '0.4.3'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (file) => path.join(ROOT, file)

for (const file of ['index.js', 'client.js', 'cordis.patch.yml']) {
  const before = await readFile(at(file), 'utf8')
  if (!before.includes(OLD) && !before.includes(OFFICIAL)) {
    throw new Error(`${file} does not contain the expected SpringDock package identity`)
  }
  const after = before.replaceAll(OLD, OFFICIAL)
  if (after !== before) await writeFile(at(file), after, 'utf8')
}

const pkg = JSON.parse(await readFile(at('package.json'), 'utf8'))
if (pkg.name !== OLD && pkg.name !== OFFICIAL) {
  throw new Error(`unexpected package name: ${pkg.name}`)
}
pkg.name = OFFICIAL
pkg.version = VERSION
delete pkg.private
await writeFile(at('package.json'), `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')

const readmeFile = at('README.md')
const readme = await readFile(readmeFile, 'utf8')
if (!readme.includes(OFFICIAL)) {
  const anchor = '\n> 在 DSH 会话里管理 Spring Boot 服务'
  if (!readme.includes(anchor)) throw new Error('README.md is missing the Chinese introduction anchor')
  const note = `\n**Package name:** \`${OFFICIAL}\` · **GitHub:** \`JiaYuanZhang-space/dsh-java-console\`\n`
  await writeFile(readmeFile, readme.replace(anchor, `${note}${anchor}`), 'utf8')
}

console.log(`package identity: ${OFFICIAL}@${VERSION}`)
