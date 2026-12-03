import { accountProxy, accountRequest, AUTH_ROUTES, type AccountProxyOptions, type AccountRoute, type CookieJar } from './account.js'
import type { SiteClient } from './client.js'
import { visitorIp } from './visitor.js'

/** Un curs din catalog. */
export type CatalogCourse = { id: string; slug: string; title: string; summary: string; image_url: string | null; price: number; currency: string; access_days: number | null; lessons: number; previews: number; duration_seconds: number; enrolled: boolean; rating?: { average: number | null; count: number } }
/** Un curs al cursantului, cu progresul lui. */
export type MyCourse = { id: string; slug: string; title: string; summary: string; image_url: string | null; access_until: string | null; lessons: number; completed_lessons: number; progress: number }
/** O lecție din cuprins: `preview` se vede fără curs, `locked` cere cursul. */
export type CourseLesson = { id: string; title: string; section: string; preview: boolean; locked: boolean; duration_seconds: number | null; position_seconds: number; completed: boolean }
export type Course = {
  id: string
  slug: string
  title: string
  summary: string
  description: string
  image_url: string | null
  price: number
  currency: string
  access_days: number | null
  enrolled: boolean
  access_until: string | null
  lessons: CourseLesson[]
  instructor?: { name: string; title: string; bio: string; photo_url: string | null } | null
  rating?: { average: number | null; count: number } | null
  reviews_enabled?: boolean
}
/** Starea quiz-ului unei lecții (întrebările vin la pornire, fără răspunsuri). */
export type QuizState = { questions: number; pass_percent: number; max_attempts: number | null; time_limit_minutes: number | null; attempts_used: number; passed: boolean; waiting_review: boolean; best_percent: number | null }
export type LessonContent = {
  id: string
  course_id: string
  title: string
  body: string
  access: 'enrolled' | 'preview'
  video: { duration_seconds: number | null } | null
  position_seconds: number
  completed: boolean
  attachments?: Array<{ id: string; name: string; size_bytes: number }>
  quiz?: QuizState | null
}
/** Prețul unui curs, cu cuponul aplicat. */
export type CourseQuote = { price: number; discount: number; total: number; currency: string; coupon: string | null; purchasable: boolean }
export type CourseOrder = { id: string; course_id: string; status: 'pending' | 'paid' | 'cancelled' | 'refunded'; invoice_number: string | null }
export type Student = { name: string | null; email: string; email_verified: boolean }

const ID = '[0-9a-f-]{36}'
const enc = encodeURIComponent

/**
 * Rutele contului de cursant, pentru `accountProxy` (`/api/rivil-courses/account/<cale>`): intrare, cont nou, înscriere la un curs gratuit,
 * progres, lecție, quiz, preț cu cupon și cumpărare. `changes` marchează scrierile (contul demo le poate refuza prin `guard`).
 */
export const COURSE_ROUTES: AccountRoute[] = [
  ...AUTH_ROUTES,
  { method: 'POST', path: /^register$/, erp: 'register', opens: true },
  { method: 'GET', path: /^me$/, session: true },
  { method: 'GET', path: /^courses$/, session: true },
  { method: 'POST', path: new RegExp(`^courses/${ID}/enroll$`), session: true, changes: true, body: 'none' },
  { method: 'GET', path: new RegExp(`^lessons/${ID}$`) },
  { method: 'PUT', path: new RegExp(`^lessons/${ID}/progress$`), session: true, changes: true },
  // fără sesiune doar la lecțiile libere: ERP-ul verifică accesul și nu salvează nimic acolo
  { method: 'POST', path: new RegExp(`^lessons/${ID}/quiz/(start|submit)$`) },
  { method: 'GET', path: new RegExp(`^courses/${ID}/price$`), query: (url) => `?coupon=${enc((url.searchParams.get('coupon') ?? '').slice(0, 40))}` },
  { method: 'POST', path: new RegExp(`^courses/${ID}/checkout$`), session: true, changes: true },
  { method: 'GET', path: new RegExp(`^lessons/${ID}/files/${ID}$`), session: true, file: true },
]

/** Proxy-ul contului de cursant, cu rutele de mai sus (sau altele). */
export const coursesProxy = (o: Omit<AccountProxyOptions, 'routes'> & { routes?: AccountRoute[] }) => accountProxy({ ...o, routes: o.routes ?? COURSE_ROUTES })

/**
 * Cursurile pe site, prin API-ul de cont (`/api/site/v1/account`): cheia de site are nevoie de `site:account`, iar site-ul are un portal legat.
 * Citirile de aici sunt pentru paginile randate pe server; sesiunea cursantului stă în cookie-ul `cookie`.
 */
export function createCoursesApi(client: SiteClient, o: { cookie?: string } = {}) {
  const cookie = o.cookie ?? 'rivil_courses_session'
  async function get<T>(path: string, session: string | null): Promise<T | null> {
    const res = await accountRequest(client, path, { session }).catch(() => null)
    if (!res?.ok) return null
    return (await res.json()) as T
  }
  const catalog = async (session: string | null) => (await get<{ items: CatalogCourse[] }>('catalog', session))?.items ?? null
  const myCourses = async (session: string) => (await get<{ items: MyCourse[] }>('courses', session))?.items ?? null
  const course = (id: string, session: string | null) => get<Course>(`courses/${enc(id)}`, session)

  return {
    cookie,
    session: (c: CookieJar) => c.get(cookie)?.value || null,
    /** Cursurile publicate; `null` dacă ERP-ul nu răspunde. */
    catalog,
    myCourses,
    course,
    /** Cursul după slug: din catalog sau, pentru unul scos din vânzare, din cursurile cursantului. */
    async courseBySlug(slug: string, session: string | null): Promise<Course | null> {
      const [all, mine] = await Promise.all([catalog(session), session ? myCourses(session) : null])
      const id = all?.find((c) => c.slug === slug)?.id ?? mine?.find((c) => c.slug === slug)?.id
      return id ? course(id, session) : null
    },
    /** O lecție; `null` și când nu există, și când nu e acces (ERP-ul răspunde la fel). */
    lesson: (id: string, session: string | null) => get<LessonContent>(`lessons/${enc(id)}`, session),
    quote: (id: string, coupon = '') => get<CourseQuote>(`courses/${enc(id)}/price${coupon ? `?coupon=${enc(coupon)}` : ''}`, null),
    order: (id: string, session: string) => get<CourseOrder>(`orders/${enc(id)}`, session),
    me: (session: string | null) => (session ? get<Student>('me', session) : Promise.resolve(null)),
  }
}

export type CoursesApi = ReturnType<typeof createCoursesApi>

const MEDIA = /^[a-z0-9_]+\.(m3u8|ts|jpg)$/i
const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges']

/**
 * Video-ul unei lecții (playlist HLS, segmente, miniatură): playerul nu poate pune cheia și sesiunea, deci trece pe aici,
 * iar ERP-ul verifică accesul la fiecare cerere. În Astro: `/api/rivil-courses/media/[lesson]/[file].ts`.
 */
export function courseMedia(o: { client: SiteClient; cookie: string }) {
  return async (c: { request: Request; lesson: string | undefined; file: string | undefined; cookies: CookieJar; clientAddress?: string }): Promise<Response> => {
    const lesson = String(c.lesson ?? '')
    const file = String(c.file ?? '')
    if (!new RegExp(`^${ID}$`, 'i').test(lesson) || !MEDIA.test(file)) return new Response(null, { status: 404 })
    const range = c.request.headers.get('range')
    const res = await accountRequest(o.client, `lessons/${lesson}/media/${file}`, {
      session: c.cookies.get(o.cookie)?.value ?? null,
      headers: range ? { Range: range } : undefined,
      visitorIp: visitorIp(c.request, () => c.clientAddress ?? ''),
      // un segment pe o legătură slabă durează mai mult decât o cerere obișnuită
      timeoutMs: 60_000,
    }).catch(() => null)
    if (!res) return new Response(null, { status: 502 })
    const headers = new Headers({ 'cache-control': 'private, no-store' })
    if (!res.ok) return new Response(null, { status: res.status === 401 ? 401 : res.status === 429 ? 429 : 404, headers })
    for (const k of PASS) {
      const v = res.headers.get(k)
      if (v) headers.set(k, v)
    }
    return new Response(res.body, { status: res.status, headers })
  }
}
