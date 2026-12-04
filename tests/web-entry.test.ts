import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import * as web from '../src/web.js'

describe('the browser entry (`/web`)', () => {
  it('exports what README tells you to use in your own forms', () => {
    for (const name of ['withVisit', 'currentAttribution', 'currentVisitId'] as const) expect(typeof web[name]).toBe('function')
  })

  it('pulls no server code, so a bundler can take it into the page', () => {
    // follow the local imports of web.ts; none may need a Node module
    const seen = new Set<string>()
    const walk = (file: string) => {
      if (seen.has(file)) return
      seen.add(file)
      const source = readFileSync(new URL(`../src/${file}.ts`, import.meta.url), 'utf8')
      for (const line of source.split('\n')) {
        // type-only imports are erased
        if (/^(import|export) type /.test(line)) continue
        const from = /^(?:import|export)\b.*\bfrom '([^']+)'/.exec(line)?.[1]
        if (!from) continue
        expect(from.startsWith('node:'), `${file} imports ${from}`).toBe(false)
        if (from.startsWith('./')) walk(from.slice(2).replace(/\.js$/, ''))
      }
    }
    walk('web')
    expect(seen.has('analytics')).toBe(true)
  })
})
