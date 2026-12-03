import { useState } from 'react'

import type { ReviewSurvey } from '../modules.js'
import { errorMessage, isEmpty, rivilFetch, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

export type ReviewQuestion = { id: string; type: string; label: string; help?: string; required?: boolean; options?: string[]; low?: string; high?: string; scaleMax?: number }

/** Chestionarul general: cel fără reguli de canal, serviciu sau locație, altfel primul. */
export function pickSurvey(data: ReviewSurvey) {
  const all = data.surveys ?? []
  return all.find((s) => !s.match.channels.length && !s.match.services.length && !s.match.locations.length) ?? all[0] ?? null
}

/** Recenzia deschisă (fără invitație): întrebările, câmpurile și consimțămintele vin din ERP. */
export function useReview(o: { survey: ReviewSurvey; lang: string; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? rivilFetch
  const questions = ((pickSurvey(o.survey)?.questions ?? []) as ReviewQuestion[]).filter((q) => !(q as { showIf?: unknown }).showIf)
  const fields = o.survey.fields ?? {}
  const consents = (o.survey.consents ?? []).filter((c) => c.enabled !== false)
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [accepted, setAcceptedState] = useState<Record<string, boolean>>({})
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [service, setService] = useState('')
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<string | null>(null)

  return {
    questions,
    fields,
    consents,
    services: o.survey.options?.services ?? [],
    /** Textele chestionarului din ERP (titlu, butoane), cu cheile lor. */
    texts: o.survey.texts ?? {},
    answers,
    setAnswer: (id: string, v: unknown) => setAnswers((a) => ({ ...a, [id]: v })),
    accepted,
    setAccepted: (k: string, v: boolean) => setAcceptedState((s) => ({ ...s, [k]: v })),
    name,
    setName,
    email,
    setEmail,
    service,
    setService,
    trap,
    setTrap,
    busy,
    error,
    done,
    async submit() {
      setError('')
      if (questions.some((q) => q.required && isEmpty(answers[q.id]))) return setError(formText(o.lang, 'answers'))
      if (consents.some((c) => c.required && !accepted[c.key])) return setError(formText(o.lang, 'consents'))
      if ((fields.name?.required && !name.trim()) || (fields.email?.required && !email.trim())) return setError(formText(o.lang, 'required'))
      setBusy(true)
      try {
        const out = await f<{ thanks?: string }>('reviews', {
          json: { open: true, channel: 'link', lang: o.lang, name: name.trim() || undefined, email: email.trim() || undefined, serviceId: service || undefined, answers, consents: accepted, website: trap },
        })
        setDone(out?.thanks ?? '')
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(false)
      }
    },
  }
}

export type ReviewState = ReturnType<typeof useReview>
