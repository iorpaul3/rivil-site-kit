import { visitAttribution } from './analytics.js'
import type { CookieJar } from './account.js'
import { RivilApiError } from './client.js'
import type { ShopApi, ShopData } from './shop.js'

export type CartLine = { id: string; productId: string; slug: string | null; name: string; qty: number; unitPrice: number; lineTotal: number; imageUrl: string | null; available: boolean; issue: string | null }
export type Cart = {
  lines: CartLine[]
  /** Sum of quantities. */
  count: number
  discountCode: string | null
  discountTotal: number
  total: number
  currency: string
  freeShippingFrom: number | null
  /** 0 when reached or when there is no threshold. */
  missingForFree: number
}
export type ShippingQuote = { price: number; codFee: number; free: boolean }

export type ShopSiteOptions = {
  shop: ShopApi
  /** Writes are accepted only from it and card payment returns to it. */
  siteUrl: string
  localize?: (path: string) => string
  /** The cart is per language because the currency may differ. */
  lang?: () => string
  defaultLang?: string
  /** The after-order page gets `?number=&token=`. */
  pages?: { done?: string; checkout?: string }
  /** Cookies are `<prefix>_cart` and `<prefix>_session` (default `rivil_shop`). */
  cookiePrefix?: string
  /** Demo account: can sign in, its data does not change. */
  readonlyEmails?: string[]
}

type Ctx = { request: Request; path: string | undefined; cookies: CookieJar }

const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (status: number, code: string, message: string, details?: unknown) => out({ error: { code, message, ...(details ? { details } : {}) } }, status)
const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)
const UUID = /^[0-9a-f-]{36}$/i

export function cartView(cart: ShopData | null, freeFrom: number | null, currency = 'RON'): Cart {
  const lines: CartLine[] = ((cart?.lines ?? []) as ShopData[]).map((l) => ({
    id: String(l.id),
    productId: String(l.product_id),
    slug: l.slug ?? null,
    name: String(l.name ?? ''),
    qty: num(l.qty),
    unitPrice: num(l.unit_price),
    lineTotal: num(l.line_total),
    imageUrl: l.image_url ?? null,
    available: l.available !== false,
    issue: l.issue ?? null,
  }))
  const total = num(cart?.totals?.total)
  return {
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    discountCode: cart?.discount?.code ?? null,
    discountTotal: num(cart?.totals?.discount_total),
    total,
    currency: cart?.currency ?? currency,
    freeShippingFrom: freeFrom,
    missingForFree: freeFrom != null && lines.length && total < freeFrom ? Math.round((freeFrom - total) * 100) / 100 : 0,
  }
}

const fieldsOf = (e: unknown): Record<string, string> => {
  const list = e instanceof RivilApiError ? (e.details as { fields?: Array<{ field: string; message: string }> } | undefined)?.fields : undefined
  return Object.fromEntries((list ?? []).map((f) => [f.field, f.message]))
}
const failFrom = (e: unknown) => {
  if (e instanceof RivilApiError) {
    const fields = fieldsOf(e)
    return fail(e.status >= 400 && e.status < 500 ? e.status : 502, e.code, e.message, Object.keys(fields).length ? { fields } : undefined)
  }
  return fail(502, 'unavailable', 'Serviciul nu răspunde.')
}
const gone = (e: unknown) => e instanceof RivilApiError && (e.status === 404 || e.code === 'cart_not_found')

/** Cart and session are httpOnly cookies and the key stays on the server. `handle` serves `/api/rivil-shop/<path>`; the rest is for server-rendered pages. */
export function shopSite(o: ShopSiteOptions) {
  const site = new URL(o.siteUrl)
  const secure = site.protocol === 'https:'
  const prefix = o.cookiePrefix ?? 'rivil_shop'
  const def = o.defaultLang ?? 'ro'
  const lp = o.localize ?? ((p: string) => p)
  const cartCookie = () => {
    const l = o.lang?.() ?? def
    return l === def ? `${prefix}_cart` : `${prefix}_cart_${l}`
  }
  const sessionCookie = `${prefix}_session`
  const keep = (maxAge: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure, path: '/', maxAge })
  const readonly = new Set((o.readonlyEmails ?? []).map((x) => x.toLowerCase()))

  const channel = () => o.shop.channel().catch(() => null)
  const freeFrom = async () => {
    const ch = await channel()
    return typeof ch?.free_shipping_from === 'number' ? (ch.free_shipping_from as number) : null
  }

  const token = (c: CookieJar) => c.get(cartCookie())?.value || null
  const session = (c: CookieJar) => c.get(sessionCookie)?.value || null

  /** an expired cart is forgotten */
  async function rawCart(c: CookieJar): Promise<ShopData | null> {
    const t = token(c)
    if (!t) return null
    try {
      return await o.shop.cart(t)
    } catch (e) {
      if (gone(e)) c.delete(cartCookie(), { path: '/' })
      return null
    }
  }

  async function cart(c: CookieJar): Promise<Cart> {
    const [raw, free, ch] = await Promise.all([rawCart(c), freeFrom(), channel()])
    return cartView(raw, free, ch?.currency)
  }

  /** `null` without a valid session. */
  async function account(c: CookieJar) {
    const s = session(c)
    if (!s) return null
    const [me, orders, addresses] = await Promise.all([o.shop.me(s).catch(() => null), o.shop.orders(s, 50).catch(() => null), o.shop.addresses(s).catch(() => null)])
    if (!me) {
      c.delete(sessionCookie, { path: '/' })
      return null
    }
    return { me, orders: (orders?.items ?? []) as ShopData[], addresses: (addresses?.items ?? []) as ShopData[] }
  }

  /** if the cart expired, create a new one once */
  async function onCart(c: CookieJar, run: (t: string) => Promise<ShopData>): Promise<ShopData> {
    const fresh = async () => {
      const created = await o.shop.createCart({})
      const t = String(created.token)
      c.set(cartCookie(), t, keep(60 * 60 * 24 * 14))
      return t
    }
    const t = token(c) ?? (await fresh())
    try {
      return await run(t)
    } catch (e) {
      if (!gone(e)) throw e
      return run(await fresh())
    }
  }

  async function checkout(c: CookieJar, b: Record<string, unknown>) {
    const t = token(c)
    if (!t) return fail(400, 'cart_empty', 'Coșul e gol.')
    const company = b.customer_type === 'pj'
    const shipping = { name: str(b.name, 120), phone: str(b.phone, 30), county: str(b.county, 60), city: str(b.city, 80), street: str(b.street, 200), postal_code: str(b.postal_code, 12) || undefined }
    const done = new URL(lp(o.pages?.done ?? '/comanda'), site)
    const back = new URL(lp(o.pages?.checkout ?? '/checkout'), site)
    try {
      const res = await o.shop.checkout(
        t,
        {
          email: str(b.email, 160),
          phone: shipping.phone,
          payment_method: str(b.payment_method, 20),
          customer_type: company ? 'pj' : 'pf',
          shipping_address: shipping,
          ...(company ? { billing_same_as_shipping: false, billing_address: { ...shipping, company: str(b.company, 160), cui: str(b.cui, 20) } } : { billing_same_as_shipping: true }),
          customer_note: str(b.note, 500) || undefined,
          consent: { terms: b.terms === true, marketing: b.marketing === true },
          attribution: visitAttribution(b),
          success_url: done.href,
          cancel_url: back.href,
        },
        str(b.idempotency_key, 80) || crypto.randomUUID(),
        session(c),
      )
      c.delete(cartCookie(), { path: '/' })
      const pay = res.payment?.payment_url as string | undefined
      done.searchParams.set('number', String(res.number))
      if (res.tracking_token) done.searchParams.set('token', String(res.tracking_token))
      return out({ number: res.number, redirect: pay || `${done.pathname}${done.search}` })
    } catch (e) {
      return failFrom(e)
    }
  }

  async function handle({ request, path, cookies }: Ctx): Promise<Response> {
    const p = String(path ?? '').replace(/^\/+|\/+$/g, '')
    const m = request.method
    const url = new URL(request.url)
    let body: Record<string, unknown> = {}
    if (m !== 'GET') {
      // writes only from the site and only as JSON, which a foreign form cannot send without CORS
      const origin = request.headers.get('origin')
      if (origin && origin !== url.origin && origin !== site.origin) return fail(403, 'forbidden', 'Forbidden')
      if (m !== 'DELETE') {
        if (!(request.headers.get('content-type') ?? '').includes('application/json')) return fail(415, 'invalid_json', 'JSON')
        const parsed = await request.json().catch(() => undefined)
        if (!parsed || typeof parsed !== 'object') return fail(400, 'invalid_json', 'JSON')
        body = parsed as Record<string, unknown>
      }
    }
    const asCart = async (raw: ShopData) => {
      const [free, ch] = await Promise.all([freeFrom(), channel()])
      return out({ cart: cartView(raw?.lines ? raw : await o.shop.cart(token(cookies)!), free, ch?.currency) })
    }
    const s = session(cookies)

    try {
      if (p === 'cart' && m === 'GET') return out({ cart: await cart(cookies) })
      if (p === 'cart' && m === 'POST') {
        const items = (Array.isArray(body.items) ? body.items : [body]).slice(0, 10) as Array<{ product_id?: unknown; qty?: unknown }>
        const ok = items.filter((i) => UUID.test(String(i.product_id)))
        if (!ok.length) return fail(400, 'invalid_product', 'Produs necunoscut.')
        // a bundle is added line by line; the last call returns the whole cart
        const raw = await onCart(cookies, async (t) => {
          let last: ShopData = {}
          for (const i of ok) last = await o.shop.addLine(t, String(i.product_id), Math.min(99, Math.max(1, Math.round(num(i.qty) || 1))))
          return last
        })
        return asCart(raw)
      }
      const line = /^cart\/lines\/([0-9a-f-]{36})$/i.exec(p)?.[1]
      if (line && m === 'PATCH') {
        const qty = Math.round(num(body.qty))
        return asCart(await onCart(cookies, (t) => (qty > 0 ? o.shop.setLineQty(t, line, Math.min(99, qty)) : o.shop.removeLine(t, line))))
      }
      if (line && m === 'DELETE') return asCart(await onCart(cookies, (t) => o.shop.removeLine(t, line)))
      if (p === 'cart/discount' && m === 'POST') return asCart(await onCart(cookies, (t) => o.shop.applyDiscount(t, str(body.code, 40))))
      if (p === 'cart/discount' && m === 'DELETE') return asCart(await onCart(cookies, (t) => o.shop.clearDiscount(t)))
      if (p === 'cart/shipping' && m === 'GET') {
        const t = token(cookies)
        const county = str(url.searchParams.get('county'), 60)
        if (!t || !county) return out({ quote: null })
        const q = await o.shop.shippingQuote(t, { county, city: str(url.searchParams.get('city'), 80), postalCode: str(url.searchParams.get('postal_code'), 12) }).catch(() => null)
        const rate = (q?.items as ShopData[] | undefined)?.[0]
        return out({ quote: rate ? ({ price: num(rate.price), codFee: num(rate.cod_fee), free: !!rate.free_shipping } satisfies ShippingQuote) : null })
      }
      if (p === 'checkout' && m === 'POST') return checkout(cookies, body)

      if ((p === 'account/login' || p === 'account/register') && m === 'POST') {
        const email = str(body.email, 160)
        const password = str(body.password, 200)
        const res = p === 'account/login' ? await o.shop.login({ email, password }) : await o.shop.register({ email, password, name: str(body.name, 120), phone: str(body.phone, 30) || undefined })
        if (res?.session_token) {
          cookies.set(sessionCookie, String(res.session_token), keep(60 * 60 * 24 * 30))
          return out({ signedIn: true })
        }
        // a new account must confirm the email before the first sign in
        return out({ signedIn: false, verify: true })
      }
      if (p === 'account/logout' && m === 'POST') {
        cookies.delete(sessionCookie, { path: '/' })
        return out({ signedIn: false })
      }
      if (p === 'account/password' && m === 'POST') {
        await o.shop.passwordReset({ email: str(body.email, 160) })
        return out({ sent: true })
      }
      if (p === 'account' && m === 'GET') {
        const a = await account(cookies)
        return a ? out(a) : fail(401, 'unauthorized', 'Intră în cont.')
      }
      if (p === 'account/addresses' || p.startsWith('account/addresses/')) {
        if (!s) return fail(401, 'unauthorized', 'Intră în cont.')
        if (readonly.size && m !== 'GET') {
          const me = await o.shop.me(s).catch(() => null)
          if (me && readonly.has(String(me.email).toLowerCase())) return fail(403, 'demo_readonly', 'Contul demo rămâne cum e.')
        }
        if (m === 'GET' && p === 'account/addresses') return out(await o.shop.addresses(s))
        if (m === 'POST' && p === 'account/addresses') {
          const a = (body.address ?? body) as Record<string, unknown>
          return out(await o.shop.addAddress(s, { label: str(body.label, 60) || undefined, is_default: body.is_default === true, address: { name: str(a.name, 120), phone: str(a.phone, 30), county: str(a.county, 60), city: str(a.city, 80), street: str(a.street, 200), postal_code: str(a.postal_code, 12) || undefined } }), 201)
        }
        const id = /^account\/addresses\/([0-9a-f-]{36})$/i.exec(p)?.[1]
        if (id && m === 'DELETE') {
          await o.shop.deleteAddress(s, id)
          return out({ deleted: true })
        }
      }
      return fail(404, 'not_found', 'Not found')
    } catch (e) {
      if (e instanceof RivilApiError && e.status === 401 && p.startsWith('account')) cookies.delete(sessionCookie, { path: '/' })
      return failFrom(e)
    }
  }

  return { handle, cart, account, session, cartToken: token, channel }
}

export type ShopSite = ReturnType<typeof shopSite>
