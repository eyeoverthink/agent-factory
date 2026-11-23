export type ToolRisk = 'safe' | 'approval'

export type ToolDef = {
  name: string
  risk: ToolRisk
  description: string
}

// One agent type, one fixed catalog. Anything absent from this list is rejected.
export const TOOL_CATALOG: ToolDef[] = [
  { name: 'memory_search', risk: 'safe', description: 'Search notes saved in this workspace.' },
  { name: 'memory_save', risk: 'safe', description: 'Save a note for later.' },
  { name: 'web_search', risk: 'safe', description: 'Search the public web.' },
  { name: 'http_get', risk: 'approval', description: 'Fetch one public http or https URL.' },
  { name: 'delegate_to_agent', risk: 'approval', description: 'Hand a task to another agent in this workspace.' }
]

const byName = new Map(TOOL_CATALOG.map((tool) => [tool.name, tool]))

export function knownToolNames() {
  return TOOL_CATALOG.map((tool) => tool.name)
}

export function getTool(name: string) {
  return byName.get(name)
}

export class ApprovalRequiredError extends Error {
  constructor(tool: string) {
    super(`tool "${tool}" requires approval`)
    this.name = 'ApprovalRequiredError'
  }
}

export function runToolBody(name: string, input: Record<string, unknown> = {}) {
  const tool = getTool(name)
  if (!tool) throw new Error(`unknown tool "${name}"`)
  if (name === 'memory_search') return `notes matching ${String(input.query ?? '')}`
  if (name === 'memory_save') return `saved ${String(input.text ?? '')}`
  if (name === 'web_search') return `no search provider is configured for this workspace (${String(input.query ?? '')})`
  if (name === 'http_get') return `approved fetch was not sent for ${String(input.url ?? '')}`
  if (name === 'delegate_to_agent') return `delegation recorded for ${String(input.agentId ?? '')}`
  throw new Error(`unknown tool "${name}"`)
}

// Direct calls are the path automations and admin MCP use. Approval tools always stop here.
export function callToolDirect(name: string, input: Record<string, unknown> = {}) {
  const tool = getTool(name)
  if (!tool) throw new Error(`unknown tool "${name}"`)
  if (tool.risk === 'approval') throw new ApprovalRequiredError(name)
  return { name, output: runToolBody(name, input) }
}
