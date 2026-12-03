import { useCheckout, type CheckoutForm } from '@rivil-solutions/site-kit/react'
import type { Cart } from '@rivil-solutions/site-kit'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Field, Message, Pills, T } from './ui'
import '@/styles/rivil-shop.css'

type Props = {
  cart: Cart
  lang: string
  payments: Array<{ id: string; label: string }>
  counties: Array<{ name: string; code: string }>
  prefill?: Partial<CheckoutForm>
  termsPath: string
  marketingLabel?: string | null
}

/** Comanda: date de livrare, persoană fizică sau firmă, plata din canal, costul livrării pe județ, totalul. */
export default function Checkout({ cart, lang, payments, counties, prefill, termsPath, marketingLabel }: Props) {
  const t = T(lang)
  const c = useCheckout({ lang, payment: payments.map((p) => p.id), prefill })
  const { form, errors } = c
  const m = (n: number) => money(n, cart.currency, lang)
  const err = (k: keyof CheckoutForm) => errors[k] && <small className="field-error" role="alert">{errors[k]}</small>
  const input = (k: keyof CheckoutForm, label: string, o: { type?: string; auto?: string; required?: boolean; wide?: boolean } = {}) => (
    <Field htmlFor={`co-${k}`} label={label} required={o.required} wide={o.wide}>
      <input aria-invalid={!!errors[k] || undefined} autoComplete={o.auto} id={`co-${k}`} onChange={(e) => c.set({ [k]: e.target.value } as Partial<CheckoutForm>)} type={o.type ?? 'text'} value={String(form[k] ?? '')} />
      {err(k)}
    </Field>
  )

  return (
    <form className="cart" noValidate onSubmit={(e) => { e.preventDefault(); void c.submit() }}>
      <div className="rv">
        <section className="rv-card">
          <h3>{t('Date de contact', 'Contact details')}</h3>
          <div className="rv-grid">
            {input('name', t('Nume și prenume', 'Full name'), { auto: 'name', required: true })}
            {input('email', 'Email', { type: 'email', auto: 'email', required: true })}
            {input('phone', t('Telefon', 'Phone'), { type: 'tel', auto: 'tel', required: true })}
          </div>
        </section>

        <section className="rv-card">
          <h3>{t('Livrare', 'Delivery')}</h3>
          <div className="rv-grid">
            <Field htmlFor="co-county" label={t('Județ', 'County')} required>
              <input aria-invalid={!!errors.county || undefined} autoComplete="address-level1" id="co-county" list="co-counties" onChange={(e) => c.set({ county: e.target.value })} value={form.county} />
              <datalist id="co-counties">{counties.map((x) => <option key={x.code} value={x.name} />)}</datalist>
              {err('county')}
            </Field>
            {input('city', t('Localitate', 'City'), { auto: 'address-level2', required: true })}
            {input('street', t('Strada, numărul, bloc, apartament', 'Street, number, building, flat'), { auto: 'street-address', required: true, wide: true })}
            {input('postal_code', t('Cod poștal', 'Postal code'), { auto: 'postal-code' })}
          </div>
        </section>

        <section className="rv-card">
          <h3>{t('Factura', 'Invoice')}</h3>
          <Pills label={t('Factura pe', 'Invoice for')} onChange={(v) => c.set({ customer_type: v as 'pf' | 'pj' })} options={[{ value: 'pf', label: t('Persoană fizică', 'Private person') }, { value: 'pj', label: t('Firmă', 'Company') }]} value={form.customer_type} />
          {form.customer_type === 'pj' && (
            <div className="rv-grid">
              {input('company', t('Denumirea firmei', 'Company name'), { auto: 'organization', required: true })}
              {input('cui', t('CUI', 'VAT / tax ID'), { required: true })}
            </div>
          )}
        </section>

        <section className="rv-card">
          <h3>{t('Plata', 'Payment')}</h3>
          <div className="pay" role="radiogroup">
            {payments.map((p) => (
              <label key={p.id}>
                <input checked={form.payment_method === p.id} name="payment" onChange={() => c.set({ payment_method: p.id })} type="radio" />
                <span>{p.label}</span>
                {p.id === 'cod' && c.quote && c.quote.codFee > 0 && <small className="rv-muted">+{m(c.quote.codFee)}</small>}
              </label>
            ))}
          </div>
          {err('payment_method')}
          <Field htmlFor="co-note" label={t('Observații pentru curier (opțional)', 'Notes for the courier (optional)')}>
            <textarea id="co-note" maxLength={500} onChange={(e) => c.set({ note: e.target.value })} value={form.note} />
          </Field>
        </section>
      </div>

      <aside className="rv-card">
        <h3>{t('Comanda ta', 'Your order')}</h3>
        <ul className="lines">
          {cart.lines.map((l) => (
            <li className="rv-actions" key={l.id}>
              <span>{l.qty} x {l.name}</span>
              <b>{m(l.lineTotal)}</b>
            </li>
          ))}
        </ul>
        <div className="totals">
          {cart.discountTotal > 0 && <div><span>{t('Reducere', 'Discount')}</span><span>-{m(cart.discountTotal)}</span></div>}
          <div>
            <span>{t('Livrare', 'Delivery')}</span>
            <span>{c.shippingCost == null ? t('după județ', 'by county') : c.shippingCost === 0 ? t('Gratuită', 'Free') : m(c.shippingCost)}</span>
          </div>
          <div className="grand"><span>Total</span><span>{m(cart.total + (c.shippingCost ?? 0))}</span></div>
        </div>
        <label className="rv-check">
          <input checked={form.terms} onChange={(e) => c.set({ terms: e.target.checked })} type="checkbox" />
          <span>{t('Am citit și accept ', 'I have read and accept the ')}<a href={termsPath} rel="noopener" target="_blank">{t('termenii și condițiile', 'terms and conditions')}</a>.</span>
        </label>
        {err('terms')}
        {marketingLabel && (
          <label className="rv-check">
            <input checked={form.marketing} onChange={(e) => c.set({ marketing: e.target.checked })} type="checkbox" />
            <span>{marketingLabel}</span>
          </label>
        )}
        {errors.form && <Message>{errors.form}</Message>}
        <Button busy={c.busy} type="submit">{form.payment_method === 'card' ? t('Plătește', 'Pay') : t('Trimite comanda', 'Place order')}</Button>
      </aside>
    </form>
  )
}
