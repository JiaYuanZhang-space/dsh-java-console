// Render GitHub-hosted raster icons from the checked-in SpringDock SVG source.
// Used by .github/workflows/release.yml on GitHub's Ubuntu runner.
import sharp from 'sharp'
import { mkdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const svg = await readFile(path.join(root, 'icon.svg'))
const outDir = path.join(root, 'assets')
await mkdir(outDir, { recursive: true })

for (const size of [512, 180, 96]) {
  const file = path.join(outDir, `icon-${size}.png`)
  // The SVG has a 64px intrinsic width; render at 9x density before resizing
  // so the vector shapes stay crisp at 512px.
  await sharp(svg, { density: 576 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file)
  const info = await sharp(file).metadata()
  if (info.format !== 'png' || info.width !== size || info.height !== size) {
    throw new Error(`unexpected rendered icon ${file}: ${info.format} ${info.width}x${info.height}`)
  }
  console.log(`${path.basename(file)} ${info.width}x${info.height} ${info.format} ${(await stat(file)).size} bytes`)
}
