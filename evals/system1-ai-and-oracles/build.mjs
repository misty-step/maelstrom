import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
const read = (path) => readFileSync(path, 'utf8')
function type(family, font, weight = 400, style = 'normal') {
  const file =
    'node_modules/@fontsource/' + font + '/files/' + font + '-latin-' + weight + '-' + style + '.woff2'
  return `@font-face{font-family:${family};font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')}) format('woff2')}`
}
const fonts =
  type('Instrument', 'instrument-serif') +
  type('Instrument', 'instrument-serif', 400, 'italic') +
  type('Plex', 'ibm-plex-sans') +
  type('Plex', 'ibm-plex-sans', 600) +
  type('PlexMono', 'ibm-plex-mono')
const licenses = ['ibm-plex-mono', 'ibm-plex-sans', 'instrument-serif']
  .map((n) => read('node_modules/@fontsource/' + n + '/LICENSE'))
  .join('\n')
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const star = (x, y, n) =>
  `<path fill="currentColor" transform="translate(${x} ${y}) scale(${n})" d="M0-1Q.07-.08.78 0Q.07.08 0 1Q-.07.08-.78 0Q-.07-.08 0-1Z"/>`
const art = `<svg viewBox="-230 -135 460 270" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs><pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".72" fill="currentColor"/></pattern><pattern id="hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0v3" stroke="currentColor" stroke-width="1.45"/></pattern></defs>
<g stroke="currentColor" stroke-width=".75">
<path opacity=".6" stroke-dasharray="2 4" d="M-225 0H225M0-135V135M-161-96 161 96M-167 94 167-94"/>
<circle r="116" stroke-dasharray="1 3"/><circle r="102"/><circle r="99" stroke-width="2"/>
${series(144, (i) => `<path transform="rotate(${i * 2.5})" d="M0-103v-${i % 6 ? 3 : 9}" stroke-width="${i % 6 ? 0.8 : 1.55}"/>`)}
<g transform="rotate(23)"><circle r="91" fill="url(#dots)" fill-opacity=".26"/>
${series(8, (i) => `<ellipse rx="${Math.round(91 * Math.sin(((i + 1) * Math.PI) / 16))}" ry="91"/>`)}
${series(9, (i) => `<ellipse rx="${Math.round(91 * Math.cos(((i - 4) * Math.PI) / 10))}" ry="${Math.round(20 * Math.cos(((i - 4) * Math.PI) / 10))}" cy="${Math.round(88 * Math.sin(((i - 4) * Math.PI) / 10))}"/>`)}
<path d="M0-130V130" stroke-width="1.8"/>
<circle r="5" cy="-119" fill="var(--bg)"/><circle r="5" cy="119" fill="currentColor"/></g>
<g transform="rotate(-17)">
<ellipse rx="201" ry="37"/><ellipse rx="166" ry="49" stroke-dasharray="3 4"/>
<circle cx="-165" cy="-21" r="13" fill="var(--bg)"/><circle cx="-165" cy="-21" r="12" fill="url(#hatch)"/>
<circle cx="148" cy="-25" r="8" fill="currentColor"/>
<circle r="47" fill="var(--bg)"/><circle r="44" stroke-width="1.4"/>
${series(72, (i) => `<path transform="rotate(${i * 5})" d="M0-33v-${i % 3 ? 5 : 10}"/>`)}
<circle r="31" fill="var(--hot)" stroke="none"/><path d="M-27 12A30 30 0 0 0 26-15Q13 17-27 12" fill="url(#hatch)" stroke="none"/>
<path d="M-201 0a201 37 0 0 0 402 0a201 47 0 0 1-402 0" fill="var(--bg)" stroke-width="1.4"/>
<path d="M-201 0a201 42 0 0 0 402 0" stroke-dasharray="1 2" stroke-width="3"/>
<circle cx="122" cy="33" r="6" fill="var(--hot)" stroke="none"/></g>
<circle cx="-140" cy="-83" r="16" stroke-dasharray="1 3"/><circle cx="154" cy="62" r="12"/>
</g>${star(-140, -83, 13) + star(154, 62, 18) + star(-203, 18, 8) + star(185, -90, 7) + star(-110, 87, 6) + star(106, -60, 5) + star(-182, -58, 4) + star(105, 96, 7) + star(197, 26, 4)}</svg>`
const bundle = await build({
  entryPoints: ['studio.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  write: false,
  minify: true,
  legalComments: 'none',
})
const html = read('page.html')
  .replace('/*TYPE*/', () => fonts)
  .replace('/*STYLE*/', () => read('style.css'))
  .replace('<!--ART-->', () => art)
  .replace('/*CODE*/', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
  .replace(
    '</body>',
    () =>
      '<!-- Font licenses\n' +
      licenses
        .replace(/[ \t]+$/gm, '')
        .replaceAll('--', '==')
        .replaceAll('\u00a9', '(c)') +
      '-->\n</body>',
  )
writeFileSync('studio.html', html)
