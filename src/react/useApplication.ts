import { useState } from 'react'

import type { ApplyInfo } from '../modules.js'
import { errorMessage, isEmail, isEmpty, rivilFetch, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

/** Câmpurile scurte pe care firma le poate cere la aplicare, în ordinea din formular. */
export const APPLY_TEXT_FIELDS = ['phone', 'city', 'linkedin', 'salary', 'start'] as const
export const APPLY_LONG_FIELDS = ['message', 'cover'] as const
/** Tipurile de fișier pentru CV, după numele din ERP. */
export const CV_ACCEPT: Record<string, string> = { pdf: '.pdf', word: '.doc,.docx', image: '.jpg,.jpeg,.png' }

/** Aplicarea la un job (sau spontană, cu `job` gol): câmpurile, întrebările, CV-ul și consimțămintele vin din ERP; trimiterea e multipart. */
export function useApplication(o: { info: ApplyInfo; job?: string; lang: string; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? rivilFetch
  const fieldsCfg = o.info.fields ?? {}
  const cv = o.info.cv ?? { on: false }
  const questions = (o.info.questions ?? []).filter((q) => !q.showIf)
  const consents = (o.info.consents ?? []).filter((c) => c.enabled !== false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [extra, setExtra] = useState<Record<string, string>>({})
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [files, setFiles] = useState<Record<string, File | undefined>>({})
  const [accepted, setAcceptedState] = useState<Record<string, boolean>>({})
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<string | null>(null)

  return {
    textFields: APPLY_TEXT_FIELDS.filter((k) => fieldsCfg[k]?.on).map((k) => ({ key: k, ...fieldsCfg[k] })),
    longFields: APPLY_LONG_FIELDS.filter((k) => fieldsCfg[k]?.on).map((k) => ({ key: k, ...fieldsCfg[k] })),
    cv,
    cvAccept: (cv.types ?? ['pdf', 'word']).map((x) => CV_ACCEPT[x] ?? '').filter(Boolean).join(','),
    questions,
    consents,
    texts: o.info.texts ?? {},
    name,
    setName,
    email,
    setEmail,
    extra,
    setExtra: (k: string, v: string) => setExtra((s) => ({ ...s, [k]: v })),
    answers,
    setAnswer: (id: string, v: unknown) => setAnswers((a) => ({ ...a, [id]: v })),
    files,
    setFile: (id: string, file: File | undefined) => setFiles((s) => ({ ...s, [id]: file })),
    accepted,
    setAccepted: (k: string, v: boolean) => setAcceptedState((s) => ({ ...s, [k]: v })),
    trap,
    setTrap,
    busy,
    error,
    /** Mesajul de mulțumire din ERP, după trimitere. */
    done,
    async submit() {
      setError('')
      if (!name.trim() || !isEmail(email)) return setError(formText(o.lang, 'nameEmail'))
      for (const k of [...APPLY_TEXT_FIELDS, ...APPLY_LONG_FIELDS]) if (fieldsCfg[k]?.on && fieldsCfg[k].required && !extra[k]?.trim()) return setError(formText(o.lang, 'required'))
      if (questions.some((q) => q.required && isEmpty(q.type === 'file' ? files[q.id] : answers[q.id]))) return setError(formText(o.lang, 'answers'))
      if (consents.some((c) => c.required && !accepted[c.key])) return setError(formText(o.lang, 'consents'))
      if (cv.on && cv.required && !files.cv) return setError(formText(o.lang, 'cv'))
      if (files.cv && files.cv.size > (cv.maxMb ?? 10) * 1024 * 1024) return setError(formText(o.lang, 'cvSize'))
      const body = new FormData()
      body.set('job', o.job ?? '')
      body.set('lang', o.lang)
      body.set('name', name.trim())
      body.set('email', email.trim())
      body.set('fields', JSON.stringify(Object.fromEntries(Object.entries(extra).filter(([, v]) => v.trim()))))
      body.set('answers', JSON.stringify(Object.fromEntries(Object.entries(answers).filter(([, v]) => !isEmpty(v)))))
      body.set('consents', JSON.stringify(accepted))
      body.set('website', trap)
      if (files.cv) body.set('cv', files.cv)
      for (const q of questions) if (q.type === 'file' && files[q.id]) body.set(`file_${q.id}`, files[q.id]!)
      setBusy(true)
      try {
        const out = await f<{ thanks?: string }>('careers', { body })
        setDone(out?.thanks ?? '')
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(false)
      }
    },
  }
}

export type ApplicationState = ReturnType<typeof useApplication>
