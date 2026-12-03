import { useBooking } from '@rivil-solutions/site-kit/react'
import type { BookingCatalog } from '@rivil-solutions/site-kit'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Consents, Done, Field, Message, T, Trap } from './ui'

/** Programarea online: pașii vin din ERP (Programări online), ora aleasă se ține cât se completează datele. */
export default function BookingForm({ catalog, lang, initialService }: { catalog: BookingCatalog; lang: string; initialService?: string }) {
  const t = T(lang)
  const b = useBooking({ catalog, lang, initialService })
  const price = (n: number | null) => (n == null ? '' : money(n, b.currency, lang))
  const dayLabel = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })
  const timeLabel = (iso: string) => iso.slice(11, 16)
  const labels: Record<string, string> = { services: t('Servicii', 'Services'), location: t('Locație', 'Location'), specialist: 'Specialist', time: t('Data și ora', 'Date and time'), details: t('Datele tale', 'Your details') }

  if (b.done)
    return (
      <Done title={t('Programare făcută', 'Appointment booked')} text={b.done.message}>
        <p>
          <b>{b.chosen.map((s) => s.name).join(' + ')}</b>, {dayLabel(b.done.start.slice(0, 10))} {timeLabel(b.done.start)}
        </p>
        <Button onClick={b.reset} type="button">{t('Altă programare', 'Book another visit')}</Button>
      </Done>
    )

  const byCategory = b.services.reduce<Record<string, typeof b.services>>((m, s) => ((m[s.category ?? ''] ??= []).push(s), m), {})

  return (
    <div className="rv">
      <ol className="rv-steps" aria-label={t('Pași', 'Steps')}>
        {b.steps.map((s, i) => (
          <li aria-current={i === b.stepIndex ? 'step' : undefined} key={s}>
            {i + 1}. {labels[s]}
          </li>
        ))}
      </ol>

      <section className="rv-card">
        {b.step === 'services' && (
          <>
            <h3>{t('Alege serviciile', 'Choose your services')}</h3>
            {Object.entries(byCategory).map(([cat, list]) => (
              <div className="rv-options" key={cat}>
                {cat && <strong className="rv-muted">{cat}</strong>}
                {list.map((s) => (
                  <button aria-pressed={b.picked.includes(s.id)} className="rv-option" key={s.id} onClick={() => b.toggle(s.id)} type="button">
                    <span>
                      {s.name}
                      {s.description && <small>{s.description}</small>}
                    </span>
                    <span>
                      {s.durationMinutes} min{s.price != null && <small>{price(s.price)}</small>}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </>
        )}

        {b.step === 'location' && (
          <>
            <h3>{t('Alege locația', 'Choose a location')}</h3>
            <div className="rv-options">
              {b.locations.map((l) => (
                <button aria-pressed={b.locationId === l.id} className="rv-option" key={l.id} onClick={() => { b.chooseLocation(l.id); b.next() }} type="button">
                  <span>
                    {l.name}
                    {l.address && <small>{l.address}</small>}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {b.step === 'specialist' && (
          <>
            <h3>{t('Alege specialistul', 'Choose a specialist')}</h3>
            <div className="rv-options">
              <button aria-pressed={b.employeeId === ''} className="rv-option" onClick={() => { b.chooseEmployee(''); b.next() }} type="button">
                <span>
                  {t('Oricare specialist', 'Any specialist')}
                  <small>{t('Îți găsim prima oră liberă.', 'We will find you the first free slot.')}</small>
                </span>
              </button>
              {b.employees.map((e) => (
                <button aria-pressed={b.employeeId === e.id} className="rv-option" key={e.id} onClick={() => { b.chooseEmployee(e.id); b.next() }} type="button">
                  <span>{e.name}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {b.step === 'time' && (
          <>
            <h3>{t('Alege data și ora', 'Choose a date and time')}</h3>
            {b.loadingSlots && <p className="rv-muted">{t('Se caută orele libere...', 'Looking for free times...')}</p>}
            {b.slots && b.slots.length === 0 && <p className="rv-muted">{t('Nu sunt ore libere în următoarele săptămâni.', 'No free times in the next weeks.')}</p>}
            {b.byDay.size > 0 && (
              <div className="rv-days">
                {[...b.byDay.keys()].map((d) => (
                  <button aria-pressed={b.day === d} className="rv-time" key={d} onClick={() => b.chooseDay(d)} type="button">
                    {dayLabel(d)}
                  </button>
                ))}
              </div>
            )}
            {b.day && (
              <div className="rv-times">
                {b.daySlots.map((s) => (
                  <button aria-pressed={b.slot?.start === s.start} className="rv-time" key={s.start} onClick={() => b.pickSlot(s)} type="button">
                    {timeLabel(s.start)}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {b.step === 'details' && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void b.submit() }} className="rv">
            <h3>{t('Datele tale', 'Your details')}</h3>
            <p className="rv-muted">{t(`Ora ta e ținută ${b.holdMinutes} minute.`, `Your time is held for ${b.holdMinutes} minutes.`)}</p>
            <div className="rv-grid">
              {b.fields.map((f) => (
                <Field help={f.help} htmlFor={`bk-${f.key}`} key={f.key} label={f.label} required={f.required} wide={f.type === 'textarea'}>
                  {f.type === 'textarea' ? (
                    <textarea id={`bk-${f.key}`} onChange={(e) => b.setAnswer(f.key, e.target.value)} placeholder={f.placeholder} value={String(b.answers[f.key] ?? '')} />
                  ) : f.type === 'select' ? (
                    <select id={`bk-${f.key}`} onChange={(e) => b.setAnswer(f.key, e.target.value)} value={String(b.answers[f.key] ?? '')}>
                      <option value="">-</option>
                      {(f.options ?? []).map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : f.type === 'checkbox' ? (
                    <input checked={!!b.answers[f.key]} id={`bk-${f.key}`} onChange={(e) => b.setAnswer(f.key, e.target.checked)} type="checkbox" />
                  ) : (
                    <input
                      autoComplete={f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : f.key === 'name' ? 'name' : undefined}
                      id={`bk-${f.key}`}
                      onChange={(e) => b.setAnswer(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      type={['email', 'tel', 'number', 'date'].includes(f.type) ? f.type : 'text'}
                      value={String(b.answers[f.key] ?? '')}
                    />
                  )}
                </Field>
              ))}
            </div>
            <Consents accepted={b.accepted} items={b.consents} onChange={b.setAccepted} />
            <Trap onChange={b.setTrap} value={b.trap} />
            <div>
              <Button busy={b.busy} type="submit">{t('Confirmă programarea', 'Confirm appointment')}</Button>
            </div>
          </form>
        )}

        {b.error && <Message>{b.error}</Message>}

        <div className="rv-actions">
          {b.stepIndex > 0 ? <button className="rv-option" style={{ width: 'auto' }} onClick={b.back} type="button">{t('Înapoi', 'Back')}</button> : <span />}
          {b.step === 'services' && (
            <Button disabled={!b.picked.length} onClick={b.next} type="button">{t('Continuă', 'Continue')}</Button>
          )}
        </div>
      </section>

      {b.chosen.length > 0 && (
        <aside className="rv-card rv-summary">
          <h3>{t('Rezumat', 'Summary')}</h3>
          {b.chosen.map((s) => (
            <div className="rv-actions" key={s.id}>
              <span>{s.name}</span>
              <span>{price(s.price)}</span>
            </div>
          ))}
          {b.slot && <div className="rv-muted">{dayLabel(b.slot.start.slice(0, 10))}, {timeLabel(b.slot.start)}</div>}
          <div className="rv-actions rv-total">
            <span>{b.minutes} min</span>
            <span>{price(b.total)}</span>
          </div>
        </aside>
      )}
    </div>
  )
}
