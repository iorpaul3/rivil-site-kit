import type { RequestOptions, SiteClient } from './client.js'
import { visitorIp } from './visitor.js'

const SESSION = 'X-Account-Session'

/** Calls `/api/site/v1/account/<path>` with the portal key and the customer session. The ERP response is returned as it is. */
export function accountRequest(client: SiteClient, path: string, r: RequestOptions & { session?: string | null } = {}): Promise<Response> {
  const { session, ...rest } = r
  return client.request(`/account/${path.replace(/^\/+/, '')}`, { ...rest, headers: { ...rest.headers, ...(session ? { [SESSION]: session } : {}) } })
}

/** For server-rendered pages: `null` when the session is no longer valid or the ERP does not answer. */
export async function accountGet<T = unknown>(client: SiteClient, path: string, session: string, query = ''): Promise<T | null> {
  const res = await accountRequest(client, `${path}${query}`, { session }).catch(() => null)
  if (!res?.ok) return null
  return (await res.json()) as T
}

export type CookieJar = {
  get(name: string): { value: string } | undefined
  set(name: string, value: string, options: { httpOnly: boolean; sameSite: 'lax'; secure: boolean; path: string; maxAge: number }): void
  delete(name: string, options: { path: string }): void
}

export type AccountRoute = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Path after `/api/<brand>/account/`, e.g. `/^me$/`. */
  path: RegExp
  /** ERP path, when different (`invite` -> `invite/accept`). */
  erp?: string
  /** Cere client logat. */
  session?: boolean
  /** Opens a session (login, invite): the token goes into the cookie, never to the browser. */
  opens?: boolean
  closes?: boolean
  /** Changes the customer data: goes through `guard` (e.g. to keep a demo account as it is). */
  changes?: boolean
  body?: 'json' | 'multipart' | 'none'
  /** Which query parameters reach the ERP: all (`true`) or the ones the function picks. */
  query?: true | ((url: URL) => string)
  /** The response is a file (PDF, diploma): passed through, not parsed. */
  file?: boolean
}

export const AUTH_ROUTES: AccountRoute[] = [
  { method: 'POST', path: /^login$/, erp: 'login', opens: true },
  { method: 'POST', path: /^invite$/, erp: 'invite/accept', opens: true },
  { method: 'POST', path: /^logout$/, erp: 'logout', session: true, closes: true, body: 'none' },
  { method: 'POST', path: /^password\/reset$/, erp: 'password/reset' },
  { method: 'POST', path: /^password\/confirm$/, erp: 'password/confirm' },
]

export type AccountProxyOptions = {
  client: SiteClient
  /** httpOnly session cookie; one per portal, so a session is not valid on another. */
  cookie: string
  routes: AccountRoute[]
  /** Extra origins allowed to write. Add the public site address: behind a proxy Astro sees requests on `localhost`. */
  origins?: string[]
  /** Runs before each request goes to the ERP; a returned `Response` goes to the visitor, `null` lets it through. */
  guard?: (c: { route: AccountRoute; path: string; session: string | null; request: Request }) => Promise<Response | null> | Response | null
  maxUploadBytes?: number
  sessionMaxAgeSec?: number
}

export type ProxyContext = { request: Request; path: string; cookies: CookieJar; clientAddress?: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, status)

/** The browser talks only to the site; only listed routes pass and writes only from the site origins. In Astro: `export const ALL = (c) => proxy({ request: c.request, path: c.params.path, cookies: c.cookies, clientAddress: c.clientAddress })`. */
export function accountProxy(o: AccountProxyOptions) {
  const maxUpload = o.maxUploadBytes ?? 25 * 1024 * 1024
  const maxAge = o.sessionMaxAgeSec ?? 60 * 60 * 24 * 30

  return async (c: ProxyContext): Promise<Response> => {
    const { request, cookies } = c
    const url = new URL(request.url)
    const path = String(c.path ?? '').replace(/^\/+|\/+$/g, '')
    const route = o.routes.find((r) => r.method === request.method && r.path.test(path))
    if (!route) return fail(404, 'not_found', 'Not found')

    const origin = request.headers.get('origin')
    const allowed = new Set([url.origin, ...(o.origins ?? []).map((x) => new URL(x).origin)])
    if (origin && !allowed.has(origin)) return fail(403, 'forbidden', 'Forbidden')

    const kind = route.body ?? (['POST', 'PUT', 'PATCH'].includes(route.method) ? 'json' : 'none')
    const type = request.headers.get('content-type') ?? ''
    // multipart can be posted by a foreign form without CORS, so the origin is required there
    if (kind === 'multipart') {
      if (!origin || !type.startsWith('multipart/form-data')) return fail(415, 'invalid_body', 'multipart/form-data')
      if (!(Number(request.headers.get('content-length')) <= maxUpload)) return fail(413, 'too_large', 'Too large')
    }
    if (kind === 'json' && !type.includes('application/json')) return fail(415, 'invalid_json', 'JSON')

    const session = cookies.get(o.cookie)?.value ?? null
    if (route.session && !session) return fail(401, 'invalid_session', 'Sesiune lipsă.')
    const blocked = o.guard ? await o.guard({ route, path, session, request }) : null
    if (blocked) return blocked

    let body: BodyInit | undefined
    let jsonBody: unknown
    if (kind === 'json') {
      jsonBody = await request.json().catch(() => undefined)
      if (jsonBody === undefined) return fail(400, 'invalid_json', 'JSON')
    } else if (kind === 'multipart') body = await request.arrayBuffer()

    const query = route.query === true ? url.search : route.query ? route.query(url) : ''
    const res = await accountRequest(o.client, `${route.erp ?? path}${query}`, {
      method: route.method,
      session,
      json: jsonBody,
      body,
      headers: kind === 'multipart' ? { 'content-type': type } : undefined,
      visitorIp: visitorIp(request, () => c.clientAddress ?? ''),
      timeoutMs: kind === 'multipart' ? 60_000 : undefined,
    }).catch(() => null)
    if (!res) return fail(502, 'unavailable', 'Serviciul nu răspunde.')

    if (route.closes) {
      cookies.delete(o.cookie, { path: '/' })
      return new Response(null, { status: 204 })
    }
    if (res.status === 401 && route.session) cookies.delete(o.cookie, { path: '/' })
    if (route.file && res.ok) {
      return new Response(res.body, {
        headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-disposition': res.headers.get('content-disposition') ?? 'attachment', 'cache-control': 'private, no-store' },
      })
    }
    const text = await res.text()
    if (route.opens && res.ok) {
      const out = JSON.parse(text) as { session_token: string; account: unknown }
      cookies.set(o.cookie, out.session_token, { httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', path: '/', maxAge })
      return json({ account: out.account })
    }
    return new Response(text || null, { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  }
}
