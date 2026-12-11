# @rivil-solutions/site-kit

The client for the Rivil site API (`/api/site/v1`), for Astro sites (or any Node server) built on top of Rivil ERP.
It runs on the server only: the site key never reaches the browser.

[Rivil](https://rivil.app) · [Documentation](https://docs.rivil.app/) · [Start with an AI assistant](https://docs.rivil.app/start/asistent-ai/) · [Starter](https://github.com/iorpaul3/rivil-site-template)

AI assistants: https://docs.rivil.app/llms-full.txt is the source of truth for routes and fields.

```ts
import { createContentApi, createSiteClient } from '@rivil-solutions/site-kit'

export const rivil = createSiteClient({ url: process.env.ERP_URL!, key: process.env.ERP_SITE_KEY! })
export const content = createContentApi(rivil)

const menus = await content.menus('en')
const page = await content.one('page', 'about', 'en')
```

To start a new site, use the starter: [rivil-site-template](https://github.com/iorpaul3/rivil-site-template).

## What's inside

- `createSiteClient`: requests with the site key. Reads (`get`) are cached in memory (fresh for 60 s, then served stale and refreshed in the background), identical requests are merged, and `purge()` refreshes everything after a webhook. ERP errors come as `RivilApiError` (`status`, `code`, `message`).
- `createContentApi`: the Site module (settings, menus, redirects, terms, entries, search, forms).
- `createModulesApi`: public reads of the modules (booking, careers, reviews, events) for server-rendered pages.
- `siteProxy` + `MODULE_ROUTES`: the browser calls `/api/rivil/<module>/...` on the site, and the site calls the ERP with the key. Only visitor actions get through.
- `@rivil-solutions/site-kit/web`: what also runs in the browser (`rivilFetch`, `SiteError`, money, days, consents, `bookingPlan`).
- `@rivil-solutions/site-kit/react`: the logic of the module forms, with no styling (`useBooking`, `useStay`, `useApplication`, `useReview`, `useEventCheckout`, `useCart`, `useCheckout`, `useShopAccount`, `useStudentAuth`, `useCourse`, `useLessonProgress`, `useQuiz`).
- `rivilWebhookHandler` / `verifyRivilSignature`: signed webhooks (`X-Rivil-Signature`).
- `visitorIp` + the `X-Rivil-Client-IP` header: ERP rate limits apply per visitor, not per site.
- `createI18n`: the language from the URL prefix (`/en/...`), `t()`, `lp()`, translated segments, prefixed internal links.
- `imageAt`, `imageWidths` and `@rivil-solutions/site-kit/astro-image`: Gallery images at the right width, with no processing on the server.
- `sitemapXml`, `robotsTxt`, `matchRedirect`: SEO and the redirects set in the ERP.
- `consentScriptUrl`: the Rivil Consent banner.
- `analyticsScriptUrl`: Rivil Analytics (cookieless statistics), see below.
- `createShopApi`: the shop (catalog, cart, shipping, checkout, customer account, gift cards, returns), with the language in the URL, `purgeChanged` for the `shop.changed` webhook and `warmProducts()` to load the whole catalog into memory at startup.
- `accountProxy` + `AUTH_ROUTES`: the customer account (portal) through the site, with the session in an httpOnly cookie and only the allowed routes.
- `shopSite`: the shop seen from the browser (cart in a cookie, discount code, shipping quote, checkout, customer account), behind one site route, with the free-shipping threshold computed in `cartView`.
- `createCoursesApi`, `coursesProxy` + `courseMedia`: online courses through the customer account (catalog, course, lesson, progress, quiz, purchase), with lesson video and files streamed through the site.
- The `rivil` CLI: copies module pages and starting themes into a site (see below).

## Modules on a site

```
npx rivil list
npx rivil add booking events
npx rivil theme cabana
```

`rivil add` copies the module's pages and styled components into the site. From then on they belong to the site and can be changed freely. The logic (free slots, holds, validation, submitting) stays in this package and is updated with it. The command also prints the scopes the site key needs and the English URL segments to add to `site.config.ts`.

Modules: `booking`, `stay`, `careers`, `reviews`, `events`, `newsletter`, `shop`, `courses`. Themes: `aer`, `cabana`, `curte`, `lumen`, `miez`, `solvar`.

The components call the site, never the ERP directly, through this route:

```ts
// src/pages/api/rivil/[...path].ts
import { siteProxy } from '@rivil-solutions/site-kit'
import { client, siteUrl } from '../../../lib/rivil'

// origins: behind a reverse proxy, Astro sees the request on localhost
const proxy = siteProxy({ client, origins: [siteUrl()] })
export const ALL = (c) => proxy({ request: c.request, path: c.params.path, clientAddress: c.clientAddress })
```

## Shop

```ts
import { createShopApi, createSiteClient } from '@rivil-solutions/site-kit'

const client = createSiteClient({ url: process.env.ERP_URL!, key: process.env.SHOP_CHANNEL_KEY!, visitorIp: () => ipStore.getStore() })
export const shop = createShopApi(client, { lang: () => i18n.lang() })

// at startup, once per language: await shop.warmProducts()
// shop.changed webhook: shop.purgeChanged(event.data.object)
```

`rivil add shop` (key scope `site:shop`) adds the catalog with categories, filters and sorting, the product page with variants, stock and the struck price, the cart, the checkout, the order page and the customer account. `rivil add courses` (scope `site:account`, a key of the customer portal) adds the course catalog, the course page, the lessons with video, files and quiz, and the student account.

## Customer account

```ts
// src/pages/api/account/[...path].ts
import { AUTH_ROUTES, accountProxy, createSiteClient } from '@rivil-solutions/site-kit'

const proxy = accountProxy({
  client: createSiteClient({ url: process.env.ERP_URL!, key: process.env.ERP_PORTAL_KEY! }),
  cookie: 'site_session',
  routes: [...AUTH_ROUTES, { method: 'GET', path: /^me$/, session: true }, { method: 'PATCH', path: /^me$/, session: true, changes: true }],
})
export const ALL = (c) => proxy({ request: c.request, path: c.params.path, cookies: c.cookies, clientAddress: c.clientAddress })
```

## Webhook

```ts
// src/pages/api/hooks/rivil.ts
import { rivilWebhookHandler } from '@rivil-solutions/site-kit'
import { rivil } from '../../../lib/rivil'

export const POST = ({ request }) => rivilWebhookHandler(process.env.ERP_WEBHOOK_SECRET!, (e) => {
  if (e.type.startsWith('content.')) rivil.purge()
})(request)
```

## Images in Astro

```js
// astro.config.mjs
export default defineConfig({ image: { service: { entrypoint: '@rivil-solutions/site-kit/astro-image' } } })
```

## AI assistants

The same content, in the formats assistants read. All pure functions: your routes load the data, these turn it into text.

- `wantsMarkdown(accept)`, `pageOfMarkdownPath(path)`, `markdownPathOf(path)`: serve `/page.md`, or Markdown at the same address for `Accept: text/markdown`.
- `entryMarkdown(entry, { url, fields })`, `htmlToMarkdown(html)`. Custom fields are included only when listed: a field the page does not show must not become public.
- `llmsTxt({ name, summary, sections })` for `/llms.txt`.
- `faqOf(entries)`, `faqMarkdown`, `faqLd`: a questions type (title = question, body = answer).
- `productMarkdown(product, { url, lang })`, `productLd(product, { url, rating })`, `productPrice(product)`: price, availability and options of shop products.
- `pageToMarkdown(html, { url })`, `withMarkdownLink(html, href)`: for custom pages with no content model behind them, convert the rendered HTML in your middleware.
- `contactOf(settings)`, `organizationLd`, `articleLd`, `jsonLd(graph)`: schema.org data, safe to put in a `<script type="application/ld+json">`.

Show assistants what visitors see. Different content for bots is cloaking and search engines penalise it.

## Statistics and A/B tests (Rivil Analytics)

Put the script in `<head>`: `<script defer src={analyticsScriptUrl(key)}></script>` (the `ak_...` key is public).

**Which visit an order came from.** `useCart`/`useCheckout`, `useStay`, `useBooking`, `useEventCheckout` and `useCourses` send it on their own, and the shop BFF passes it on with `visitAttribution`. For a form of your own, wrap the body: `JSON.stringify(withVisit(data))` (import it from `@rivil-solutions/site-kit/web` in browser code). For other endpoints that take an `attribution` object (account subscriptions), send `attribution: currentAttribution()`.

**Counting visitors who do not accept statistics.** The script only runs after consent. Your server can still count page views, with nothing running in the browser. In `src/middleware.ts`, after the response:

```ts
if (res.headers.get('content-type')?.startsWith('text/html'))
  void reportPageview(ctx.request, { key: process.env.ANALYTICS_SERVER_KEY, siteUrl: process.env.PUBLIC_SITE_URL!, ip: visitorIp(ctx.request, () => ctx.clientAddress), status: res.status })
```

The key is the site's *server* key (`an_live_...`) from Rivil Analytics. Prerendered pages do not run middleware, so they are not counted this way. Mention it in your privacy policy.

Bots are left out: besides the user agent, `reportPageview` passes on the headers every browser sends on its own (`Accept-Language`, `Sec-Fetch-Dest`, `Sec-CH-UA`), and a request without them is counted as a bot. If you write your own integration, send them as `X-Rivil-Accept-Language`, `X-Rivil-Sec-Fetch-Dest` and `X-Rivil-Sec-CH-UA`.

Visitors who refused statistics in the banner are counted as page views only, with no identifier and no visit (`reportPageview` sends `X-Rivil-Choice: refused`; `consentChoice(cookie)` tells you the choice). Browsers sending Global Privacy Control (`Sec-GPC: 1`) or Do Not Track (`DNT: 1`) are not counted at all.

**Videos.** Add `data-rivil-video={video.id}` to the `<video>` or to the box of a YouTube/Vimeo embed, with the id from the ERP gallery.

**404 pages.** Add `<meta name="rivil:status" content="404">`, so the ERP can suggest redirects.

**A/B tests** are applied on the server, so nothing flickers:

```ts
const experiments = await content.experiments()
const hero = assignVariant(experiments, 'home-title', visitorFromCookie(Astro.request.headers.get('cookie')))
// <h1 {...hero.attrs}>{hero.text('title', 'Our title')}</h1>
```

Only visitors who accepted statistics (the `rv_vid` cookie) are split and measured; the others get the page as it is. Do not cache such pages publicly.

## Development

`pnpm test`, `pnpm check`, `pnpm build`. Publishing runs the checks first (`prepublishOnly`).

## License

MIT
