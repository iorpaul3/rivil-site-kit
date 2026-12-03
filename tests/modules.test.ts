import { describe, expect, it } from 'vitest'

import { createSiteClient } from '../src/client.js'
import { createModulesApi } from '../src/modules.js'
import { siteProxy } from '../src/proxy.js'
import { bookingPlan, consentParts, createRivilFetch, groupByDay, SiteError, textToHtml } from '../src/web.js'

type Seen = { method: string; path: string; headers: Headers; body: string }

function erp(handler: (s: Seen) => Response = () => Response.json({ ok: true })) {
  const seen: Seen[] = []
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url))
    const s = { method: init?.method ?? 'GET', path: u.pathname.replace('/api/site/v1', '') + u.search, headers: new Headers(init?.headers), body: init?.body ? String(init.body instanceof ArrayBuffer ? new TextDecoder().decode(init.body) : init.body) : '' }
    seen.push(s)
    return handler(s)
  }) as typeof fetch
  const client = createSiteClient({ url: 'https://erp.test', key: 'rvl_t_x', fetch: fetchFn })
  return { client, seen }
}

describe('siteProxy', () => {
  const req = (path: string, init: RequestInit & { origin?: string } = {}) => {
    const headers = new Headers(init.headers)
    if (init.origin) headers.set('origin', init.origin)
    headers.set('x-forwarded-for', '10.0.0.1, 5.6.7.8')
    return { request: new Request(`https://site.test/api/rivil/${path}`, { ...init, headers }), path: path.split('?')[0] }
  }

  it('trece doar rutele din listă, cu metoda lor', async () => {
    const { client, seen } = erp()
    const proxy = siteProxy({ client })
    expect((await proxy(req('booking?services=a&from=2026-01-01'))).status).toBe(200)
    expect(seen[0]).toMatchObject({ method: 'GET', path: '/booking?services=a&from=2026-01-01' })
    expect(seen[0].headers.get('x-rivil-client-ip')).toBe('5.6.7.8')
    expect((await proxy(req('entries/page'))).status).toBe(404)
    expect((await proxy(req('booking', { method: 'PUT' }))).status).toBe(404)
    expect((await proxy(req('events/abc/orders/x'))).status).toBe(404)
    expect(seen).toHaveLength(1)
  })

  it('scrierile cer JSON și nu vin de pe alt site', async () => {
    const { client, seen } = erp()
    const proxy = siteProxy({ client })
    const ok = await proxy(req('booking/hold', { method: 'POST', body: '{"start":"x"}', headers: { 'content-type': 'application/json' }, origin: 'https://site.test' }))
    expect(ok.status).toBe(200)
    expect(JSON.parse(seen[0].body)).toEqual({ start: 'x' })
    expect((await proxy(req('booking/hold', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' }, origin: 'https://rau.test' }))).status).toBe(403)
    expect((await proxy(req('booking/hold', { method: 'POST', body: 'a=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } }))).status).toBe(415)
    expect(seen).toHaveLength(1)
  })

  it('fișierele de la aplicare trec doar cu originea site-ului', async () => {
    const { client, seen } = erp()
    const proxy = siteProxy({ client })
    const fd = new FormData()
    fd.set('name', 'Ana')
    const body = new Request('https://x', { method: 'POST', body: fd })
    const type = body.headers.get('content-type')!
    const buf = await body.arrayBuffer()
    const headers = { 'content-type': type, 'content-length': String(buf.byteLength) }
    expect((await proxy(req('careers', { method: 'POST', body: buf, headers }))).status).toBe(415)
    expect((await proxy(req('careers', { method: 'POST', body: buf, headers, origin: 'https://site.test' }))).status).toBe(200)
    expect(seen[0].headers.get('content-type')).toBe(type)
    expect(seen[0].body).toContain('Ana')
  })

  it('erorile ERP-ului trec neschimbate', async () => {
    const { client } = erp(() => Response.json({ error: { code: 'slot_taken', message: 'Ora a fost luată.' } }, { status: 409 }))
    const res = await siteProxy({ client })(req('booking', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }))
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('slot_taken')
  })
})

describe('createModulesApi', () => {
  it('cere căile ERP-ului cu limba, iar ce lipsește dă null', async () => {
    const { client, seen } = erp((s) => (s.path.startsWith('/careers?job=nu') ? Response.json({ error: { code: 'not_found' } }, { status: 404 }) : Response.json(s.path.startsWith('/events') ? { events: [], event: { code: 'E1' } } : { postings: [{ slug: 'a' }] })))
    const m = createModulesApi(client)
    expect(await m.careers.list('en')).toEqual([{ slug: 'a' }])
    expect(await m.careers.job('nu', 'ro')).toBeNull()
    expect((await m.events.get('E1', { lang: 'ro', access: 'VIP' }))?.code).toBe('E1')
    await m.booking.catalog('ro')
    await m.reviews.wall({ lang: 'en', page: 2 })
    expect(seen.map((s) => s.path)).toEqual(['/careers?lang=en', '/careers?job=nu&lang=ro', '/events/E1?lang=ro&access=VIP', '/booking?lang=ro', '/reviews/wall?lang=en&page=2'])
  })
})

describe('rivilFetch', () => {
  it('dă eroarea ERP-ului ca SiteError, și pe cea veche (text)', async () => {
    const f = createRivilFetch('/api/rivil', (async (url: string) =>
      String(url).includes('nou') ? Response.json({ error: { code: 'invalid', message: 'Lipsește emailul.', details: { email: 'x' } } }, { status: 422 }) : Response.json({ error: 'Pagina nu există.' }, { status: 404 })) as typeof fetch)
    await expect(f('nou')).rejects.toMatchObject({ message: 'Lipsește emailul.', code: 'invalid', status: 422, details: { email: 'x' } })
    await expect(f('vechi')).rejects.toBeInstanceOf(SiteError)
    await expect(f('vechi')).rejects.toMatchObject({ message: 'Pagina nu există.' })
  })
})

describe('funcții pure', () => {
  it('consimțământul își păstrează linkurile https, nu și altele', () => {
    expect(consentParts('Accept [termenii](https://x.ro/t) și [asta](javascript:x).')).toEqual([{ text: 'Accept ' }, { text: 'termenii', href: 'https://x.ro/t' }, { text: ' și asta.' }])
  })

  it('orele se grupează pe zile', () => {
    const m = groupByDay([{ start: '2026-12-04T10:00' }, { start: '2026-12-04T11:00' }, { start: '2026-12-05T09:00' }])
    expect([...m.keys()]).toEqual(['2026-12-04', '2026-12-05'])
    expect(m.get('2026-12-04')).toHaveLength(2)
  })

  it('textul simplu devine HTML sigur', () => {
    expect(textToHtml('Salut <b>tu</b>\n\n- unu\n- doi\nfinal')).toBe('<p>Salut &lt;b&gt;tu&lt;/b&gt;</p><ul><li>unu</li><li>doi</li></ul><p>final</p>')
  })

  it('pașii programării depind de ce s-a ales', () => {
    const catalog = {
      services: [
        { id: 's1', durationMinutes: 30, price: 100, specialistIds: null, locationIds: ['l1', 'l2'] },
        { id: 's2', durationMinutes: 15, price: null, specialistIds: ['e1'], locationIds: ['l1'] },
      ],
      locations: [{ id: 'l1' }, { id: 'l2' }],
      employees: [{ id: 'e1' }, { id: 'e2', locationIds: ['l2'] }],
      config: { showSpecialists: true },
    }
    expect(bookingPlan(catalog, ['s1'], '').steps).toEqual(['services', 'location', 'specialist', 'time', 'details'])
    const both = bookingPlan(catalog, ['s1', 's2'], 'l1')
    expect(both.steps).toEqual(['services', 'specialist', 'time', 'details'])
    expect(both.employees.map((e) => e.id)).toEqual(['e1'])
    expect([both.minutes, both.total]).toEqual([45, 100])
    expect(bookingPlan({ ...catalog, config: {}, flow: { steps: [{ type: 'location', enabled: false }] } }, ['s1'], '').steps).toEqual(['services', 'time', 'details'])
  })
})
