import { imageAt, imageWidths } from './images.js'

/**
 * Serviciul de imagini pentru `<Image>` din Astro: lățimile vin direct de la sursa pozei, fără prelucrare pe serverul site-ului.
 * În `astro.config.mjs`: `image: { service: { entrypoint: '@rivil-solutions/site-kit/astro-image' } }`.
 * Tipurile sunt scrise aici, ca pachetul să nu depindă de o versiune anume de Astro.
 */
type Transform = { src: string | { src: string }; width?: number; widths?: number[]; [k: string]: unknown }

const srcOf = (o: Transform) => (typeof o.src === 'string' ? o.src : o.src.src)

const service = {
  getURL: (o: Transform) => imageAt(srcOf(o), o.width ?? 800),
  getSrcSet: (o: Transform) => imageWidths(srcOf(o), o.widths).map((w) => ({ transform: { ...o, width: w }, descriptor: `${w}w`, attributes: {} })),
  // tot ce nu ține de transformare ajunge pe <img> (alt, width, height, class, loading, data-*)
  getHTMLAttributes: (o: Transform) => {
    const { src: _src, widths: _w, densities: _d, format: _f, quality: _q, fit: _fit, position: _p, background: _b, ...attrs } = o
    return attrs as Record<string, string>
  },
}

export default service
