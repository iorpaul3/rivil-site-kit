import { useReview } from '@rivil-solutions/site-kit/react'
import type { ReviewSurvey } from '@rivil-solutions/site-kit'

import { Button, Consents, Done, Field, Message, Pills, T, Trap } from './ui'

/** Recenzia deschisă: întrebările vin din chestionarul general al firmei (ERP, Recenzii). */
export default function ReviewForm({ survey, lang }: { survey: ReviewSurvey; lang: string }) {
  const t = T(lang)
  const r = useReview({ survey, lang })
  const tx = (k: string, ro: string, en: string) => (lang === 'ro' ? (r.texts[k] ?? ro) : en)
  if (r.done !== null) return <Done text={r.done} title={t('Mulțumim!', 'Thank you!')} />
  if (!r.questions.length) return null

  return (
    <form className="rv rv-card" noValidate onSubmit={(e) => { e.preventDefault(); void r.submit() }}>
      <h3>{tx('form.titleOpen', 'Cum a fost experiența ta?', 'How was your experience?')}</h3>
      {r.questions.map((q) => {
        const v = r.answers[q.id]
        const set = (x: unknown) => r.setAnswer(q.id, x)
        const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: from + i }))
        return (
          <Field help={q.help} key={q.id} label={q.label} required={q.required}>
            {q.type === 'nps' && <Pills label={q.label} onChange={set} options={range(0, 10)} value={v as number} />}
            {(q.type === 'stars' || q.type === 'scale' || q.type === 'emoji') && <Pills label={q.label} onChange={set} options={range(1, q.scaleMax || 5).map((o) => ({ ...o, label: q.type === 'stars' ? '★'.repeat(o.value) : o.label }))} value={v as number} />}
            {(q.low || q.high) && (
              <small className="rv-actions rv-muted">
                <span>{q.low}</span>
                <span>{q.high}</span>
              </small>
            )}
            {q.type === 'yesno' && <Pills label={q.label} onChange={set} options={[{ value: 'yes', label: t('Da', 'Yes') }, { value: 'no', label: t('Nu', 'No') }]} value={v as string} />}
            {(q.type === 'choice' || q.type === 'multi') && <Pills label={q.label} multi={q.type === 'multi'} onChange={set} options={(q.options ?? []).map((o) => ({ value: o, label: o }))} value={v as string | string[]} />}
            {q.type === 'aspects' &&
              (q.options ?? []).map((o) => (
                <div className="rv-actions" key={o}>
                  <span>{o}</span>
                  <Pills label={o} onChange={(n) => set({ ...((v as Record<string, number>) ?? {}), [o]: n })} options={range(1, 5)} value={(v as Record<string, number> | undefined)?.[o]} />
                </div>
              ))}
            {q.type === 'text' && <input maxLength={300} onChange={(e) => set(e.target.value)} value={String(v ?? '')} />}
            {q.type === 'longtext' && <textarea maxLength={2000} onChange={(e) => set(e.target.value)} value={String(v ?? '')} />}
          </Field>
        )
      })}
      <div className="rv-grid">
        {r.fields.name?.on && (
          <Field htmlFor="rf-name" label={t('Numele tău', 'Your name')} required={r.fields.name.required}>
            <input autoComplete="name" id="rf-name" onChange={(e) => r.setName(e.target.value)} value={r.name} />
          </Field>
        )}
        {r.fields.email?.on && (
          <Field htmlFor="rf-email" label="Email" required={r.fields.email.required}>
            <input autoComplete="email" id="rf-email" onChange={(e) => r.setEmail(e.target.value)} type="email" value={r.email} />
          </Field>
        )}
        {r.fields.service?.on && r.services.length > 0 && (
          <Field htmlFor="rf-service" label={t('Serviciu', 'Service')}>
            <select id="rf-service" onChange={(e) => r.setService(e.target.value)} value={r.service}>
              <option value="">-</option>
              {r.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Consents accepted={r.accepted} items={r.consents} onChange={r.setAccepted} />
      <Trap onChange={r.setTrap} value={r.trap} />
      {r.error && <Message>{r.error}</Message>}
      <div>
        <Button busy={r.busy} type="submit">{tx('form.submit', 'Trimite', 'Submit')}</Button>
      </div>
    </form>
  )
}
