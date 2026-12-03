import { useState, type ChangeEvent } from 'react'
import { useStudentAuth } from '@rivil-solutions/site-kit/react'

import { Button, Field, Message, T } from './ui'
import '@/styles/rivil-courses.css'

/** Intrarea cursantului, contul nou și parola uitată. `next`: unde ajunge după intrare (implicit pagina curentă). */
export default function StudentAuth({ lang, next }: { lang: string; next?: string }) {
  const t = T(lang)
  const a = useStudentAuth({ lang, onSignedIn: () => (next ? window.location.assign(next) : window.location.reload()) })
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [d, setD] = useState({ name: '', email: '', password: '' })
  const set = (k: keyof typeof d) => (e: ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value })

  return (
    <form
      className="rv rv-card course-auth"
      onSubmit={(e) => {
        e.preventDefault()
        void (mode === 'login' ? a.login(d.email, d.password) : mode === 'register' ? a.register(d) : a.resetPassword(d.email))
      }}
    >
      <h3>{mode === 'login' ? t('Intră în cont', 'Sign in') : mode === 'register' ? t('Cont nou', 'New account') : t('Parola uitată', 'Forgot password')}</h3>
      {mode === 'register' && <Field htmlFor="st-name" label={t('Nume și prenume', 'Full name')} required><input autoComplete="name" id="st-name" onChange={set('name')} required value={d.name} /></Field>}
      <Field htmlFor="st-email" label="Email" required><input autoComplete="email" id="st-email" onChange={set('email')} required type="email" value={d.email} /></Field>
      {mode !== 'reset' && (
        <Field htmlFor="st-pass" label={mode === 'register' ? t('Parola, cel puțin 8 caractere', 'Password, at least 8 characters') : t('Parola', 'Password')} required>
          <input autoComplete={mode === 'register' ? 'new-password' : 'current-password'} id="st-pass" onChange={set('password')} required type="password" value={d.password} />
        </Field>
      )}
      {a.error && <Message>{a.error}</Message>}
      {a.sent && <Message kind="ok">{t('Dacă adresa are cont, primești un email cu pașii pentru parolă.', 'If the address has an account, you will get an email with the steps.')}</Message>}
      <Button busy={a.busy} type="submit">{mode === 'login' ? t('Intră', 'Sign in') : mode === 'register' ? t('Fă-mi cont', 'Create my account') : t('Trimite emailul', 'Send the email')}</Button>
      <p className="rv-actions" style={{ margin: 0 }}>
        {mode !== 'login' && <button className="link-btn" onClick={() => setMode('login')} type="button">{t('Am deja cont', 'I have an account')}</button>}
        {mode !== 'register' && <button className="link-btn" onClick={() => setMode('register')} type="button">{t('Fă-mi cont', 'Create an account')}</button>}
        {mode === 'login' && <button className="link-btn" onClick={() => setMode('reset')} type="button">{t('Am uitat parola', 'Forgot password')}</button>}
      </p>
    </form>
  )
}

/** Ieșirea din contul de cursant. */
export function StudentSignOut({ lang }: { lang: string }) {
  const a = useStudentAuth({ lang })
  return <button className="link-btn" disabled={a.busy} onClick={() => void a.logout()} type="button">{T(lang)('Ieși din cont', 'Sign out')}</button>
}
