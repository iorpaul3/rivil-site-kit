import type { SiteClient } from './client.js'

/** Câmpurile pe care le folosesc blocurile; ERP-ul trimite mai multe, toate rămân în obiect. */
export type BookingService = { id: string; name: string; category?: string; description?: string; durationMinutes: number; price: number | null; specialistIds: string[] | null; locationIds: string[] }
export type BookingField = { key: string; label: string; type: string; required?: boolean; enabled?: boolean; placeholder?: string; help?: string; options?: string[] }
export type Consent = { key: string; text: string; required?: boolean; enabled?: boolean }
export type BookingCatalog = {
  services: BookingService[]
  locations: Array<{ id: string; name: string; address?: string }>
  employees: Array<{ id: string; name: string; locationIds?: string[] }>
  config?: { horizonDays?: number; holdMinutes?: number; showSpecialists?: boolean; [k: string]: unknown }
  form?: { fields?: BookingField[]; consents?: Consent[] }
  flow?: { steps?: Array<{ type: string; enabled?: boolean }> }
  currency?: string
  [k: string]: unknown
}
export type Slot = { start: string; end: string; spots: number; locationName?: string; employees?: Array<{ id: string; name: string }> }

export type JobSummary = { id: string; slug: string; title: string; department: string | null; location: string | null; employmentType: string; workMode: string; salary: string | null; closesAt: string | null; publishedAt: string | null; featured: boolean; [k: string]: unknown }
export type Job = JobSummary & { description: string | null; requirements: string | null; benefits: string | null; sections: Array<{ title: string; body: string }>; seo?: { title: string; description: string; imageUrl: string }; [k: string]: unknown }
export type ApplyInfo = {
  fields?: Record<string, { on: boolean; required: boolean; label: string }>
  cv?: { on: boolean; required?: boolean; maxMb?: number; types?: string[] }
  questions?: Array<{ id: string; type: string; label: string; help?: string; required?: boolean; options?: string[]; min?: number; max?: number; showIf?: unknown }>
  consents?: Consent[]
  texts?: Record<string, string>
  [k: string]: unknown
}

export type ReviewSurvey = { surveys?: Array<{ questions: Array<Record<string, unknown>>; match: { channels: unknown[]; services: unknown[]; locations: unknown[] } }>; fields?: Record<string, { on: boolean; required: boolean }>; consents?: Consent[]; texts?: Record<string, string>; options?: { services?: Array<{ id: string; name: string }> }; [k: string]: unknown }
export type ReviewWall = { count: number; average: number | null; distribution: number[]; reviews: Array<{ id: string; score: number; comment: string; author: string; date: string; iso: string; service: string | null; specialist: string | null; reply: { text: string; date: string } | null }>; hasMore: boolean; services: Array<{ id: string; name: string }>; employees: Array<{ id: string; name: string }> }

export type EventSummary = { code: string; title: string; summary: string; imageUrl: string | null; venueName: string; venueAddress: string; startsAt: string; endsAt: string; timezone: string; currency: string; state: 'open' | 'cancelled'; fromPrice: number | null }
export type TicketType = { id: string; name: string; description: string; price: number; state: 'open' | 'soldout' | 'soon' | 'closed' | 'paid'; left: number | null; minPerOrder: number; maxPerOrder: number }
export type EventQuestion = { id: string; label: string; type: 'text' | 'textarea' | 'select' | 'checkbox'; required: boolean; options: string[] }
export type EventDetail = Omit<EventSummary, 'state' | 'fromPrice'> & { description: string; photos: string[]; cancellationPolicy: string; state: 'open' | 'ended' | 'cancelled'; waitlistEnabled: boolean; questions: EventQuestion[]; types: TicketType[] }
export type EventOrder = { event: { title: string; startsAt: string; endsAt: string; timezone: string; venueName: string; venueAddress: string; onlineUrl: string | null; state: string; publicCode: string }; buyerName: string; email: string; status: string; tickets: Array<{ number: number; typeName: string; attendeeName: string; status: string }>; total: number; discount: number; currency: string; paymentUrl: string | null; reservedUntil: string | null; lateWithoutSeats: boolean }

const enc = encodeURIComponent
const qs = (o: Record<string, string | number | undefined | null>) => {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  const s = sp.toString()
  return s ? `?${s}` : ''
}

/**
 * Citirile modulelor pentru paginile randate pe server: catalogul de programări, joburile, chestionarul și peretele de recenzii, evenimentele.
 * Ce se schimbă de la minut la minut (locuri la eveniment, starea unei comenzi) nu trece prin memorie.
 */
export function createModulesApi(client: SiteClient) {
  /** Fără memorie; `null` la 404. */
  const fresh = async <T>(path: string): Promise<T | null> => {
    const res = await client.request(path)
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
    return (await res.json()) as T
  }

  return {
    booking: {
      /** Serviciile, specialiștii, locațiile și formularul; `null` când programările online nu sunt pornite. */
      catalog: (lang?: string) => client.get<BookingCatalog>(`/booking${qs({ lang })}`),
    },
    careers: {
      list: async (lang?: string) => (await client.get<{ postings: JobSummary[]; intro?: unknown }>(`/careers${qs({ lang })}`))?.postings ?? [],
      /** Jobul și formularul lui; `null` dacă s-a închis sau nu există. */
      job: (slug: string, lang?: string) => client.get<{ posting: Job; info: ApplyInfo }>(`/careers${qs({ job: slug, lang })}`),
      /** Formularul de aplicare spontană; `null` dacă firma nu îl are pornit. */
      spontaneous: (lang?: string) => client.get<{ info: ApplyInfo }>(`/careers${qs({ spontaneous: 1, lang })}`),
    },
    reviews: {
      /** Chestionarul deschis (fără invitație). */
      survey: (lang?: string) => client.get<ReviewSurvey>(`/reviews${qs({ open: 1, lang })}`),
      /** Recenziile publicate de firmă; `null` când peretele nu e pornit. */
      wall: (o: { lang?: string; page?: number; service?: string; employee?: string } = {}) => client.get<ReviewWall>(`/reviews/wall${qs(o)}`),
    },
    events: {
      list: async (lang?: string) => (await client.get<{ events: EventSummary[] }>(`/events${qs({ lang })}`))?.events ?? [],
      /** Cu locurile de acum, deci fără memorie. */
      get: async (code: string, o: { lang?: string; access?: string; invite?: string } = {}) => (await fresh<{ event: EventDetail }>(`/events/${enc(code)}${qs(o)}`))?.event ?? null,
      order: async (token: string, lang?: string) => (await fresh<{ order: EventOrder }>(`/events/orders/${enc(token)}${qs({ lang })}`))?.order ?? null,
    },
  }
}

export type ModulesApi = ReturnType<typeof createModulesApi>
