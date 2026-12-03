import { VISITOR_HEADER } from './visitor.js'

export type SiteClientOptions = {
  /** Adresa ERP-ului, de exemplu `https://erp.rivil.app`. */
  url: string
  /** Cheia de site (`rvl_<companie>_...`). Doar pe server: nu ajunge niciodată în browser. */
  key: string
  /** Cât timp un răspuns e proaspăt (implicit 60 s). */
  ttlMs?: number
  /** Cât timp se mai servește un răspuns vechi, cât se reîmprospătează în fundal (implicit o zi; webhook-ul golește mai devreme). */
  staleMs?: number
  /** Timpul maxim al unei cereri (implicit 10 s). */
  timeoutMs?: number
  /**
   * Adresa vizitatorului cererii curente, când nu e dată la fiecare apel (de obicei dintr-un `AsyncLocalStorage` pus de middleware).
   * Fără ea, ERP-ul ar vedea toți vizitatorii ca serverul site-ului, iar limitele s-ar aplica pe tot site-ul.
   */
  visitorIp?: () => string | undefined
  /** Pentru teste. */
  fetch?: typeof fetch
}

export type RequestOptions = {
  method?: string
  /** Trimis ca JSON. */
  json?: unknown
  /** Corp brut (de exemplu `FormData` sau un proxy de formular). */
  body?: BodyInit | null
  /** Adresa vizitatorului: limitele din ERP se aplică pe el, nu pe tot site-ul. */
  visitorIp?: string
  headers?: Record<string, string>
  timeoutMs?: number
}

/** Eroarea de la ERP: `code` e stabil (bun pentru decizii), `message` e pentru om, în limba companiei. */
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

/** Mesajele pe câmp dintr-o eroare de validare (422): `{ 'shipping_address.city': '...' }`. */
export function fieldErrors(e: unknown): Record<string, string> {
  const fields = e instanceof RivilApiError ? (e.details as { fields?: Array<{ field: string; message: string }> } | undefined)?.fields : undefined
  return Object.fromEntries((fields ?? []).map((f) => [f.field, f.message]))
}

/** Citește eroarea din răspuns: `{ error: { code, message, details } }` sau, la rutele vechi, `{ error: '...' }`. */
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

/**
 * Clientul API-ului de site (`/api/site/v1`). Citirile (`get`) stau în memorie: proaspete sub `ttlMs`, apoi se servește valoarea veche
 * și se reîmprospătează în fundal; cererile identice care vin deodată se unesc într-una. `purge()` (din webhook-ul `content.*` sau
 * `shop.changed`) cere din nou tot ce e în memorie, iar până sosește răspunsul se servește valoarea veche.
 */
export function createSiteClient(o: SiteClientOptions) {
  const origin = o.url.replace(/\/+$/, '')
  const base = `${origin}/api/site/v1`
  const ttl = o.ttlMs ?? 60_000
  const stale = o.staleMs ?? 24 * 3_600_000
  const timeout = o.timeoutMs ?? 10_000
  const doFetch = o.fetch ?? fetch
  const memo = new Map<string, { at: number; v: unknown }>()
  const flight = new Map<string, Promise<unknown>>()

  // reîmprospătările din fundal merg cel mult două odată, ca un webhook să nu trimită o rafală spre ERP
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

  /** Cererea brută, fără memorie; răspunsul vine așa cum l-a dat ERP-ul (bun pentru proxy-uri). */
  function request(path: string, r: RequestOptions = {}): Promise<Response> {
    return doFetch(`${base}${path}`, {
      method: r.method ?? (r.json !== undefined || r.body ? 'POST' : 'GET'),
      headers: headersFor(r),
      body: r.json !== undefined ? JSON.stringify(r.json) : (r.body ?? undefined),
      redirect: 'error',
      signal: AbortSignal.timeout(r.timeoutMs ?? timeout),
    })
  }

  /** JSON fără memorie; aruncă `RivilApiError` dacă ERP-ul refuză. Un 204 dă `null`. */
  async function call<T = unknown>(path: string, r: RequestOptions = {}): Promise<T> {
    const res = await request(path, r)
    if (!res.ok) throw await apiError(res)
    if (res.status === 204) return null as T
    return (await res.json()) as T
  }

  /** O citire, fără memorie. `null` la 404, ca o pagină să poată răspunde „nu există”. */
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
        // 404: înregistrarea a fost ștearsă, deci nici valoarea veche nu mai e bună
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
    // după `purge` (`at = 0`) valoarea veche rămâne bună până vine cea nouă
    if (hit && (age < stale || hit.at === 0)) {
      refresh(path, true).catch(() => undefined)
      return hit.v as T
    }
    return (await refresh(path)) as T | null
  }

  /**
   * Reîmprospătează în fundal tot ce e în memorie (sau doar intrările pentru care `match` spune da; primește calea și valoarea ținută).
   * Vizitatorii primesc valoarea veche până sosește cea nouă, deci primul vizitator de după o schimbare nu mai așteaptă ERP-ul.
   */
  function purge(match?: (path: string, value: unknown) => boolean): void {
    for (const [path, e] of memo) {
      if (match && !match(path, e.v)) continue
      e.at = 0
      refresh(path, true).catch(() => undefined)
    }
  }

  /** Scoate din memorie intrările alese (fără să le ceară din nou), de exemplu după ce vizitatorul a scris o recenzie. */
  function forget(match: (path: string) => boolean): void {
    for (const path of [...memo.keys()]) if (match(path)) memo.delete(path)
  }

  /**
   * Pune în memorie o valoare deja primită pe altă cale (de exemplu o fișă de produs dintr-o listă cu fișe complete), ca prima citire a ei
   * să nu mai întrebe ERP-ul. Se reîmprospătează ca orice citire.
   */
  function seed(path: string, value: unknown): void {
    memo.set(path, { at: Date.now(), v: value })
  }
  /** Golește memoria de tot (pentru teste sau o schimbare de cheie). */
  function clear(): void {
    memo.clear()
  }

  /** Compania din cheie: `rvl_<companie>_...`. */
  const tenant = o.key.split('_')[1] ?? ''

  /** Adresa unui fișier din Galerie, după id. `thumb` e miniatura (latura mică 480 px). */
  function imageUrl(id: string | null | undefined, size?: 'thumb'): string {
    if (!id) return ''
    return `${origin}/api/img/${tenant}/${id}${size ? `?size=${size}` : ''}`
  }

  return { origin, base, request, call, get, seed, purge, forget, clear, imageUrl }
}
