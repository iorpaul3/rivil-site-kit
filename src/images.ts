/** ERP images come in two sizes: thumbnail (`?size=thumb`, 480 px) and large (max 1600 px). */
export const THUMB_WIDTH = 480
export const FULL_WIDTH = 1600
/** Lists never need more than the thumbnail. */
export const THUMB_UP_TO = 960

export const isErpImage = (url: string | null | undefined): boolean => !!url && (url.includes('/api/img/') || url.includes('/api/shop/media/') || url.includes('/stay/image/'))

/** ERP thumbnail or large, `w` for Unsplash, anything else unchanged. */
export function imageAt(url: string | null | undefined, width: number): string {
  const u = (url ?? '').split('?size')[0]
  if (isErpImage(u)) return width <= THUMB_UP_TO ? `${u}?size=thumb` : u
  return u.includes('images.unsplash.com') ? u.replace(/([?&])w=\d+/, `$1w=${width}`) : u
}

/** Only widths that really exist. */
export function imageWidths(url: string, widths: number[] = []): number[] {
  if (!widths.length) return []
  if (url.includes('images.unsplash.com')) return widths
  if (isErpImage(url)) return Math.max(...widths) > THUMB_UP_TO ? [THUMB_WIDTH, FULL_WIDTH] : [THUMB_WIDTH]
  return []
}
