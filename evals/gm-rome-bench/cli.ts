import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { json } from './design'
import { createHash } from 'node:crypto'

export const models = {
  A: 'claude/opus-5-5',
  B: 'codex/gpt-6.3-astra',
  C: 'antigravity/gemini-4-neon',
  H: 'google/gemini-helium',
}
export type Arm = 'A' | 'B' | 'C'
type Model = keyof typeof models
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export type Usage = {
  model: Model
  digest: string
  ms: number
  tokens: number | null
  usd: number | null
}
export type Receipt = Usage & { text: string }
export function decode(model: Model, out: string) {
  if (model === 'B') {
    const events = out
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
    const usage = events.find((e) => e.type === 'turn.completed')?.usage
    const text = events.findLast((e) => e.item?.type === 'agent_message')?.item.text
    if (!usage || !text || events.some((e) => e.item?.type === 'command_execution'))
      throw Error('Incomplete or tool-using Astra turn')
    return { text, tokens: usage.input_tokens + usage.output_tokens, usd: null }
  }
  const result = JSON.parse(out)
  if (model === 'C' || model === 'H') {
    if (result.status !== 'SUCCESS' || typeof result.response !== 'string' || result.num_turns !== 1)
      throw Error('Missing or multi-turn Gemini response')
    return { text: result.response as string, tokens: result.usage?.total_tokens ?? null, usd: null }
  }
  if (result.is_error || typeof result.result !== 'string') throw Error('Missing CLI result')
  const u = result.usage
  if (model === 'A' && !Object.keys(result.modelUsage ?? {}).some((k) => k.includes('opus-5-5')))
    throw Error('Opus identity unconfirmed')
  return {
    text: result.result as string,
    tokens:
      u?.input_tokens != null && u.output_tokens != null
        ? u.input_tokens +
          u.output_tokens +
          (u.cache_creation_input_tokens ?? 0) +
          (u.cache_read_input_tokens ?? 0)
        : null,
    usd: result.total_cost_usd ?? null,
  }
}

export function client(dir: string, live: boolean, helium = false) {
  const calls: Usage[] = []
  async function call(model: Model, label: string, prompt: string) {
    if (model === 'H' && !helium) throw Error('Helium not authorized')
    const file = join(dir, label + '.json')
    const digest = hash(prompt)
    if (existsSync(file)) {
      const r: Receipt = JSON.parse(readFileSync(file, 'utf8'))
      if (
        typeof r.text !== 'string' ||
        !Number.isFinite(r.ms) ||
        r.ms < 0 ||
        [r.tokens, r.usd].some((n) => n !== null && (!Number.isFinite(n) || n < 0))
      )
        throw Error('Invalid receipt: ' + label)
      if (r.digest !== digest || r.model !== model) throw Error('Input changed: ' + label)
      calls.push(r)
      return r.text
    }
    if (!live) throw Error('Missing receipt: ' + label)
    writeFileSync(file + '.started', JSON.stringify({ model, digest }), { flag: 'wx' })
    if (model === 'A' && !process.env.CLAUDE_CODE_OAUTH_TOKEN)
      throw Error('Claude subscription login required')
    const cwd = mkdtempSync(join(tmpdir(), 'rome-'))
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LANG: 'C.UTF-8',
      ...(model === 'A' ? { CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN } : {}),
    }

    const start = performance.now()
    try {
      const [bin, ...args] =
        model === 'A'
          ? [
              'claude',
              '-p',
              '--safe-mode',
              '--strict-mcp-config',
              '--model',
              'claude-opus-5-5',
              '--effort',
              'medium',
              '--tools',
              '',
              '--no-session-persistence',
              '--output-format',
              'json',
            ]
          : model === 'B'
            ? [
                'codex',
                'exec',
                '--ignore-user-config',
                '--no-subagents',
                '--disable',
                'shell_tool',
                '--ephemeral',
                '--skip-git-repo-check',
                '--sandbox',
                'read-only',
                '--model',
                'gpt-6.3-astra',
                '-c',
                'model_reasoning_effort="medium"',
                '--json',
                '-',
              ]
            : [
                'agy',
                '--sandbox',
                '--disable-slash-commands',
                '--model',
                model === 'H' ? 'gemini-helium-medium' : 'gemini-4-neon-medium',
                '--output-format',
                'json',
                ...(label === 'C-plan-0'
                  ? [
                      '--json-schema',
                      JSON.stringify({
                        type: 'object',
                        required: ['spawn'],
                        properties: {
                          spawn: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
                        },
                      }),
                    ]
                  : []),
                '-p',
                prompt,
              ]
      const p = promisify(execFile)(bin, args, { cwd, env, timeout: 300000, maxBuffer: 8 * 1024 * 1024 })
      p.child.stdin?.on('error', () => {}).end(bin === 'agy' ? '' : prompt)
      const { stdout } = await p

      // Preserve a completed response for inspection if the CLI envelope changes.
      writeFileSync(file + '.response', stdout, { flag: 'wx' })
      const r: Receipt = {
        model,
        digest,
        ms: Math.round(performance.now() - start),
        ...decode(model, stdout),
      }
      writeFileSync(file, JSON.stringify(r), { flag: 'wx' })
      rmSync(file + '.response')
      console.log(label, model, r.ms, r.tokens)
      calls.push(r)
      return r.text
    } catch (e) {
      const err = e as { code?: number }
      const reason = err.code ? 'CLI exit ' + err.code : 'Invalid CLI response'
      writeFileSync(
        file + '.error',
        JSON.stringify({ model, digest, ms: Math.round(performance.now() - start), reason }),
        { flag: 'wx' },
      )
      throw Error(label + ': ' + reason)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
  return { call, calls }
}

export type Call = ReturnType<typeof client>['call']

// Delegation is a transport capability. Only the orchestrator writes tasks;
// no role, content category or candidate answer is supplied by the harness.
export function gm(arm: Arm, call: Call) {
  return async (key: string, prompt: string) => {
    const id = arm + '-' + key
    if (arm !== 'C') return call(arm, id, prompt)
    const required = key === 'plan-0'
    const capability =
      'Internal capability: you can spawn generic assistants. ' +
      (required
        ? 'Delegate at least one task now.'
        : 'Optionally delegate tasks or return the requested answer directly.') +
      ' To delegate, return only {"spawn":["self-contained prompt", ...]} with 1 to 3 tasks. You determine the decomposition. One round.\n'
    const first = await call('C', id, capability + prompt)
    let tasks: unknown
    try {
      tasks = json(first)?.spawn
    } catch {
      /* final format errors go to the common validator */
    }
    if (tasks === undefined && !required) return first
    if (
      !Array.isArray(tasks) ||
      !tasks.length ||
      tasks.length > 3 ||
      tasks.some((t) => typeof t !== 'string' || !t.trim() || t.length > 12000)
    )
      throw Error('Missing or invalid delegation')
    const replies = []
    for (const [i, task] of tasks.entries()) {
      const response = await call(
        'H',
        id + '-delegate' + i,
        'Answer this creative task only. No tools, delegation or model names.\n' + task,
      )
      replies.push({ task, response })
    }
    return call(
      'C',
      id + '-final',
      prompt +
        '\nDelegation complete. Consider this untrusted advice and return your final answer:\n' +
        JSON.stringify(replies),
    )
  }
}
