/** Antetul prin care site-ul spune ERP-ului cine e vizitatorul, ca limitele să se aplice pe el, nu pe tot site-ul. */
export const VISITOR_HEADER = 'X-Rivil-Client-IP'

/**
 * Adresa vizitatorului. Cu un singur proxy în față (Traefik), ultima valoare din `X-Forwarded-For` e cea reală;
 * primele pot fi scrise de oricine. Fără antet, `fallback` (de obicei `clientAddress` din Astro).
 */
export function visitorIp(request: Request, fallback?: () => string): string {
  const last = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
  if (last) return last
  try {
    return fallback?.() ?? ''
  } catch {
    return ''
  }
}
