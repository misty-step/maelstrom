import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

export async function packAtlas(source, destination, prefix, count = 24) {
  const img = sharp(source)
  const { width, height } = await img.metadata()
  if (width < 2880 || Math.abs(width / height - 1.5) > 0.04) {
    throw new Error('Expected six columns by four rows of high-resolution square paintings in ' + source)
  }
  // Trim a narrow gutter so an imperfect seam never becomes the next card's edge.
  const size = Math.round(Math.min(width / 6, height / 4) * 0.935)
  await mkdir(destination, { recursive: true })
  for (let i = 0; i < count; i++) {
    const left = Math.round((((i % 6) + 0.5) * width) / 6 - size / 2)
    const top = Math.round(((Math.floor(i / 6) + 0.5) * height) / 4 - size / 2)
    await img
      .clone()
      .extract({ left, top, width: size, height: size })
      .resize(440, 440)
      .webp({ quality: 85 })
      .toFile(join(destination, prefix + '-' + i + '.webp'))
  }
}

if (import.meta.main) {
  const dir = process.argv[2]
  if (!dir) throw new Error('Supply the Nano Banana render directory.')
  const destination = 'public/art'
  await mkdir(destination, { recursive: true })
  for (const file of await readdir(dir)) {
    const atlas = /^((?:ember|tide|bloom|dusk|dawn)\d+)\.png$/.exec(file)
    if (atlas) await packAtlas(join(dir, file), destination, atlas[1])
    if (file === 'portal.png' || file === 'arena.png') {
      await sharp(join(dir, file))
        .resize({ width: 2560, withoutEnlargement: true })
        .webp({ quality: 90 })
        .toFile(join(destination, file.replace('png', 'webp')))
    }
  }
}
