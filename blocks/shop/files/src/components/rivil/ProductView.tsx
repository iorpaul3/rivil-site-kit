import { useMemo, useState } from 'react'
import { useCart } from '@rivil-solutions/site-kit/react'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Message, T } from './ui'
import '@/styles/rivil-shop.css'

type Price = { amount: number | null; compare_at: number | null; prior_price_30d: number | null; currency: string }
type Variant = { id: string; options: Record<string, string>; price: Price; available_qty: number; in_stock: boolean; allow_backorder: boolean; image_urls: string[] }
type Option = { name: string; values: string[]; value_details?: Array<{ value: string; color: string | null; image_url: string | null }> }
export type ProductData = { title: string; images: Array<{ url: string; alt: string | null; variant_id: string | null }>; options: Option[]; variants: Variant[]; price_mode: string }

const struck = (p: Price) => {
  const ref = p.prior_price_30d ?? p.compare_at
  return p.amount != null && ref != null && ref > p.amount ? ref : null
}

/** Fișa produsului: poze, alegerea variantei, prețul cu prețul tăiat, stocul și adăugarea în coș. */
export default function ProductView({ product, lang, cartPath }: { product: ProductData; lang: string; cartPath: string }) {
  const t = T(lang)
  const cart = useCart({ lang })
  const first = product.variants.find((v) => v.in_stock) ?? product.variants[0]
  const [picked, setPicked] = useState<Record<string, string>>(first?.options ?? {})
  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(false)
  const variant = product.variants.find((v) => product.options.every((o) => v.options[o.name] === picked[o.name])) ?? null
  const images = useMemo(() => {
    const own = variant ? product.images.filter((i) => i.variant_id === variant.id) : []
    return [...own, ...product.images.filter((i) => !own.includes(i))]
  }, [variant?.id])
  const [shown, setShown] = useState(0)
  const image = images[Math.min(shown, images.length - 1)]

  /** O valoare se poate alege dacă există o variantă în stoc cu ea și cu celelalte alegeri de acum. */
  const possible = (name: string, value: string) => product.variants.some((v) => v.in_stock && v.options[name] === value && product.options.every((o) => o.name === name || v.options[o.name] === picked[o.name]))
  const choose = (name: string, value: string) => {
    const next = { ...picked, [name]: value }
    // dacă perechea nu există, ia prima variantă în stoc cu valoarea aleasă
    if (!product.variants.some((v) => product.options.every((o) => v.options[o.name] === next[o.name]))) {
      const v = product.variants.find((x) => x.in_stock && x.options[name] === value) ?? product.variants.find((x) => x.options[name] === value)
      if (v) return (setPicked(v.options), setShown(0), setAdded(false))
    }
    setPicked(next)
    setShown(0)
    setAdded(false)
  }

  const price = variant?.price ?? first?.price
  const ref = price ? struck(price) : null
  const onRequest = product.price_mode !== 'show' || price?.amount == null
  const max = variant ? (variant.allow_backorder ? 99 : Math.max(0, Math.min(99, variant.available_qty))) : 0

  return (
    <div className="product">
      <div className="gallery">
        {image ? <img alt={image.alt ?? product.title} src={image.url} /> : <div aria-hidden="true" style={{ aspectRatio: '4 / 5', background: 'var(--line)', borderRadius: 'var(--radius)' }} />}
        {images.length > 1 && (
          <div className="thumbs">
            {images.map((im, i) => (
              <button aria-label={t(`Poza ${i + 1}`, `Photo ${i + 1}`)} aria-pressed={i === shown} key={im.url + i} onClick={() => setShown(i)} type="button">
                <img alt="" loading="lazy" src={im.url} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="buy rv">
        <h1>{product.title}</h1>
        {onRequest ? (
          <p className="price"><b>{t('Preț la cerere', 'Price on request')}</b></p>
        ) : (
          <>
            <p className="price">
              <b>{money(price!.amount!, price!.currency, lang)}</b>
              {ref && <s>{money(ref, price!.currency, lang)}</s>}
              {ref && <span className="off">-{Math.round((1 - price!.amount! / ref) * 100)}%</span>}
            </p>
            {ref && price!.prior_price_30d != null && <p className="ref-note">{t('Prețul tăiat e cel mai mic din ultimele 30 de zile.', 'The struck price is the lowest of the last 30 days.')}</p>}
          </>
        )}

        {product.options.map((o) => (
          <div className="opt" key={o.name}>
            <span>{o.name}: <span className="rv-muted">{picked[o.name]}</span></span>
            <div aria-label={o.name} className="rv-pills" role="group">
              {o.values.map((value) => {
                const color = o.value_details?.find((d) => d.value === value)?.color
                const can = possible(o.name, value)
                return (
                  <button aria-disabled={!can || undefined} aria-pressed={picked[o.name] === value} key={value} onClick={() => choose(o.name, value)} type="button">
                    {color && <span className="swatch" style={{ background: color }} />}
                    {value}
                  </button>
                )
              })}
            </div>
          </div>
        ))}

        {!onRequest && variant && (
          <>
            <p className={`stock${variant.in_stock && variant.available_qty > 0 && variant.available_qty <= 5 ? ' low' : ''}`}>
              {!variant.in_stock
                ? t('Stoc epuizat', 'Out of stock')
                : variant.available_qty <= 0
                  ? t('La comandă', 'Made to order')
                  : variant.available_qty <= 5
                    ? t(`Doar ${variant.available_qty} în stoc`, `Only ${variant.available_qty} left`)
                    : t('În stoc', 'In stock')}
            </p>
            {variant.in_stock && (
              <div className="buy-row">
                <span className="rv-qty">
                  <button aria-label={t('Mai puțin', 'Fewer')} disabled={qty <= 1} onClick={() => setQty((n) => n - 1)} type="button">-</button>
                  <output aria-live="polite">{qty}</output>
                  <button aria-label={t('Mai mult', 'More')} disabled={qty >= max} onClick={() => setQty((n) => n + 1)} type="button">+</button>
                </span>
                <Button busy={cart.busy} onClick={async () => setAdded(!(await cart.add(variant.id, qty)))} type="button">
                  {t('Adaugă în coș', 'Add to cart')}
                </Button>
              </div>
            )}
          </>
        )}
        {!variant && !onRequest && <p className="stock">{t('Combinația aleasă nu există.', 'This combination is not available.')}</p>}
        {cart.error && <Message>{cart.error}</Message>}
        {added && (
          <Message kind="ok">
            {t('Am pus produsul în coș.', 'Added to your cart.')} <a href={cartPath}>{t('Vezi coșul', 'View cart')}</a>
          </Message>
        )}
      </div>
    </div>
  )
}
