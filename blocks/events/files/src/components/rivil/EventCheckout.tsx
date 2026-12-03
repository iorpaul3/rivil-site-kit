import { ticketOnSale, ticketState, useEventCheckout } from '@rivil-solutions/site-kit/react'
import type { EventDetail } from '@rivil-solutions/site-kit'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Done, Field, Message, T } from './ui'

/** Biletele unui eveniment: alegere, cupon, datele cumpărătorului; plata o face procesatorul firmei, apoi omul ajunge la pagina comenzii. */
export default function EventCheckout({ event, lang, orderPath, access, invite }: { event: EventDetail; lang: string; orderPath: string; access?: string; invite?: string }) {
  const t = T(lang)
  const c = useEventCheckout({ event, lang, successPath: orderPath, access, invite })
  const price = (n: number) => (n > 0 ? money(n, event.currency, lang) : t('Gratuit', 'Free'))
  if (c.waitlisted) return <Done text={t('Te anunțăm pe email când se eliberează un loc.', 'We will email you when a seat frees up.')} title={t('Ești pe lista de așteptare', 'You are on the waiting list')} />

  return (
    <form className="rv rv-card" noValidate onSubmit={(e) => { e.preventDefault(); void c.submit() }}>
      <h3>{t('Bilete', 'Tickets')}</h3>
      <ul className="rv-tickets">
        {c.types.map((type) => {
          const state = ticketState(type)
          return (
            <li key={type.id}>
              <span>
                <b>{type.name}</b>
                {type.description && <small className="rv-muted"> {type.description}</small>}
                <br />
                <small className="rv-muted">
                  {state === 'soldout' ? t('Epuizat', 'Sold out') : state === 'soon' ? t('Vânzarea începe curând', 'On sale soon') : state === 'closed' ? t('Vânzare închisă', 'Sales closed') : type.left !== null && type.left <= 10 ? t(`Mai sunt ${type.left} locuri`, `${type.left} seats left`) : ''}
                </small>
              </span>
              <span>{price(type.price)}</span>
              {ticketOnSale(type) ? (
                <span className="rv-qty">
                  <button aria-label={t('Mai puțin', 'Fewer')} disabled={!c.qty[type.id]} onClick={() => c.change(type, (c.qty[type.id] ?? 0) - 1)} type="button">-</button>
                  <output aria-live="polite">{c.qty[type.id] ?? 0}</output>
                  <button aria-label={t('Mai mult', 'More')} onClick={() => c.change(type, (c.qty[type.id] ?? 0) + 1)} type="button">+</button>
                </span>
              ) : state === 'soldout' && c.waitlistEnabled && type.price === 0 ? (
                <button className="rv-option" onClick={() => void c.joinWaitlist(type.id)} style={{ width: 'auto' }} type="button">{t('Listă de așteptare', 'Waiting list')}</button>
              ) : (
                <span />
              )}
            </li>
          )
        })}
      </ul>

      {c.subtotal > 0 && (
        <div className="rv-actions">
          <input aria-label={t('Cod de reducere', 'Discount code')} maxLength={40} onChange={(e) => c.setCoupon(e.target.value)} placeholder={t('Cod de reducere', 'Discount code')} style={{ maxWidth: 260 }} value={c.coupon} />
          <Button busy={c.busy} disabled={!c.coupon} onClick={() => void c.applyCoupon()} type="button">{t('Aplică', 'Apply')}</Button>
        </div>
      )}
      {c.couponError && <Message>{c.couponError}</Message>}

      <div className="rv-grid">
        <Field htmlFor="ev-name" label={t('Numele tău', 'Your name')} required>
          <input autoComplete="name" id="ev-name" onChange={(e) => c.setBuyer({ name: e.target.value })} value={c.buyer.name} />
        </Field>
        <Field htmlFor="ev-email" label="Email" required>
          <input autoComplete="email" id="ev-email" onChange={(e) => c.setBuyer({ email: e.target.value })} type="email" value={c.buyer.email} />
        </Field>
        <Field htmlFor="ev-phone" label={t('Telefon', 'Phone')}>
          <input autoComplete="tel" id="ev-phone" onChange={(e) => c.setBuyer({ phone: e.target.value })} type="tel" value={c.buyer.phone} />
        </Field>
        {c.questions.map((q) => (
          <Field htmlFor={`ev-${q.id}`} key={q.id} label={q.label} required={q.required} wide={q.type === 'textarea'}>
            {q.type === 'select' ? (
              <select id={`ev-${q.id}`} onChange={(e) => c.setAnswer(q.id, e.target.value)} value={c.answers[q.id] ?? ''}>
                <option value="">-</option>
                {q.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : q.type === 'textarea' ? (
              <textarea id={`ev-${q.id}`} onChange={(e) => c.setAnswer(q.id, e.target.value)} value={c.answers[q.id] ?? ''} />
            ) : q.type === 'checkbox' ? (
              <input checked={!!c.answers[q.id]} id={`ev-${q.id}`} onChange={(e) => c.setAnswer(q.id, e.target.checked ? 'da' : '')} type="checkbox" />
            ) : (
              <input id={`ev-${q.id}`} onChange={(e) => c.setAnswer(q.id, e.target.value)} value={c.answers[q.id] ?? ''} />
            )}
          </Field>
        ))}
      </div>

      <div className="rv-actions rv-total">
        <span>
          {c.discount > 0 && <small className="rv-muted">{t('Reducere', 'Discount')}: -{price(c.discount)} · </small>}
          <b>Total: {price(c.total)}</b>
        </span>
        <Button busy={c.busy} type="submit">{c.total > 0 ? t('Plătește', 'Pay') : t('Înscrie-mă', 'Register')}</Button>
      </div>
      {c.error && <Message>{c.error}</Message>}
    </form>
  )
}
