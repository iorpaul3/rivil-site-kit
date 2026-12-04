import { VISITOR_HEADER } from './visitor.js'

export type SiteClientOptions = {
  /** ERP address, e.g. `https://erp.rivil.app`. */
  url: string
  /** Site key (`rvl_<company>_...`). Server only. */
  key: string
  /** How long a response is fresh (default 60 s). */
  ttlMs?: number
  /** How long a stale response is still served while it refreshes (default one day; the webhook clears earlier). */
  staleMs?: number
  /** Timpul maxim al unei cereri (implicit 10 s). */
  timeoutMs?: number
  /** Visitor address of the current request, usually from an `AsyncLocalStorage` set by middleware. Without it the ERP rate limits the whole site as one visitor. */
  visitorIp?: () => string | undefined
  fetch?: typeof fetch
}

export type RequestOptions = {
  method?: string
  /** Trimis ca JSON. */
  json?: unknown
  body?: BodyInit | null
  /** ERP rate limits apply to this address, not to the whole site. */
  visitorIp?: string
  headers?: Record<string, string>
  timeoutMs?: number
}

/** `code` is stable (use it for decisions), `message` is for people, in the company language. */
export class RivilApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'RivilApiError'
  }
}

/** Per-field messages of a 422: `{ 'shipping_address.city': '...' }`. */
export function fieldErrors(e: unknown): Record<string, string> {
  const fields = e instanceof RivilApiError ? (e.details as { fields?: Array<{ field: string; message: string }> } | undefined)?.fields : undefined
  return Object.fromEntries((fields ?? []).map((f) => [f.field, f.message]))
}

/** Reads `{ error: { code, message, details } }` or the older `{ error: "..." }`. */
export async function apiError(res: Response): Promise<RivilApiError> {
  const data = (await res.json().catch(() => null)) as { error?: unknown } | null
  const e = data?.error
  if (e && typeof e === 'object') {
    const o = e as { code?: unknown; message?: unknown; details?: unknown }
    return new RivilApiError(String(o.message ?? `HTTP ${res.status}`), res.status, String(o.code ?? 'error'), o.details)
  }
  return new RivilApiError(typeof e === 'string' ? e : `HTTP ${res.status}`, res.status, 'error')
}

export type SiteClient = ReturnType<typeof createSiteClient>

/** Reads (`get`) are cached: fresh under `ttlMs`, then served stale while refreshing; identical concurrent requests are merged. `purge()` refetches everything and serves the old value meanwhile. */
export function createSiteClient(o: SiteClientOptions) {
  const origin = o.url.replace(/\/+$/, '')
  const base = `${origin}/api/site/v1`
  const ttl = o.ttlMs ?? 60_000
  const stale = o.staleMs ?? 24 * 3_600_000
  const timeout = o.timeoutMs ?? 10_000
  const doFetch = o.fetch ?? fetch
  const memo = new Map<string, { at: number; v: unknown }>()
  const flight = new Map<string, Promise<unknown>>()

  // at most two background refreshes at a time, so a webhook does not burst the ERP
  let active = 0
  const waiting: Array<() => void> = []
  async function slot<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= 2) await new Promise<void>((r) => waiting.push(r))
    active++
    try {
      return await fn()
    } finally {
      active--
      waiting.shift()?.()
    }
  }

  function headersFor(r: RequestOptions): Headers {
    const h = new Headers(r.headers)
    h.set('accept', 'application/json')
    h.set('authorization', `Bearer ${o.key}`)
    if (r.json !== undefined) h.set('content-type', 'application/json')
    const ip = r.visitorIp ?? o.visitorIp?.()
    if (ip) h.set(VISITOR_HEADER, ip)
    return h
  }

  /** Raw request, uncached (good for proxies). */
  function request(path: string, r: RequestOptions = {}): Promise<Response> {
    return doFetch(`${base}${path}`, {
      method: r.method ?? (r.json !== undefined || r.body ? 'POST' : 'GET'),
      headers: headersFor(r),
      body: r.json !== undefined ? JSON.stringify(r.json) : (r.body ?? undefined),
      redirect: 'error',
      signal: AbortSignal.timeout(r.timeoutMs ?? timeout),
    })
  }

  /** Uncached JSON; throws `RivilApiError` when the ERP refuses. 204 gives `null`. */
  async function call<T = unknown>(path: string, r: RequestOptions = {}): Promise<T> {
    const res = await request(path, r)
    if (!res.ok) throw await apiError(res)
    if (res.status === 204) return null as T
    return (await res.json()) as T
  }

  /** Uncached read; `null` on 404. */
  async function fetchOnce(path: string): Promise<unknown> {
    const res = await request(path)
    if (res.status === 404) return null
    if (!res.ok) throw await apiError(res)
    return res.json()
  }

  function refresh(path: string, background = false): Promise<unknown> {
    let p = flight.get(path)
    if (!p) {
      p = (background ? slot(() => fetchOnce(path)) : fetchOnce(path))
        // 404: the record is gone, so the old value is no longer good either
        .then((v) => (v === null ? memo.delete(path) : memo.set(path, { at: Date.now(), v }), v))
        .finally(() => flight.delete(path))
      flight.set(path, p)
    }
    return p
  }

  /** Citire cu memorie. `null` la 404. */
  async function get<T = unknown>(path: string): Promise<T | null> {
    const hit = memo.get(path)
    const age = hit ? Date.now() - hit.at : Infinity
    if (hit && age < ttl) return hit.v as T
    // after `purge` (`at = 0`) the old value stays until the new one arrives
    if (hit && (age < stale || hit.at === 0)) {
      refresh(path, true).catch(() => undefined)
      return hit.v as T
    }
    return (await refresh(path)) as T | null
  }

  /** Refetches in the background everything cached, or only what `match` accepts (it gets the path and the cached value). */
  function purge(match?: (path: string, value: unknown) => boolean): void {
    for (const [path, e] of memo) {
      if (match && !match(path, e.v)) continue
      e.at = 0
      refresh(path, true).catch(() => undefined)
    }
  }

  /** Drops entries without refetching, e.g. after the visitor wrote a review. */
  function forget(match: (path: string) => boolean): void {
    for (const path of [...memo.keys()]) if (match(path)) memo.delete(path)
  }

  /** Caches a value received another way, so its first read does not hit the ERP. */
  function seed(path: string, value: unknown): void {
    memo.set(path, { at: Date.now(), v: value })
  }
  function clear(): void {
    memo.clear()
  }

  const tenant = o.key.split('_')[1] ?? ''

  /** `thumb` is the 480 px thumbnail. */
  function imageUrl(id: string | null | undefined, size?: 'thumb'): string {
    if (!id) return ''
    return `${origin}/api/img/${tenant}/${id}${size ? `?size=${size}` : ''}`
  }

  return { origin, base, request, call, get, seed, purge, forget, clear, imageUrl }
}
