// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useBooking } from '../src/react/useBooking.js'
import { useEventCheckout } from '../src/react/useEventCheckout.js'
import type { BookingCatalog, EventDetail } from '../src/modules.js'
import type { RivilFetch } from '../src/web.js'

function fake(answers: Record<string, unknown>) {
  const calls: Array<{ path: string; init: Parameters<RivilFetch>[1] }> = []
  const f = (async (path: string, init?: Parameters<RivilFetch>[1]) => {
    calls.push({ path, init })
    const out = answers[path]
    if (out instanceof Error) throw out
    return out
  }) as RivilFetch
  return { f, calls }
}

const catalog: BookingCatalog = {
  services: [{ id: 's1', name: 'Consult', durationMinutes: 30, price: 150, specialistIds: null, locationIds: ['l1'] }],
  locations: [{ id: 'l1', name: 'Centru' }],
  employees: [],
  config: { holdMinutes: 10, horizonDays: 30 },
  form: { fields: [{ key: 'name', label: 'Nume', type: 'text', required: true, enabled: true }], consents: [{ key: 'gdpr', text: 'Accept', required: true, enabled: true }] },
  currency: 'RON',
}

describe('useBooking', () => {
  it('serviciu, oră ținută în ERP, date, confirmare', async () => {
    const { f, calls } = fake({ booking: { slots: [{ start: '2026-12-10T10:00', end: '2026-12-10T10:30', spots: 1 }] }, 'booking/hold': { token: 'H1' } })
    const { result } = renderHook(() => useBooking({ catalog, lang: 'ro', fetcher: f }))
    act(() => result.current.toggle('s1'))
    expect(result.current.steps).toEqual(['services', 'time', 'details'])
    act(() => result.current.next())
    await waitFor(() => expect(result.current.slots).toHaveLength(1))
    expect(calls[0].init?.query).toMatchObject({ services: 's1', location: '', employee: '' })
    act(() => result.current.chooseDay('2026-12-10'))
    expect(result.current.daySlots).toHaveLength(1)
    await act(() => result.current.pickSlot(result.current.daySlots[0]))
    expect(result.current.step).toBe('details')
    expect(calls[1].init?.json).toMatchObject({ services: ['s1'], start: '2026-12-10T10:00' })

    await act(() => result.current.submit())
    expect(result.current.error).toBe('Completează câmpurile obligatorii.')
    act(() => result.current.setAnswer('name', 'Ana'))
    await act(() => result.current.submit())
    expect(result.current.error).toBe('Acceptă consimțămintele obligatorii.')
    expect(calls).toHaveLength(2)
  })

  it('confirmarea trimite tokenul orei, răspunsurile și limba', async () => {
    const answers: Record<string, unknown> = { booking: { slots: [{ start: '2026-12-10T10:00', end: '2026-12-10T10:30', spots: 1 }] }, 'booking/hold': { token: 'H1' } }
    const { f, calls } = fake(answers)
    const { result } = renderHook(() => useBooking({ catalog, lang: 'en', fetcher: f, initialService: 's1', prefill: { name: 'Ana' } }))
    act(() => result.current.next())
    await waitFor(() => expect(result.current.slots).toHaveLength(1))
    await act(() => result.current.pickSlot(result.current.slots![0]))
    act(() => result.current.setAccepted('gdpr', true))
    answers.booking = { start: '2026-12-10T10:00', message: 'See you.' }
    await act(() => result.current.submit())
    expect(result.current.done).toEqual({ start: '2026-12-10T10:00', message: 'See you.' })
    expect(calls.at(-1)?.init?.json).toEqual({ holdToken: 'H1', answers: { name: 'Ana' }, consents: { gdpr: true }, website: '', lang: 'en' })
  })

  it('o oră luată între timp rămâne pe pasul cu ora și arată mesajul ERP-ului', async () => {
    const { f } = fake({ booking: { slots: [{ start: '2026-12-10T10:00', end: '', spots: 1 }] }, 'booking/hold': new Error('Ora tocmai a fost luată.') })
    const { result } = renderHook(() => useBooking({ catalog, lang: 'ro', fetcher: f, initialService: 's1' }))
    act(() => result.current.next())
    await waitFor(() => expect(result.current.slots).toHaveLength(1))
    await act(() => result.current.pickSlot(result.current.slots![0]))
    expect(result.current.step).toBe('time')
    expect(result.current.error).toBe('Ora tocmai a fost luată.')
    expect(result.current.hold).toBeNull()
  })
})

describe('useEventCheckout', () => {
  const event: Pick<EventDetail, 'code' | 'currency' | 'types' | 'questions' | 'waitlistEnabled'> = {
    code: 'EV1',
    currency: 'RON',
    waitlistEnabled: false,
    questions: [],
    types: [{ id: 't1', name: 'Standard', description: '', price: 50, state: 'paid', left: 3, minPerOrder: 1, maxPerOrder: 5 }],
  }

  it('nu trece de locurile rămase și pleacă la plată', async () => {
    const { f, calls } = fake({ 'events/EV1/orders': { order_token: 'T', status: 'reserved', payment_url: 'https://plata.test/x' } })
    const { result } = renderHook(() => useEventCheckout({ event, lang: 'ro', successPath: '/evenimente/comanda', fetcher: f }))
    act(() => result.current.change(event.types[0], 9))
    expect(result.current.qty.t1).toBe(3)
    expect(result.current.total).toBe(150)
    act(() => result.current.setBuyer({ name: 'Ana', email: 'ana@x.ro' }))
    const assigned: string[] = []
    Object.defineProperty(window, 'location', { value: { origin: 'https://site.test', get href() { return 'https://site.test/evenimente/EV1' }, set href(v: string) { assigned.push(v) } }, configurable: true })
    await act(() => result.current.submit())
    expect(calls[0].init?.json).toMatchObject({ lines: [{ typeId: 't1', quantity: 3 }], success_url: 'https://site.test/evenimente/comanda', lang: 'ro' })
    expect(assigned).toEqual(['https://plata.test/x'])
  })
})
