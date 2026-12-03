import { useApplication } from '@rivil-solutions/site-kit/react'
import type { ApplyInfo } from '@rivil-solutions/site-kit'

import { Button, Consents, Done, Field, Message, Pills, T, Trap } from './ui'

/** Aplicarea la un job (sau spontană, fără `job`): câmpurile, întrebările și CV-ul le cere firma din ERP (Cariere). */
export default function ApplyForm({ info, job, lang }: { info: ApplyInfo; job?: string; lang: string }) {
  const t = T(lang)
  const a = useApplication({ info, job, lang })
  if (a.done !== null) return <Done text={a.done} title={t('Aplicare trimisă', 'Application sent')} />

  return (
    <form className="rv rv-card" noValidate onSubmit={(e) => { e.preventDefault(); void a.submit() }}>
      <h3>{a.texts['post.apply'] ?? t('Aplică pentru acest post', 'Apply for this position')}</h3>
      <div className="rv-grid">
        <Field htmlFor="ap-name" label={t('Nume complet', 'Full name')} required>
          <input autoComplete="name" id="ap-name" onChange={(e) => a.setName(e.target.value)} value={a.name} />
        </Field>
        <Field htmlFor="ap-email" label="Email" required>
          <input autoComplete="email" id="ap-email" onChange={(e) => a.setEmail(e.target.value)} type="email" value={a.email} />
        </Field>
        {a.textFields.map((f) => (
          <Field htmlFor={`ap-${f.key}`} key={f.key} label={f.label} required={f.required}>
            <input id={`ap-${f.key}`} onChange={(e) => a.setExtra(f.key, e.target.value)} type={f.key === 'start' ? 'date' : 'text'} value={a.extra[f.key] ?? ''} />
          </Field>
        ))}
        {a.longFields.map((f) => (
          <Field htmlFor={`ap-${f.key}`} key={f.key} label={f.label} required={f.required} wide>
            <textarea id={`ap-${f.key}`} onChange={(e) => a.setExtra(f.key, e.target.value)} value={a.extra[f.key] ?? ''} />
          </Field>
        ))}
        {a.cv.on && (
          <Field help={t(`Maximum ${a.cv.maxMb ?? 10} MB.`, `Up to ${a.cv.maxMb ?? 10} MB.`)} htmlFor="ap-cv" label="CV" required={a.cv.required} wide>
            <input accept={a.cvAccept} id="ap-cv" onChange={(e) => a.setFile('cv', e.target.files?.[0])} type="file" />
          </Field>
        )}
      </div>

      {a.questions.map((q) => {
        const v = a.answers[q.id]
        const set = (x: unknown) => a.setAnswer(q.id, x)
        return (
          <Field help={q.help} key={q.id} label={q.label} required={q.required}>
            {['text', 'url', 'number', 'date'].includes(q.type) && <input onChange={(e) => set(e.target.value)} type={q.type} value={String(v ?? '')} />}
            {q.type === 'longtext' && <textarea onChange={(e) => set(e.target.value)} value={String(v ?? '')} />}
            {q.type === 'yesno' && <Pills label={q.label} onChange={set} options={[{ value: 'yes', label: t('Da', 'Yes') }, { value: 'no', label: t('Nu', 'No') }]} value={v as string} />}
            {(q.type === 'choice' || q.type === 'multi') && <Pills label={q.label} multi={q.type === 'multi'} onChange={set} options={(q.options ?? []).map((o) => ({ value: o, label: o }))} value={v as string | string[]} />}
            {q.type === 'scale' && <Pills label={q.label} onChange={set} options={Array.from({ length: (q.max ?? 5) - (q.min ?? 1) + 1 }, (_, i) => ({ value: (q.min ?? 1) + i, label: (q.min ?? 1) + i }))} value={v as number} />}
            {q.type === 'file' && <input onChange={(e) => a.setFile(q.id, e.target.files?.[0])} type="file" />}
          </Field>
        )
      })}

      <Consents accepted={a.accepted} items={a.consents} onChange={a.setAccepted} />
      <Trap onChange={a.setTrap} value={a.trap} />
      {a.error && <Message>{a.error}</Message>}
      <div>
        <Button busy={a.busy} type="submit">{a.texts['post.submit'] ?? t('Trimite aplicarea', 'Send application')}</Button>
      </div>
    </form>
  )
}
