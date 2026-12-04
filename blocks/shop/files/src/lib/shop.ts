import { createShopApi, shopSite, type ShopData } from '@rivil-solutions/site-kit'
import { money as fmt } from '@rivil-solutions/site-kit/web'

import { client, i18n, lang, lp, siteUrl, t } from '@/lib/rivil'

/** Needs the `site:shop` scope. Cart and customer session are httpOnly cookies. */
export const shop = createShopApi(client, { lang, defaultLang: i18n.defaultLocale })

export const store = shopSite({
  shop,
  siteUrl: siteUrl(),
  localize: lp,
  lang,
  defaultLang: i18n.defaultLocale,
  pages: { done: '/comanda', checkout: '/checkout' },
})

export const TERMS_PATH = '/termeni'

export const money = (n: number | null | undefined, currency = 'RON') => (n == null ? '' : fmt(Number(n), currency, lang()))

export type Price = { amount: number | null; compare_at: number | null; prior_price_30d: number | null; currency: string }

/** The struck price is the lowest of the last 30 days (`prior_price_30d`), as the law requires for a discount; without it, the compare price. */
export function struck(p: Price | null | undefined): number | null {
  if (!p || p.amount == null) return null
  const ref = p.prior_price_30d ?? p.compare_at
  return ref != null && ref > p.amount ? ref : null
}

export function orderState(o: ShopData): string {
  if (o.order_status === 'cancelled') return t('Anulată', 'Cancelled')
  if (o.fulfillment_status === 'delivered') return t('Livrată', 'Delivered')
  if (o.fulfillment_status === 'shipped') return t('Expediată', 'Shipped')
  if (o.payment_status === 'pending' && o.payment_method === 'card') return t('Așteaptă plata', 'Awaiting payment')
  return t('Primită', 'Received')
}
