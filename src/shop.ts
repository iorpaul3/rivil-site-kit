import { RivilApiError, type RequestOptions, type SiteClient } from './client.js'

/** Un obiect din API-ul magazinului; forma exactă e în documentația API-ului de site. */
export type ShopData = Record<string, any>
export type ShopList = { items: ShopData[]; next_cursor?: string | null }

export type ShopApiOptions = {
  /** Limba cererii curente: ERP-ul întoarce textele traduse și prețurile în moneda limbii. */
  lang?: () => string | null | undefined
  /** Limba fără parametru în adresă (implicit `ro`). */
  defaultLang?: string
}

/** Ce trimite ERP-ul în webhook-ul `shop.changed`. */
export type ShopChanged = { all?: boolean; product_ids?: string[]; prefixes?: string[] }

const enc = encodeURIComponent
const UUID = /^[0-9a-f-]{36}$/i
const SESSION = 'X-Shop-Session'

/**
 * Magazinul online (`/api/site/v1/shop`), cu cheia canalului. Citirile de catalog trec prin memoria clientului (separat pe limbă),
 * coșul și cotele de livrare au o memorie scurtă proprie, iar tot ce ține de un cont cere sesiunea clientului (`session`).
 */
export function createShopApi(client: SiteClient, o: ShopApiOptions = {}) {
  const def = o.defaultLang ?? 'ro'
  const withLang = (path: string) => {
    const l = o.lang?.()
    if (!l || l === def) return path
    return `${path}${path.includes('?') ? '&' : '?'}lang=${enc(l)}`
  }
  const p = (path: string) => withLang(`/shop${path}`)
  const read = <T = ShopData>(path: string) => client.get<T>(p(path))
  const send = <T = ShopData>(path: string, r: RequestOptions & { session?: string | null } = {}) => {
    const { session, ...rest } = r
    return client.call<T>(p(path), { ...rest, headers: { ...rest.headers, ...(session ? { [SESSION]: session } : {}) } })
  }
  const query = (params: Record<string, string | number | undefined | null>) => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
    const s = sp.toString()
    return s ? `?${s}` : ''
  }

  /** Coșul se ține 15 s pe token: pagina de coș și checkout-ul, una după alta, nu întreabă ERP-ul de două ori. Orice schimbare îl înlocuiește. */
  const carts = new Map<string, { at: number; p: Promise<ShopData> }>()
  /** Cota de livrare ține 60 s pe coș și adresă (ERP-ul o calculează în 1-3 s); orice schimbare în coș o șterge. */
  const ships = new Map<string, { at: number; p: Promise<ShopData> }>()
  const dropCart = (token: string) => {
    carts.delete(token)
    for (const k of [...ships.keys()]) if (k.startsWith(`${token}|`)) ships.delete(k)
  }
  /** Mutațiile coșului întorc coșul actualizat: îl păstrăm, iar cotele de livrare se șterg. */
  const mutate = async (token: string, run: () => Promise<ShopData>) => {
    dropCart(token)
    const cart = await run()
    if (cart?.lines) carts.set(token, { at: Date.now(), p: Promise.resolve(cart) })
    return cart
  }
  const json = (body: unknown, method = 'POST'): RequestOptions => ({ method, json: body })

  return {
    channel: () => read('/channel'),
    paymentMethods: () => read('/payment-methods'),
    menus: () => read('/menus'),
    pages: () => read('/pages'),
    page: (slug: string) => read(`/pages/${enc(slug)}`),
    redirects: () => read<{ items: Array<{ from: string; to: string; status: number }> }>('/redirects'),

    /** O pagină de produse (`collection`, `limit`, `cursor`, filtre). */
    products: (params: Record<string, string | number | undefined> = {}) => read<ShopList>(`/products${query(params)}`),
    /** Toate produsele unei liste, urmând `next_cursor` (de obicei o singură cerere), ca filtrele și paginarea să lucreze pe tot catalogul. */
    async allProducts(params: Record<string, string | number | undefined> = {}): Promise<ShopList> {
      const items: ShopData[] = []
      let cursor: string | undefined
      for (let i = 0; i < 20; i++) {
        const r = await read<ShopList>(`/products${query({ ...params, limit: 500, cursor })}`)
        items.push(...(r?.items ?? []))
        if (!r?.next_cursor) break
        cursor = r.next_cursor
      }
      return { items }
    },
    product: (slug: string) => read(`/products/${enc(slug)}`),
    productReviews: (slug: string) => read(`/products/${enc(slug)}/reviews`),
    recentReviews: (params: { limit?: number; min_rating?: number } = { limit: 12, min_rating: 5 }) => read(`/reviews${query(params)}`),
    collections: () => read<ShopList>('/collections'),
    collection: (slug: string) => read(`/collections/${enc(slug)}`),
    /** Căutarea nu trece prin memorie: interogările sunt prea variate. */
    search: (q: string) => send(`/search${query({ q: q.slice(0, 120) })}`),

    counties: () => read('/geo/counties'),
    cities: (county: string, q: string) => send(`/geo/cities${query({ county, q, limit: 12 })}`),
    streets: (a: { county: string; city: string; q: string; number?: string }) => send(`/geo/streets${query({ ...a, limit: 8 })}`),
    /** Verificarea adresei de livrare: un ajutor pentru client, nu un blocaj. */
    addressCheck: (a: { county: string; city: string; street: string; number: string; postal_code: string }) => send(`/geo/address-check${query(a)}`),

    createCart: (body: unknown = {}) => send('/carts', json(body)),
    cart(token: string): Promise<ShopData> {
      const hit = carts.get(token)
      if (hit && Date.now() - hit.at < 15_000) return hit.p
      const pr = send(`/carts/${enc(token)}`)
      carts.set(token, { at: Date.now(), p: pr })
      pr.catch(() => carts.delete(token))
      return pr
    },
    addLine: (token: string, productId: string, qty = 1) => mutate(token, () => send(`/carts/${enc(token)}/lines`, json({ product_id: productId, qty }))),
    setLineQty: (token: string, lineId: string, qty: number) => mutate(token, () => send(`/carts/${enc(token)}/lines/${enc(lineId)}`, json({ qty }, 'PATCH'))),
    removeLine: (token: string, lineId: string) => mutate(token, () => send(`/carts/${enc(token)}/lines/${enc(lineId)}`, { method: 'DELETE' })),
    applyDiscount: (token: string, code: string) => mutate(token, () => send(`/carts/${enc(token)}/discount`, json({ code }))),
    clearDiscount: (token: string) => mutate(token, () => send(`/carts/${enc(token)}/discount`, { method: 'DELETE' })),
    shippingQuote(token: string, a: { county: string; city?: string; postalCode?: string }): Promise<ShopData> {
      const city = a.city?.trim() ?? ''
      const postal = a.postalCode?.trim() ?? ''
      const k = `${token}|${a.county.toLowerCase()}|${city.toLowerCase()}|${postal}`
      const hit = ships.get(k)
      if (hit && Date.now() - hit.at < 60_000) return hit.p
      const pr = send(`/shipping/quote${query({ cart_token: token, county: a.county, city, postal_code: postal })}`)
      ships.set(k, { at: Date.now(), p: pr })
      pr.catch(() => ships.delete(k))
      return pr
    },
    /** `idempotencyKey`: același pentru reîncercările aceleiași comenzi (de exemplu un id generat când se deschide checkout-ul). */
    checkout(token: string, body: unknown, idempotencyKey: string, session?: string | null) {
      dropCart(token)
      return send(`/carts/${enc(token)}/checkout`, { ...json(body), session, headers: { 'Idempotency-Key': idempotencyKey } })
    },
    trackOrder: (params: Record<string, string>) => send(`/orders/track${query(params)}`),

    register: (body: unknown) => send('/accounts', json(body)),
    login: (body: unknown) => send('/accounts/login', json(body)),
    passwordReset: (body: { email: string }) => send('/accounts/password/reset', json(body)),
    me: (session: string) => send('/me', { session }),
    updateMe: (session: string, body: unknown) => send('/me', { ...json(body, 'PATCH'), session }),
    loyalty: (session: string) => send('/me/loyalty', { session }),
    orders: (session: string, limit = 50) => send(`/me/orders${query({ limit })}`, { session }),
    order: (session: string, number: string) => send(`/me/orders/${enc(number)}`, { session }),
    addresses: (session: string) => send('/me/addresses', { session }),
    addAddress: (session: string, body: unknown) => send('/me/addresses', { ...json(body), session }),
    deleteAddress: (session: string, id: string) => send(`/me/addresses/${enc(id)}`, { method: 'DELETE', session }),
    wishlist: (session: string) => send('/me/wishlist', { session }),
    wishAdd: (session: string, productId: string) => send('/me/wishlist', { ...json({ product_id: productId }), session }),
    wishRemove: (session: string, productId: string) => send(`/me/wishlist/${enc(productId)}`, { method: 'DELETE', session }),
    orderReviews: (session: string, number: string) => send(`/me/orders/${enc(number)}/reviews`, { session }),
    pendingReviews: (session: string) => send('/me/reviews/pending', { session }),
    async submitReview(slug: string, body: unknown) {
      const r = await send(`/products/${enc(slug)}/reviews`, json(body))
      client.forget((path) => path.startsWith(`/shop/products/${enc(slug)}/reviews`) || path.startsWith('/shop/reviews'))
      return r
    },

    giftOffer: () => send('/gift-cards'),
    buyGiftCard: (body: unknown) => send('/gift-cards', json(body)),
    giftStatus: (token: string) => send(`/gift-cards/${enc(token)}`),
    requestQuote: (body: unknown) => send('/quote-requests', json(body)),
    requestReturn: (body: unknown) => send('/returns', json(body)),

    /**
     * Încarcă în memorie tot catalogul, fișă cu fișă, împreună cu recenziile (50 de produse pe cerere, una după alta), ca primul
     * vizitator al unei fișe să nu aștepte ERP-ul. Cât ERP-ul e ocupat (429 sau eroare de server), așteaptă și reia.
     */
    async warmProducts(): Promise<number> {
      let cursor: string | undefined
      let count = 0
      do {
        const r = await patient(() => send<{ items: Array<{ product: ShopData; reviews: unknown }>; next_cursor?: string | null }>(`/product-details${query({ limit: 50, cursor })}`))
        for (const { product, reviews } of r?.items ?? []) {
          client.seed(p(`/products/${enc(product.slug)}`), product)
          client.seed(p(`/products/${enc(product.slug)}/reviews`), reviews)
          count++
        }
        cursor = r?.next_cursor ?? undefined
      } while (cursor)
      return count
    },

    /**
     * Webhook-ul `shop.changed`: reîmprospătează în fundal doar ce s-a schimbat. Cu `product_ids`, intrările care conțin acele produse
     * (fișa, listele, colecțiile); cu `prefixes`, părțile din vitrină numite de ERP (`page:`, `menus`, `redirects`...); fără ele, tot magazinul.
     */
    purgeChanged(e: ShopChanged = {}): void {
      carts.clear()
      ships.clear()
      const ids = (e.product_ids ?? []).filter((x) => UUID.test(x))
      const paths = (e.prefixes ?? []).filter((x) => typeof x === 'string' && x.length < 40).map(prefixPath)
      const shopOnly = (path: string) => path.startsWith('/shop/')
      if (e.all || (!ids.length && !paths.length)) return client.purge(shopOnly)
      client.purge((path, value) => {
        if (!shopOnly(path)) return false
        if (paths.some((x) => path.startsWith(x))) return true
        if (!ids.length) return false
        const s = JSON.stringify(value)
        return ids.some((id) => s.includes(id))
      })
    },
  }
}

/** Reia o cerere cât ERP-ul răspunde că e ocupat (429) sau cade (5xx), cu pauza cerută de el. */
async function patient<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  for (;;) {
    try {
      return await fn()
    } catch (e) {
      if (--tries <= 0 || !(e instanceof RivilApiError) || e.status < 429) throw e
      const wait = (e.details as { retry_after_sec?: number } | undefined)?.retry_after_sec ?? 5
      await new Promise((r) => setTimeout(r, wait * 1000))
    }
  }
}

/** Prefixul unei chei de vitrină din `shop.changed` -> începutul căii din API: `page:` -> `/shop/pages/`, `menus` -> `/shop/menus`. */
export const prefixPath = (prefix: string): string => `/shop/${prefix.endsWith(':') ? `${prefix.slice(0, -1)}s/` : prefix}`

export type ShopApi = ReturnType<typeof createShopApi>
