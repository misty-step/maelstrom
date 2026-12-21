import { manaLetter, ruleNotation } from './manaCost'
import type { School } from './world'

// Solid silhouettes remain distinct without color and at hand size.
const marks: Record<string, [string, string, string]> = {
  W: [
    'White',
    '#fff4cc',
    'M12 2l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2ZM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  ],
  U: ['Blue', '#8cd7ff', 'M15 2C14 9 19 10 19 15A7 7 0 0 1 5 15Q5 10 15 2ZM8 13Q6 19 12 19Q9 17 8 13'],
  B: [
    'Black',
    '#c8bcd8',
    'M8 20v-3Q3 16 4 10C5 1 19 1 20 10Q21 16 16 17v3h-2v-3h-1v4h-2v-4h-1v3ZM6 10q0 7 5 2ZM18 10l-5 2q5 5 5-2',
  ],
  R: [
    'Red',
    '#ff977d',
    'M10 21C4 20 2 14 7 8Q6 12 9 12C8 8 13 6 11 2Q17 5 15 13Q18 12 18 8C23 15 18 21 13 21Q16 18 12 14Q8 18 10 21',
  ],
  G: [
    'Green',
    '#88da94',
    'M6 15a4 4 0 0 1 0-8 6 6 0 0 1 12 0 4 4 0 1 1-3 7l-2 2 1 3 4 2H6l4-2 1-3-3-2ZM12 14l4-4-3 1-1-4-1 4-3-1Z',
  ],
  T: ['Tap', '#f4eee0', 'M3 16Q4 3 16 9l2-4 3 12-12-1 4-3Q8 9 3 16'],
  P: ['Prism', '#e4c6ff', 'M12 3l9 15H3ZM12 8l-5 8h10Z'],
  C: ['Colorless', '#dddcd6', 'M12 2l9 10-9 10-9-10ZM12 7l-4 5 4 5 4-5Z'],
}

export function Pip({ code, size = '1em' }: { code: string; size?: number | string }) {
  const [name, fill, path] = marks[code] ?? [code, '#e1dfd8']
  return (
    <svg
      className="mana-symbol"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={name}
      data-symbol={code}
      stroke="none"
      fill="#15141b"
    >
      <circle cx="12" cy="12" r="11.5" fill={fill} stroke="#17141d" strokeWidth="1" />
      {path ? (
        <path fillRule="evenodd" d={path} />
      ) : (
        <text
          x="12"
          y="18.2"
          textAnchor="middle"
          fontFamily="serif"
          fontWeight="bold"
          fontSize={code.length > 1 ? 14 : 19}
        >
          {code}
        </text>
      )}
    </svg>
  )
}

export function SchoolIcon({ school, size = 18 }: { school: School; size?: number }) {
  return <Pip code={manaLetter[school]} size={size} />
}

export function manaText(text: string) {
  return ruleNotation(text)
    .split(/(\{(?:\d+|[WUBRGTCP])\})/g)
    .map((part, i) => (i % 2 ? <Pip key={i} code={part.slice(1, -1)} /> : part))
}
