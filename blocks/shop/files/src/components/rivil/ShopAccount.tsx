import { useState, type ChangeEvent } from 'react'
import { useShopAccount } from '@rivil-solutions/site-kit/react'

import { Button, Field, Message, T } from './ui'
import '@/styles/rivil-shop.css'

/** Intrarea în cont, contul nou și parola uitată. După intrare, pagina se reîncarcă cu comenzile clientului. */
export default function ShopAccount({ lang }: { lang: string }) {
  const t = T(lang)
  const a = useShopAccount({ lang })
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [d, setD] = useState({ name: '', email: '', phone: '', password: '' })
  const set = (k: keyof typeof d) => (e: ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value })

  return (
    <div className="account">
      <form
        className="rv rv-card"
        onSubmit={(e) => {
          e.preventDefault()
          void (mode === 'login' ? a.login(d.email, d.password) : mode === 'register' ? a.register(d) : a.resetPassword(d.email))
        }}
      >
        <h3>{mode === 'login' ? t('Intră în cont', 'Sign in') : mode === 'register' ? t('Cont nou', 'New account') : t('Parola uitată', 'Forgot password')}</h3>
        {mode === 'register' && (
          <>
            <Field htmlFor="ac-name" label={t('Nume și prenume', 'Full name')} required><input autoComplete="name" id="ac-name" onChange={set('name')} required value={d.name} /></Field>
            <Field htmlFor="ac-phone" label={t('Telefon (opțional)', 'Phone (optional)')}><input autoComplete="tel" id="ac-phone" onChange={set('phone')} type="tel" value={d.phone} /></Field>
          </>
        )}
        <Field htmlFor="ac-email" label="Email" required><input autoComplete="email" id="ac-email" onChange={set('email')} required type="email" value={d.email} /></Field>
        {mode !== 'reset' && (
          <Field htmlFor="ac-pass" label={mode === 'register' ? t('Parola, cel puțin 8 caractere', 'Password, at least 8 characters') : t('Parola', 'Password')} required>
            <input autoComplete={mode === 'register' ? 'new-password' : 'current-password'} id="ac-pass" minLength={mode === 'register' ? 8 : undefined} onChange={set('password')} required type="password" value={d.password} />
          </Field>
        )}
        {a.error && <Message>{a.error}</Message>}
        {a.notice === 'verify' && <Message kind="ok">{t('Contul e creat. Confirmă-l din emailul primit, apoi intră.', 'Your account is ready. Confirm it from the email we sent, then sign in.')}</Message>}
        {a.notice === 'reset' && <Message kind="ok">{t('Dacă adresa are cont, primești un email cu pașii pentru parolă.', 'If the address has an account, you will get an email with the steps.')}</Message>}
        <Button busy={a.busy} type="submit">{mode === 'login' ? t('Intră', 'Sign in') : mode === 'register' ? t('Fă-mi cont', 'Create my account') : t('Trimite emailul', 'Send the email')}</Button>
        <p className="rv-actions" style={{ margin: 0 }}>
          {mode !== 'login' && <button className="link-btn" onClick={() => setMode('login')} type="button">{t('Am deja cont', 'I have an account')}</button>}
          {mode !== 'register' && <button className="link-btn" onClick={() => setMode('register')} type="button">{t('Fă-mi cont', 'Create an account')}</button>}
          {mode === 'login' && <button className="link-btn" onClick={() => setMode('reset')} type="button">{t('Am uitat parola', 'Forgot password')}</button>}
        </p>
      </form>
      <div className="rv-card">
        <h3>{t('De ce un cont', 'Why an account')}</h3>
        <p className="rv-muted" style={{ margin: 0 }}>{t('Vezi comenzile și starea lor, iar la următoarea comandă adresa e deja completată.', 'See your orders and their status, and next time your address is already filled in.')}</p>
      </div>
    </div>
  )
}

/** Ieșirea din cont. */
export function SignOut({ lang }: { lang: string }) {
  const a = useShopAccount({ lang })
  return <button className="link-btn" disabled={a.busy} onClick={() => void a.logout()} type="button">{T(lang)('Ieși din cont', 'Sign out')}</button>
}
