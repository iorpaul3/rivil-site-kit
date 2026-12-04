import { AsyncLocalStorage } from 'node:async_hooks'

export type I18nOptions<L extends string> = {
  /** The first locale is the default (no URL prefix): `['ro', 'en']` gives `/despre` and `/en/despre`. */
  locales: readonly [L, ...L[]]
  /** Translated first path segments per language: `{ en: { produse: 'products' } }`. Same page files, rewritten by middleware. */
  segments?: Partial<Record<L, Record<string, string>>>
}

const STATIC = /\.(?:css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|woff2?|xml|json|txt|pdf|map)$/i
const TAG = /<(?:a|form|area)(?=[\s>])[^>]*>/gi
const ATTR = /(\s(?:href|action)=)(["'])(\/(?!\/)[^"']*?)(["'])/g

const split = (url: string): [string, string] => {
  const i = url.search(/[?#]/)
  return i < 0 ? [url, ''] : [url.slice(0, i), url.slice(i)]
}

/** The request language comes from the URL prefix; middleware sets it with `run`, so `t()` and `lp()` need no parameter. */
export function createI18n<L extends string>(o: I18nOptions<L>) {
  const [def, ...others] = o.locales
  const store = new AsyncLocalStorage<{ lang: L }>()
  const fwd = Object.fromEntries(others.map((l) => [l, o.segments?.[l] ?? {}])) as Record<L, Record<string, string>>
  const back = Object.fromEntries(others.map((l) => [l, Object.fromEntries(Object.entries(fwd[l]).map(([a, b]) => [b, a]))])) as Record<L, Record<string, string>>
  const prefixRe = new RegExp(`^/(${others.join('|')})(?=/|$)`)

  const mapFirst = (path: string, m: Record<string, string>) => {
    const parts = path.split('/')
    if (parts[1] && m[parts[1]]) parts[1] = m[parts[1]]
    return parts.join('/')
  }

  const langOf = (pathname: string): L => (prefixRe.exec(pathname)?.[1] as L | undefined) ?? def
  const stripLang = (pathname: string): string => pathname.replace(prefixRe, '') || '/'
  /** Unprefixed path with default-language segments: the page file that serves it. */
  const toDefault = (pathname: string): string => {
    const l = langOf(pathname)
    const p = stripLang(pathname)
    return l === def ? p : mapFirst(p, back[l])
  }
  const pathIn = (url: string, l: L): string => {
    if (l === def || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/api/')) return url
    if (prefixRe.test(url)) return url
    const [p, rest] = split(url)
    return p === '/' ? `/${l}${rest}` : `/${l}${mapFirst(p, fwd[l])}${rest}`
  }

  const lang = (): L => store.getStore()?.lang ?? def
  const run = <T>(l: L, fn: () => T): T => store.run({ lang: l }, fn)
  /** Order of `locales`: `t('Coșul meu', 'My cart')`. */
  const t = (...texts: string[]): string => texts[o.locales.indexOf(lang())] ?? texts[0]
  /** External addresses and `/api` stay unchanged. */
  const lp = (url: string): string => pathIn(url, lang())

  const skip = new RegExp(`^/(?:(?:${others.join('|')})(?:[/?#]|$)|api/|_astro/|_image|fonts/|favicon|robots\\.txt|sitemap)`)
  /** Prefixes internal links and forms inside HTML, including ERP content; `data-nolang` opts out. */
  function localizeLinks(html: string, l: L = lang()): string {
    if (l === def) return html
    return html.replace(TAG, (tag) => {
      if (tag.includes('data-nolang')) return tag
      return tag.replace(ATTR, (m, attr: string, q: string, url: string, end: string) => {
        if (skip.test(url) || STATIC.test(split(url)[0])) return m
        return `${attr}${q}${pathIn(url, l)}${end}`
      })
    })
  }

  return { locales: o.locales, defaultLocale: def, store, run, lang, t, lp, langOf, stripLang, toDefault, pathIn, localizeLinks }
}
