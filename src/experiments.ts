/**
 * A/B experiments (Rivil Analytics), applied on the server so the page does not flicker.
 * Data: `GET /api/site/v1/experiments`. Only visitors who accepted statistics (the `rv_vid` cookie) take part;
 * everyone else gets the base variant and no attributes, so they are not measured.
 *
 * Pages that use a variant depend on the visitor's cookie: do not cache them publicly.
 */
export type ExperimentVariant = {
  key: string
  weight: number
  texts: Record<string, string>
  entry: { type: string; slug: string; path: string | null } | null
}
export type Experiment = { key: string; winner: string | null; variants: ExperimentVariant[] }

export type Assigned = {
  /** The variant to render, or null when there is no such experiment (render the page as it is). */
  variant: ExperimentVariant | null
  /** Spread on the element that shows the variant; empty when the visitor is not measured. */
  attrs: { 'data-rivil-experiment'?: string; 'data-rivil-variant'?: string }
  /** The variant's text, or the page's own text. */
  text: (name: string, fallback: string) => string
}

/** The `rv_vid` value from a `Cookie` header, otherwise null. */
export function visitorFromCookie(header: string | null | undefined): string | null {
  const m = /(?:^|;\s*)rv_vid=([0-9a-f]{32})(?:;|$)/.exec(header ?? '')
  return m ? m[1]! : null
}

/** FNV-1a, the same as in the Analytics script, so both pick the same variant. */
function bucket(text: string, total: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h % total
}

export function assignVariant(experiments: Experiment[], key: string, visitorId: string | null): Assigned {
  const experiment = experiments.find((e) => e.key === key)
  let variant: ExperimentVariant | null = null
  let measured = false
  if (experiment) {
    const chosen = experiment.winner ? experiment.variants.find((v) => v.key === experiment.winner) : undefined
    const total = experiment.variants.reduce((n, v) => n + v.weight, 0)
    if (chosen) variant = chosen
    else if (visitorId && total > 0) {
      let at = bucket(`${experiment.key}:${visitorId}`, total)
      variant = experiment.variants.find((v) => (at -= v.weight) < 0) ?? null
      measured = variant !== null
    }
    variant ??= experiment.variants[0] ?? null
  }
  return {
    variant,
    attrs: measured && variant ? { 'data-rivil-experiment': key, 'data-rivil-variant': variant.key } : {},
    text: (name, fallback) => variant?.texts[name] || fallback,
  }
}
