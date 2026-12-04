import { currentVisitId } from '../analytics.js'
import { useState } from 'react'

import { addDays, errorMessage, isEmail, isoDay, rivilFetch, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

export type StayRoom = {
  typeId: string
  name: string
  freeUnits: number
  total: number | null
  average: number | null
  reason: string | null
  options: Array<{ method: string; label: string; dueNow: number; instructions?: string }>
  type: { shortDescription?: string; maxAdults?: number; areaM2?: number; beds?: string; photoUrls?: string[]; descriptionHtml?: string; [k: string]: unknown }
}
export type StayBooked = { number: string; typeName: string; checkIn: string; checkOut: string; total: number; transfer?: { amount: number; instructions: string } | null }

/** Metodele care cer plată online se aleg doar când există `checkoutUrl`; formularul simplu le lasă la ERP. */
const ONLINE = new Set(['card', 'deposit'])

/** Rezervarea de cazare fără aspect: nopți și oaspeți, camere libere cu preț, datele oaspetelui, confirmare sau plată. */
export function useStay(o: { lang: string; nightsAhead?: number; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? rivilFetch
  const start = addDays(new Date(), o.nightsAhead ?? 14)
  const [checkIn, setCheckIn] = useState(isoDay(start))
  const [checkOut, setCheckOut] = useState(isoDay(addDays(start, 2)))
  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(0)
  const [rooms, setRooms] = useState<StayRoom[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<StayRoom | null>(null)
  const [guest, setGuestState] = useState({ name: '', email: '', phone: '', notes: '' })
  const [method, setMethod] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [booked, setBooked] = useState<StayBooked | null>(null)
  const nights = Math.max(0, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86_400_000))

  return {
    checkIn,
    checkOut,
    setDates(inDate: string, outDate: string) {
      setCheckIn(inDate)
      setCheckOut(outDate)
      setRooms(null)
      setPicked(null)
    },
    nights,
    adults,
    setAdults,
    children,
    setChildren,
    rooms,
    searching,
    async search() {
      setError('')
      setPicked(null)
      if (!checkIn || !checkOut || nights < 1) return setError(formText(o.lang, 'dates'))
      setSearching(true)
      try {
        const out = await f<{ types: StayRoom[] }>('stay/search', { query: { checkIn, checkOut, adults, children, lang: o.lang } })
        setRooms(out.types ?? [])
      } catch (e) {
        setRooms(null)
        setError(errorMessage(e))
      } finally {
        setSearching(false)
      }
    },
    picked,
    pick(r: StayRoom | null) {
      setPicked(r)
      setMethod(r?.options.find((x) => !ONLINE.has(x.method))?.method ?? r?.options[0]?.method ?? '')
      setError('')
    },
    /** Metodele de plată pe care le poate alege oaspetele pentru camera aleasă. */
    methods: (picked?.options ?? []).filter((x) => !ONLINE.has(x.method)),
    method,
    setMethod,
    guest,
    setGuest: (patch: Partial<typeof guest>) => setGuestState((g) => ({ ...g, ...patch })),
    busy,
    error,
    booked,
    async reserve() {
      setError('')
      if (!picked) return
      if (!guest.name.trim()) return setError(formText(o.lang, 'required'))
      if (!isEmail(guest.email)) return setError(formText(o.lang, 'email'))
      if (!/^[0-9+().\s-]{6,30}$/.test(guest.phone.trim())) return setError(formText(o.lang, 'phone'))
      setBusy(true)
      try {
        const out = await f<StayBooked & { checkoutUrl?: string }>('stay/reserve', {
          json: { rooms: [{ typeId: picked.typeId, adults, children }], checkIn, checkOut, name: guest.name.trim(), email: guest.email.trim(), phone: guest.phone.trim(), notes: guest.notes.trim(), paymentMethod: method || 'on_site', lang: o.lang, attribution: { visit_id: currentVisitId() ?? undefined } },
        })
        if (out.checkoutUrl) window.location.href = out.checkoutUrl
        else setBooked(out)
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(false)
      }
    },
    reset() {
      setBooked(null)
      setPicked(null)
      setRooms(null)
    },
  }
}

export type StayState = ReturnType<typeof useStay>
