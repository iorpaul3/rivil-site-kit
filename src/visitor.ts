export const VISITOR_HEADER = 'X-Rivil-Client-IP'

/** With one proxy in front, the last `X-Forwarded-For` value is the real one; earlier ones can be forged. */
export function visitorIp(request: Request, fallback?: () => string): string {
  const last = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
  if (last) return last
  try {
    return fallback?.() ?? ''
  } catch {
    return ''
  }
}
