import { createHmac, timingSafeEqual } from 'node:crypto'

export type RivilEvent<T = unknown> = { id?: string; type: string; created_at?: string; data: { object: T } }

/**
 * Verifică semnătura unui webhook Rivil: antetul `X-Rivil-Signature: t=<secunde>,v1=<hex>`, HMAC-SHA256 peste `<t>.<corp>`.
 * Un eveniment mai vechi de `toleranceSec` (implicit 5 minute) e refuzat, ca o cerere prinsă să nu poată fi retrimisă.
 */
export function verifyRivilSignature(body: string, header: string | null | undefined, secret: string, toleranceSec = 300, nowSec = Date.now() / 1000): boolean {
  if (!secret || !header) return false
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header.trim())
  if (!m || Math.abs(nowSec - Number(m[1])) > toleranceSec) return false
  const want = createHmac('sha256', secret).update(`${m[1]}.${body}`).digest()
  return timingSafeEqual(want, Buffer.from(m[2], 'hex'))
}

/** Semnătura pe care ar trimite-o ERP-ul (pentru teste și pentru verificarea locală a unui endpoint). */
export function signRivilPayload(body: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): string {
  return `t=${nowSec},v1=${createHmac('sha256', secret).update(`${nowSec}.${body}`).digest('hex')}`
}

/**
 * Handler pentru ruta de webhook a site-ului (`POST /api/hooks/rivil`): verifică semnătura, apoi cheamă `onEvent`.
 * Răspunde 401 la semnătură greșită și 204 după procesare.
 */
export function rivilWebhookHandler(secret: string | (() => string), onEvent: (e: RivilEvent) => void | Promise<void>) {
  return async (request: Request): Promise<Response> => {
    const body = await request.text()
    const key = typeof secret === 'function' ? secret() : secret
    if (!verifyRivilSignature(body, request.headers.get('x-rivil-signature'), key)) return new Response(null, { status: 401 })
    let event: RivilEvent
    try {
      event = JSON.parse(body) as RivilEvent
    } catch {
      return new Response(null, { status: 400 })
    }
    await onEvent(event)
    return new Response(null, { status: 204 })
  }
}
