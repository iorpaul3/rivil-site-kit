/**
 * Pozele din ERP au două variante: miniatura (`?size=thumb`, latura mică 480 px) și cea mare (cel mult 1600 px).
 * Site-ul nu le prelucrează: alege doar varianta potrivită lățimii cerute.
 */
export const THUMB_WIDTH = 480
export const FULL_WIDTH = 1600
/** Până la această lățime ajunge miniatura; cardurile din liste nu cer mai mult, deci nu descarcă varianta mare. */
export const THUMB_UP_TO = 960

export const isErpImage = (url: string | null | undefined): boolean => !!url && (url.includes('/api/img/') || url.includes('/api/shop/media/') || url.includes('/stay/image/'))

/** Poza la lățimea cerută: miniatura sau varianta mare la ERP, parametrul `w` la Unsplash; orice altă adresă rămâne neschimbată. */
export function imageAt(url: string | null | undefined, width: number): string {
  const u = (url ?? '').split('?size')[0]
  if (isErpImage(u)) return width <= THUMB_UP_TO ? `${u}?size=thumb` : u
  return u.includes('images.unsplash.com') ? u.replace(/([?&])w=\d+/, `$1w=${width}`) : u
}

/** Lățimile care există cu adevărat pentru `srcset`: cele două variante la ERP, cele cerute la Unsplash, niciuna altundeva. */
export function imageWidths(url: string, widths: number[] = []): number[] {
  if (!widths.length) return []
  if (url.includes('images.unsplash.com')) return widths
  if (isErpImage(url)) return Math.max(...widths) > THUMB_UP_TO ? [THUMB_WIDTH, FULL_WIDTH] : [THUMB_WIDTH]
  return []
}
