import type { RequestOptions, SiteClient } from './client.js'
import type { Experiment } from './experiments.js'
import { redirectMap, type Redirect } from './seo.js'

export type Img = { id: string; url: string; width: number | null; height: number | null; alt: string | null }
export type Term = { slug: string; name: string }
export type Entry = {
  id: string
  slug: string
  path: string | null
  title: string
  excerpt: string | null
  body?: string
  featured_image: Img | null
  terms: Record<string, Term[]>
  seo?: { title: string | null; description: string | null; noindex: boolean } | null
  fields: Record<string, unknown>
  published_at?: string
  locale: string
  /** The same entry in other languages: language -> slug. */
  locales?: Record<string, string>
}
export type MenuItem = { label: string; url: string; new_tab: boolean; children?: MenuItem[] }
export type ContentType = {
  key: string
  label: string
  label_plural: string
  singleton: boolean
  /** Public URL pattern, e.g. `/blog/{slug}`; `null` when the type has no pages. */
  url_pattern: string | null
  supports: string[]
  taxonomies: string[]
  fields: Array<Record<string, unknown>>
}
export type SitemapItem = { path: string; updated_at: string; locales: Record<string, string> }

export const entryPath = (pattern: string, slug: string) => pattern.replace('{slug}', slug)

/** Slug of a path matching the pattern, otherwise `null`. */
export function matchPattern(pattern: string, path: string): string | null {
  const i = pattern.indexOf('{slug}')
  if (i < 0) return null
  const before = pattern.slice(0, i)
  const after = pattern.slice(i + '{slug}'.length)
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path
  if (!p.startsWith(before) || !p.endsWith(after) || p.length <= before.length + after.length) return null
  const slug = p.slice(before.length, p.length - after.length)
  return slug.includes('/') ? null : decodeURIComponent(slug)
}

/** Longer (more specific) patterns win over `/{slug}`. */
export function resolvePath(types: ContentType[], path: string): { type: ContentType; slug: string } | null {
  const withPages = types.filter((t) => t.url_pattern && !t.singleton).sort((a, b) => b.url_pattern!.length - a.url_pattern!.length)
  for (const type of withPages) {
    const slug = matchPattern(type.url_pattern!, path)
    if (slug) return { type, slug }
  }
  return null
}

const enc = encodeURIComponent

export function createContentApi(client: SiteClient) {
  const q = (locale?: string, extra?: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams()
    if (locale) sp.set('locale', locale)
    for (const [k, v] of Object.entries(extra ?? {})) if (v !== undefined && v !== '') sp.set(k, String(v))
    const s = sp.toString()
    return s ? `?${s}` : ''
  }

  return {
    async types(): Promise<ContentType[]> {
      return (await client.get<{ items: ContentType[] }>('/types'))?.items ?? []
    },
    async sitemap(): Promise<{ domain: string | null; items: SitemapItem[] }> {
      const r = await client.get<{ domain: string | null; items: SitemapItem[] }>('/sitemap')
      return { domain: r?.domain ?? null, items: r?.items ?? [] }
    },
    async settings(locale?: string): Promise<Record<string, Record<string, unknown>>> {
      return (await client.get<{ items: Record<string, Record<string, unknown>> }>(`/settings${q(locale)}`))?.items ?? {}
    },
    /** Menus by key (`header`, `footer`...). */
    async menus(locale?: string): Promise<Record<string, MenuItem[]>> {
      const r = await client.get<{ items: Array<{ key: string; items: MenuItem[] }> }>(`/menus${q(locale)}`)
      return Object.fromEntries((r?.items ?? []).map((m) => [m.key, m.items]))
    },
    /** A/B experiments of the site (Rivil Analytics), for `assignVariant`. */
    async experiments(): Promise<Experiment[]> {
      return (await client.get<{ items: Experiment[] }>('/experiments'))?.items ?? []
    },
    async redirects(): Promise<Map<string, Redirect>> {
      return redirectMap((await client.get<{ items: Redirect[] }>('/redirects'))?.items ?? [])
    },
    async terms(taxonomy: string, locale?: string): Promise<Term[]> {
      return (await client.get<{ items: Term[] }>(`/terms${q(locale, { taxonomy })}`))?.items ?? []
    },
    /** `params`: `per_page`, `page`, field filters, `sort`. */
    async list(type: string, locale?: string, params: Record<string, string | number | undefined> = { per_page: 100 }): Promise<{ items: Entry[]; total: number }> {
      const r = await client.get<{ items: Entry[]; total?: number }>(`/entries/${enc(type)}${q(locale, params)}`)
      return { items: r?.items ?? [], total: r?.total ?? r?.items?.length ?? 0 }
    },
    /** `null` when missing or unpublished. */
    async one(type: string, slug: string, locale?: string): Promise<Entry | null> {
      return (await client.get<{ item: Entry }>(`/entries/${enc(type)}/${enc(slug)}${q(locale)}`))?.item ?? null
    },
    async search(text: string, locale?: string): Promise<Entry[]> {
      return (await client.call<{ items: Entry[] }>(`/search${q(locale, { q: text })}`))?.items ?? []
    },
    /** Returns the ERP response as it is, to pass it on. Always give `visitorIp`: the limits apply per visitor. */
    submitForm(form: string, body: Record<string, unknown>, o: Pick<RequestOptions, 'visitorIp'> = {}): Promise<Response> {
      return client.request(`/forms/${enc(form)}`, { method: 'POST', json: body, visitorIp: o.visitorIp })
    },
  }
}
