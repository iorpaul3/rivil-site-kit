export type SitemapEntry = {
  /** Adresa completă a paginii. */
  loc: string
  lastmod?: string | Date | null
  /** Perechile în alte limbi: `{ ro: 'https://site.ro/despre', en: 'https://site.ro/en/about' }`. */
  alternates?: Record<string, string>
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const day = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10)

/** Sitemap XML; fiecare adresă își anunță perechile din alte limbi (`hreflang`). */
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

/** `robots.txt`: cu `index: false` (site de test sau preview) nu se indexează nimic. */
export function robotsTxt(o: { site: string; index: boolean; disallow?: string[] }): string {
  const site = o.site.replace(/\/+$/, '')
  if (!o.index) return 'User-agent: *\nDisallow: /\n'
  const extra = (o.disallow ?? ['/api/']).map((p) => `Disallow: ${p}`).join('\n')
  return `User-agent: *\nAllow: /\n${extra}\n\nSitemap: ${site}/sitemap.xml\n`
}

export type Redirect = { from: string; to: string; status: number }

/** Cheia unei adrese în lista de redirecturi: fără `/` la final. */
export const redirectKey = (pathname: string): string => pathname.replace(/\/+$/, '') || '/'

/** Redirecturile din ERP (Site, Redirecturi), după adresa veche. */
export const redirectMap = (items: Redirect[]): Map<string, Redirect> => new Map(items.map((r) => [redirectKey(r.from), r]))

/** Redirectul care se aplică unei cereri: doar pentru pagini (GET/HEAD), nu pentru `/api`, `/_astro` sau fișiere. */
export function matchRedirect(map: Map<string, Redirect>, method: string, pathname: string): Redirect | null {
  if (method !== 'GET' && method !== 'HEAD') return null
  if (pathname.startsWith('/api/') || pathname.startsWith('/_') || /\.[a-z0-9]+$/i.test(pathname)) return null
  return map.get(redirectKey(pathname)) ?? null
}
