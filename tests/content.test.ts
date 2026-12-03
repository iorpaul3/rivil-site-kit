import { describe, expect, it } from 'vitest'

import { createSiteClient } from '../src/client.js'
import { createContentApi, matchPattern, resolvePath, type ContentType } from '../src/content.js'

function api(routes: Record<string, unknown>) {
  const seen: string[] = []
  const fetchFn = (async (url: string | URL | Request) => {
    const u = new URL(String(url))
    const key = u.pathname.replace('/api/site/v1', '') + u.search
    seen.push(key)
    if (!(key in routes)) return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x' } }), { status: 404 })
    return new Response(JSON.stringify(routes[key]), { status: 200 })
  }) as typeof fetch
  return { content: createContentApi(createSiteClient({ url: 'https://erp.test', key: 'rvl_1_k', fetch: fetchFn })), seen }
}

describe('createContentApi', () => {
  it('meniurile vin după cheie, în limba cerută', async () => {
    const { content } = api({ '/menus?locale=en': { items: [{ key: 'header', items: [{ label: 'Home', url: '/', new_tab: false }] }] } })
    expect(await content.menus('en')).toEqual({ header: [{ label: 'Home', url: '/', new_tab: false }] })
  })

  it('lista întoarce intrările și totalul, cu parametrii în adresă', async () => {
    const { content, seen } = api({ '/entries/post?locale=ro&per_page=10&page=2': { items: [{ slug: 'a' }], total: 31 } })
    expect(await content.list('post', 'ro', { per_page: 10, page: 2 })).toEqual({ items: [{ slug: 'a' }], total: 31 })
    expect(seen).toEqual(['/entries/post?locale=ro&per_page=10&page=2'])
  })

  it('o intrare care nu există dă null', async () => {
    const { content } = api({})
    expect(await content.one('page', 'nu-exista', 'ro')).toBeNull()
  })

  it('slugul și taxonomia sunt codate în adresă', async () => {
    const { content, seen } = api({ '/terms?taxonomy=etichete+noi': { items: [] }, '/entries/page/a%2Fb': { item: { slug: 'a/b' } } })
    await content.terms('etichete noi')
    expect((await content.one('page', 'a/b'))?.slug).toBe('a/b')
    expect(seen).toEqual(['/terms?taxonomy=etichete+noi', '/entries/page/a%2Fb'])
  })

  it('redirecturile devin o hartă după adresa veche', async () => {
    const { content } = api({ '/redirects': { items: [{ from: '/vechi/', to: '/nou', status: 301 }] } })
    expect((await content.redirects()).get('/vechi')?.to).toBe('/nou')
  })
})

describe('adrese după tiparul tipului', () => {
  it('scoate slug-ul doar când adresa se potrivește', () => {
    expect(matchPattern('/blog/{slug}', '/blog/salut')).toBe('salut')
    expect(matchPattern('/blog/{slug}', '/blog/salut/')).toBe('salut')
    expect(matchPattern('/blog/{slug}', '/blog/')).toBeNull()
    expect(matchPattern('/blog/{slug}', '/blog/a/b')).toBeNull()
    expect(matchPattern('/{slug}', '/despre')).toBe('despre')
    expect(matchPattern('/{slug}.html', '/despre.html')).toBe('despre')
    expect(matchPattern('/blog/{slug}', '/blog/c%C4%83su%C8%9B%C4%83')).toBe('căsuță')
  })

  it('tiparul mai precis câștigă în fața celui general', () => {
    const t = (key: string, url_pattern: string | null, singleton = false) => ({ key, url_pattern, singleton }) as ContentType
    const types = [t('page', '/{slug}'), t('post', '/blog/{slug}'), t('settings', null, true)]
    expect(resolvePath(types, '/blog/salut')).toMatchObject({ type: { key: 'post' }, slug: 'salut' })
    expect(resolvePath(types, '/despre')).toMatchObject({ type: { key: 'page' }, slug: 'despre' })
    expect(resolvePath(types, '/a/b/c')).toBeNull()
  })

  it('tipurile și harta site-ului vin din ERP', async () => {
    const { content } = api({ '/types': { items: [{ key: 'post', url_pattern: '/blog/{slug}' }] }, '/sitemap': { domain: 'x.ro', items: [{ path: '/blog/a', updated_at: '2026-01-01', locales: {} }] } })
    expect((await content.types())[0].key).toBe('post')
    expect((await content.sitemap()).items[0].path).toBe('/blog/a')
  })
})
