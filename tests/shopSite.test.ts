import { describe, expect, it } from 'vitest'

import type { CookieJar } from '../src/account.js'
import { createSiteClient } from '../src/client.js'
import { COURSE_ROUTES, courseMedia } from '../src/courses.js'
import { checkoutField } from '../src/react/useShop.js'
import { createShopApi } from '../src/shop.js'
import { cartView, shopSite } from '../src/shopSite.js'

type Call = { path: string; method: string; headers: Headers; body?: unknown }

function jar(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  const c: CookieJar = {
    get: (n) => (store.has(n) ? { value: store.get(n)! } : undefined),
    set: (n, v) => void store.set(n, v),
    delete: (n) => void store.delete(n),
  }
  return { c, store }
}

const ok = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status })
const err = (status: number, code: string, message: string, details?: unknown) => new Response(JSON.stringify({ error: { code, message, details } }), { status })
const P1 = '11111111-1111-1111-1111-111111111111'
const P2 = '22222222-2222-2222-2222-222222222222'
const L1 = '33333333-3333-3333-3333-333333333333'

const cart = (lines: Array<{ id: string; product_id: string; qty: number }>, total = 100) => ({
  token: 'tok',
  currency: 'RON',
  discount: null,
  lines: lines.map((l) => ({ ...l, name: 'Cană', unit_price: 50, line_total: 50 * l.qty, available: true, issue: null, slug: 'cana', image_url: null })),
  totals: { total, discount_total: 0 },
})

function setup(answer: (c: Call) => Response, lang = () => 'ro') {
  const calls: Call[] = []
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url))
    const c = { path: u.pathname.replace('/api/site/v1', '') + u.search, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(c)
    if (c.path.startsWith('/shop/channel')) return ok({ currency: 'RON', free_shipping_from: 300 })
    return answer(c)
  }) as typeof fetch
  const client = createSiteClient({ url: 'https://erp.test', key: 'rvl_1_site', fetch: fetchFn })
  const shop = createShopApi(client, { lang })
  const site = shopSite({ shop, siteUrl: 'https://magazin.test', lang, localize: (p) => p })
  return { site, calls, client }
}

const req = (path: string, init: RequestInit & { origin?: string; json?: unknown } = {}) => {
  const headers = new Headers(init.headers)
  if (init.origin) headers.set('origin', init.origin)
  if (init.json !== undefined) headers.set('content-type', 'application/json')
  return new Request(`http://localhost:4321/api/rivil-shop/${path}`, { method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'), headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined })
}

describe('cartView', () => {
  it('numără bucățile și spune cât mai lipsește până la transport gratuit', () => {
    const v = cartView(cart([{ id: 'a', product_id: P1, qty: 2 }], 100), 300)
    expect(v.count).toBe(2)
    expect(v.missingForFree).toBe(200)
    expect(cartView(null, 300)).toMatchObject({ count: 0, missingForFree: 0, lines: [] })
  })
})

describe('shopSite.handle', () => {
  it('creează coșul la prima adăugare și ține tokenul în cookie, nu în răspuns', async () => {
    const { site, calls } = setup((c) => (c.path === '/shop/carts' ? ok({ token: 'tok', lines: [] }, 201) : ok(cart([{ id: 'a', product_id: P1, qty: 1 }]))))
    const j = jar()
    const res = await site.handle({ request: req('cart', { json: { product_id: P1, qty: 1 }, origin: 'https://magazin.test' }), path: 'cart', cookies: j.c })
    expect(res.status).toBe(200)
    expect(j.store.get('rivil_shop_cart')).toBe('tok')
    const body = await res.json()
    expect(body.cart.count).toBe(1)
    expect(JSON.stringify(body)).not.toContain('tok')
    expect(calls.map((c) => `${c.method} ${c.path}`)).toContain(`POST /shop/carts/tok/lines`)
  })

  it('adaugă un set linie cu linie', async () => {
    const { site, calls } = setup(() => ok(cart([{ id: 'a', product_id: P1, qty: 1 }, { id: 'b', product_id: P2, qty: 1 }])))
    const j = jar({ rivil_shop_cart: 'tok' })
    await site.handle({ request: req('cart', { json: { items: [{ product_id: P1 }, { product_id: P2 }, { product_id: 'nu-e-id' }] } }), path: 'cart', cookies: j.c })
    expect(calls.filter((c) => c.path === '/shop/carts/tok/lines').map((c) => (c.body as { product_id: string }).product_id)).toEqual([P1, P2])
  })

  it('face alt coș când cel din cookie a expirat', async () => {
    let first = true
    const { site } = setup((c) => {
      if (c.path === '/shop/carts') return ok({ token: 'nou', lines: [] }, 201)
      if (c.path === '/shop/carts/vechi/lines' && first) return (first = false), err(404, 'cart_not_found', 'Coșul nu mai există.')
      return ok(cart([{ id: 'a', product_id: P1, qty: 1 }]))
    })
    const j = jar({ rivil_shop_cart: 'vechi' })
    const res = await site.handle({ request: req('cart', { json: { product_id: P1 } }), path: 'cart', cookies: j.c })
    expect(res.status).toBe(200)
    expect(j.store.get('rivil_shop_cart')).toBe('nou')
  })

  it('refuză scrierile de pe alt site și corpurile care nu sunt JSON', async () => {
    const { site, calls } = setup(() => ok({}))
    const j = jar()
    expect((await site.handle({ request: req('cart', { json: { product_id: P1 }, origin: 'https://rau.test' }), path: 'cart', cookies: j.c })).status).toBe(403)
    const form = new Request('http://localhost:4321/api/rivil-shop/cart', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'product_id=x' })
    expect((await site.handle({ request: form, path: 'cart', cookies: j.c })).status).toBe(415)
    expect(calls.filter((c) => c.path.includes('/carts'))).toEqual([])
  })

  it('checkout: trimite adresa, golește coșul și întoarce pagina comenzii', async () => {
    const { site, calls } = setup(() => ok({ number: 'MG-1001', tracking_token: 'tt', payment: null }, 201))
    const j = jar({ rivil_shop_cart: 'tok', rivil_shop_session: 'ses' })
    const res = await site.handle({
      request: req('checkout', { json: { name: 'Ana Pop', email: 'ana@example.com', phone: '0700000000', county: 'Cluj', city: 'Cluj-Napoca', street: 'Str. Lungă 1', payment_method: 'cod', terms: true, idempotency_key: 'k1' } }),
      path: 'checkout',
      cookies: j.c,
    })
    expect(await res.json()).toEqual({ number: 'MG-1001', redirect: '/comanda?number=MG-1001&token=tt' })
    expect(j.store.has('rivil_shop_cart')).toBe(false)
    const call = calls.find((c) => c.path === '/shop/carts/tok/checkout')!
    expect(call.headers.get('idempotency-key')).toBe('k1')
    expect(call.headers.get('x-shop-session')).toBe('ses')
    expect(call.body).toMatchObject({ customer_type: 'pf', billing_same_as_shipping: true, shipping_address: { county: 'Cluj', city: 'Cluj-Napoca' }, consent: { terms: true, marketing: false }, success_url: 'https://magazin.test/comanda' })
  })

  it('checkout cu cardul trimite la plată, iar erorile ERP-ului vin pe câmp', async () => {
    const { site } = setup((c) => (c.body && (c.body as { payment_method: string }).payment_method === 'card' ? ok({ number: 'MG-2', payment: { payment_url: 'https://plata.test/x' } }, 201) : err(422, 'validation_failed', 'Date invalide.', { fields: [{ field: 'shipping_address.city', message: 'Localitatea lipsește.' }] })))
    const j = jar({ rivil_shop_cart: 'tok' })
    const card = await site.handle({ request: req('checkout', { json: { payment_method: 'card', terms: true } }), path: 'checkout', cookies: j.c })
    expect((await card.json()).redirect).toBe('https://plata.test/x')
    const j2 = jar({ rivil_shop_cart: 'tok' })
    const bad = await site.handle({ request: req('checkout', { json: { payment_method: 'cod', terms: true } }), path: 'checkout', cookies: j2.c })
    expect(bad.status).toBe(422)
    expect((await bad.json()).error.details.fields).toEqual({ 'shipping_address.city': 'Localitatea lipsește.' })
    expect(j2.store.get('rivil_shop_cart')).toBe('tok')
  })

  it('login pune sesiunea în cookie; contul fără sesiune validă dă 401', async () => {
    const { site } = setup((c) => (c.path === '/shop/accounts/login' ? ok({ session_token: 'ses' }) : err(401, 'invalid_session', 'Sesiune expirată.')))
    const j = jar()
    const res = await site.handle({ request: req('account/login', { json: { email: 'a@example.com', password: 'x' } }), path: 'account/login', cookies: j.c })
    expect(await res.json()).toEqual({ signedIn: true })
    expect(j.store.get('rivil_shop_session')).toBe('ses')
    expect((await site.handle({ request: req('account'), path: 'account', cookies: j.c })).status).toBe(401)
    expect(j.store.has('rivil_shop_session')).toBe(false)
  })

  it('coșul e separat pe limbă, pentru că moneda poate diferi', async () => {
    let l = 'en'
    const { site } = setup((c) => (c.path.startsWith('/shop/carts?') || c.path === '/shop/carts' ? ok({ token: 'eur', lines: [] }, 201) : ok(cart([{ id: 'a', product_id: P1, qty: 1 }]))), () => l)
    const j = jar({ rivil_shop_cart: 'ron' })
    await site.handle({ request: req('cart', { json: { product_id: P1 } }), path: 'cart', cookies: j.c })
    expect(j.store.get('rivil_shop_cart_en')).toBe('eur')
    expect(j.store.get('rivil_shop_cart')).toBe('ron')
    l = 'ro'
  })
})

describe('checkoutField', () => {
  it('leagă numele câmpurilor din ERP de câmpurile formularului', () => {
    expect(checkoutField('shipping_address.city')).toBe('city')
    expect(checkoutField('consent.terms')).toBe('terms')
    expect(checkoutField('billing_address.cui')).toBe('cui')
    expect(checkoutField('email')).toBe('email')
    expect(checkoutField('gift_card_code')).toBe('form')
  })
})

describe('cursuri', () => {
  it('rutele de cursant: scrierile cer sesiune, lecțiile libere și quiz-ul lor merg fără', () => {
    const find = (method: string, path: string) => COURSE_ROUTES.find((r) => r.method === method && r.path.test(path))
    expect(find('POST', `courses/${P1}/enroll`)?.session).toBe(true)
    expect(find('PUT', `lessons/${L1}/progress`)?.changes).toBe(true)
    expect(find('GET', `lessons/${L1}`)?.session).toBeUndefined()
    expect(find('POST', `lessons/${L1}/quiz/start`)).toBeTruthy()
    expect(find('POST', 'register')?.opens).toBe(true)
    expect(find('DELETE', `notes/${L1}`)).toBeUndefined()
  })

  it('video-ul trece cu sesiunea și Range; numele de fișier ciudate nu pleacă spre ERP', async () => {
    const calls: Call[] = []
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ path: new URL(String(url)).pathname, method: init?.method ?? 'GET', headers: new Headers(init?.headers) })
      return new Response('seg', { status: 206, headers: { 'content-type': 'video/mp2t', 'content-range': 'bytes 0-2/3' } })
    }) as typeof fetch
    const media = courseMedia({ client: createSiteClient({ url: 'https://erp.test', key: 'rvl_1_site', fetch: fetchFn }), cookie: 'c' })
    const j = jar({ c: 'ses' })
    const res = await media({ request: new Request('http://localhost/x', { headers: { range: 'bytes=0-' } }), lesson: L1, file: 'seg_1.ts', cookies: j.c })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 0-2/3')
    expect(calls[0].path).toBe(`/api/site/v1/account/lessons/${L1}/media/seg_1.ts`)
    expect(calls[0].headers.get('x-account-session')).toBe('ses')
    expect(calls[0].headers.get('range')).toBe('bytes=0-')
    expect((await media({ request: new Request('http://localhost/x'), lesson: L1, file: '../secret', cookies: j.c })).status).toBe(404)
    expect(calls).toHaveLength(1)
  })
})
