import { currentAttribution } from '../analytics.js'
import { useCallback, useRef, useState } from 'react'

import type { CourseQuote, QuizState } from '../courses.js'
import { createRivilFetch, errorMessage, SiteError, type RivilFetch } from '../web.js'
import { formText } from './texts.js'

/** Cererile cursantului trec prin ruta site-ului `/api/rivil-courses/account` (sesiunea stă într-un cookie httpOnly). */
export const coursesFetch: RivilFetch = createRivilFetch('/api/rivil-courses/account')

/** Evenimentul trimis când o lecție devine terminată (din video, buton sau quiz), cu id-ul lecției. */
export const LESSON_DONE_EVENT = 'rivil:lesson-done'

const announceDone = (lessonId: string) => {
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(LESSON_DONE_EVENT, { detail: lessonId }))
}

/** Intrarea și contul nou al cursantului; după intrare, pagina se reîncarcă (sau `onSignedIn`). */
export function useStudentAuth(o: { lang: string; fetcher?: RivilFetch; onSignedIn?: () => void }) {
  const f = o.fetcher ?? coursesFetch
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const done = o.onSignedIn ?? (() => window.location.reload())
  async function go(path: string, json: Record<string, unknown>, after: () => void) {
    setBusy(true)
    setError('')
    setSent(false)
    try {
      await f(path, { json })
      after()
    } catch (e) {
      setError(e instanceof SiteError && e.status === 401 && path === 'login' ? formText(o.lang, 'loginFailed') : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return {
    busy,
    error,
    /** A plecat emailul pentru parolă. */
    sent,
    login: (email: string, password: string) => go('login', { email, password }, done),
    register(d: { name: string; email: string; password: string }) {
      if (d.password.length < 8) return setError(formText(o.lang, 'password'))
      return go('register', d, done)
    },
    resetPassword: (email: string) => go('password/reset', { email }, () => setSent(true)),
    logout: () => go('logout', {}, () => window.location.reload()),
  }
}

export type StudentAuthState = ReturnType<typeof useStudentAuth>

/**
 * Un curs: înscrierea la unul gratuit, prețul cu cupon și cumpărarea (cardul se plătește la procesatorul firmei, apoi omul
 * se întoarce la `returnUrl` cu `?comanda=<id>`).
 */
export function useCourse(o: { lang: string; courseId: string; quote?: CourseQuote | null; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? coursesFetch
  const [quote, setQuote] = useState(o.quote ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true)
    setError('')
    try {
      return await fn()
    } catch (e) {
      setError(errorMessage(e))
      return null
    } finally {
      setBusy(false)
    }
  }
  return {
    quote,
    busy,
    error,
    async enroll() {
      if ((await run(() => f(`courses/${o.courseId}/enroll`, { method: 'POST' }))) !== null) window.location.reload()
    },
    applyCoupon: (code: string) => run(async () => setQuote(await f<CourseQuote>(`courses/${o.courseId}/price`, { query: { coupon: code.trim() } }))),
    /** Cumpărarea: `buyer` pentru factură (nume, CUI pentru firmă, adresă). */
    async buy(buyer: { name: string; is_company: boolean; vat_code?: string; address?: string; city?: string }, returnUrl: string) {
      const r = await run(() => f<{ payment_url?: string | null; order_id: string }>(`courses/${o.courseId}/checkout`, { json: { coupon: quote?.coupon ?? null, buyer, success_url: returnUrl, cancel_url: returnUrl, attribution: currentAttribution() } }))
      if (!r) return
      const back = new URL(returnUrl)
      back.searchParams.set('comanda', r.order_id)
      window.location.assign(r.payment_url ?? back.toString())
    },
  }
}

export type CourseState = ReturnType<typeof useCourse>

/** Progresul unei lecții: poziția în video și „terminată”. Se salvează doar pentru cine are cursul (`tracked`). */
export function useLessonProgress(o: { lessonId: string; tracked: boolean; completed: boolean; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? coursesFetch
  const [done, setDone] = useState(o.completed)
  const last = useRef(0)
  const save = useCallback(
    async (seconds: number, finished?: boolean): Promise<boolean> => {
      if (!o.tracked) return false
      last.current = seconds
      try {
        const r = await f<{ completed?: boolean }>(`lessons/${o.lessonId}/progress`, { method: 'PUT', json: { position_seconds: Math.round(seconds), ...(finished ? { completed: true } : {}) } })
        if (r?.completed && !done) {
          setDone(true)
          announceDone(o.lessonId)
        }
        return true
      } catch {
        return false
      }
    },
    [o.lessonId, o.tracked, done],
  )
  return { done, save, lastSaved: () => last.current }
}

export type QuizQuestion = { id: string; kind: 'single' | 'multiple' | 'boolean' | 'order' | 'match' | 'short'; prompt: string; points: number; choices?: Array<{ id: string; text: string }>; lefts?: Array<{ id: string; text: string }>; rights?: string[] }
export type QuizRun = { attempt_id: string | null; expires_at: string | null; questions: QuizQuestion[] }
export type QuizResult = { percent: number | null; passed: boolean | null; pass_percent: number; questions: Array<{ id: string; prompt: string; points: number | null; max: number; correct?: unknown; explanation?: string }> }

/** Quiz-ul unei lecții: pornire, răspunsuri, trimitere. Corectarea e pe server; trecerea lui termină lecția. */
export function useQuiz(o: { lessonId: string; state: QuizState; enrolled: boolean; fetcher?: RivilFetch }) {
  const f = o.fetcher ?? coursesFetch
  const [run, setRun] = useState<QuizRun | null>(null)
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [result, setResult] = useState<QuizResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const used = o.state.attempts_used
  async function post<T>(path: string, body: unknown): Promise<T | null> {
    setBusy(true)
    setError('')
    try {
      return await f<T>(`lessons/${o.lessonId}/quiz/${path}`, { json: body })
    } catch (e) {
      setError(errorMessage(e))
      return null
    } finally {
      setBusy(false)
    }
  }
  const question = (id: string) => run?.questions.find((q) => q.id === id)
  return {
    run,
    answers,
    result,
    busy,
    error,
    /** Toate încercările folosite. */
    noMore: o.enrolled && o.state.max_attempts !== null && used >= o.state.max_attempts,
    async start() {
      const data = await post<QuizRun>('start', {})
      if (!data) return
      setResult(null)
      // la ordonare, ordinea primită e deja un răspuns de la care pornește cursantul
      setAnswers(Object.fromEntries(data.questions.filter((q) => q.kind === 'order').map((q) => [q.id, (q.choices ?? []).map((c) => c.id)])))
      setRun(data)
    },
    set: (id: string, value: unknown) => setAnswers((a) => ({ ...a, [id]: value })),
    /** Mută o variantă la ordonare (`-1` sus, `1` jos). */
    move(id: string, choiceId: string, dir: -1 | 1) {
      const order = [...((answers[id] as string[] | undefined) ?? question(id)?.choices?.map((c) => c.id) ?? [])]
      const i = order.indexOf(choiceId)
      const j = i + dir
      if (i < 0 || j < 0 || j >= order.length) return
      ;[order[i], order[j]] = [order[j], order[i]]
      setAnswers((a) => ({ ...a, [id]: order }))
    },
    answered(q: QuizQuestion) {
      const v = answers[q.id]
      if (q.kind === 'match') return (q.lefts ?? []).every((l) => (v as Record<string, string> | undefined)?.[l.id])
      return Array.isArray(v) ? v.length > 0 : Boolean(String(v ?? '').trim())
    },
    async submit() {
      if (!run) return
      const data = await post<QuizResult>('submit', { attempt_id: run.attempt_id, answers })
      if (!data) return
      setResult(data)
      setRun(null)
      if (data.passed && o.enrolled) announceDone(o.lessonId)
    },
  }
}

export type QuizHookState = ReturnType<typeof useQuiz>
