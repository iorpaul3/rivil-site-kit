import { useState } from 'react'
import { useCourse } from '@rivil-solutions/site-kit/react'
import type { CourseQuote } from '@rivil-solutions/site-kit'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Field, Message, T } from './ui'
import '@/styles/rivil-courses.css'

/**
 * Un curs gratuit intră în cont dintr-un click; unul plătit se cumpără cu cupon și date de factură, apoi plata la procesatorul firmei.
 * După plată, omul se întoarce pe pagina cursului cu `?comanda=`.
 */
export default function CourseAction({ lang, courseId, quote }: { lang: string; courseId: string; quote: CourseQuote | null }) {
  const t = T(lang)
  const c = useCourse({ lang, courseId, quote })
  const [code, setCode] = useState('')
  const [buyer, setBuyer] = useState({ name: '', is_company: false, vat_code: '', address: '', city: '' })
  const q = c.quote

  if (!q || q.total === 0) {
    return (
      <div className="rv">
        <Button busy={c.busy} onClick={() => void c.enroll()} type="button">{t('Adaugă la cursurile mele', 'Add to my courses')}</Button>
        {c.error && <Message>{c.error}</Message>}
      </div>
    )
  }
  const m = (n: number) => money(n, q.currency, lang)
  return (
    <form className="rv" onSubmit={(e) => { e.preventDefault(); void c.buy({ ...buyer, name: buyer.name.trim() }, window.location.href.split('?')[0]) }}>
      {q.discount > 0 && <p className="price"><s>{m(q.price)}</s> <b>{m(q.total)}</b></p>}
      <div className="rv-actions">
        <input aria-label={t('Cod de reducere', 'Discount code')} maxLength={40} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Cod de reducere', 'Discount code')} style={{ flex: 1, width: 'auto' }} value={code} />
        <button className="rv-option" disabled={c.busy || !code.trim()} onClick={() => void c.applyCoupon(code)} style={{ width: 'auto' }} type="button">{t('Aplică', 'Apply')}</button>
      </div>
      <Field htmlFor="cb-name" label={buyer.is_company ? t('Denumirea firmei', 'Company name') : t('Numele pe factură', 'Name on the invoice')} required>
        <input id="cb-name" maxLength={200} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} required value={buyer.name} />
      </Field>
      <label className="rv-check">
        <input checked={buyer.is_company} onChange={(e) => setBuyer({ ...buyer, is_company: e.target.checked })} type="checkbox" />
        <span>{t('Factură pe firmă', 'Invoice to a company')}</span>
      </label>
      {buyer.is_company && (
        <div className="rv-grid">
          <Field htmlFor="cb-vat" label="CUI" required><input id="cb-vat" maxLength={20} onChange={(e) => setBuyer({ ...buyer, vat_code: e.target.value })} required value={buyer.vat_code} /></Field>
          <Field htmlFor="cb-city" label={t('Localitate', 'City')}><input id="cb-city" maxLength={80} onChange={(e) => setBuyer({ ...buyer, city: e.target.value })} value={buyer.city} /></Field>
          <Field htmlFor="cb-address" label={t('Adresa', 'Address')} wide><input id="cb-address" maxLength={200} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} value={buyer.address} /></Field>
        </div>
      )}
      {c.error && <Message>{c.error}</Message>}
      <Button busy={c.busy} disabled={!q.purchasable} type="submit">{t(`Cumpără cu ${m(q.total)}`, `Buy for ${m(q.total)}`)}</Button>
    </form>
  )
}
