import { agentId, agentSlug, businessPrefix } from '../workspace/src/ids.ts'
import { getTool, knownToolNames } from '../workspace/src/tools.ts'

export const BUSINESS_MODELS = ['shop', 'software', 'services', 'creator', 'local', 'general'] as const
export type BusinessModel = typeof BUSINESS_MODELS[number]

export type ProposalInput = {
  businessName: string
  businessModel: BusinessModel
  goals: string
  agentCount: number
  agentNames?: string[]
}

export type ProposedAgent = {
  name: string
  slug: string
  id: string
  role: string
  goals: string
  tools: string[]
}

type RoleSeed = { name: string; role: string; goals: string; tools: string[] }

const ROLES: Record<BusinessModel, RoleSeed[]> = {
  shop: [
    { name: 'Store Guide', role: 'Customer guide', goals: 'Answer product and order questions from saved notes.', tools: ['memory_search', 'memory_save'] },
    { name: 'Catalog Writer', role: 'Product copy', goals: 'Draft product descriptions from the catalog notes.', tools: ['memory_search', 'memory_save', 'web_search'] },
    { name: 'Care Desk', role: 'Support', goals: 'Collect the issue and the order id before answering.', tools: ['memory_search', 'memory_save'] },
    { name: 'Outreach Writer', role: 'Customer email', goals: 'Draft short restock and thank-you notes.', tools: ['memory_search'] },
    { name: 'Shop Ops', role: 'Operations notes', goals: 'Keep a daily checklist of orders, stock, and follow-ups.', tools: ['memory_search', 'memory_save'] }
  ],
  software: [
    { name: 'Inbox Triage', role: 'Support triage', goals: 'Sort incoming questions and note the reproducible steps.', tools: ['memory_search', 'memory_save'] },
    { name: 'Release Notes', role: 'Changelog writer', goals: 'Turn merged changes into short release notes.', tools: ['memory_search', 'memory_save'] },
    { name: 'Docs Guide', role: 'Documentation', goals: 'Answer how-to questions from saved product notes.', tools: ['memory_search', 'web_search'] },
    { name: 'Onboarding', role: 'New user guide', goals: 'Walk a new account through the first setup steps.', tools: ['memory_search'] },
    { name: 'Status Clerk', role: 'Incident notes', goals: 'Keep a plain-language timeline of an incident.', tools: ['memory_search', 'memory_save'] }
  ],
  services: [
    { name: 'Booking Desk', role: 'Scheduling', goals: 'Collect the service, the date, and the contact before confirming.', tools: ['memory_search', 'memory_save'] },
    { name: 'Intake', role: 'Client intake', goals: 'Ask for the brief and save the constraints.', tools: ['memory_search', 'memory_save'] },
    { name: 'Follow Up', role: 'Client follow-up', goals: 'Draft the next check-in from the last saved note.', tools: ['memory_search'] },
    { name: 'Scope Writer', role: 'Proposal draft', goals: 'Turn a brief into a short scope of work.', tools: ['memory_search', 'memory_save'] },
    { name: 'Faq', role: 'Service FAQ', goals: 'Answer repeat questions from the saved service notes.', tools: ['memory_search', 'web_search'] }
  ],
  creator: [
    { name: 'Brief Reader', role: 'Audience notes', goals: 'Restate the audience and the promise of the piece.', tools: ['memory_search', 'memory_save'] },
    { name: 'Draft Hand', role: 'First draft', goals: 'Draft a short post from the saved brief.', tools: ['memory_search', 'memory_save'] },
    { name: 'Caption Desk', role: 'Captions', goals: 'Write three caption options and save the chosen one.', tools: ['memory_search'] },
    { name: 'Research Clip', role: 'Source notes', goals: 'Collect public source notes before a draft is written.', tools: ['web_search', 'memory_save'] },
    { name: 'Calendar', role: 'Publishing notes', goals: 'Keep the next three publish dates in the notes.', tools: ['memory_search', 'memory_save'] }
  ],
  local: [
    { name: 'Front Desk', role: 'Visitor questions', goals: 'Answer hours, location, and service questions from saved notes.', tools: ['memory_search', 'memory_save'] },
    { name: 'Appointment', role: 'Bookings', goals: 'Collect the name, service, and time before promising a slot.', tools: ['memory_search', 'memory_save'] },
    { name: 'Neighborhood', role: 'Local notes', goals: 'Keep notes on nearby partners and events.', tools: ['memory_search', 'web_search'] },
    { name: 'Review Reply', role: 'Review drafts', goals: 'Draft a short thank-you reply for a review.', tools: ['memory_search'] },
    { name: 'Closeout', role: 'End of day', goals: 'List what is left open at the end of the day.', tools: ['memory_search', 'memory_save'] }
  ],
  general: [
    { name: 'Desk', role: 'General assistant', goals: 'Answer from saved notes and ask when a fact is missing.', tools: ['memory_search', 'memory_save'] },
    { name: 'Research', role: 'Research notes', goals: 'Collect public notes and save the sources.', tools: ['web_search', 'memory_save'] },
    { name: 'Editor', role: 'Editor', goals: 'Tighten a draft and keep the original claim intact.', tools: ['memory_search'] },
    { name: 'Follow Up', role: 'Follow-up', goals: 'Draft the next message from the last saved note.', tools: ['memory_search', 'memory_save'] },
    { name: 'Ops', role: 'Operations notes', goals: 'Keep a short checklist for the week.', tools: ['memory_search', 'memory_save'] }
  ]
}

function assertInput(input: ProposalInput) {
  const count = Number(input.agentCount)
  if (!Number.isInteger(count) || count < 1 || count > 5) throw new Error('agentCount must be an integer between 1 and 5')
  const businessName = String(input.businessName || '').trim()
  if (!businessName || businessName.length > 80) throw new Error('businessName is required')
  if (!BUSINESS_MODELS.includes(input.businessModel)) throw new Error('businessModel is not supported')
  const goals = String(input.goals || '').trim()
  if (!goals) throw new Error('goals are required')
  if (goals.length > 2000) throw new Error('goals are too long')
  return { count, businessName, goals }
}

function uniqueSlug(base: string, used: Set<string>) {
  let slug = base
  let n = 2
  while (used.has(slug)) {
    const suffix = `_${n}`
    slug = `${base.slice(0, 41 - suffix.length)}${suffix}`
    n += 1
  }
  used.add(slug)
  return slug
}

export function templateRoster(input: ProposalInput): ProposedAgent[] {
  const { count, businessName } = assertInput(input)
  const prefix = businessPrefix(businessName)
  const seeds = ROLES[input.businessModel]
  const names = Array.isArray(input.agentNames) ? input.agentNames : []
  const used = new Set<string>()
  const agents: ProposedAgent[] = []
  for (let i = 0; i < count; i++) {
    const seed = seeds[i % seeds.length]
    const given = String(names[i] || '').trim()
    const name = given || seed.name
    const slug = uniqueSlug(agentSlug(name), used)
    agents.push({
      name: name.slice(0, 60),
      slug,
      id: agentId(prefix, slug),
      role: seed.role,
      goals: seed.goals,
      tools: [...seed.tools]
    })
  }
  return agents
}

function parseModelJson(content: string) {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  return JSON.parse(trimmed)
}

function fromModel(content: string, input: ProposalInput): ProposedAgent[] | null {
  const { count, businessName } = assertInput(input)
  let parsed: { agents?: unknown }
  try {
    parsed = parseModelJson(content)
  } catch {
    return null
  }
  if (!parsed || !Array.isArray(parsed.agents) || parsed.agents.length !== count) return null
  const prefix = businessPrefix(businessName)
  const used = new Set<string>()
  const agents: ProposedAgent[] = []
  for (const raw of parsed.agents) {
    if (!raw || typeof raw !== 'object') return null
    const row = raw as { name?: unknown; role?: unknown; goals?: unknown; tools?: unknown }
    const name = String(row.name || '').trim().slice(0, 60)
    const role = String(row.role || '').trim().slice(0, 80)
    const goals = String(row.goals || '').trim().slice(0, 500)
    if (!name || !role || !goals || !Array.isArray(row.tools)) return null
    const tools = row.tools.map(String)
    if (!tools.length || tools.some((tool) => !getTool(tool))) return null
    const slug = uniqueSlug(agentSlug(name), used)
    agents.push({ name, slug, id: agentId(prefix, slug), role, goals, tools })
  }
  return agents
}

export async function proposeRoster(input: ProposalInput, deps: {
  env?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
} = {}) {
  const checked = assertInput(input)
  const prefix = businessPrefix(checked.businessName)
  const env = deps.env || {}
  const key = env.LLM_API_KEY?.trim()
  const fallback = (note: string) => ({
    businessName: checked.businessName,
    businessModel: input.businessModel,
    goals: checked.goals,
    prefix,
    source: 'template' as const,
    note,
    agents: templateRoster(input)
  })
  if (!key) return fallback('No LLM_API_KEY is set, so this roster comes from the built-in template.')

  const base = (env.LLM_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = env.LLM_MODEL?.trim() || 'gpt-4o-mini'
  const allow = knownToolNames().join(', ')
  const system = [
    'You propose a small roster of assistants for one business.',
    'Reply with JSON only: {"agents":[{"name":"","role":"","goals":"","tools":[]}]}',
    `Return exactly ${checked.count} agents.`,
    `Every tools array must list one or more of: ${allow}.`,
    'Never use *, never invent tool names, and never leave tools out.'
  ].join(' ')
  const user = JSON.stringify({
    businessName: checked.businessName,
    businessModel: input.businessModel,
    goals: checked.goals,
    agentCount: checked.count,
    agentNames: input.agentNames || []
  })
  try {
    const fetchImpl = deps.fetchImpl || fetch
    const response = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
      }),
      signal: AbortSignal.timeout(20000)
    })
    if (!response.ok) return fallback('The model request failed, so this roster comes from the built-in template.')
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = payload.choices?.[0]?.message?.content || ''
    const agents = fromModel(content, input)
    if (!agents) return fallback('The model roster was rejected, so this roster comes from the built-in template.')
    return {
      businessName: checked.businessName,
      businessModel: input.businessModel,
      goals: checked.goals,
      prefix,
      source: 'llm' as const,
      note: 'Roster proposed by the configured model. Tools were checked against the allow-list.',
      agents
    }
  } catch {
    return fallback('The model request failed, so this roster comes from the built-in template.')
  }
}
