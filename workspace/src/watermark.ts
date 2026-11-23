// Free-tier mark. Generated workspaces keep this string visible.
export const WATERMARK = 'AGENT-FACTORY-FREE-TIER'

export function watermarkText(licenseId: string) {
  return `${WATERMARK} ${licenseId}`
}
