import { createShopApi, shopSite, type ShopData } from '@rivil-solutions/site-kit'
import { money as fmt } from '@rivil-solutions/site-kit/web'

import { client, i18n, lang, lp, siteUrl, t } from '@/lib/rivil'

/**
 * Magazinul firmei din ERP (Magazin, canalul legat de site): catalog, coș, comenzi, cont de client.
 * Cheia de site are nevoie de `site:shop`. Coșul și sesiunea clientului stau în cookie-uri httpOnly, nu în browser.
 */
export const shop = createShopApi(client, { lang, defaultLang: i18n.defaultLocale })

export const store = shopSite({
  shop,
  siteUrl: siteUrl(),
  localize: lp,
  lang,
  defaultLang: i18n.defaultLocale,
  pages: { done: '/comanda', checkout: '/checkout' },
})

/** Pagina cu termenii și condițiile (o pagină din Site, ERP), legată din checkout. */
export const TERMS_PATH = '/termeni'

/** O sumă în moneda dată, în limba paginii. */
export const money = (n: number | null | undefined, currency = 'RON') => (n == null ? '' : fmt(Number(n), currency, lang()))

export type Price = { amount: number | null; compare_at: number | null; prior_price_30d: number | null; currency: string }

/**
 * Prețul tăiat: cel mai mic preț din ultimele 30 de zile (`prior_price_30d`), cum cere legea la o reducere;
 * fără el, prețul de comparație al produsului. Nimic dacă nu e mai mare decât prețul de acum.
 */
export function struck(p: Price | null | undefined): number | null {
  if (!p || p.amount == null) return null
  const ref = p.prior_price_30d ?? p.compare_at
  return ref != null && ref > p.amount ? ref : null
}

/** Starea unei comenzi pentru client, după codurile din ERP. */
export function orderState(o: ShopData): string {
  if (o.order_status === 'cancelled') return t('Anulată', 'Cancelled')
  if (o.fulfillment_status === 'delivered') return t('Livrată', 'Delivered')
  if (o.fulfillment_status === 'shipped') return t('Expediată', 'Shipped')
  if (o.payment_status === 'pending' && o.payment_method === 'card') return t('Așteaptă plata', 'Awaiting payment')
  return t('Primită', 'Received')
}
