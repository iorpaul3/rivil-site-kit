/**
 * What AI assistants read: Markdown versions of pages, `llms.txt` and schema.org data.
 * Same information as the HTML pages, in another format. Pure functions, no requests.
 */
import type { Entry } from './content.js'

const quality = (accept: string, type: string): number => {
  for (const part of accept.split(',')) {
    const [name, ...params] = part.split(';').map((s) => s.trim().toLowerCase())
    if (name !== type) continue
    const q = params.find((p) => p.startsWith('q='))
    return q ? Number(q.slice(2)) || 0 : 1
  }
  return 0
}

/** True only when Markdown is asked for by name, at least as much as HTML. Browsers never do. */
export function wantsMarkdown(accept: string | null | undefined): boolean {
  const md = quality(accept ?? '', 'text/markdown')
  return md > 0 && md >= quality(accept ?? '', 'text/html')
}

/** The page behind a `.md` address (`/index.md` is the home page), otherwise `null`. */
export function pageOfMarkdownPath(pathname: string): string | null {
  if (!pathname.endsWith('.md')) return null
  const page = pathname.slice(0, -3)
  return page === '/index' ? '/' : page || null
}

export const markdownPathOf = (page: string): string => (page === '/' ? '/index.md' : `${page.replace(/\/+$/, '')}.md`)

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all
  })

const absolute = (href: string, base?: string) => {
  try {
    return new URL(href, base).href
  } catch {
    return href
  }
}

/** For the sanitized HTML of the ERP editor (headings, lists, links, tables), not for arbitrary pages. */
export function htmlToMarkdown(html: string, base?: string): string {
  let out = ''
  let skip = 0
  const links: string[] = []
  const lists: Array<{ ordered: boolean; n: number }> = []
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+|<)/g)) {
    if (m[0].startsWith('<!--')) continue
    if (m[4] !== undefined) {
      if (!skip) out += decode(m[4]).replace(/\s+/g, ' ')
      continue
    }
    const close = m[1] === '/'
    const tag = m[2].toLowerCase()
    const attr = (name: string) => decode(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(m[3])?.[1] ?? '')
    if (tag === 'script' || tag === 'style') {
      skip = Math.max(0, skip + (close ? -1 : 1))
      continue
    }
    if (skip) continue
    if (/^h[1-6]$/.test(tag)) out += close ? '\n\n' : `\n\n${'#'.repeat(Number(tag[1]))} `
    else if (tag === 'p' || tag === 'div' || tag === 'blockquote' || tag === 'table' || tag === 'figure') out += '\n\n'
    else if (tag === 'br') out += '\n'
    else if (tag === 'dl') out += '\n'
    else if (tag === 'dt' && !close) out += '\n- '
    else if (tag === 'dd' && !close) out += ': '
    else if (tag === 'ul' || tag === 'ol') {
      if (close) lists.pop()
      else lists.push({ ordered: tag === 'ol', n: 0 })
      out += '\n'
    } else if (tag === 'li' && !close) {
      const list = lists[lists.length - 1]
      out += `\n${'  '.repeat(Math.max(0, lists.length - 1))}${list?.ordered ? `${++list.n}.` : '-'} `
    } else if (tag === 'tr' && !close) out += '\n|'
    else if ((tag === 'td' || tag === 'th') && close) out += ' |'
    else if (tag === 'strong' || tag === 'b') out += '**'
    else if (tag === 'em' || tag === 'i') out += '_'
    else if (tag === 'a') {
      if (!close) {
        const href = attr('href')
        links.push(href && !/^(javascript|data):/i.test(href) ? absolute(href, base) : '')
        if (links[links.length - 1]) out += '['
      } else {
        const href = links.pop()
        if (href) out += `](${href})`
      }
    } else if (tag === 'img' && attr('alt')) out += attr('alt')
    else if (tag === 'iframe' && !close && attr('src')) out += `\n\n<${absolute(attr('src'), base)}>\n\n`
  }
  return out
    .replace(/\|\s*\n\s*\n+\s*/g, '|\n')
    .replace(/\n(\s*(?:-|\d+\.)) \n+/g, '\n$1 ')
    .replace(/(\S) {2,}/g, '$1 ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Keys that describe layout, not content. */
const LAYOUT = new Set(['id', 'block'])

/** One value of a custom field. Option codes (`left`), ids and images are left out. */
function valueToMarkdown(v: unknown, base?: string, nested = false): string {
  if (v === null || v === undefined || typeof v === 'boolean') return ''
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') {
    if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v) || (nested && /^[a-z0-9_-]+$/.test(v))) return ''
    return /<[a-z][\s\S]*>/i.test(v) ? htmlToMarkdown(v, base) : v.trim()
  }
  if (Array.isArray(v)) return v.map((x) => valueToMarkdown(x, base, true)).filter(Boolean).join('\n\n')
  const o = v as Record<string, unknown>
  if (typeof o.url === 'string') {
    const label = typeof o.label === 'string' ? o.label : typeof o.title === 'string' ? o.title : ''
    return 'width' in o || !label ? '' : `[${label}](${absolute(o.url, base)})`
  }
  return Object.entries(o)
    .filter(([k]) => !LAYOUT.has(k))
    .map(([, x]) => valueToMarkdown(x, base, true))
    .filter(Boolean)
    .join('\n\n')
}

export type MarkdownOptions = {
  /** Absolute address of the HTML page. */
  url: string
  /**
   * Custom fields to include, `{ key, label }`. Nothing is included by default: a field the page does not
   * show must not become public just because an assistant asked for Markdown.
   */
  fields?: Array<{ key: string; label?: string }>
}

export function entryMarkdown(entry: Entry, o: MarkdownOptions): string {
  const head = ['---', `title: ${JSON.stringify(entry.title)}`, `url: ${o.url}`, `language: ${entry.locale}`, '---'].join('\n')
  const fields = (o.fields ?? [])
    .map(({ key, label }) => {
      const text = valueToMarkdown(entry.fields?.[key], o.url)
      return text ? (label ? `## ${label}\n\n${text}` : text) : ''
    })
    .filter(Boolean)
  return [head, `# ${entry.title}`, entry.excerpt?.trim(), entry.body ? htmlToMarkdown(entry.body, o.url) : '', ...fields].filter(Boolean).join('\n\n') + '\n'
}

export type Faq = { question: string; answer: string }

/** Entries of a questions type: the title is the question, the body is the answer. Pass entries with `body`. */
export const faqOf = (entries: Entry[]): Faq[] =>
  entries.map((e) => ({ question: e.title.trim(), answer: htmlToMarkdown(e.body ?? '') || e.excerpt?.trim() || '' })).filter((x) => x.question && x.answer)

export const faqMarkdown = (faq: Faq[], level = 2): string => faq.map((x) => `${'#'.repeat(level)} ${x.question}\n\n${x.answer}`).join('\n\n')

export type LlmsSection = { title: string; links?: Array<{ title: string; url: string; note?: string | null }>; text?: string }

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const linkText = (s: string) => oneLine(s).replace(/[[\]]/g, '')

/** https://llmstxt.org: title, one-line summary, then sections of links. Empty sections are dropped. */
export function llmsTxt(o: { name: string; summary?: string | null; sections: LlmsSection[] }): string {
  const sections = o.sections
    .map((s) => {
      const links = (s.links ?? []).map((l) => `- [${linkText(l.title)}](${l.url})${l.note?.trim() ? `: ${oneLine(l.note)}` : ''}`)
      const body = [s.text?.trim(), links.join('\n')].filter(Boolean).join('\n\n')
      return body ? `## ${s.title}\n\n${body}` : ''
    })
    .filter(Boolean)
  return [`# ${oneLine(o.name)}`, o.summary?.trim() ? `> ${oneLine(o.summary)}` : '', ...sections].filter(Boolean).join('\n\n') + '\n'
}

export type Contact = { phone?: string; email?: string; address?: string; hours: string[]; social: string[]; logo?: string }

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Reads the fields of the ERP "General settings" template (`telefon`, `email`, `adresa`, `program`, `retele`, `logo`). */
export function contactOf(settings: Record<string, Record<string, unknown>>): Contact {
  const all = Object.assign({}, ...Object.values(settings)) as Record<string, unknown>
  const rows = (v: unknown) => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [])
  const address = all.adresa as { address?: unknown } | string | undefined
  return {
    phone: text(all.telefon) || undefined,
    email: text(all.email) || undefined,
    address: text(typeof address === 'object' ? address?.address : address) || undefined,
    hours: rows(all.program).map((r) => [text(r.zile), text(r.ore)].filter(Boolean).join(': ')).filter(Boolean),
    social: rows(all.retele).map((r) => text(r.adresa)).filter((u) => /^https?:\/\//.test(u)),
    logo: text((all.logo as { url?: unknown } | undefined)?.url) || undefined,
  }
}

export function organizationLd(o: { name: string; url: string; contact: Contact }) {
  const c = o.contact
  return {
    '@type': c.address ? 'LocalBusiness' : 'Organization',
    '@id': `${o.url.replace(/\/+$/, '')}/#org`,
    name: o.name,
    url: o.url,
    ...(c.phone && { telephone: c.phone }),
    ...(c.email && { email: c.email }),
    ...(c.address && { address: c.address }),
    ...(c.logo && { logo: c.logo, image: c.logo }),
    ...(c.social.length > 0 && { sameAs: c.social }),
  }
}

export const faqLd = (faq: Faq[]) => ({
  '@type': 'FAQPage',
  mainEntity: faq.map((x) => ({ '@type': 'Question', name: x.question, acceptedAnswer: { '@type': 'Answer', text: x.answer } })),
})

export function articleLd(entry: Entry, o: { url: string; publisher?: string }) {
  return {
    '@type': 'Article',
    headline: entry.title,
    url: o.url,
    inLanguage: entry.locale,
    ...(entry.excerpt && { description: entry.excerpt }),
    ...(entry.published_at && { datePublished: entry.published_at }),
    ...(entry.featured_image && { image: entry.featured_image.url }),
    ...(o.publisher && { publisher: { '@id': o.publisher } }),
  }
}

/** Content of a `<script type="application/ld+json">`; `<` is escaped so ERP text cannot close the tag. */
export const jsonLd = (graph: object[]): string => JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')

/** A product as the ERP returns it: from the product page (`variants`) or from the catalogue list (`price`). */
export type AiProduct = Record<string, any>

type Offer = { amount: number; currency: string; available: boolean }

const offersOf = (p: AiProduct): Offer[] =>
  ((p.variants ?? [p]) as AiProduct[])
    .filter((v) => typeof v.price?.amount === 'number')
    .map((v) => ({ amount: v.price.amount, currency: v.price.currency, available: v.in_stock !== false }))

/** `99 RON`, `from 99 RON` when variants differ, empty for products priced on request. */
export function productPrice(p: AiProduct, from = 'from'): string {
  const offers = offersOf(p)
  if (!offers.length) return ''
  const low = Math.min(...offers.map((o) => o.amount))
  const several = offers.some((o) => o.amount !== low) || (!p.variants && p.has_variants)
  return `${several ? `${from} ` : ''}${low} ${offers[0].currency}`
}

const PRODUCT_TEXT = {
  ro: { price: 'Preț', from: 'de la', stock: 'Disponibilitate', yes: 'în stoc', no: 'stoc epuizat', options: 'Variante', facts: 'Detalii', onRequest: 'la cerere' },
  en: { price: 'Price', from: 'from', stock: 'Availability', yes: 'in stock', no: 'out of stock', options: 'Options', facts: 'Details', onRequest: 'on request' },
}

/** What the product page shows: price, availability, options, description and attributes. Not custom fields or stock quantities. */
export function productMarkdown(p: AiProduct, o: { url: string; lang?: string }): string {
  const t = o.lang === 'en' ? PRODUCT_TEXT.en : PRODUCT_TEXT.ro
  const offers = offersOf(p)
  const available = ((p.variants ?? [p]) as AiProduct[]).some((v) => v.in_stock !== false)
  const options = ((p.options ?? []) as AiProduct[]).filter((x) => x.values?.length).map((x) => `- ${x.name}: ${x.values.join(', ')}`)
  const facts = Object.entries((p.attributes ?? {}) as Record<string, string>).map(([k, v]) => `- ${k}: ${v}`)
  return (
    [
      ['---', `title: ${JSON.stringify(p.title)}`, `url: ${o.url}`, '---'].join('\n'),
      `# ${p.title}`,
      p.short_description?.trim(),
      `- ${t.price}: ${offers.length ? productPrice(p, t.from) : t.onRequest}\n- ${t.stock}: ${available ? t.yes : t.no}`,
      options.length ? `## ${t.options}\n\n${options.join('\n')}` : '',
      p.description ? htmlToMarkdown(p.description, o.url) : '',
      facts.length ? `## ${t.facts}\n\n${facts.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}

/** schema.org `Product`; products priced on request get no offer. Pass `rating` only if the page shows reviews. */
export function productLd(p: AiProduct, o: { url: string; rating?: { average: number; count: number } | null }) {
  const offers = offersOf(p)
  const amounts = offers.map((x) => x.amount)
  const low = Math.min(...amounts)
  const high = Math.max(...amounts)
  const availability = `https://schema.org/${offers.some((x) => x.available) ? 'InStock' : 'OutOfStock'}`
  const images = ((p.images ?? []) as AiProduct[]).map((i) => i.url).filter(Boolean)
  const description = p.short_description?.trim() || htmlToMarkdown(p.description ?? '').slice(0, 500)
  const sku = p.variants?.length === 1 ? p.variants[0].sku : undefined
  return {
    '@type': 'Product',
    name: p.title,
    url: o.url,
    ...(description && { description }),
    ...(images.length > 0 && { image: images }),
    ...(sku && { sku }),
    ...(offers.length > 0 && {
      offers:
        low === high
          ? { '@type': 'Offer', price: low, priceCurrency: offers[0].currency, availability, url: o.url }
          : { '@type': 'AggregateOffer', lowPrice: low, highPrice: high, offerCount: offers.length, priceCurrency: offers[0].currency, availability },
    }),
    ...(o.rating && o.rating.count > 0 && { aggregateRating: { '@type': 'AggregateRating', ratingValue: o.rating.average, reviewCount: o.rating.count } }),
  }
}

const attrs = `(?:"[^"]*"|'[^']*'|[^'">])*`
/** Parts of a rendered page that are controls or decoration, not content. Scripts go first: they can contain closing tags. */
const CHROME = ['script', 'style', 'template', 'noscript', 'svg', 'nav', 'form', 'dialog', 'select', 'button']

const plain = (html: string) => decode(html.replace(new RegExp(`<${attrs}>`, 'g'), ' ')).replace(/\s+/g, ' ').trim()

/**
 * Markdown of a whole rendered page (a custom design, without a content model behind it): the `<main>` part,
 * without navigation, forms and icons. It says exactly what the visitor sees.
 */
export function pageToMarkdown(html: string, o: { url: string }): string {
  const head = (re: RegExp) => decode(re.exec(html)?.[1] ?? '').trim()
  const title = head(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const description = head(/<meta\s+name="description"\s+content="([^"]*)"/i)
  const lang = head(/<html[^>]*\slang="([^"]*)"/i)

  let body = new RegExp(`<main\\b${attrs}>([\\s\\S]*)</main>`, 'i').exec(html)?.[1] ?? new RegExp(`<body\\b${attrs}>([\\s\\S]*)</body>`, 'i').exec(html)?.[1] ?? html
  body = body.replace(/<!--[\s\S]*?-->/g, '')
  for (const tag of CHROME) body = body.replace(new RegExp(`<${tag}\\b${attrs}>[\\s\\S]*?</${tag}>`, 'gi'), ' ')
  body = body.replace(new RegExp(`<(span|i|div)\\b${attrs}\\saria-hidden="true"${attrs}>[^<]*</\\1>`, 'gi'), ' ')
  // a link around a whole card is not valid Markdown: keep the card, then link its heading
  body = body.replace(new RegExp(`<a\\b(${attrs})>([\\s\\S]*?)</a>`, 'gi'), (all, a: string, inner: string) => {
    if (!/<(h[1-6]|p|div|li|figure|article)\b/i.test(inner)) return all
    const href = /\shref="([^"]*)"/i.exec(a)?.[1]
    if (!href) return inner
    const heading = plain(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(inner)?.[1] ?? '')
    if (heading) return `${inner}<p><a href="${href}">${heading}</a></p>`
    const label = plain(inner.replace(/<\/(span|strong|b|div|p)>/gi, '$& '))
    return label ? `<p><a href="${href}">${label.slice(0, 120)}</a></p>` : ' '
  })

  // photos are described for screen readers, not shown as text
  body = body.replace(new RegExp(`<img\\b${attrs}>`, 'gi'), ' ')

  const text = htmlToMarkdown(body, o.url)
    .replace(/\[\s*\]\([^)]*\)/g, '') // links around a removed logo or icon
    .replace(/\)\[/g, ') [')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const front = ['---', `title: ${JSON.stringify(title)}`, `url: ${o.url}`, ...(lang ? [`language: ${lang}`] : []), '---'].join('\n')
  return [front, /^# /m.test(text) ? '' : title && `# ${title}`, description, text].filter(Boolean).join('\n\n') + '\n'
}

/** Announces the `.md` version of a page in its `<head>`. */
export const withMarkdownLink = (html: string, href: string): string =>
  html.replace('</head>', () => `<link rel="alternate" type="text/markdown" href="${href.replace(/"/g, '&quot;')}"></head>`)
