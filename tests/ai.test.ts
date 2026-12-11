import { describe, expect, it } from 'vitest'

import { contactOf, entryMarkdown, faqOf, htmlToMarkdown, jsonLd, llmsTxt, markdownPathOf, organizationLd, pageOfMarkdownPath, wantsMarkdown, productLd, productMarkdown, productPrice, pageToMarkdown, withMarkdownLink } from '../src/ai.js'
import type { Entry } from '../src/content.js'

const entry = (over: Partial<Entry> = {}): Entry => ({ id: '1', slug: 'despre', path: '/despre', title: 'Despre noi', excerpt: 'Pe scurt.', featured_image: null, terms: {}, fields: {}, locale: 'ro', ...over })

describe('markdown negotiation', () => {
  it('only when asked by name', () => {
    expect(wantsMarkdown('text/markdown')).toBe(true)
    expect(wantsMarkdown('text/markdown, text/html;q=0.8')).toBe(true)
    expect(wantsMarkdown('text/html,*/*;q=0.8')).toBe(false)
    expect(wantsMarkdown('text/html, text/markdown;q=0.5')).toBe(false)
    expect(wantsMarkdown(null)).toBe(false)
  })
  it('maps .md addresses to pages', () => {
    expect(pageOfMarkdownPath('/index.md')).toBe('/')
    expect(pageOfMarkdownPath('/blog/salut.md')).toBe('/blog/salut')
    expect(pageOfMarkdownPath('/blog')).toBeNull()
    expect(markdownPathOf('/')).toBe('/index.md')
    expect(markdownPathOf('/blog/')).toBe('/blog.md')
  })
})

describe('htmlToMarkdown', () => {
  it('keeps headings, lists and absolute links', () => {
    const md = htmlToMarkdown('<h2>Titlu</h2><p>Un <strong>text</strong> cu <a href="/contact">link</a>.</p><ul><li><p>a</p></li><li>b</li></ul><ol><li>c</li></ol>', 'https://x.ro/p')
    expect(md).toContain('## Titlu')
    expect(md).toContain('Un **text** cu [link](https://x.ro/contact).')
    expect(md).toContain('- a')
    expect(md).toContain('- b')
    expect(md).toContain('1. c')
  })
  it('drops scripts and unsafe links, decodes entities', () => {
    expect(htmlToMarkdown('<p>A &amp; B</p><script>alert(1)</script><a href="javascript:x">c</a>')).toBe('A & B\n\nc')
  })
  it('keeps the text after a stray closing script tag', () => {
    expect(htmlToMarkdown('<p>a </script> b</p>')).toBe('a b')
  })
})

describe('entryMarkdown', () => {
  const fields = { secret: 'nota interna', pret: 50, blocuri: [{ id: 'a', block: 'text', titlu: 'Cine suntem', continut: '<p>Aici.</p>', pozitie: 'stanga' }] }

  it('includes no custom field unless listed', () => {
    const md = entryMarkdown(entry({ fields, body: '<p>Corp.</p>' }), { url: 'https://x.ro/despre' })
    expect(md).toContain('# Despre noi')
    expect(md).toContain('Corp.')
    expect(md).not.toContain('nota interna')
    expect(md).not.toContain('50')
  })
  it('renders listed fields without layout codes', () => {
    const md = entryMarkdown(entry({ fields }), { url: 'https://x.ro/despre', fields: [{ key: 'pret', label: 'Preț' }, { key: 'blocuri' }] })
    expect(md).toContain('## Preț\n\n50')
    expect(md).toContain('Cine suntem\n\nAici.')
    expect(md).not.toContain('stanga')
    expect(md).not.toContain('nota interna')
  })
})

describe('llms.txt and schema', () => {
  it('drops empty sections and keeps links on one line', () => {
    expect(llmsTxt({ name: 'Firma', summary: 'Un\nrezumat', sections: [{ title: 'Gol', links: [] }, { title: 'Pagini', links: [{ title: 'A [1]', url: 'https://x.ro/a', note: 'nota\n2' }] }] })).toBe('# Firma\n\n> Un rezumat\n\n## Pagini\n\n- [A 1](https://x.ro/a): nota 2\n')
  })
  it('reads contact data and builds a local business', () => {
    const contact = contactOf({ setari: { telefon: '0700', adresa: { address: 'Str. 1' }, program: [{ zile: 'L-V', ore: '9-17' }], retele: [{ adresa: 'https://fb.com/x' }, { adresa: 'javascript:1' }] } })
    expect(contact.hours).toEqual(['L-V: 9-17'])
    expect(contact.social).toEqual(['https://fb.com/x'])
    expect(organizationLd({ name: 'F', url: 'https://x.ro', contact })).toMatchObject({ '@type': 'LocalBusiness', telephone: '0700', address: 'Str. 1' })
  })
  it('skips questions without an answer and cannot close the script tag', () => {
    expect(faqOf([entry({ title: 'Q?', body: '<p>R.</p>' }), entry({ title: 'Gol?', excerpt: null, body: '' })])).toEqual([{ question: 'Q?', answer: 'R.' }])
    expect(jsonLd([{ name: '</script>' }])).not.toContain('</script>')
  })
})

describe('products', () => {
  const variant = (amount: number | null, in_stock: boolean, sku = 'A') => ({ sku, in_stock, available_qty: 7, price: { amount, currency: 'RON' }, options: {} })
  const base = { title: 'Cana', short_description: 'Din ceramica', images: [{ url: 'https://x/1.jpg' }], options: [{ name: 'Culoare', values: ['alb', 'negru'] }], attributes: { Material: 'ceramica' }, custom: { cost: 'SECRET' } }

  it('shows price from the cheapest variant, without quantities or custom fields', () => {
    const md = productMarkdown({ ...base, variants: [variant(40, false), variant(55, true)] }, { url: 'https://x/magazin/cana' })
    expect(md).toContain('Preț: de la 40 RON')
    expect(md).toContain('Disponibilitate: în stoc')
    expect(md).toContain('- Culoare: alb, negru')
    expect(md).not.toContain('SECRET')
    expect(md).not.toContain('7')
  })
  it('builds one offer, a range, or none', () => {
    expect(productLd({ ...base, variants: [variant(40, true)] }, { url: 'u' })).toMatchObject({ sku: 'A', offers: { '@type': 'Offer', price: 40, availability: 'https://schema.org/InStock' } })
    expect(productLd({ ...base, variants: [variant(40, false), variant(55, false)] }, { url: 'u' }).offers).toMatchObject({ '@type': 'AggregateOffer', lowPrice: 40, highPrice: 55, availability: 'https://schema.org/OutOfStock' })
    expect(productLd({ ...base, variants: [variant(null, true)] }, { url: 'u', rating: { average: 0, count: 0 } })).not.toHaveProperty('offers')
  })
  it('reads list items too', () => {
    expect(productPrice({ has_variants: true, price: { amount: 10, currency: 'EUR' } })).toBe('from 10 EUR')
  })
})

describe('pageToMarkdown', () => {
  const html = '<html lang="ro"><head><title>Despre</title><meta name="description" content="Pe scurt"></head><body><header>meniu</header><main id="m"><a href="/"><img src="l.png" alt="Logo"></a><nav><a href="/x">x</a></nav><h1>Despre noi</h1><script>var a="</main>"</script><a href="/camere"><div><h2>Camere</h2><p>Cinci camere</p></div></a><form><button>Trimite</button></form><svg><title>icon</title></svg></main><footer>subsol</footer></body></html>'
  it('keeps the content of main, without controls', () => {
    const md = pageToMarkdown(html, { url: 'https://x.ro/despre' })
    expect(md).toContain('# Despre noi')
    expect(md).toContain('Cinci camere')
    expect(md).toContain('[Camere](https://x.ro/camere)')
    expect(md).toContain('language: ro')
    for (const noise of ['meniu', 'subsol', 'Logo', '[](', '[ ](', 'Trimite', 'icon', 'var a']) expect(md).not.toContain(noise)
  })
  it('adds the alternate link once, in head', () => {
    expect(withMarkdownLink('<head></head>', '/a.md')).toBe('<head><link rel="alternate" type="text/markdown" href="/a.md"></head>')
  })
})
