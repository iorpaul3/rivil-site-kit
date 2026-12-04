import { imageAt, imageWidths } from './images.js'

/** Astro image service: widths come straight from the image source, nothing is processed on the site server. In `astro.config.mjs`: `image: { service: { entrypoint: '@rivil-solutions/site-kit/astro-image' } }`. Types are declared here so the package does not depend on an Astro version. */
type Transform = { src: string | { src: string }; width?: number; widths?: number[]; [k: string]: unknown }

const srcOf = (o: Transform) => (typeof o.src === 'string' ? o.src : o.src.src)

const service = {
  getURL: (o: Transform) => imageAt(srcOf(o), o.width ?? 800),
  getSrcSet: (o: Transform) => imageWidths(srcOf(o), o.widths).map((w) => ({ transform: { ...o, width: w }, descriptor: `${w}w`, attributes: {} })),
  getHTMLAttributes: (o: Transform) => {
    const { src: _src, widths: _w, densities: _d, format: _f, quality: _q, fit: _fit, position: _p, background: _b, ...attrs } = o
    return attrs as Record<string, string>
  },
}

export default service
