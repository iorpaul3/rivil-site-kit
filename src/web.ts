/**
 * Partea care merge și în browser: cererile prin proxy-ul site-ului (`/api/rivil/...`) și funcțiile pure folosite de formulare.
 * Fără cheie și fără module Node.
 */

export class SiteError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'SiteError'
  }
}

export type RivilFetch = <T = unknown>(path: string, init?: { method?: string; json?: unknown; body?: BodyInit; query?: Record<string, string | number | undefined | null> }) => Promise<T>

/** Fabrica pentru `rivilFetch`, cu alt prefix sau alt `fetch` (teste). */
export function createRivilFetch(base = '/api/rivil', doFetch: typeof fetch = (...a) => fetch(...a)): RivilFetch {
  return async <T>(path: string, init: Parameters<RivilFetch>[1] = {}): Promise<T> => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
    const qs = sp.toString()
    const res = await doFetch(`${base}/${path.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`, {
      method: init.method ?? (init.json !== undefined || init.body ? 'POST' : 'GET'),
      headers: init.json !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    })
    if (res.status === 204) return null as T
    const out = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string; details?: unknown } | string }
    if (!res.ok) {
      const e = typeof out.error === 'string' ? { message: out.error } : (out.error ?? {})
      throw new SiteError(e.message || `HTTP ${res.status}`, res.status, ('code' in e && e.code) || 'error', 'details' in e ? e.details : undefined)
    }
    return out as T
  }
}

/** Cerere spre ERP prin proxy-ul site-ului; aruncă `SiteError` cu mesajul din ERP, în limba companiei. */
export const rivilFetch: RivilFetch = createRivilFetch()

/** Mesajul unei erori, pentru om. */
export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Textul unui consimțământ, cu linkurile `[text](https://...)` scoase ca bucăți separate (fără HTML de la ERP în pagină). */
export function consentParts(text: string): Array<{ text: string; href?: string }> {
  return text
    .split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g)
    .filter(Boolean)
    .map((p) => {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p)
      return m ? { text: m[1], href: m[2] } : { text: p.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') }
    })
}

/** O valoare lipsă pentru un câmp obligatoriu: gol, `false` sau listă goală. */
export const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0)

/** Primul câmp obligatoriu necompletat, sau `null`. */
export function firstMissing<T extends { required?: boolean }>(items: T[], valueOf: (item: T) => unknown): T | null {
  return items.find((i) => i.required && isEmpty(valueOf(i))) ?? null
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

/** Ziua locală `YYYY-MM-DD` (fără fus orar: e ziua din calendarul omului). */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Orele libere pe zile, după începutul lor (`2026-12-04T10:30` merge la `2026-12-04`). */
export function groupByDay<T extends { start: string }>(slots: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const s of slots) m.set(s.start.slice(0, 10), [...(m.get(s.start.slice(0, 10)) ?? []), s])
  return m
}

export function money(n: number, currency: string, lang: string): string {
  return new Intl.NumberFormat(lang === 'ro' ? 'ro-RO' : lang === 'en' ? 'en-GB' : lang, { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Text simplu din ERP (rânduri, liste cu `-` sau `•`) ca HTML sigur: paragrafe și liste, fără nimic din textul original ca HTML. */
export function textToHtml(raw: unknown): string {
  const out: string[] = []
  let list: string[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push(`<p>${para.join('<br>')}</p>`)
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${l}</li>`).join('')}</ul>`)
    para = []
    list = []
  }
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    const t = line.trim()
    const item = /^[-•*]\s+(.*)$/.exec(t)
    if (!t) flush()
    else if (item) {
      if (para.length) flush()
      list.push(esc(item[1]))
    } else {
      if (list.length) flush()
      para.push(esc(t))
    }
  }
  flush()
  return out.join('')
}

export type BookingStep = 'services' | 'location' | 'specialist' | 'time' | 'details'

type CatalogLike = {
  services: Array<{ id: string; durationMinutes: number; price: number | null; specialistIds: string[] | null; locationIds: string[] }>
  locations: Array<{ id: string }>
  employees: Array<{ id: string; locationIds?: string[] }>
  config?: { showSpecialists?: boolean }
  flow?: { steps?: Array<{ type: string; enabled?: boolean }> }
}

/**
 * Pașii programării pentru alegerea de acum, ca în formularul din ERP: locația apare doar când serviciile alese se fac în mai multe locuri,
 * specialistul doar când firma îi arată. Locațiile și specialiștii sunt cei care pot face toate serviciile alese.
 */
export function bookingPlan<C extends CatalogLike>(catalog: C, picked: string[], locationId: string) {
  const chosen = catalog.services.filter((s) => picked.includes(s.id)) as C['services']
  const locations = catalog.locations.filter((l) => chosen.every((s) => s.locationIds.includes(l.id))) as C['locations']
  const employees = catalog.employees.filter(
    (e) => chosen.every((s) => !s.specialistIds || s.specialistIds.includes(e.id)) && (!locationId || !e.locationIds || e.locationIds.includes(locationId)),
  ) as C['employees']
  const on = (type: string) => catalog.flow?.steps?.find((s) => s.type === type)?.enabled !== false
  const steps: BookingStep[] = [
    'services',
    ...(on('location') && locations.length > 1 ? (['location'] as const) : []),
    ...(on('specialist') && catalog.config?.showSpecialists && employees.length > 0 ? (['specialist'] as const) : []),
    'time',
    'details',
  ]
  return {
    chosen,
    locations,
    employees,
    steps,
    minutes: chosen.reduce((n, s) => n + s.durationMinutes, 0),
    total: chosen.reduce((n, s) => n + (s.price ?? 0), 0),
  }
}
