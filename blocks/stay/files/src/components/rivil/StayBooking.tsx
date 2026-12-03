import { useStay } from '@rivil-solutions/site-kit/react'
import { money } from '@rivil-solutions/site-kit/web'

import { Button, Done, Field, Message, T } from './ui'

/** Rezervarea de cazare: camerele libere și prețurile vin din ERP (Cazare), pe nopțile alese. */
export default function StayBooking({ lang, currency = 'RON' }: { lang: string; currency?: string }) {
  const t = T(lang)
  const s = useStay({ lang })
  const sum = (n: number) => money(Math.round(n), currency, lang)

  if (s.booked)
    return (
      <Done title={t('Rezervare confirmată', 'Booking confirmed')} text={t(`Numărul rezervării: ${s.booked.number}.`, `Booking number: ${s.booked.number}.`)}>
        <p>
          {s.booked.typeName}, {s.booked.checkIn} - {s.booked.checkOut}, {sum(s.booked.total)}
        </p>
        {s.booked.transfer && <p style={{ whiteSpace: 'pre-line' }}>{s.booked.transfer.instructions}</p>}
        <Button onClick={s.reset} type="button">{t('Altă rezervare', 'Make another booking')}</Button>
      </Done>
    )

  return (
    <div className="rv">
      <form className="rv-card" onSubmit={(e) => { e.preventDefault(); void s.search() }}>
        <div className="rv-grid">
          <Field htmlFor="st-in" label={t('Sosire', 'Check-in')}>
            <input id="st-in" onChange={(e) => s.setDates(e.target.value, s.checkOut)} type="date" value={s.checkIn} />
          </Field>
          <Field htmlFor="st-out" label={t('Plecare', 'Check-out')}>
            <input id="st-out" min={s.checkIn} onChange={(e) => s.setDates(s.checkIn, e.target.value)} type="date" value={s.checkOut} />
          </Field>
          <Field htmlFor="st-ad" label={t('Adulți', 'Adults')}>
            <input id="st-ad" max={12} min={1} onChange={(e) => s.setAdults(Number(e.target.value))} type="number" value={s.adults} />
          </Field>
          <Field htmlFor="st-ch" label={t('Copii', 'Children')}>
            <input id="st-ch" max={8} min={0} onChange={(e) => s.setChildren(Number(e.target.value))} type="number" value={s.children} />
          </Field>
        </div>
        <div>
          <Button busy={s.searching} type="submit">{t('Caută', 'Search')}</Button>
        </div>
        {s.error && !s.picked && <Message>{s.error}</Message>}
      </form>

      {s.rooms && s.rooms.length === 0 && <p className="rv-muted">{t('Nu sunt camere libere în perioada aleasă.', 'No rooms are free for these dates.')}</p>}

      {s.rooms && !s.picked && (
        <div className="rv-rooms">
          {s.rooms.map((r) => {
            const free = r.freeUnits > 0 && r.total !== null
            return (
              <article className="rv-room" key={r.typeId}>
                {r.type.photoUrls?.[0] && <img alt="" loading="lazy" src={`${r.type.photoUrls[0]}?size=thumb`} />}
                <div>
                  <h3>{r.name}</h3>
                  {r.type.shortDescription && <p className="rv-muted">{r.type.shortDescription}</p>}
                  <p className="rv-muted">
                    {[r.type.maxAdults && t(`${r.type.maxAdults} adulți`, `${r.type.maxAdults} adults`), r.type.areaM2 && `${r.type.areaM2} m²`, r.type.beds].filter(Boolean).join(' · ')}
                  </p>
                  <div className="rv-actions" style={{ marginTop: 'auto' }}>
                    {free ? (
                      <span>
                        <b>{sum(r.total!)}</b>
                        <br />
                        <small className="rv-muted">{t(`${s.nights} nopți, ${sum(r.average!)} / noapte`, `${s.nights} nights, ${sum(r.average!)} / night`)}</small>
                      </span>
                    ) : (
                      <span className="rv-muted">{r.reason ?? t('Indisponibil', 'Not available')}</span>
                    )}
                    <Button disabled={!free} onClick={() => s.pick(r)} type="button">{t('Alege', 'Choose')}</Button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {s.picked && (
        <form className="rv-card" noValidate onSubmit={(e) => { e.preventDefault(); void s.reserve() }}>
          <div className="rv-actions">
            <div>
              <h3>{s.picked.name}</h3>
              <p className="rv-muted">
                {s.checkIn} - {s.checkOut}
                {s.picked.total !== null && `, ${sum(s.picked.total)}`}
              </p>
            </div>
            <button className="rv-option" onClick={() => s.pick(null)} style={{ width: 'auto' }} type="button">{t('Altă cameră', 'Change room')}</button>
          </div>
          <div className="rv-grid">
            <Field htmlFor="st-name" label={t('Nume complet', 'Full name')} required>
              <input autoComplete="name" id="st-name" onChange={(e) => s.setGuest({ name: e.target.value })} value={s.guest.name} />
            </Field>
            <Field htmlFor="st-email" label="Email" required>
              <input autoComplete="email" id="st-email" onChange={(e) => s.setGuest({ email: e.target.value })} type="email" value={s.guest.email} />
            </Field>
            <Field htmlFor="st-phone" label={t('Telefon', 'Phone')} required>
              <input autoComplete="tel" id="st-phone" onChange={(e) => s.setGuest({ phone: e.target.value })} type="tel" value={s.guest.phone} />
            </Field>
            {s.methods.length > 1 && (
              <Field htmlFor="st-pay" label={t('Plata', 'Payment')}>
                <select id="st-pay" onChange={(e) => s.setMethod(e.target.value)} value={s.method}>
                  {s.methods.map((m) => <option key={m.method} value={m.method}>{m.label}</option>)}
                </select>
              </Field>
            )}
            <Field htmlFor="st-notes" label={t('Observații', 'Notes')} wide>
              <textarea id="st-notes" onChange={(e) => s.setGuest({ notes: e.target.value })} value={s.guest.notes} />
            </Field>
          </div>
          {s.error && <Message>{s.error}</Message>}
          <div>
            <Button busy={s.busy} type="submit">{t('Confirmă rezervarea', 'Confirm booking')}</Button>
          </div>
        </form>
      )}
    </div>
  )
}
