import * as React from 'react'
import { consentParts } from '@rivil-solutions/site-kit/web'

import '@/styles/rivil-blocks.css'

/** Textul în limba paginii: `T(lang)('Română', 'English')`. */
export const T = (lang: string) => (ro: string, en: string) => (lang === 'ro' ? ro : en)

export function Field({ label, required, help, htmlFor, children, wide }: { label: React.ReactNode; required?: boolean; help?: string; htmlFor?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`rv-field${wide ? ' rv-wide' : ''}`}>
      <label htmlFor={htmlFor}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      {children}
      {help && <small className="rv-help">{help}</small>}
    </div>
  )
}

export function Message({ kind = 'error', children }: { kind?: 'error' | 'ok'; children: React.ReactNode }) {
  return (
    <p className={`rv-msg rv-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  )
}

export function Done({ title, text, children }: { title: string; text?: string | null; children?: React.ReactNode }) {
  return (
    <div className="rv-done" role="status">
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}

/** Consimțământ cu linkurile lui, fără HTML venit din ERP. */
export function ConsentText({ text }: { text: string }) {
  return (
    <span>
      {consentParts(text).map((p, i) =>
        p.href ? (
          <a href={p.href} key={i} rel="noopener" target="_blank">
            {p.text}
          </a>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </span>
  )
}

export function Consents({ items, accepted, onChange }: { items: Array<{ key: string; text: string; required?: boolean }>; accepted: Record<string, boolean>; onChange: (key: string, v: boolean) => void }) {
  return (
    <>
      {items.map((c) => (
        <label className="rv-check" key={c.key}>
          <input checked={!!accepted[c.key]} onChange={(e) => onChange(c.key, e.target.checked)} required={c.required} type="checkbox" />
          <ConsentText text={c.text} />
        </label>
      ))}
    </>
  )
}

/** O alegere dintr-o listă scurtă, ca butoane (da/nu, o notă, variante). Cu `multi`, valoarea e o listă. */
export function Pills<V extends string | number>({ options, value, onChange, multi, label }: { options: Array<{ value: V; label: React.ReactNode }>; value: V | V[] | undefined; onChange: (v: V | V[]) => void; multi?: boolean; label: string }) {
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value]
  return (
    <div aria-label={label} className="rv-pills" role="group">
      {options.map((o) => {
        const on = list.includes(o.value)
        return (
          <button aria-pressed={on} key={String(o.value)} onClick={() => onChange(multi ? (on ? list.filter((x) => x !== o.value) : [...list, o.value]) : o.value)} type="button">
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Câmpul capcană pentru roboți: ascuns, rămâne gol la oameni. */
export function Trap({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input aria-hidden="true" autoComplete="off" className="rv-trap" name="website" onChange={(e) => onChange(e.target.value)} tabIndex={-1} value={value} />
}

export function Button({ busy, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button className="btn" disabled={busy || rest.disabled} {...rest}>
      {busy && <span aria-hidden="true" className="rv-spin" />}
      {children}
    </button>
  )
}
