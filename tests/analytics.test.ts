import { afterEach, describe, expect, it } from 'vitest'

import { analyticsScriptUrl, cleanVisitId, currentAttribution, currentVisitId, visitAttribution, withVisit } from '../src/analytics.js'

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
