import type { APIRoute } from 'astro'

import { i18n } from '@/lib/rivil'
import { store } from '@/lib/shop'
import type { Locale } from '@/site.config'

/**
 * Coșul, comanda și contul clientului, pentru componentele din browser (`useCart`, `useCheckout`, `useShopAccount`).
 * Limba vine din `?lang=` (moneda coșului poate diferi pe limbă).
 */
export const ALL: APIRoute = ({ request, params, cookies, url }) => {
  const asked = url.searchParams.get('lang') as Locale
  const l = i18n.locales.includes(asked) ? asked : i18n.defaultLocale
  return i18n.run(l, () => store.handle({ request, path: params.path, cookies }))
}
