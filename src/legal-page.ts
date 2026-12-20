import { createTheme } from '@misty-step/manaburn/theme.mjs'

type Mode = 'system' | 'light' | 'dark'

const theme = createTheme()
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-theme-mode]'))

function syncButtons() {
  const current = theme.preference
  for (const button of buttons) {
    const active = button.dataset.themeMode === current
    button.setAttribute('aria-pressed', String(active))
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const mode = button.dataset.themeMode as Mode | undefined
    if (mode === 'system' || mode === 'light' || mode === 'dark') {
      theme.set(mode)
    }
  })
}

theme.subscribe(syncButtons)
syncButtons()

// Highlight the current section in the desktop sidebar table of contents.
const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.legal-toc a[href^="#"]'))
const sections = tocLinks
  .map((link) => {
    const id = link.getAttribute('href')?.slice(1)
    const section = id ? document.getElementById(id) : null
    return section ? { link, section } : null
  })
  .filter((entry): entry is { link: HTMLAnchorElement; section: HTMLElement } => entry !== null)

if (sections.length && 'IntersectionObserver' in window) {
  const mark = (activeId: string) => {
    for (const { link, section } of sections) {
      if (section.id === activeId) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    }
  }
  mark(sections[0].section.id)
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) mark(visible[0].target.id)
    },
    { rootMargin: '-88px 0px -65% 0px', threshold: 0 },
  )
  for (const { section } of sections) observer.observe(section)
}
