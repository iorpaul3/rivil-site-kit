import type { APIRoute } from 'astro'
import { courseMedia } from '@rivil-solutions/site-kit'

import { courses } from '@/lib/courses'
import { client } from '@/lib/rivil'

/** Video-ul lecțiilor (HLS) și miniatura: ERP-ul verifică accesul la fiecare cerere. */
const media = courseMedia({ client, cookie: courses.cookie })

export const GET: APIRoute = ({ request, params, cookies, clientAddress }) => media({ request, lesson: params.lesson, file: params.file, cookies, clientAddress })
