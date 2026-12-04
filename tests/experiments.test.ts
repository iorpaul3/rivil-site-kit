import { describe, expect, it } from 'vitest'

import { assignVariant, visitorFromCookie, type Experiment } from '../src/experiments.js'

const variant = (key: string, weight: number, texts: Record<string, string> = {}) => ({ key, weight, texts, entry: null })
const experiments: Experiment[] = [{ key: 'titlu', winner: null, variants: [variant('a', 1), variant('b', 1, { titlu: 'Nou' })] }]

describe('visitorFromCookie', () => {
  it('reads only a well formed rv_vid', () => {
    expect(visitorFromCookie(`x=1; rv_vid=${'ab'.repeat(16)}; y=2`)).toBe('ab'.repeat(16))
    expect(visitorFromCookie('rv_vid=abc')).toBeNull()
    expect(visitorFromCookie(null)).toBeNull()
  })
})

describe('assignVariant', () => {
  it('without consent shows the base and does not mark it', () => {
    const out = assignVariant(experiments, 'titlu', null)
    expect(out.variant?.key).toBe('a')
    expect(out.attrs).toEqual({})
    expect(out.text('titlu', 'Vechi')).toBe('Vechi')
  })

  it('keeps a visitor on one variant and splits visitors roughly by weight', () => {
    const first = assignVariant(experiments, 'titlu', 'a'.repeat(32)).variant?.key
    expect(assignVariant(experiments, 'titlu', 'a'.repeat(32)).variant?.key).toBe(first)
    let b = 0
    for (let i = 0; i < 2000; i++) if (assignVariant(experiments, 'titlu', i.toString(16).padStart(32, '0')).variant?.key === 'b') b++
    expect(b).toBeGreaterThan(850)
    expect(b).toBeLessThan(1150)
  })

  it('serves the chosen variant to everyone, unmeasured', () => {
    const done = [{ ...experiments[0]!, winner: 'b' }]
    const out = assignVariant(done, 'titlu', null)
    expect(out.text('titlu', 'Vechi')).toBe('Nou')
    expect(out.attrs).toEqual({})
  })

  it('leaves the page alone without the experiment', () => {
    expect(assignVariant(experiments, 'altul', 'a'.repeat(32))).toMatchObject({ variant: null, attrs: {} })
  })
})
