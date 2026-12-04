import { afterEach, describe, expect, it } from 'vitest'

import { analyticsScriptUrl, cleanVisitId, consentChoice, currentAttribution, currentVisitId, hasAnalyticsConsent, reportPageview, visitAttribution, withVisit } from '../src/analytics.js'

describe('analytics', () => {
  afterEach(() => {
    delete (globalThis as { rivil?: unknown }).rivil
  })

  it('builds the script URL only with a key', () => {
    expect(analyticsScriptUrl('ak_1')).toBe('https://analytics.rivil.app/s/ak_1.js')
    expect(analyticsScriptUrl('ak_1', 'http://127.0.0.1:3990/')).toBe('http://127.0.0.1:3990/s/ak_1.js')
    expect(analyticsScriptUrl('')).toBe('')
  })

  it('accepts only 16-hex visit ids', () => {
    expect(cleanVisitId('496649590E85C5F9')).toBe('496649590e85c5f9')
    expect(cleanVisitId('0000000000000000')).toBeNull()
    expect(cleanVisitId('abc')).toBeNull()
  })

  it('reads the visit from the page script', () => {
    expect(currentVisitId()).toBeNull()
    ;(globalThis as { rivil?: unknown }).rivil = { visitId: () => '496649590e85c5f9' }
    expect(currentVisitId()).toBe('496649590e85c5f9')
  })

  it('passes the visit on from a BFF body', () => {
    expect(visitAttribution({ visit_id: '496649590e85c5f9' })).toEqual({ visit_id: '496649590e85c5f9' })
    expect(visitAttribution({ attribution: { utm_source: 'google', visit_id: 'bad' } })).toEqual({ utm_source: 'google' })
    expect(visitAttribution({})).toBeUndefined()
  })
})

describe('withVisit and currentAttribution', () => {
  const g = globalThis as { rivil?: unknown }

  it('add the visit only when the script gives one', () => {
    expect(withVisit({ name: 'Ana' })).toEqual({ name: 'Ana' })
    expect(currentAttribution()).toBeUndefined()
    g.rivil = { visitId: () => 'abcdef0123456789' }
    try {
      expect(withVisit({ name: 'Ana' })).toEqual({ name: 'Ana', visit_id: 'abcdef0123456789' })
      expect(currentAttribution()).toEqual({ visit_id: 'abcdef0123456789' })
    } finally {
      delete g.rivil
    }
  })
})

describe('reportPageview', () => {
  const consent = (c: string[]) => 'rivil_consent=' + encodeURIComponent(JSON.stringify({ id: 'x', v: 1, r: 1, c, t: 1, a: 'custom' }))
  const page = (headers: Record<string, string> = {}, method = 'GET') => new Request('http://localhost:4321/servicii?utm_source=google', { method, headers: { accept: 'text/html', 'user-agent': 'UA', ...headers } })
  const run = async (request: Request, key: string | undefined = 'an_live_x') => {
    const calls: Array<[string, Record<string, string>]> = []
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push([url, init.headers as Record<string, string>])
      return new Response(null, { status: 202 })
    }) as unknown as typeof fetch
    const sent = await reportPageview(request, { key, siteUrl: 'https://exemplu.ro', ip: '1.2.3.4', status: 404, fetcher })
    return { sent, calls }
  }

  it('reads the banner cookie', () => {
    expect(hasAnalyticsConsent(consent(['necessary', 'analytics']))).toBe(true)
    expect(hasAnalyticsConsent(consent(['necessary', 'marketing']))).toBe(false)
    expect(hasAnalyticsConsent('rivil_consent=%7Bstricat')).toBe(false)
    expect(hasAnalyticsConsent(null)).toBe(false)
  })

  it('sends the public address, not the one behind the proxy', async () => {
    const { sent, calls } = await run(page({ referer: 'https://www.google.com/' }))
    expect(sent).toBe(true)
    expect(calls[0]![0]).toBe('https://analytics.rivil.app/v1/server')
    expect(calls[0]![1]).toMatchObject({ 'x-rivil-url': 'https://exemplu.ro/servicii?utm_source=google', 'x-rivil-client-ip': '1.2.3.4', 'x-rivil-status': '404', 'x-rivil-referrer': 'https://www.google.com/' })
  })

  it('passes on the headers every browser sends, so Rivil Analytics can tell bots apart', async () => {
    const { calls } = await run(page({ 'accept-language': 'ro-RO', 'sec-fetch-dest': 'document', 'sec-ch-ua': '"Chromium";v="131"' }))
    expect(calls[0]![1]).toMatchObject({ 'x-rivil-accept-language': 'ro-RO', 'x-rivil-sec-fetch-dest': 'document', 'x-rivil-sec-ch-ua': '"Chromium";v="131"' })
    expect(Object.keys((await run(page())).calls[0]![1])).not.toContain('x-rivil-sec-fetch-dest')
  })

  it('stays silent for those who accepted, for prefetch, non pages and without a key', async () => {
    expect((await run(page({ cookie: consent(['necessary', 'analytics']) }))).sent).toBe(false)
    expect((await run(page({ 'sec-purpose': 'prefetch' }))).sent).toBe(false)
    expect((await run(page({ accept: 'application/json' }))).sent).toBe(false)
    expect((await run(page({}, 'POST'))).sent).toBe(false)
    expect((await run(page(), '')).sent).toBe(false)
  })

  it('marks those who refused, sends nothing with GPC or DNT', async () => {
    const refused = await run(page({ cookie: consent(['necessary']) }))
    expect(refused.sent).toBe(true)
    expect(refused.calls[0]![1]).toMatchObject({ 'x-rivil-choice': 'refused' })
    expect(Object.keys((await run(page())).calls[0]![1])).not.toContain('x-rivil-choice')
    expect((await run(page({ 'sec-gpc': '1' }))).sent).toBe(false)
    expect((await run(page({ dnt: '1', cookie: consent(['necessary']) }))).sent).toBe(false)
    expect(consentChoice(consent(['necessary', 'analytics']))).toBe('accepted')
    expect(consentChoice(consent([]))).toBe('refused')
    expect(consentChoice('rivil_consent=%7Bstricat')).toBe(null)
    expect(consentChoice(null)).toBe(null)
  })
})
