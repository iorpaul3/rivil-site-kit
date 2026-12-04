export const CONSENT_ORIGIN = 'https://consent.rivil.app'

/** Rivil Consent script, to be first in `<head>`. The key is public; without it the URL is empty. */
export function consentScriptUrl(key: string | null | undefined, origin: string = CONSENT_ORIGIN): string {
  if (!key) return ''
  return `${origin.replace(/\/+$/, '')}/s/${encodeURIComponent(key)}.js`
}
