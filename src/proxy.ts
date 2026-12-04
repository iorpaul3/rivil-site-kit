import type { SiteClient } from './client.js'
import { visitorIp } from './visitor.js'

export type ProxyRoute = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Path after `/api/rivil/`, same as in `/api/site/v1/`. */
  path: RegExp
  body?: 'json' | 'multipart' | 'none'
  file?: boolean
}

const R = (method: ProxyRoute['method'], path: RegExp, extra: Partial<ProxyRoute> = {}): ProxyRoute => ({ method, path, ...extra })
const CODE = '[A-Za-z0-9_-]{1,64}'

/** What a browser may ask through the site: public reads and visitor actions, nothing administrative. */
export const MODULE_ROUTES = {
  forms: [R('POST', new RegExp(`^forms/${CODE}$`))],
  newsletter: [R('POST', /^newsletter$/)],
  addresses: [R('GET', /^addresses\/(places|streets|validate)$/)],
  booking: [R('GET', /^booking$/), R('POST', /^booking$/), R('POST', /^booking\/hold$/), R('DELETE', /^booking\/hold$/), R('POST', /^booking\/(lead|waitlist)$/)],
  stay: [R('GET', /^stay\/search$/), R('POST', /^stay\/reserve$/), R('GET', /^stay\/manage$/), R('POST', /^stay\/manage$/)],
  careers: [R('GET', /^careers$/), R('PUT', /^careers$/), R('POST', /^careers$/, { body: 'multipart' })],
  reviews: [R('GET', /^reviews$/), R('POST', /^reviews$/), R('GET', /^reviews\/wall$/)],
  events: [
    R('GET', /^events$/),
    R('GET', new RegExp(`^events/${CODE}$`)),
    R('POST', new RegExp(`^events/${CODE}/(quote|orders|waitlist)$`)),
    R('GET', new RegExp(`^events/orders/${CODE}$`)),
    R('GET', new RegExp(`^events/orders/${CODE}/pdf$`), { file: true }),
  ],
} satisfies Record<string, ProxyRoute[]>

export const ALL_MODULE_ROUTES: ProxyRoute[] = Object.values(MODULE_ROUTES).flat()

export type SiteProxyOptions = {
  client: SiteClient
  routes?: ProxyRoute[]
  /** Extra origins allowed to write. Add the public site address: behind a proxy Astro sees requests on `localhost`. */
  origins?: string[]
  maxUploadBytes?: number
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, status)

/** The browser talks only to the site (no CORS, no key in the page). In Astro (`src/pages/api/rivil/[...path].ts`): `export const ALL = (c) => proxy({ request: c.request, path: c.params.path, clientAddress: c.clientAddress })`. */
export function siteProxy(o: SiteProxyOptions) {
  const routes = o.routes ?? ALL_MODULE_ROUTES
  const maxUpload = o.maxUploadBytes ?? 25 * 1024 * 1024

  return async (c: { request: Request; path: string | undefined; clientAddress?: string }): Promise<Response> => {
    const { request } = c
    const url = new URL(request.url)
    const path = String(c.path ?? '').replace(/^\/+|\/+$/g, '')
    const route = routes.find((r) => r.method === request.method && r.path.test(path))
    if (!route) return fail(404, 'not_found', 'Not found')

    const origin = request.headers.get('origin')
    const allowed = new Set([url.origin, ...(o.origins ?? []).map((x) => new URL(x).origin)])
    if (origin && !allowed.has(origin)) return fail(403, 'forbidden', 'Forbidden')

    const kind = route.body ?? (['POST', 'PUT', 'PATCH', 'DELETE'].includes(route.method) ? 'json' : 'none')
    const type = request.headers.get('content-type') ?? ''
    let jsonBody: unknown
    let body: BodyInit | undefined
    if (kind === 'multipart') {
      // a foreign form can post multipart without CORS, so the origin is required here
      if (!origin || !type.startsWith('multipart/form-data')) return fail(415, 'invalid_body', 'multipart/form-data')
      if (!(Number(request.headers.get('content-length')) <= maxUpload)) return fail(413, 'too_large', 'Too large')
      body = await request.arrayBuffer()
    } else if (kind === 'json') {
      if (!type.includes('application/json')) return fail(415, 'invalid_json', 'JSON')
      jsonBody = await request.json().catch(() => undefined)
      if (jsonBody === undefined) return fail(400, 'invalid_json', 'JSON')
    }

    const res = await o.client
      .request(`/${path}${url.search}`, {
        method: route.method,
        json: jsonBody,
        body,
        headers: kind === 'multipart' ? { 'content-type': type } : undefined,
        visitorIp: visitorIp(request, () => c.clientAddress ?? ''),
        timeoutMs: kind === 'multipart' ? 60_000 : 20_000,
      })
      .catch(() => null)
    if (!res) return fail(502, 'unavailable', 'Serviciul nu răspunde.')
    if (route.file && res.ok) {
      return new Response(res.body, { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-disposition': res.headers.get('content-disposition') ?? 'attachment', 'cache-control': 'private, no-store' } })
    }
    return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } })
  }
}
