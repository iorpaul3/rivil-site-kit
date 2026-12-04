import { currentVisitId } from '../analytics.js'
import { useEffect, useRef, useState } from 'react'

import type { Cart, ShippingQuote } from '../shopSite.js'
import { createRivilFetch, errorMessage, isEmail, SiteError, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

/** Through the site route, which keeps cart and session in cookies. */
export const shopFetch: RivilFetch = createRivilFetch('/api/rivil-shop')

/** Fired on every cart change, e.g. for a header counter. */
export const CART_EVENT = 'rivil:cart'

const announce = (cart: Cart) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: cart }))
}

/** `initial` comes from the server; otherwise the cart is read on mount. */
export function useCart(o: { lang: string; initial?: Cart | null; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? shopFetch
  const [cart, setCart] = useState<Cart | null>(o.initial ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const q = { lang: o.lang }

  useEffect(() => {
    if (o.initial) return
    let off = false
    f<{ cart: Cart }>('cart', { query: q })
      .then((r) => !off && setCart(r.cart))
      .catch(() => {})
    return () => {
      off = true
    }
  }, [])

  useEffect(() => {
    const on = (e: Event) => setCart((e as CustomEvent<Cart>).detail)
    window.addEventListener(CART_EVENT, on)
    return () => window.removeEventListener(CART_EVENT, on)
  }, [])

  async function run(path: string, init: Parameters<RivilFetch>[1]): Promise<string | null> {
    setBusy(true)
    setError('')
    try {
      const r = await f<{ cart: Cart }>(path, { ...init, query: q })
      setCart(r.cart)
      announce(r.cart)
      return null
    } catch (e) {
      const msg = errorMessage(e)
      setError(msg)
      return msg
    } finally {
      setBusy(false)
    }
  }

  return {
    cart,
    busy,
    error,
    count: cart?.count ?? 0,
    /** Pass the variant id when the product has variants. Returns the error or `null`. */
    add: (productId: string, qty = 1) => run('cart', { json: { product_id: productId, qty } }),
    addMany: (items: Array<{ productId: string; qty?: number }>) => run('cart', { json: { items: items.map((i) => ({ product_id: i.productId, qty: i.qty ?? 1 })) } }),
    /** Cantitatea unei linii; 0 o scoate. */
    setQty: (lineId: string, qty: number) => run(`cart/lines/${lineId}`, { method: 'PATCH', json: { qty } }),
    remove: (lineId: string) => run(`cart/lines/${lineId}`, { method: 'DELETE' }),
    applyDiscount: (code: string) => run('cart/discount', { json: { code: code.trim() } }),
    clearDiscount: () => run('cart/discount', { method: 'DELETE' }),
  }
}

export type CartState = ReturnType<typeof useCart>

export type CheckoutForm = {
  name: string
  email: string
  phone: string
  county: string
  city: string
  street: string
  postal_code: string
  payment_method: string
  customer_type: 'pf' | 'pj'
  company: string
  cui: string
  note: string
  terms: boolean
  marketing: boolean
}

/** ERP field name (`shipping_address.city`) -> form field (`city`). */
export function checkoutField(erp: string): keyof CheckoutForm | 'form' {
  const last = erp.split('.').at(-1) ?? erp
  if (erp.startsWith('consent.')) return last === 'marketing' ? 'marketing' : 'terms'
  if (erp === 'billing_address.company') return 'company'
  if (erp === 'billing_address.cui') return 'cui'
  const known: Array<keyof CheckoutForm> = ['name', 'email', 'phone', 'county', 'city', 'street', 'postal_code', 'payment_method', 'customer_type', 'note']
  return (known as string[]).includes(last) ? (last as keyof CheckoutForm) : 'form'
}

/** The ERP validates everything and returns errors per field. */
export function useCheckout(o: { lang: string; payment: string[]; prefill?: Partial<CheckoutForm>; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? shopFetch
  const [form, setForm] = useState<CheckoutForm>({
    name: '', email: '', phone: '', county: '', city: '', street: '', postal_code: '',
    payment_method: o.payment[0] ?? '', customer_type: 'pf', company: '', cui: '', note: '', terms: false, marketing: false,
    ...o.prefill,
  })
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutForm | 'form', string>>>({})
  const [quote, setQuote] = useState<ShippingQuote | null>(null)
  const [busy, setBusy] = useState(false)
  // same key for retries of the same order, so the ERP does not duplicate it
  const idem = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()))

  useEffect(() => {
    if (!form.county) return setQuote(null)
    let off = false
    // the county can be typed by hand: ask after a pause, not on every letter
    const wait = setTimeout(() => {
      f<{ quote: ShippingQuote | null }>('cart/shipping', { query: { county: form.county, city: form.city, lang: o.lang } })
        .then((r) => !off && setQuote(r.quote))
        .catch(() => !off && setQuote(null))
    }, 350)
    return () => {
      off = true
      clearTimeout(wait)
    }
  }, [form.county])

  return {
    form,
    errors,
    quote,
    busy,
    set(patch: Partial<CheckoutForm>) {
      setForm((x) => ({ ...x, ...patch }))
      setErrors((e) => {
        const next = { ...e, form: undefined }
        for (const k of Object.keys(patch)) delete next[k as keyof CheckoutForm]
        return next
      })
    },
    shippingCost: quote ? (quote.free ? 0 : quote.price) + (form.payment_method === 'cod' ? quote.codFee : 0) : null,
    async submit(): Promise<boolean> {
      const local: typeof errors = {}
      if (!form.name.trim()) local.name = formText(o.lang, 'required')
      if (!isEmail(form.email)) local.email = formText(o.lang, 'nameEmail')
      if (!form.county || !form.city.trim() || !form.street.trim()) local.street = formText(o.lang, 'required')
      if (!form.terms) local.terms = formText(o.lang, 'required')
      if (Object.keys(local).length) {
        setErrors(local)
        return false
      }
      setBusy(true)
      setErrors({})
      try {
        const r = await f<{ redirect: string }>('checkout', { json: { ...form, idempotency_key: idem.current, visit_id: currentVisitId() ?? undefined }, query: { lang: o.lang } })
        window.location.assign(r.redirect)
        return true
      } catch (e) {
        const fields = (e instanceof SiteError ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined) ?? {}
        const mapped: typeof errors = {}
        for (const [k, msg] of Object.entries(fields)) mapped[checkoutField(k)] ??= msg
        if (!Object.keys(mapped).length) mapped.form = errorMessage(e)
        setErrors(mapped)
        return false
      } finally {
        setBusy(false)
      }
    },
  }
}

export type CheckoutState = ReturnType<typeof useCheckout>

export function useShopAccount(o: { lang: string; fetcher?: RivilFetch; onSignedIn?: () => void }) {
  const f = o.fetcher ?? shopFetch
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<'verify' | 'reset' | ''>('')
  const done = o.onSignedIn ?? (() => window.location.reload())

  async function go(path: string, json: Record<string, unknown>, after: (r: { signedIn?: boolean; verify?: boolean }) => void) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      after(await f(path, { json, query: { lang: o.lang } }))
    } catch (e) {
      setError(e instanceof SiteError && e.status === 401 && path === 'account/login' ? formText(o.lang, 'loginFailed') : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return {
    busy,
    error,
    /** `verify`: account awaits email confirmation; `reset`: password email sent. */
    notice,
    login: (email: string, password: string) => go('account/login', { email, password }, (r) => r.signedIn && done()),
    register(d: { name: string; email: string; phone?: string; password: string }) {
      if (d.password.length < 8) return setError(formText(o.lang, 'password'))
      return go('account/register', d, (r) => (r.signedIn ? done() : setNotice('verify')))
    },
    resetPassword: (email: string) => go('account/password', { email }, () => setNotice('reset')),
    logout: () => go('account/logout', {}, () => window.location.reload()),
  }
}

export type ShopAccountState = ReturnType<typeof useShopAccount>
