import type { APIRoute } from 'astro'
import { coursesProxy } from '@rivil-solutions/site-kit'

import { courses } from '@/lib/courses'
import { client, siteUrl } from '@/lib/rivil'

/**
 * Contul cursantului: browserul vorbește doar cu site-ul, iar site-ul cheamă API-ul de cont al ERP-ului cu cheia de site.
 * Doar rutele din `COURSE_ROUTES` trec. Un cont demo, folosit de oricine, se poate proteja cu `guard` (vezi kitul).
 */
const proxy = coursesProxy({ client, cookie: courses.cookie, origins: [siteUrl()] })

export const ALL: APIRoute = ({ request, params, cookies, clientAddress }) => proxy({ request, path: params.path ?? '', cookies, clientAddress })
