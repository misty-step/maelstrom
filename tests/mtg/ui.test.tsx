import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToString } from 'react-dom/server'
import { App } from '../../src/app/App'

test('the app renders the auth shell', () => {
  const html = renderToString(<App />)
  assert.match(html, /Wild Magic/)
  assert.match(html, /Draft a world/)
  assert.match(html, /Play as a guest/)
})
