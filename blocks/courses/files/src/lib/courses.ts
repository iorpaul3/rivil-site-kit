import { createCoursesApi, type CourseLesson } from '@rivil-solutions/site-kit'

import { client, lang } from '@/lib/rivil'

/**
 * Cursurile firmei din ERP (Cursuri), prin portalul de clienți legat de site. Cheia de site are nevoie de `site:account`.
 * Sesiunea cursantului stă într-un cookie httpOnly.
 */
export const courses = createCoursesApi(client)

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const minutes = (seconds: number | null | undefined) => (seconds ? (seconds < 60 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`) : '')

export function price(value: number, currency: string) {
  if (!value) return lang() === 'ro' ? 'Gratuit' : 'Free'
  return new Intl.NumberFormat(lang() === 'ro' ? 'ro-RO' : 'en-GB', { style: 'currency', currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value)
}

export const accessText = (days: number | null) => (days ? (lang() === 'ro' ? `acces ${days} de zile` : `${days} days of access`) : lang() === 'ro' ? 'acces permanent' : 'lifetime access')

/** Capitolele, în ordinea lecțiilor. */
export function chapters(lessons: CourseLesson[]) {
  const out: Array<{ title: string; lessons: CourseLesson[] }> = []
  for (const l of lessons) {
    if (out.at(-1)?.title !== l.section) out.push({ title: l.section, lessons: [] })
    out.at(-1)!.lessons.push(l)
  }
  return out
}

export const day = (value: string) => new Date(value).toLocaleDateString(lang() === 'ro' ? 'ro-RO' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
