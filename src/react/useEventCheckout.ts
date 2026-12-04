import { currentAttribution } from '../analytics.js'
import { useState } from 'react'

import type { EventDetail, TicketType } from '../modules.js'
import { errorMessage, isEmail, rivilFetch, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

/** Starea de vânzare a unui tip de bilet, cu „epuizat” când nu mai sunt locuri. */
export const ticketState = (t: TicketType) => (t.left === 0 && (t.state === 'paid' || t.state === 'open') ? 'soldout' : t.state)
export const ticketOnSale = (t: TicketType) => ['open', 'paid'].includes(ticketState(t))

/**
 * Înscrierea la un eveniment: bilete, cupon, cumpărător, întrebări. La biletele plătite, ERP-ul dă adresa de plată și omul pleacă acolo;
 * la cele gratuite comanda e gata și se merge la `successPath` cu `order_token`.
 */
export function useEventCheckout(o: { event: Pick<EventDetail, 'code' | 'currency' | 'types' | 'questions' | 'waitlistEnabled'>; lang: string; successPath: string; access?: string; invite?: string; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? rivilFetch
  const e = o.event
  const [qty, setQty] = useState<Record<string, number>>({})
  const [coupon, setCouponState] = useState('')
  const [quote, setQuote] = useState<{ subtotal: number; discount: number; total: number } | null>(null)
  const [couponError, setCouponError] = useState('')
  const [buyer, setBuyerState] = useState({ name: '', email: '', phone: '' })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [waitlisted, setWaitlisted] = useState(false)

  const lines = e.types.filter((t) => qty[t.id]).map((t) => ({ typeId: t.id, quantity: qty[t.id] }))
  const subtotal = e.types.reduce((n, t) => n + t.price * (qty[t.id] ?? 0), 0)
  const absolute = (path: string) => new URL(path, window.location.origin).toString()

  return {
    types: e.types,
    questions: e.questions,
    qty,
    change(t: TicketType, n: number) {
      const max = Math.min(t.maxPerOrder, t.left ?? t.maxPerOrder)
      setQty((q) => ({ ...q, [t.id]: Math.max(0, Math.min(max, n)) }))
      setQuote(null)
      setError('')
    },
    subtotal,
    total: quote?.total ?? subtotal,
    discount: quote?.discount ?? 0,
    coupon,
    setCoupon(v: string) {
      setCouponState(v.toUpperCase())
      setQuote(null)
      setCouponError('')
    },
    couponError,
    async applyCoupon() {
      setCouponError('')
      setBusy(true)
      try {
        setQuote(await f(`events/${encodeURIComponent(e.code)}/quote`, { json: { lines, coupon, lang: o.lang, accessCode: o.access, invite: o.invite } }))
      } catch (x) {
        setCouponError(errorMessage(x))
      } finally {
        setBusy(false)
      }
    },
    buyer,
    setBuyer: (patch: Partial<typeof buyer>) => setBuyerState((b) => ({ ...b, ...patch })),
    answers,
    setAnswer: (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v })),
    busy,
    error,
    async submit() {
      setError('')
      if (!lines.length) return setError(formText(o.lang, 'tickets'))
      if (!buyer.name.trim() || !isEmail(buyer.email)) return setError(formText(o.lang, 'nameEmail'))
      if (e.questions.some((q) => q.required && !answers[q.id])) return setError(formText(o.lang, 'answers'))
      setBusy(true)
      try {
        const out = await f<{ order_token: string; status: string; payment_url: string | null }>(`events/${encodeURIComponent(e.code)}/orders`, {
          json: { ...buyer, lines, answers, coupon: coupon || undefined, accessCode: o.access, invite: o.invite, lang: o.lang, success_url: absolute(o.successPath), cancel_url: window.location.href, attribution: currentAttribution() },
        })
        window.location.href = out.payment_url ?? `${absolute(o.successPath)}?order_token=${encodeURIComponent(out.order_token)}`
      } catch (x) {
        setError(errorMessage(x))
        setBusy(false)
      }
    },
    waitlistEnabled: e.waitlistEnabled,
    waitlisted,
    async joinWaitlist(typeId?: string) {
      setError('')
      if (!buyer.name.trim() || !isEmail(buyer.email)) return setError(formText(o.lang, 'nameEmail'))
      setBusy(true)
      try {
        await f(`events/${encodeURIComponent(e.code)}/waitlist`, { json: { ...buyer, typeId, lang: o.lang } })
        setWaitlisted(true)
      } catch (x) {
        setError(errorMessage(x))
      } finally {
        setBusy(false)
      }
    },
  }
}

export type EventCheckoutState = ReturnType<typeof useEventCheckout>
