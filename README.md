# @rivil-solutions/site-kit

Clientul pentru API-ul de site Rivil (`/api/site/v1`), pentru site-uri Astro (sau orice server Node) construite peste Rivil ERP.
Rulează doar pe server: cheia de site nu ajunge în browser.

```ts
import { createContentApi, createSiteClient } from '@rivil-solutions/site-kit'

export const rivil = createSiteClient({ url: process.env.ERP_URL!, key: process.env.ERP_SITE_KEY! })
export const content = createContentApi(rivil)

const menus = await content.menus('ro')
const page = await content.one('page', 'despre', 'ro')
```

## Ce conține

- `createSiteClient`: cereri cu cheia de site; citirile (`get`) stau în memorie (60 s proaspete, apoi servite vechi și reîmprospătate în fundal), cererile identice se unesc, `purge()` reîmprospătează tot după un webhook. Erorile ERP vin ca `RivilApiError` (`status`, `code`, `message`).
- `createContentApi`: modulul Site (setări, meniuri, redirecturi, termeni, intrări, căutare, formulare).
- `rivilWebhookHandler` / `verifyRivilSignature`: webhook-urile semnate (`X-Rivil-Signature`).
- `visitorIp` + antetul `X-Rivil-Client-IP`: limitele din ERP se aplică pe vizitator.
- `createI18n`: limba din prefixul adresei (`/en/...`), `t()`, `lp()`, segmente traduse, linkuri interne cu prefix.
- `imageAt`, `imageWidths` și `@rivil-solutions/site-kit/astro-image`: pozele din Galerie la lățimea potrivită, fără prelucrare pe server.
- `sitemapXml`, `robotsTxt`, `matchRedirect`: SEO și redirecturile din ERP.
- `consentScriptUrl`: bannerul Rivil Consent.
- `createShopApi`: magazinul (catalog, coș, livrare, checkout, cont de client, carduri cadou, retururi), cu limba în adresă și `purgeChanged` pentru webhook-ul `shop.changed`.
- `accountProxy` + `AUTH_ROUTES`: contul de client (portal) prin site, cu sesiunea în cookie httpOnly și doar rutele permise.

- `createModulesApi`: citirile publice ale modulelor (programări, cariere, recenzii, evenimente) pentru paginile randate pe server.
- `siteProxy` + `MODULE_ROUTES`: browserul cheamă `/api/rivil/<modul>/...` pe site, site-ul cheamă ERP-ul cu cheia; trec doar acțiunile unui vizitator.
- `@rivil-solutions/site-kit/web`: ce rulează și în browser (`rivilFetch`, `SiteError`, sume, zile, consimțăminte, `bookingPlan`).
- `@rivil-solutions/site-kit/react`: logica formularelor de modul, fără aspect (`useBooking`, `useStay`, `useApplication`, `useReview`, `useEventCheckout`).
- CLI `rivil`: `rivil add <modul>` copiază în site paginile și componentele unui modul (stilizate, ale site-ului de acum înainte), `rivil theme <nume>` pune un aspect de pornire, `rivil list`.

## Module în site

```ts
// src/pages/api/rivil/[...path].ts
import { siteProxy } from '@rivil-solutions/site-kit'
import { client, siteUrl } from '../../../lib/rivil'

// origins: în spatele unui proxy Astro vede cererea pe localhost
const proxy = siteProxy({ client, origins: [siteUrl()] })
export const ALL = (c) => proxy({ request: c.request, path: c.params.path, clientAddress: c.clientAddress })
```

```
npx rivil add booking events
npx rivil theme cabana
```

## Magazin

```ts
import { createShopApi, createSiteClient } from '@rivil-solutions/site-kit'

const client = createSiteClient({ url: process.env.ERP_URL!, key: process.env.SHOP_CHANNEL_KEY!, visitorIp: () => ipStore.getStore() })
export const shop = createShopApi(client, { lang: () => i18n.lang() })

// webhook shop.changed: shop.purgeChanged(event.data.object)
```

## Cont de client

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

## Imagini în Astro

```js
// astro.config.mjs
export default defineConfig({ image: { service: { entrypoint: '@rivil-solutions/site-kit/astro-image' } } })
```

## Dezvoltare

`pnpm test`, `pnpm check`, `pnpm build`. Publicarea: `npm publish --access public` (rulează întâi verificările).
