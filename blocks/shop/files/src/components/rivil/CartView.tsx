import { useState } from 'react'
import { useCart } from '@rivil-solutions/site-kit/react'
import type { Cart } from '@rivil-solutions/site-kit'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Message, T } from './ui'
import '@/styles/rivil-shop.css'

/** Coșul: linii cu cantitate, cod de reducere, cât mai e până la transport gratuit și totalul. */
export default function CartView({ initial, lang, shopPath, checkoutPath, productPath }: { initial: Cart; lang: string; shopPath: string; checkoutPath: string; productPath: string }) {
  const t = T(lang)
  const c = useCart({ lang, initial })
  const [code, setCode] = useState('')
  const cart = c.cart ?? initial
  const m = (n: number) => money(n, cart.currency, lang)

  if (!cart.lines.length) {
    return (
      <div className="rv-done">
        <h3>{t('Coșul e gol', 'Your cart is empty')}</h3>
        <p className="rv-muted">{t('Alege ceva din magazin și apare aici.', 'Pick something from the shop and it shows up here.')}</p>
        <a className="btn" href={shopPath}>{t('Mergi la magazin', 'Go to the shop')}</a>
      </div>
    )
  }

  const progress = cart.freeShippingFrom ? Math.min(100, Math.round((cart.total / cart.freeShippingFrom) * 100)) : 0
  return (
    <div className="cart">
      <ul className="lines">
        {cart.lines.map((l) => (
          <li className="line" key={l.id}>
            {l.imageUrl ? <img alt="" src={l.imageUrl} /> : <span />}
            <div>
              {l.slug ? <a href={`${productPath}/${l.slug}`}>{l.name}</a> : <b>{l.name}</b>}
              <div className="rv-muted">{m(l.unitPrice)}</div>
              {!l.available && <div className="field-error">{l.issue ?? t('Nu mai e disponibil.', 'No longer available.')}</div>}
              <span className="rv-qty">
                <button aria-label={t('Mai puțin', 'Fewer')} disabled={c.busy} onClick={() => void c.setQty(l.id, l.qty - 1)} type="button">-</button>
                <output aria-live="polite">{l.qty}</output>
                <button aria-label={t('Mai mult', 'More')} disabled={c.busy} onClick={() => void c.setQty(l.id, l.qty + 1)} type="button">+</button>
              </span>
              <button className="link-btn" disabled={c.busy} onClick={() => void c.remove(l.id)} type="button">{t('Scoate', 'Remove')}</button>
            </div>
            <b>{m(l.lineTotal)}</b>
          </li>
        ))}
      </ul>

      <aside className="rv-card">
        {cart.freeShippingFrom != null && (
          <div className="rv" style={{ gap: 8 }}>
            <span className="rv-muted">
              {cart.missingForFree > 0 ? t(`Mai adaugă ${m(cart.missingForFree)} pentru livrare gratuită.`, `Add ${m(cart.missingForFree)} more for free delivery.`) : t('Ai livrare gratuită.', 'Delivery is free.')}
            </span>
            <div aria-hidden="true" className="free-bar"><span style={{ width: `${progress}%` }} /></div>
          </div>
        )}

        {cart.discountCode ? (
          <p className="rv-actions" style={{ margin: 0 }}>
            <span>{t('Cod', 'Code')} <b>{cart.discountCode}</b></span>
            <button className="link-btn" onClick={() => void c.clearDiscount()} type="button">{t('Scoate codul', 'Remove code')}</button>
          </p>
        ) : (
          <form className="rv-actions rv" onSubmit={async (e) => { e.preventDefault(); if (!(await c.applyDiscount(code))) setCode('') }}>
            <input aria-label={t('Cod de reducere', 'Discount code')} maxLength={40} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Cod de reducere', 'Discount code')} style={{ flex: 1, width: 'auto' }} value={code} />
            <Button busy={c.busy} disabled={!code.trim()} type="submit">{t('Aplică', 'Apply')}</Button>
          </form>
        )}
        {c.error && <Message>{c.error}</Message>}

        <div className="totals">
          {cart.discountTotal > 0 && <div><span>{t('Reducere', 'Discount')}</span><span>-{m(cart.discountTotal)}</span></div>}
          <div className="grand"><span>{t('Total produse', 'Items total')}</span><span>{m(cart.total)}</span></div>
          <small className="rv-muted">{t('Livrarea se calculează la comandă, după adresă.', 'Delivery is calculated at checkout, from your address.')}</small>
        </div>
        <a className="btn" href={checkoutPath} style={{ textAlign: 'center' }}>{t('Continuă spre comandă', 'Continue to checkout')}</a>
      </aside>
    </div>
  )
}
