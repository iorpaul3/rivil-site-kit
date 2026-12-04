import type { APIRoute } from 'astro'
import { courseMedia } from '@rivil-solutions/site-kit'

import { courses } from '@/lib/courses'
import { client } from '@/lib/rivil'

/** The ERP checks access on every request. */
const media = courseMedia({ client, cookie: courses.cookie })

export const GET: APIRoute = ({ request, params, cookies, clientAddress }) => media({ request, lesson: params.lesson, file: params.file, cookies, clientAddress })
