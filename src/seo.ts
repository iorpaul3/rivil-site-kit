export type SitemapEntry = {
  loc: string
  lastmod?: string | Date | null
  alternates?: Record<string, string>
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const day = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10)

export function sitemapXml(entries: SitemapEntry[]): string {
  const rows = entries.map((e) => {
    const mod = e.lastmod ? `<lastmod>${day(e.lastmod)}</lastmod>` : ''
    const alt = Object.entries(e.alternates ?? {})
      .map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${esc(l)}" href="${esc(href)}"/>`)
      .join('')
    return `<url><loc>${esc(e.loc)}</loc>${mod}${alt}</url>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${rows.join('')}</urlset>`
}

export function sitemapResponse(entries: SitemapEntry[], maxAgeSec = 600): Response {
  return new Response(sitemapXml(entries), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': `public, max-age=${maxAgeSec}` } })
}

/** With `index: false` (test or preview site) nothing is indexed. */
export function robotsTxt(o: { site: string; index: boolean; disallow?: string[] }): string {
  const site = o.site.replace(/\/+$/, '')
  if (!o.index) return 'User-agent: *\nDisallow: /\n'
  const extra = (o.disallow ?? ['/api/']).map((p) => `Disallow: ${p}`).join('\n')
  return `User-agent: *\nAllow: /\n${extra}\n\nSitemap: ${site}/sitemap.xml\n`
}

export type Redirect = { from: string; to: string; status: number }

export const redirectKey = (pathname: string): string => pathname.replace(/\/+$/, '') || '/'

export const redirectMap = (items: Redirect[]): Map<string, Redirect> => new Map(items.map((r) => [redirectKey(r.from), r]))

/** Only pages (GET/HEAD), not `/api`, `/_astro` or files. */
export function matchRedirect(map: Map<string, Redirect>, method: string, pathname: string): Redirect | null {
  if (method !== 'GET' && method !== 'HEAD') return null
  if (pathname.startsWith('/api/') || pathname.startsWith('/_') || /\.[a-z0-9]+$/i.test(pathname)) return null
  return map.get(redirectKey(pathname)) ?? null
}
