import { createHmac, timingSafeEqual } from 'node:crypto'

export type RivilEvent<T = unknown> = { id?: string; type: string; created_at?: string; data: { object: T } }

/** Checks `X-Rivil-Signature: t=<seconds>,v1=<hex>`, HMAC-SHA256 of `<t>.<body>`. Events older than `toleranceSec` (5 minutes) are refused, so they cannot be replayed. */
export function verifyRivilSignature(body: string, header: string | null | undefined, secret: string, toleranceSec = 300, nowSec = Date.now() / 1000): boolean {
  if (!secret || !header) return false
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header.trim())
  if (!m || Math.abs(nowSec - Number(m[1])) > toleranceSec) return false
  const want = createHmac('sha256', secret).update(`${m[1]}.${body}`).digest()
  return timingSafeEqual(want, Buffer.from(m[2], 'hex'))
}

/** For tests and for checking an endpoint locally. */
export function signRivilPayload(body: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): string {
  return `t=${nowSec},v1=${createHmac('sha256', secret).update(`${nowSec}.${body}`).digest('hex')}`
}

/** 401 on a bad signature, 204 after processing. */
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
