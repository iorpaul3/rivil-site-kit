import type { APIRoute } from 'astro'

import { i18n } from '@/lib/rivil'
import { store } from '@/lib/shop'
import type { Locale } from '@/site.config'

/** The language comes from `?lang=` (the cart currency may differ per language). */
export const ALL: APIRoute = ({ request, params, cookies, url }) => {
  const asked = url.searchParams.get('lang') as Locale
  const l = i18n.locales.includes(asked) ? asked : i18n.defaultLocale
  return i18n.run(l, () => store.handle({ request, path: params.path, cookies }))
}
