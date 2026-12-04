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
