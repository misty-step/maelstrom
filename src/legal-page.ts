import { createTheme } from '@misty-step/manaburn/theme.mjs'
import { createIcon } from '@misty-step/manaburn/icons.mjs'

type Mode = 'system' | 'light' | 'dark'
const ORDER: Mode[] = ['system', 'light', 'dark']
const LABELS: Record<Mode, string> = { system: 'System', light: 'Light', dark: 'Dark' }

const theme = createTheme()
const toggle = document.querySelector<HTMLButtonElement>('[data-theme-toggle]')

function syncToggle() {
  if (!toggle) return
  const current = theme.preference as Mode
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]
  toggle.dataset.themeCurrent = current
  const label = `Appearance: ${LABELS[current]} (switch to ${LABELS[next]})`
  toggle.setAttribute('aria-label', label)
  toggle.title = `Appearance: ${LABELS[current]}`
  const svg = createIcon(current, { size: 18 })
  toggle.replaceChildren(svg)
}

toggle?.addEventListener('click', () => {
  const current = theme.preference as Mode
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]
  theme.set(next)
})

theme.subscribe(syncToggle)
syncToggle()

// Keep the table of contents open on desktop and compact-collapsible on narrow screens.
const tocDetails = document.querySelector<HTMLDetailsElement>('.legal-toc-details')
if (tocDetails) {
  const desktop = window.matchMedia('(min-width: 861px)')
  const syncToc = () => {
    tocDetails.open = desktop.matches
  }
  syncToc()
  desktop.addEventListener('change', syncToc)
}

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
