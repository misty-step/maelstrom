// Each event contains only the creative request or an explicit selection of
// returned fields. Never serialize a provider envelope, headers or exceptions.
export const writer = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
export const illustrator = 'google/gemini-nano-banana-3'
// Workers AI published USD per million input / output tokens. Store each
// calculation with its rate so a future pricing change cannot reprice history.
const rates = [0.293, 2.253]
type Service = 'writing' | 'art'
type Usage = { input: number | null; output: number | null; nano: number | null }
export function measure(service: Service, body: unknown): Usage {
  const usage = (body as { usage?: Record<string, unknown> } | null)?.usage
  const valid = (n: unknown) =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9 ? n : null
  const input = valid(usage?.prompt_tokens ?? usage?.input_tokens)
  const output = valid(usage?.completion_tokens ?? usage?.output_tokens)
  const cost = usage?.cost
  const nano =
    service === 'art'
      ? typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 && cost <= 1000
        ? Math.round(cost * 1e9)
        : null
      : input !== null && output !== null
        ? Math.round(1000 * (input * rates[0] + output * rates[1]))
        : null
  return { input, output, nano }
}
export interface Evidence {
  summary: string
  model?: string
  prompt?: string
  instructions?: string
  temperature?: number
  maxTokens?: number
  rates?: number[]
  status?: 'ok' | 'fallback' | 'timeout' | 'invalid' | 'failed' | 'local'
  duration?: number
  selected?: string[]
  expected?: number
}
export class Trace {
  calls = 0
  constructor(
    private db: D1Database,
    readonly run: string,
  ) {}
  private async append(
    kind: 'begin' | 'end' | 'step',
    stage: string,
    detail: Evidence,
    call: string | null = null,
    service: Service | null = null,
    usage?: Usage,
  ) {
    await this.db
      .prepare(
        `INSERT INTO generation_events(run,at,kind,stage,call_id,service,input_tokens,output_tokens,nanodollars,detail)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        this.run,
        Date.now(),
        kind,
        stage,
        call,
        service,
        usage?.input ?? null,
        usage?.output ?? null,
        usage?.nano ?? null,
        JSON.stringify(detail),
      )
      .run()
  }
  // Diagnostics must never cause an extra generation, strand a lobby or turn
  // a delivered sheet into a failure. An open begin record means unknown cost.
  async step(
    stage: string,
    summary: string,
    status: Evidence['status'] = 'ok',
    selected?: string[],
    expected?: number,
  ) {
    await this.append('step', stage, { summary, status, selected, expected }).catch(() =>
      console.warn('Trace step unavailable'),
    )
  }
  // A worker may finish one chapter, then lose the room lease before its
  // siblings finish. Only restore matching, successful outputs for this run.
  // Even an unusable answer still counts toward its design budget.
  async claimDesign(stage: string, request: Evidence) {
    try {
      return { receipt: await this.begin(stage, 'writing', request) }
    } catch (error) {
      const row = await this.db
        .prepare(
          `SELECT b.detail AS request, e.detail AS result, e.nanodollars AS nano
         FROM generation_events b LEFT JOIN generation_events e
           ON b.call_id=e.call_id AND e.kind='end' AND e.run=b.run
         WHERE b.run=? AND b.kind='begin' AND b.call_id=?`,
        )
        .bind(this.run, this.run + '/neon/' + stage)
        .first<{ request: string; result: string | null; nano: number | null }>()
      if (!row) throw error
      const prev: Evidence = JSON.parse(row.request)
      const result: Evidence | null = row.result && JSON.parse(row.result)
      const same =
        prev.model === request.model &&
        prev.prompt === request.prompt &&
        prev.instructions === request.instructions &&
        prev.maxTokens === request.maxTokens
      const content = same && result?.status === 'ok' ? result.selected?.[0] : undefined
      return { replay: { nano: row.nano, content } }
    }
  }
  async begin(stage: string, service: Service, request: Evidence) {
    const reported = service === 'writing' && request.model === 'google/gemini-4-neon'
    // Stable identity across a lost room lease. A second claimant cannot bill
    // another copy of a design turn whose result might already be in flight.
    const id = reported ? this.run + '/neon/' + stage : crypto.randomUUID()
    this.calls++
    // Decline an unrecordable paid request. Normal local fallback still works.
    await this.append(
      'begin',
      stage,
      {
        ...request,
        model: reported ? request.model : service === 'writing' ? writer : illustrator,
        rates: service === 'writing' && !reported ? rates : undefined,
      },
      id,
      service,
    )
    const start = Date.now()
    let usage: Usage | undefined
    return {
      read(body: unknown) {
        usage = measure(reported ? 'art' : service, body)
      },
      finish: async (status: Evidence['status'], summary: string, selected?: string[]) => {
        await this.append(
          'end',
          stage,
          { summary, status, duration: Date.now() - start, selected },
          id,
          service,
          usage,
        ).catch(() => console.warn('Trace receipt unavailable'))
      },
    }
  }
}
export type Receipt = Awaited<ReturnType<Trace['begin']>>
