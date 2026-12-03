import { describe, expect, it } from 'vitest'

import { createSiteClient } from '../src/client.js'
import { createShopApi, prefixPath } from '../src/shop.js'

type Call = { path: string; method: string; headers: Headers; body?: string }

function setup(answer: (c: Call) => unknown, lang?: () => string) {
  const calls: Call[] = []
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url))
    const c = { path: u.pathname.replace('/api/site/v1', '') + u.search, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body as string | undefined }
    calls.push(c)
    const v = answer(c)
    if (v instanceof Response) return v
    return new Response(JSON.stringify(v), { status: 200 })
  }) as typeof fetch
  const client = createSiteClient({ url: 'https://erp.test', key: 'rvl_1_k', fetch: fetchFn })
  return { shop: createShopApi(client, { lang }), calls }
}

const tick = () => new Promise((r) => setTimeout(r, 0))
const ID_A = '11111111-1111-1111-1111-111111111111'
const ID_B = '22222222-2222-2222-2222-222222222222'

describe('createShopApi', () => {
  it('pune limba în adresă doar când nu e cea implicită, deci memoria le ține separat', async () => {
    let l = 'ro'
    const { shop, calls } = setup(() => ({ items: [] }), () => l)
    await shop.collections()
    l = 'en'
    await shop.collections()
    await shop.products({ collection: 'noutati', limit: 8 })
    expect(calls.map((c) => c.path)).toEqual(['/shop/collections', '/shop/collections?lang=en', '/shop/products?collection=noutati&limit=8&lang=en'])
  })

  it('warmProducts pune fișele și recenziile în memorie, pe pagini, în limba cererii', async () => {
    const { shop, calls } = setup(
      (c) =>
        c.path.startsWith('/shop/product-details')
          ? c.path.includes('cursor=n')
            ? { items: [{ product: { slug: 'b' }, reviews: { items: [] } }], next_cursor: null }
            : { items: [{ product: { slug: 'a', name: 'A' }, reviews: { items: [{ rating: 5 }] } }], next_cursor: 'n' }
          : { wrong: true },
      () => 'en',
    )
    expect(await shop.warmProducts()).toBe(2)
    expect(await shop.product('a')).toEqual({ slug: 'a', name: 'A' })
    expect(await shop.productReviews('a')).toEqual({ items: [{ rating: 5 }] })
    expect(calls.map((c) => c.path)).toEqual(['/shop/product-details?limit=50&lang=en', '/shop/product-details?limit=50&cursor=n&lang=en'])
  })

  it('allProducts urmează cursorul', async () => {
    const { shop, calls } = setup((c) => (c.path.includes('cursor=x') ? { items: [{ id: 2 }], next_cursor: null } : { items: [{ id: 1 }], next_cursor: 'x' }))
    expect((await shop.allProducts()).items).toEqual([{ id: 1 }, { id: 2 }])
    expect(calls.map((c) => c.path)).toEqual(['/shop/products?limit=500', '/shop/products?limit=500&cursor=x'])
  })

  it('sesiunea clientului pleacă în X-Shop-Session, iar checkout-ul are cheia de idempotență', async () => {
    const { shop, calls } = setup(() => ({ ok: true }))
    await shop.orders('sess-1')
    await shop.checkout('tok', { email: 'a@b.ro' }, 'idem-1', 'sess-1')
    expect(calls[0].headers.get('x-shop-session')).toBe('sess-1')
    expect(calls[0].path).toBe('/shop/me/orders?limit=50')
    expect(calls[1].method).toBe('POST')
    expect(calls[1].headers.get('idempotency-key')).toBe('idem-1')
    expect(calls[1].headers.get('x-shop-session')).toBe('sess-1')
  })

  it('coșul se ține scurt, iar o mutație îl înlocuiește cu cel întors de ERP', async () => {
    const { shop, calls } = setup((c) => (c.method === 'POST' ? { token: 'tok', lines: [{ id: 'l1', qty: 2 }] } : { token: 'tok', lines: [] }))
    await shop.cart('tok')
    await shop.cart('tok')
    expect(calls).toHaveLength(1)
    await shop.addLine('tok', ID_A, 2)
    expect((await shop.cart('tok')).lines).toEqual([{ id: 'l1', qty: 2 }])
    expect(calls).toHaveLength(2)
  })

  it('cota de livrare se ține pe coș și adresă și se șterge la o schimbare în coș', async () => {
    const { shop, calls } = setup((c) => (c.path.startsWith('/shop/shipping') ? { price: 20 } : { lines: [] }))
    await shop.shippingQuote('tok', { county: 'Cluj', city: 'Cluj-Napoca' })
    await shop.shippingQuote('tok', { county: 'cluj', city: 'cluj-napoca' })
    expect(calls).toHaveLength(1)
    await shop.removeLine('tok', 'l1')
    await shop.shippingQuote('tok', { county: 'Cluj', city: 'Cluj-Napoca' })
    expect(calls.filter((c) => c.path.startsWith('/shop/shipping'))).toHaveLength(2)
  })

  it('purgeChanged cu produse reîmprospătează doar intrările care le conțin', async () => {
    const { shop, calls } = setup((c) => (c.path === '/shop/products/a' ? { id: ID_A } : c.path === '/shop/products/b' ? { id: ID_B } : { items: [] }))
    await shop.product('a')
    await shop.product('b')
    await shop.menus()
    calls.length = 0
    shop.purgeChanged({ product_ids: [ID_A] })
    await tick()
    expect(calls.map((c) => c.path)).toEqual(['/shop/products/a'])
  })

  it('purgeChanged cu prefixe atinge părțile numite de ERP, fără produse atinge tot magazinul', async () => {
    const { shop, calls } = setup(() => ({ items: [] }))
    await shop.page('despre')
    await shop.menus()
    await shop.collections()
    calls.length = 0
    shop.purgeChanged({ prefixes: ['page:', 'menus'] })
    await tick()
    expect(calls.map((c) => c.path).sort()).toEqual(['/shop/menus', '/shop/pages/despre'])
    calls.length = 0
    shop.purgeChanged({ all: true })
    await tick()
    expect(calls).toHaveLength(3)
  })

  it('o recenzie nouă scoate din memorie recenziile produsului', async () => {
    const { shop, calls } = setup(() => ({ items: [] }))
    await shop.productReviews('vaza')
    await shop.submitReview('vaza', { rating: 5 })
    await shop.productReviews('vaza')
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /shop/products/vaza/reviews', 'POST /shop/products/vaza/reviews', 'GET /shop/products/vaza/reviews'])
  })

  it('prefixele de vitrină devin căi din API', () => {
    expect(prefixPath('page:')).toBe('/shop/pages/')
    expect(prefixPath('menus')).toBe('/shop/menus')
    expect(prefixPath('collection')).toBe('/shop/collection')
  })
})
