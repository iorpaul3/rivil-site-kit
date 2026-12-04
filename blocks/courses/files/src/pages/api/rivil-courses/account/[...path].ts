import type { APIRoute } from 'astro'
import { coursesProxy } from '@rivil-solutions/site-kit'

import { courses } from '@/lib/courses'
import { client, siteUrl } from '@/lib/rivil'

/** Only the routes in `COURSE_ROUTES` pass. A shared demo account can be protected with `guard`. */
const proxy = coursesProxy({ client, cookie: courses.cookie, origins: [siteUrl()] })

export const ALL: APIRoute = ({ request, params, cookies, clientAddress }) => proxy({ request, path: params.path ?? '', cookies, clientAddress })
