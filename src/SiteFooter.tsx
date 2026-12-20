import pkg from '../package.json'
import { Sigil } from './ui'

export interface SiteFooterProps {
  onPlay?: () => void
  onAccount?: () => void
  signedIn?: boolean
  embedded?: boolean
}

export function SiteFooter({ onPlay, onAccount, signedIn = false, embedded = false }: SiteFooterProps) {
  const version = pkg.version
  return (
    <footer className={'site-footer' + (embedded ? ' site-footer-embedded' : '')}>
      <div className="site-footer-inner">
        <div className="site-footer-grid">
          <div className="site-footer-brand">
            <a className="site-footer-mark" href="/">
              <Sigil size={26} />
              <span>Maelstrom</span>
            </a>
            <p className="site-footer-colophon">
              Illustrated editions for Draft &amp; Sealed tabletop play. Invent a world, open packs, build a
              deck, and duel solo or with friends.
            </p>
          </div>
          <nav className="site-footer-group" aria-label="Explore Maelstrom">
            <h2 className="site-footer-heading">Play &amp; Explore</h2>
            <ul>
              <li>
                <a href="/sets">Free sets</a>
              </li>
              <li>
                {onPlay ? (
                  <button type="button" onClick={onPlay}>
                    Play solo
                  </button>
                ) : (
                  <a href="/">Play</a>
                )}
              </li>
              <li>
                <a href="/how-to-play">How to play</a>
              </li>
              <li>
                {onAccount ? (
                  <button type="button" onClick={onAccount}>
                    {signedIn ? 'Studio & account' : 'Sign in'}
                  </button>
                ) : (
                  <a href={signedIn ? '/settings' : '/sign-in'}>
                    {signedIn ? 'Studio & account' : 'Sign in'}
                  </a>
                )}
              </li>
            </ul>
          </nav>
          <nav className="site-footer-group" aria-label="Legal and source">
            <h2 className="site-footer-heading">Legal &amp; Source</h2>
            <ul>
              <li>
                <a href="/privacy">Privacy</a>
              </li>
              <li>
                <a href="/terms">Terms</a>
              </li>
              <li>
                <a
                  href="https://github.com/misty-step/maelstrom"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  MIT License · Source
                </a>
              </li>
              <li>
                <a href="mailto:hello@mistystep.io">hello@mistystep.io</a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="site-footer-meta">
          <span>Published by Misty Step · Open source under MIT</span>
          <span className="site-footer-version" aria-label={'Maelstrom version ' + version}>
            v{version}
          </span>
        </div>
      </div>
    </footer>
  )
}
