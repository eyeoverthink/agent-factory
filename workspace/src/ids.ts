// Ids match the workspace template: lowercase, digits, underscores, and one optional hyphen.
// The hyphen separates the business prefix from the agent slug.
export const validId = (id: string) => /^[a-z][a-z0-9_]{0,40}(?:-[a-z][a-z0-9_]{0,40})?$/.test(id)

export function slugPart(value: string, fallback: string) {
  const folded = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  let slug = folded.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/_+/g, '_')
  if (!slug || !/^[a-z]/.test(slug)) {
    slug = `${fallback}_${slug}`.replace(/^_+|_+$/g, '').replace(/_+/g, '_')
  }
  slug = slug.slice(0, 41).replace(/_+$/g, '')
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(slug)) return fallback
  return slug
}

export const businessPrefix = (name: string) => slugPart(name, 'biz')
export const agentSlug = (name: string) => slugPart(name, 'agent')

export function agentId(prefix: string, slug: string) {
  const id = `${prefix}-${slug}`
  if (!validId(id)) throw new Error(`invalid agent id "${id}"`)
  return id
}
