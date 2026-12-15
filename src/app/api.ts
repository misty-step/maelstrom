import type { User } from '../auth'
import type { GameView, SetDef } from '../mtg/types'
import type { RoomView } from '../mtg/room'

export type Account = {
  user: User | null
  rooms: { code: string; title: string; phase: string; players: number; updated: number }[]
  worlds: { id: string; title: string; description: string; seed: number; created: number }[]
}

export type Table = {
  code: string
  version: number
  sourceTitle?: string
  redraft?: boolean
  view: RoomView
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  })
  const data: any = await response.json().catch(() => null)
  if (!response.ok) throw Error(data?.error || 'The table is unavailable.')
  return data as T
}

export const me = () => request<Account>('me')
export const guest = () => request<Account>('guest', {})
export const login = (name: string, password: string) => request<Account>('login', { name, password })
export const signup = (name: string, password: string) => request<Account>('signup', { name, password })
export const logout = () => request<Account>('logout', {})
export const recovery = (password: string) => request<{ code: string }>('recovery-code', { password })
export const recover = (name: string, password: string, code: string) => request<Account>('recover', { name, password, code })
export const featured = () => request<{ world: SetDef }>('worlds/drowned-observatory')
export const world = (id: string) => request<{ world: SetDef }>('worlds/' + id)

export const createTable = (body: { solo: boolean; idea?: string; worldId?: string }) =>
  request<Table>('rooms', body)

export const joinTable = (code: string, body: { idea?: string }) =>
  request<Table>('rooms/' + code + '/join', body)

export const loadTable = (code: string, since: number) =>
  request<Table | { unchanged: true }>('rooms/' + code + '?since=' + since)

export const move = (code: string, body: { action: unknown; version: number; seq: number }) =>
  request<Table>('rooms/' + code, body)

export type { GameView, RoomView, SetDef }
