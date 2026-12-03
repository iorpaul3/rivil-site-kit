export const CONSENT_ORIGIN = 'https://consent.rivil.app'

/**
 * Scriptul bannerului Rivil Consent, de pus primul în `<head>`: `<script src={consentScriptUrl(...)} defer>`.
 * Cheia de site Consent e publică (apare în HTML). Fără cheie, adresa e goală și bannerul nu se pune.
 */
export function consentScriptUrl(key: string | null | undefined, origin: string = CONSENT_ORIGIN): string {
  if (!key) return ''
  return `${origin.replace(/\/+$/, '')}/s/${encodeURIComponent(key)}.js`
}
