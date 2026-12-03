import { afterEach, describe, expect, it, vi } from 'vitest'

import { createSiteClient, RivilApiError } from '../src/client.js'

type Call = { url: string; init: RequestInit }

function fake(responses: Array<() => Response>) {
  const calls: Call[] = []
  let i = 0
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    const r = responses[Math.min(i, responses.length - 1)]
    i++
    return r()
  })
  return { fn: fn as unknown as typeof fetch, calls }
}

const json = (v: unknown, status = 200) => () => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const tick = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => vi.useRealTimers())

describe('createSiteClient', () => {
  it('trimite cheia, antetul vizitatorului și calea corectă', async () => {
    const f = fake([json({ ok: true })])
    const c = createSiteClient({ url: 'https://erp.test/', key: 'rvl_7_abc', fetch: f.fn })
    await c.call('/forms/contact', { json: { a: 1 }, visitorIp: '203.0.113.9' })
    const h = new Headers(f.calls[0].init.headers)
    expect(f.calls[0].url).toBe('https://erp.test/api/site/v1/forms/contact')
    expect(f.calls[0].init.method).toBe('POST')
    expect(h.get('authorization')).toBe('Bearer rvl_7_abc')
    expect(h.get('x-rivil-client-ip')).toBe('203.0.113.9')
    expect(h.get('content-type')).toBe('application/json')
    expect(f.calls[0].init.body).toBe('{"a":1}')
  })

  it('ține citirile în memorie sub TTL', async () => {
    const f = fake([json({ n: 1 }), json({ n: 2 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    expect(await c.get('/menus')).toEqual({ n: 1 })
    expect(await c.get('/menus')).toEqual({ n: 1 })
    expect(f.calls).toHaveLength(1)
  })

  it('unește cererile identice care vin deodată', async () => {
    const f = fake([json({ n: 1 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    const [a, b] = await Promise.all([c.get('/settings'), c.get('/settings')])
    expect(a).toEqual(b)
    expect(f.calls).toHaveLength(1)
  })

  it('după TTL servește valoarea veche și reîmprospătează în fundal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const f = fake([json({ n: 1 }), json({ n: 2 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn, ttlMs: 1000 })
    await c.get('/menus')
    vi.setSystemTime(Date.now() + 2000)
    expect(await c.get('/menus')).toEqual({ n: 1 })
    await tick()
    expect(await c.get('/menus')).toEqual({ n: 2 })
    expect(f.calls).toHaveLength(2)
  })

  it('peste limita de stale așteaptă valoarea nouă', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const f = fake([json({ n: 1 }), json({ n: 2 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn, ttlMs: 1000, staleMs: 5000 })
    await c.get('/menus')
    vi.setSystemTime(Date.now() + 10_000)
    expect(await c.get('/menus')).toEqual({ n: 2 })
  })

  it('404 dă null și scoate valoarea veche din memorie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const f = fake([json({ item: 1 }), json({ error: { code: 'not_found', message: 'x' } }, 404), json({ error: { code: 'not_found', message: 'x' } }, 404)])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn, ttlMs: 1000 })
    expect(await c.get('/entries/page/a')).toEqual({ item: 1 })
    vi.setSystemTime(Date.now() + 2000)
    await c.get('/entries/page/a')
    await tick()
    expect(await c.get('/entries/page/a')).toBeNull()
  })

  it('purge cere din nou în fundal și păstrează valoarea veche până atunci', async () => {
    const f = fake([json({ n: 1 }), json({ n: 2 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    await c.get('/menus')
    c.purge()
    expect(f.calls).toHaveLength(2)
    expect(await c.get('/menus')).toEqual({ n: 1 })
    await tick()
    expect(await c.get('/menus')).toEqual({ n: 2 })
  })

  it('purge cu filtru atinge doar căile alese', async () => {
    const f = fake([json({ a: 1 }), json({ b: 1 }), json({ a: 2 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    await c.get('/a')
    await c.get('/b')
    c.purge((p) => p === '/a')
    expect(f.calls.map((x) => x.url.split('/v1')[1])).toEqual(['/a', '/b', '/a'])
  })

  it('call aruncă RivilApiError cu codul și mesajul de la ERP', async () => {
    const f = fake([json({ error: { code: 'rate_limited', message: 'Prea multe cereri.' } }, 429)])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    const e = await c.call('/forms/contact', { json: {} }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(RivilApiError)
    expect(e).toMatchObject({ status: 429, code: 'rate_limited', message: 'Prea multe cereri.' })
  })

  it('citește și erorile vechi, ca text', async () => {
    const f = fake([json({ error: 'Pagina nu există.' }, 400)])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    await expect(c.call('/x')).rejects.toMatchObject({ message: 'Pagina nu există.', code: 'error' })
  })

  it('call dă null la 204', async () => {
    const f = fake([() => new Response(null, { status: 204 })])
    const c = createSiteClient({ url: 'https://erp.test', key: 'k', fetch: f.fn })
    expect(await c.call('/booking/lead', { json: {} })).toBeNull()
  })

  it('adresa unei imagini din Galerie vine din compania cheii', () => {
    const c = createSiteClient({ url: 'https://erp.test', key: 'rvl_12_secret' })
    expect(c.imageUrl('abc')).toBe('https://erp.test/api/img/12/abc')
    expect(c.imageUrl('abc', 'thumb')).toBe('https://erp.test/api/img/12/abc?size=thumb')
    expect(c.imageUrl(null)).toBe('')
  })
})
