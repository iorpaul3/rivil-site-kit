import { describe, expect, it } from 'vitest'

import service from '../src/astro-image.js'
import { consentScriptUrl } from '../src/consent.js'
import { createI18n } from '../src/i18n.js'
import { imageAt, imageWidths } from '../src/images.js'
import { matchRedirect, redirectMap, robotsTxt, sitemapXml } from '../src/seo.js'
import { visitorIp } from '../src/visitor.js'
import { rivilWebhookHandler, signRivilPayload, verifyRivilSignature } from '../src/webhook.js'

describe('webhook', () => {
  const body = '{"type":"content.entry.updated","data":{"object":{}}}'

  it('acceptă semnătura bună', () => {
    expect(verifyRivilSignature(body, signRivilPayload(body, 's3cret'), 's3cret')).toBe(true)
  })

  it('refuză secret greșit, corp schimbat, antet lipsă și secret gol', () => {
    const sig = signRivilPayload(body, 's3cret')
    expect(verifyRivilSignature(body, sig, 'altul')).toBe(false)
    expect(verifyRivilSignature(`${body} `, sig, 's3cret')).toBe(false)
    expect(verifyRivilSignature(body, null, 's3cret')).toBe(false)
    expect(verifyRivilSignature(body, sig, '')).toBe(false)
    expect(verifyRivilSignature(body, 't=1,v1=zz', 's3cret')).toBe(false)
  })

  it('refuză un eveniment prea vechi', () => {
    const old = Math.floor(Date.now() / 1000) - 3600
    expect(verifyRivilSignature(body, signRivilPayload(body, 's', old), 's')).toBe(false)
  })

  it('handlerul dă 401 la semnătură greșită și 204 după eveniment', async () => {
    const seen: string[] = []
    const h = rivilWebhookHandler('s', (e) => void seen.push(e.type))
    const bad = await h(new Request('https://site.test/api/hooks/rivil', { method: 'POST', body, headers: { 'x-rivil-signature': 't=1,v1=00' } }))
    expect(bad.status).toBe(401)
    const ok = await h(new Request('https://site.test/api/hooks/rivil', { method: 'POST', body, headers: { 'x-rivil-signature': signRivilPayload(body, 's') } }))
    expect(ok.status).toBe(204)
    expect(seen).toEqual(['content.entry.updated'])
  })
})

describe('visitorIp', () => {
  it('ia ultima valoare din X-Forwarded-For', () => {
    const r = new Request('https://site.test', { headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' } })
    expect(visitorIp(r)).toBe('203.0.113.9')
  })
  it('fără antet folosește adresa conexiunii, iar o eroare dă gol', () => {
    expect(visitorIp(new Request('https://site.test'), () => '10.0.0.1')).toBe('10.0.0.1')
    expect(
      visitorIp(new Request('https://site.test'), () => {
        throw new Error('x')
      }),
    ).toBe('')
  })
})

describe('createI18n', () => {
  const i = createI18n({ locales: ['ro', 'en'] as const, segments: { en: { produse: 'products', cos: 'cart' } } })

  it('limba vine din prefix', () => {
    expect(i.langOf('/en/products/x')).toBe('en')
    expect(i.langOf('/produse')).toBe('ro')
    expect(i.langOf('/english')).toBe('ro')
    expect(i.stripLang('/en')).toBe('/')
    expect(i.toDefault('/en/products/vaza')).toBe('/produse/vaza')
  })

  it('lp și t urmează limba din context', () => {
    expect(i.lp('/cos')).toBe('/cos')
    expect(i.t('Coș', 'Cart')).toBe('Coș')
    i.run('en', () => {
      expect(i.lp('/cos?x=1')).toBe('/en/cart?x=1')
      expect(i.lp('/')).toBe('/en')
      expect(i.lp('/api/cart')).toBe('/api/cart')
      expect(i.lp('https://alt.ro/cos')).toBe('https://alt.ro/cos')
      expect(i.lp('/en/cart')).toBe('/en/cart')
      expect(i.t('Coș', 'Cart')).toBe('Cart')
    })
  })

  it('localizeLinks pune prefixul doar pe linkurile interne de pagină', () => {
    const html = '<a href="/produse/x">a</a><a href="/api/x">b</a><a href="/logo.png">c</a><a href="https://x.ro/">d</a><a data-nolang href="/cos">e</a><form action="/cos"></form>'
    expect(i.localizeLinks(html, 'en')).toBe('<a href="/en/products/x">a</a><a href="/api/x">b</a><a href="/logo.png">c</a><a href="https://x.ro/">d</a><a data-nolang href="/cos">e</a><form action="/en/cart"></form>')
    expect(i.localizeLinks(html, 'ro')).toBe(html)
  })
})

describe('imagini', () => {
  const erp = 'https://erp.test/api/img/7/abc'
  it('alege miniatura sau varianta mare', () => {
    expect(imageAt(erp, 400)).toBe(`${erp}?size=thumb`)
    expect(imageAt(`${erp}?size=thumb`, 1400)).toBe(erp)
    expect(imageAt('https://alt.ro/a.jpg', 400)).toBe('https://alt.ro/a.jpg')
    expect(imageAt('https://images.unsplash.com/photo-1?w=1000&q=70', 600)).toBe('https://images.unsplash.com/photo-1?w=600&q=70')
  })
  it('srcset doar cu lățimile care există', () => {
    expect(imageWidths(erp, [320, 640])).toEqual([480])
    expect(imageWidths(erp, [640, 1280])).toEqual([480, 1600])
    expect(imageWidths('https://alt.ro/a.jpg', [640])).toEqual([])
  })
  it('serviciul Astro lasă atributele pe <img>', () => {
    expect(service.getURL({ src: erp, width: 300 })).toBe(`${erp}?size=thumb`)
    expect(service.getHTMLAttributes({ src: erp, widths: [1], alt: 'x', loading: 'lazy' })).toEqual({ alt: 'x', loading: 'lazy' })
    expect(service.getSrcSet({ src: erp, widths: [400, 1200] }).map((s) => s.descriptor)).toEqual(['480w', '1600w'])
  })
})

describe('seo', () => {
  it('sitemap cu perechi de limbă și caractere scăpate', () => {
    const xml = sitemapXml([{ loc: 'https://s.ro/a?x=1&y=2', lastmod: '2026-12-03T10:00:00Z', alternates: { ro: 'https://s.ro/a', en: 'https://s.ro/en/a' } }])
    expect(xml).toContain('<loc>https://s.ro/a?x=1&amp;y=2</loc><lastmod>2026-12-03</lastmod>')
    expect(xml).toContain('hreflang="en" href="https://s.ro/en/a"')
  })
  it('robots închide tot pe un site neindexat', () => {
    expect(robotsTxt({ site: 'https://s.ro/', index: false })).toBe('User-agent: *\nDisallow: /\n')
    expect(robotsTxt({ site: 'https://s.ro/', index: true })).toContain('Sitemap: https://s.ro/sitemap.xml')
  })
  it('redirecturile se aplică doar paginilor', () => {
    const m = redirectMap([{ from: '/vechi/', to: '/nou', status: 301 }])
    expect(matchRedirect(m, 'GET', '/vechi')?.to).toBe('/nou')
    expect(matchRedirect(m, 'GET', '/vechi/')?.to).toBe('/nou')
    expect(matchRedirect(m, 'POST', '/vechi')).toBeNull()
    expect(matchRedirect(m, 'GET', '/api/vechi')).toBeNull()
    expect(matchRedirect(m, 'GET', '/vechi.png')).toBeNull()
  })
})

describe('consent', () => {
  it('fără cheie nu se pune bannerul', () => {
    expect(consentScriptUrl('')).toBe('')
    expect(consentScriptUrl('sk_1')).toBe('https://consent.rivil.app/s/sk_1.js')
    expect(consentScriptUrl('sk_1', 'https://c.test/')).toBe('https://c.test/s/sk_1.js')
  })
})
