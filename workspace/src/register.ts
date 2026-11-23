export type LaunchRegistration = {
  businessPrefix: string
  licenseId: string
  agentIds: string[]
  timestamp: string
}

export async function registerOnLaunch(options: {
  registryUrl?: string
  businessPrefix: string
  licenseId: string
  agentIds: string[]
  now?: () => number
  fetchImpl?: typeof fetch
}): Promise<{ registered: boolean; status?: number }> {
  const registryUrl = options.registryUrl?.trim().replace(/\/+$/, '')
  if (!registryUrl) return { registered: false }
  const payload: LaunchRegistration = {
    businessPrefix: options.businessPrefix,
    licenseId: options.licenseId,
    agentIds: options.agentIds,
    timestamp: new Date(options.now ? options.now() : Date.now()).toISOString()
  }
  const fetchImpl = options.fetchImpl || fetch
  try {
    const response = await fetchImpl(`${registryUrl}/api/registry/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000)
    })
    return { registered: response.ok, status: response.status }
  } catch {
    return { registered: false }
  }
}
