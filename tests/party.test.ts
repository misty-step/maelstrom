import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as html } from 'react-dom/server'
import { act, createRoom, joinRoom, view } from '../src/engine'
import { Lobby, inviteCode } from '../src/Party'

test('A friend can paste a short code, a QR invitation URL or the host’s table address', () => {
  for (const input of [
    'dj8–mw3',
    'https://wildmagic.mistystep.io/?join=DJ8MW3',
    'https://wildmagic.mistystep.io/?table=dj8mw3#top',
  ])
    assert.equal(inviteCode(input), 'DJ8MW3')
})

test('Host and guest see controls for the actual lobby, including an absent host', () => {
  const room = createRoom('KX49NH', { id: 'a', name: 'Ori' })
  joinRoom(room, { id: 'b', name: 'Lin' })
  act(room, 'a', { type: 'bot' })
  function lobby(me: string, online: string[]) {
    return html(h(Lobby, { v: view(room, me), busy: false, act: () => {}, online }))
  }
  const host = lobby('a', ['a', 'b'])
  assert.match(host, /Make host/)
  assert.match(host, /Remove bot/)
  assert.match(host, /Scan to join this table/)
  assert.match(host, /Copy invite/)
  const absent = lobby('a', ['a'])
  assert.match(absent, /Free seat/)
  assert.doesNotMatch(absent, /Make host/)
  assert.match(absent, /Wait for away players/)
  const guest = lobby('b', ['a', 'b'])
  assert.doesNotMatch(guest, /Start draft|Make host|Free seat|Remove bot|Take over hosting/)
  assert.match(guest, /Waiting for Ori/)
  assert.match(lobby('b', ['b']), /Take over hosting/)
})
