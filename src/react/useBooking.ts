import { useEffect, useMemo, useState } from 'react'

import { currentAttribution } from '../analytics.js'
import type { BookingCatalog, BookingField, Consent, Slot } from '../modules.js'
import { addDays, bookingPlan, errorMessage, firstMissing, groupByDay, isoDay, rivilFetch, type BookingStep, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

export type UseBookingOptions = {
  /** Catalogul încărcat pe server (`modules.booking.catalog(lang)`). */
  catalog: BookingCatalog
  lang: string
  /** Serviciul ales deja (de pe pagina lui). */
  initialService?: string
  /** Răspunsuri completate dinainte (clientul intrat în cont), pe cheile câmpurilor. */
  prefill?: Record<string, unknown>
  /** Câte zile înainte se caută ore libere (implicit 28, cel mult orizontul firmei). */
  daysAhead?: number
  fetcher?: RivilFetch
}

/**
 * Programarea online fără aspect: servicii, locație, specialist, zi și oră (ținută în ERP cât se completează datele), datele omului.
 * Componenta desenează pașii; aici sunt starea și cererile.
 */
export function useBooking(o: UseBookingOptions) {
  const f = o.fetcher ?? rivilFetch
  const c = o.catalog
  const [step, setStep] = useState<BookingStep>('services')
  const [picked, setPicked] = useState<string[]>(o.initialService ? [o.initialService] : [])
  const [locationId, setLocationId] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const [slot, setSlot] = useState<Slot | null>(null)
  const [hold, setHold] = useState<{ token: string; expiresAt?: string } | null>(null)
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => ({ ...o.prefill }))
  const [consents, setConsents] = useState<Record<string, boolean>>({})
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ start: string; message?: string } | null>(null)

  const plan = useMemo(() => bookingPlan(c, picked, locationId), [c, picked, locationId])
  const fields: BookingField[] = (c.form?.fields ?? []).filter((x) => x.enabled !== false)
  const consentList: Consent[] = (c.form?.consents ?? []).filter((x) => x.enabled !== false)
  const at = plan.steps.indexOf(step)
  const horizon = Math.min(c.config?.horizonDays ?? 30, o.daysAhead ?? 28)
  const pickedKey = picked.join(',')

  useEffect(() => {
    if (step !== 'time' || !picked.length) return
    let off = false
    const today = new Date()
    setSlots(null)
    setLoadingSlots(true)
    f<{ slots: Slot[] }>('booking', { query: { services: pickedKey, from: isoDay(today), to: isoDay(addDays(today, horizon)), location: locationId, employee: employeeId } })
      .then((r) => !off && setSlots(r.slots ?? []))
      .catch(() => !off && setSlots([]))
      .finally(() => !off && setLoadingSlots(false))
    return () => {
      off = true
    }
  }, [step, pickedKey, locationId, employeeId])

  const byDay = useMemo(() => groupByDay(slots ?? []), [slots])

  const go = (s: BookingStep) => {
    setError('')
    setStep(s)
  }
  const next = () => go(plan.steps[Math.min(at + 1, plan.steps.length - 1)])
  const back = () => go(plan.steps[Math.max(at - 1, 0)])

  return {
    catalog: c,
    step,
    steps: plan.steps,
    stepIndex: at,
    go,
    next,
    back,
    services: c.services,
    chosen: plan.chosen,
    picked,
    toggle: (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])),
    locations: plan.locations,
    locationId,
    chooseLocation: (id: string) => {
      setLocationId(id)
      setEmployeeId('')
    },
    employees: plan.employees,
    /** `''` = oricare specialist. */
    employeeId,
    chooseEmployee: setEmployeeId,
    slots,
    loadingSlots,
    byDay,
    day,
    chooseDay: (d: string | null) => {
      setDay(d)
      setSlot(null)
    },
    daySlots: day ? (byDay.get(day) ?? []) : [],
    slot,
    hold,
    holdMinutes: c.config?.holdMinutes ?? 10,
    /** Ține ora în ERP și trece la date. */
    async pickSlot(s: Slot) {
      setError('')
      setSlot(s)
      try {
        const out = await f<{ token: string; expiresAt?: string }>('booking/hold', {
          json: { services: picked, start: s.start, employeeId: employeeId || s.employees?.[0]?.id, locationId: locationId || undefined, token: hold?.token },
        })
        setHold({ token: out.token, expiresAt: out.expiresAt })
        go('details')
      } catch (e) {
        setSlot(null)
        setHold(null)
        setError(errorMessage(e))
      }
    },
    fields,
    consents: consentList,
    answers,
    setAnswer: (key: string, v: unknown) => setAnswers((a) => ({ ...a, [key]: v })),
    accepted: consents,
    setAccepted: (key: string, v: boolean) => setConsents((s) => ({ ...s, [key]: v })),
    /** Câmpul capcană: rămâne gol la oameni. */
    trap,
    setTrap,
    minutes: plan.minutes,
    total: plan.total,
    currency: c.currency || 'RON',
    busy,
    error,
    done,
    async submit() {
      setError('')
      if (!hold) return setError(formText(o.lang, 'pickTime'))
      if (firstMissing(fields, (x) => answers[x.key])) return setError(formText(o.lang, 'required'))
      if (firstMissing(consentList, (x) => consents[x.key])) return setError(formText(o.lang, 'consents'))
      setBusy(true)
      try {
        const out = await f<{ start: string; message?: string }>('booking', { json: { holdToken: hold.token, answers, consents, website: trap, lang: o.lang, attribution: currentAttribution() } })
        setDone({ start: out.start, message: out.message })
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(false)
      }
    },
    reset() {
      setDone(null)
      setPicked([])
      setSlot(null)
      setHold(null)
      setDay(null)
      setAnswers({ ...o.prefill })
      setConsents({})
      go('services')
    },
  }
}

export type BookingState = ReturnType<typeof useBooking>
