import { hash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import sharp from 'sharp'
import editions from '../src/shelf.json' with { type: 'json' }

// Only process the originals Vite copied into this build. Background paintings
// don't have numbered slots. A standalone second pass must skip its own output.
const root = 'dist/art'
// The three 51 × 71 souvenirs use the same centered crop as object-fit: cover.
// Keep the large gallery originals for the actual edition pages.
const covers = join(root, 'mini/covers')
await mkdir(covers, { recursive: true })
for (const edition of editions.slice(0, 3)) {
  await sharp(join('dist', edition.cover))
    .resize(153, 213)
    .webp({ quality: 82 })
    .toFile(join(covers, edition.slug + '.webp'))
}

await mkdir(join(root, 'bell'), { recursive: true })
for (const name of ['night', ...Array.from({ length: 128 }, (_, i) => String(i + 1).padStart(3, '0'))]) {
  await copyFile('design/thirteenth-bell/art/' + name + '.webp', join(root, 'bell', name + '.webp'))
}
const paths = (await readdir(root, { recursive: true })).filter(
  (path) => !path.startsWith('mini' + sep) && /(?:^|-)\d+\.webp$/.test(basename(path)),
)
if (!paths.length) throw Error('Build the game before making card miniatures.')

const width = 224
const quality = 74
const cache =
  'node_modules/.cache/maelstrom/' + [width, quality, sharp.versions.vips, sharp.versions.webp].join('-')
const output = join(root, 'mini')
const folders = new Set(paths.map((path) => dirname(join(output, path))))
await Promise.all([cache, ...folders].map((dir) => mkdir(dir, { recursive: true })))

// Bound the number of simultaneous image decodes. The cache survives Vite's
// clean build and only hits when the content and encoder settings are identical.
const queue = paths.values()
let generated = 0
async function convert() {
  for (const path of queue) {
    const bytes = await readFile(join(root, path))
    const stored = join(cache, hash('sha256', bytes) + '.webp')
    const destination = join(output, path)
    try {
      await copyFile(stored, destination)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      const { data, info } = await sharp(bytes)
        .resize(width)
        .webp({ quality })
        .toBuffer({ resolveWithObject: true })
      if (info.height !== width) throw Error('Expected a square card painting at ' + path)
      const temporary = stored + '.' + process.pid + '.' + generated++
      await writeFile(temporary, data)
      await rename(temporary, stored)
      await writeFile(destination, data)
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, convert))
console.log(
  paths.length +
    ' card miniatures · ' +
    generated +
    ' rendered · ' +
    (paths.length - generated) +
    ' reused',
)
