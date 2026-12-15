// Local packing for this study's Nano Banana 3 sheets. No image API calls.
import sharp from 'sharp'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const input = process.argv[2]
if (!input) throw Error('Supply the private directory with the ten sheets and cover.')
const out = fileURLToPath(new URL('./art/', import.meta.url))
await mkdir(out, { recursive: true })
const id = (i) => String(i).padStart(3, '0')
async function sheet(name, cols, rows, start) {
  const source = sharp(join(input, name + '.png'))
  const { width, height } = await source.metadata()
  const w = width / cols,
    h = height / rows
  if (Math.abs(w / h - 1) > 0.04 || w < 720) throw Error('Unexpected atlas size for ' + name)
  const size = Math.floor(Math.min(w, h) * 0.926)
  for (let i = 0; i < cols * rows; i++) {
    const left = Math.round(((i % cols) + 0.5) * w - size / 2)
    const top = Math.round((Math.floor(i / cols) + 0.5) * h - size / 2)
    const key = start + i > 50 && name === 'quay' ? start + i + 75 : start + i
    await source
      .clone()
      .extract({ left, top, width: size, height: size })
      .resize(540)
      .webp({ quality: 85 })
      .toFile(join(out, id(key) + '.webp'))
  }
}
for (const [i, school] of ['ember', 'tide', 'bloom', 'dusk', 'dawn'].entries()) {
  await sheet(school + '4', 4, 4, i * 25 + 1)
  if (i === 1) await sheet('quay', 4, 3, 42)
  else await sheet(school + '3', 3, 3, i * 25 + 17)
}
await sharp(join(input, 'night.png')).resize(2000).webp({ quality: 87 }).toFile(join(out, 'night.webp'))
await sheet('crossing', 4, 3, 129)
