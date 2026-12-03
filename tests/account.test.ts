import { describe, expect, it } from 'vitest'

import { AUTH_ROUTES, accountProxy, type AccountRoute, type CookieJar } from '../src/account.js'
import { createSiteClient } from '../src/client.js'

type Call = { path: string; method: string; headers: Headers; body?: unknown }

function jar(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  const sets: Array<{ name: string; value: string; options: unknown }> = []
  const c: CookieJar = {
    get: (n) => (store.has(n) ? { value: store.get(n)! } : undefined),
    set: (n, v, options) => (store.set(n, v), void sets.push({ name: n, value: v, options })),
    delete: (n) => void store.delete(n),
  }
  return { c, store, sets }
}

function setup(routes: AccountRoute[], answer: (c: Call) => Response, extra: { guard?: Parameters<typeof accountProxy>[0]['guard'] } = {}) {
  const calls: Call[] = []
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url))
    const c = { path: u.pathname.replace('/api/site/v1', '') + u.search, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body }
    calls.push(c)
    return answer(c)
  }) as typeof fetch
  const client = createSiteClient({ url: 'https://erp.test', key: 'rvl_1_portal', fetch: fetchFn })
  return { proxy: accountProxy({ client, cookie: 'aer_session', routes, origins: ['https://aer.test'], ...extra }), calls }
}

const req = (path: string, init: RequestInit & { origin?: string } = {}) => {
  const headers = new Headers(init.headers)
  if (init.origin) headers.set('origin', init.origin)
  return new Request(`https://aer.test/api/aer/account/${path}`, { ...init, headers })
}
const ok = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status })

const ROUTES: AccountRoute[] = [
  ...AUTH_ROUTES,
  { method: 'GET', path: /^me$/, session: true },
  { method: 'PATCH', path: /^me$/, session: true, changes: true },
  { method: 'GET', path: /^appointments$/, session: true, query: true },
  { method: 'GET', path: /^certificates\/[0-9a-f-]{36}$/, session: true, file: true },
  { method: 'POST', path: /^lessons\/[0-9a-f-]{36}\/assignment$/, session: true, body: 'multipart' },
]

describe('accountProxy', () => {
  it('o rută care nu e în listă dă 404 fără să atingă ERP-ul', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({}))
    const r = await proxy({ request: req('records', { method: 'DELETE' }), path: 'records', cookies: jar().c })
    expect(r.status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it('login pune tokenul în cookie httpOnly și nu-l dă browserului', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({ session_token: 'secret-token', account: { email: 'a@b.ro' } }))
    const j = jar()
    const r = await proxy({ request: req('login', { method: 'POST', body: '{"email":"a@b.ro"}', headers: { 'content-type': 'application/json' }, origin: 'https://aer.test' }), path: 'login', cookies: j.c })
    expect(await r.json()).toEqual({ account: { email: 'a@b.ro' } })
    expect(j.store.get('aer_session')).toBe('secret-token')
    expect(j.sets[0].options).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
    expect(calls[0].path).toBe('/account/login')
    expect(calls[0].headers.get('authorization')).toBe('Bearer rvl_1_portal')
  })

  it('refuză o scriere de pe altă adresă', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({}))
    const r = await proxy({ request: req('login', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' }, origin: 'https://rau.test' }), path: 'login', cookies: jar().c })
    expect(r.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('cere JSON la scrieri și sesiune unde ruta o cere', async () => {
    const { proxy } = setup(ROUTES, () => ok({}))
    expect((await proxy({ request: req('login', { method: 'POST', body: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } }), path: 'login', cookies: jar().c })).status).toBe(415)
    expect((await proxy({ request: req('me'), path: 'me', cookies: jar().c })).status).toBe(401)
  })

  it('sesiunea pleacă în X-Account-Session, iar un 401 de la ERP șterge cookie-ul', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({ error: { code: 'invalid_session', message: 'x' } }, 401))
    const j = jar({ aer_session: 's1' })
    const r = await proxy({ request: req('me'), path: 'me', cookies: j.c })
    expect(r.status).toBe(401)
    expect(calls[0].headers.get('x-account-session')).toBe('s1')
    expect(j.store.has('aer_session')).toBe(false)
  })

  it('guard poate opri o scriere (contul demo)', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({}), { guard: ({ route }) => (route.changes ? new Response(JSON.stringify({ error: { code: 'demo_readonly' } }), { status: 403 }) : null) })
    const r = await proxy({ request: req('me', { method: 'PATCH', body: '{}', headers: { 'content-type': 'application/json' } }), path: 'me', cookies: jar({ aer_session: 's1' }).c })
    expect(r.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('logout șterge cookie-ul și răspunde 204', async () => {
    const { proxy } = setup(ROUTES, () => ok({}))
    const j = jar({ aer_session: 's1' })
    const r = await proxy({ request: req('logout', { method: 'POST' }), path: 'logout', cookies: j.c })
    expect(r.status).toBe(204)
    expect(j.store.has('aer_session')).toBe(false)
  })

  it('parametrii trec doar unde ruta o cere, iar IP-ul vizitatorului merge mai departe', async () => {
    const { proxy, calls } = setup(ROUTES, () => ok({ items: [] }))
    await proxy({ request: req('appointments?from=2026-12-01', { headers: { 'x-forwarded-for': '203.0.113.9' } }), path: 'appointments', cookies: jar({ aer_session: 's1' }).c })
    expect(calls[0].path).toBe('/account/appointments?from=2026-12-01')
    expect(calls[0].headers.get('x-rivil-client-ip')).toBe('203.0.113.9')
  })

  it('un fișier trece ca atare', async () => {
    const id = '11111111-1111-1111-1111-111111111111'
    const { proxy } = setup(ROUTES, () => new Response('%PDF', { headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="d.pdf"' } }))
    const r = await proxy({ request: req(`certificates/${id}`), path: `certificates/${id}`, cookies: jar({ aer_session: 's1' }).c })
    expect(r.headers.get('content-type')).toBe('application/pdf')
    expect(await r.text()).toBe('%PDF')
  })

  it('fișierele încărcate cer origine și o mărime în limită', async () => {
    const id = '11111111-1111-1111-1111-111111111111'
    const { proxy, calls } = setup(ROUTES, () => ok({ ok: true }))
    const path = `lessons/${id}/assignment`
    const headers = { 'content-type': 'multipart/form-data; boundary=x', 'content-length': '10' }
    expect((await proxy({ request: req(path, { method: 'POST', body: '0123456789', headers }), path, cookies: jar({ aer_session: 's1' }).c })).status).toBe(415)
    const r = await proxy({ request: req(path, { method: 'POST', body: '0123456789', headers, origin: 'https://aer.test' }), path, cookies: jar({ aer_session: 's1' }).c })
    expect(r.status).toBe(200)
    expect(calls[0].headers.get('content-type')).toBe('multipart/form-data; boundary=x')
  })
})
