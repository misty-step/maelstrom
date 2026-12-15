import { readPreview } from './preview.mjs'
// Build a single portable file with no server, third-party scripts or external requests.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { resolve, dirname } from 'node:path'
import { parseSheets, schools } from './draft.mjs'
const out = resolve(process.argv[2] || 'dist-study.html')
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = (path) => readFileSync(path, 'utf8')
const data = (file, type) => 'data:' + type + ';base64,' + readFileSync(file).toString('base64')
const art = (file) => data('art/' + file + '.webp', 'image/webp')
const cards = parseSheets(
  [...Object.values(schools), 'tokens'].map((n) => read(n.toLowerCase() + '.txt')),
)
const preview = readPreview(read('crossing.txt'))
const files = ['alegreya', 'alegreya-sans', 'cinzel']
const fonts = files
  .map((f, i) => {
    const weight = i === 2 ? 600 : 400
    const dir = dirname(createRequire(import.meta.url).resolve('@fontsource/' + f)) + '/'
    const src = data(dir + 'files/' + f + '-latin-' + weight + '-normal.woff2', 'font/woff2')
    return (
      '/* ' +
      read(dir + 'LICENSE').replaceAll('*/', '* /') +
      ' */@font-face{font-family:f' +
      i +
      ';font-weight:' +
      weight +
      ';font-display:swap;src:url(' +
      src +
      ') format("woff2")}'
    )
  })
  .join('\n')
const doc = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><title>The Thirteenth Bell · Wild Magic draft study</title>
<style>${fonts}${read('study.css').replaceAll('COVER', art('night'))}</style></head>
<body>
<header><div class="wrap"><button class="mark" data-go="home"><svg width="29" height="35" viewBox="0 0 32 40" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 3h28M2 37h28M5 3Q5 15 16 20Q27 25 27 37H5Q5 25 16 20Q27 15 27 3ZM9 31h14l-7-7zM8 10h16"/><circle cx="16" cy="10" r="3" fill="currentColor"/></svg>Wild Magic</button><nav id="nav" aria-label="Study"></nav></div></header>
<main id="app"></main><dialog id="popup" aria-labelledby="popTitle"></dialog><div role="status" id="note"></div>
<script>
'use strict';
const cards=${JSON.stringify(cards).replaceAll('<', '\\u003c')};
const preview=${JSON.stringify(preview)};
const paintings=${JSON.stringify([...cards, ...preview].map((c) => art(String(c.id).padStart(3, '0'))))};
${read('draft.mjs').replace(/^export /gm, '')}
${read('play.js')}
</script>
</body></html>`
writeFileSync(out, doc)
console.log('Wrote', out, Buffer.byteLength(doc), 'bytes')
