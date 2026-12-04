export const ANALYTICS_ORIGIN = 'https://analytics.rivil.app'

/**
 * Rivil Analytics script, to put in `<head>`: `<script src={analyticsScriptUrl(key)} defer>`.
 * The site key (`ak_...`) is public (it appears in the HTML). Without a key the URL is empty and nothing is added.
 * Sites that already load Rivil Consent with the same key linked do not need it twice.
 */
export function analyticsScriptUrl(key: string | null | undefined, origin: string = ANALYTICS_ORIGIN): string {
  if (!key) return ''
  return `${origin.replace(/\/+$/, '')}/s/${encodeURIComponent(key)}.js`
}

/** A visit id from the Analytics script: 16 hex characters, otherwise null. */
export function cleanVisitId(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().toLowerCase()
  return /^[0-9a-f]{16}$/.test(s) && !/^0+$/.test(s) ? s : null
}

/** The current visit (`rivil.visitId()`), in the browser, when the Analytics script is on the page. */
export function currentVisitId(): string | null {
  try {
    const r = (globalThis as { rivil?: { visitId?: () => unknown } }).rivil
    return cleanVisitId(typeof r?.visitId === 'function' ? r.visitId() : null)
  } catch {
    return null
  }
}

/**
 * The attribution to send to the ERP with an order, booking, form or subscription: what the page sent
 * (`attribution` object, or `visit_id` on its own) with a clean `visit_id`. Used by the BFF.
 */
export function visitAttribution(body: Record<string, unknown>): Record<string, unknown> | undefined {
  const given = body.attribution && typeof body.attribution === 'object' && !Array.isArray(body.attribution) ? { ...(body.attribution as Record<string, unknown>) } : {}
  const visit = cleanVisitId(body.visit_id ?? given.visit_id)
  delete given.visit_id
  if (visit) given.visit_id = visit
  return Object.keys(given).length ? given : undefined
}

/**
 * The body of a form of your own, with the current visit added: `body: JSON.stringify(withVisit(data))`.
 * The ERP then knows which visit the request came from. Without the Analytics script the body is returned as it is.
 */
export function withVisit<T extends Record<string, unknown>>(body: T): T & { visit_id?: string } {
  const visit = currentVisitId()
  return visit ? { ...body, visit_id: visit } : body
}

/** The `attribution` field the module endpoints take; undefined without a visit, so it is left out of the JSON. */
export function currentAttribution(): { visit_id: string } | undefined {
  const visit = currentVisitId()
  return visit ? { visit_id: visit } : undefined
}

/**
 * The visitor's choice in the Rivil Consent banner (its cookie reaches your server with every request):
 * `accepted` (statistics on), `refused` (chose, without statistics) or `null` (no choice yet).
 */
export function consentChoice(cookieHeader: string | null | undefined): 'accepted' | 'refused' | null {
  const raw = /(?:^|;\s*)rivil_consent=([^;]+)/.exec(cookieHeader ?? '')?.[1]
  if (!raw) return null
  try {
    const stored = JSON.parse(decodeURIComponent(raw)) as { c?: unknown }
    if (!Array.isArray(stored.c)) return null
    return stored.c.includes('analytics') ? 'accepted' : 'refused'
  } catch {
    return null
  }
}

/** True when the visitor accepted statistics in the Rivil Consent banner. */
export function hasAnalyticsConsent(cookieHeader: string | null | undefined): boolean {
  return consentChoice(cookieHeader) === 'accepted'
}

export type ReportPageviewOptions = {
  /** Server key of the site in Rivil Analytics (`an_live_...`). Secret: server only. Empty: nothing is sent. */
  key: string | null | undefined
  /** Public address of the site; behind a proxy `request.url` says localhost. */
  siteUrl: string
  /** The visitor address (`visitorIp(request, ...)`). Used for the country and the daily hash, never stored. */
  ip: string
  /** Response status; 404 also lists the address as missing. */
  status?: number
  origin?: string
  fetcher?: typeof fetch
}

const BROWSER_HEADERS = ['accept-language', 'sec-fetch-dest', 'sec-ch-ua']

/**
 * Counts a page view from your server, for visitors who did not accept statistics: nothing runs in their browser.
 * Those who accepted are counted by the script, so nothing is sent for them. Those who refused statistics in the
 * banner are counted as a page view only, with no identifier and no visit. Browsers sending Global Privacy Control
 * or Do Not Track are not counted at all. Only real page requests count (GET, HTML, not prefetched).
 * Never throws; do not await it in the request path.
 */
export async function reportPageview(request: Request, o: ReportPageviewOptions): Promise<boolean> {
  const h = request.headers
  if (!o.key || request.method !== 'GET' || !(h.get('accept') ?? '').includes('text/html')) return false
  if (h.get('sec-purpose') || h.get('purpose') || h.get('sec-gpc') === '1' || h.get('dnt') === '1') return false
  const choice = consentChoice(h.get('cookie'))
  if (choice === 'accepted') return false
  const url = new URL(request.url)
  const referrer = h.get('referer')
  try {
    const res = await (o.fetcher ?? fetch)(`${(o.origin ?? ANALYTICS_ORIGIN).replace(/\/+$/, '')}/v1/server`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${o.key}`,
        'x-rivil-url': new URL(url.pathname + url.search, o.siteUrl).toString(),
        'x-rivil-client-ip': o.ip,
        'x-rivil-user-agent': h.get('user-agent') ?? '',
        // sent by every browser on its own; without them Rivil Analytics files the view under bots
        ...Object.fromEntries(BROWSER_HEADERS.flatMap((name) => { const v = h.get(name); return v ? [[`x-rivil-${name}`, v]] : [] })),
        ...(choice === 'refused' ? { 'x-rivil-choice': 'refused' } : {}),
        ...(referrer ? { 'x-rivil-referrer': referrer } : {}),
        ...(o.status === 404 ? { 'x-rivil-status': '404' } : {}),
      },
      signal: AbortSignal.timeout(2000),
    })
    return res.ok
  } catch {
    return false
  }
}
