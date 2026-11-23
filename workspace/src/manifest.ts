import { getTool } from './tools.ts'
import { validId } from './ids.ts'

export { validId }

export type AgentDef = {
  id: string
  name: string
  role?: string
  description?: string
  greeting?: string
  model?: string
  goals?: string
  license?: string
  watermark?: string
  systemPrompt: string
  tools: string[]
}

const KEPT = ['role', 'description', 'greeting', 'model', 'goals', 'license', 'watermark'] as const

function toolList(raw: string | undefined): string[] {
  if (raw == null) return []
  const names = raw.split(',').map((part) => part.trim()).filter(Boolean)
  for (const name of names) {
    if (!getTool(name)) throw new Error(`unknown tool "${name}"`)
  }
  return names
}

export function parseManifest(text: string, fallbackId = ''): AgentDef {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.replace(/^\uFEFF/, ''))
  if (!match) throw new Error('manifest must start with a --- front-matter block')
  const meta: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index > 0) meta[line.slice(0, index).trim()] = line.slice(index + 1).trim()
  }
  const id = meta.id || fallbackId
  if (!validId(id)) throw new Error(`invalid agent id "${id}" (lowercase letters, digits, underscore, optional single hyphen)`)
  if (!meta.name) throw new Error('name is required')
  const systemPrompt = match[2].trim()
  if (!systemPrompt) throw new Error('a prompt body is required')
  const agent: AgentDef = {
    id,
    name: meta.name.slice(0, 60),
    systemPrompt: systemPrompt.slice(0, 8000),
    tools: toolList(Object.prototype.hasOwnProperty.call(meta, 'tools') ? meta.tools : undefined)
  }
  for (const key of KEPT) if (meta[key]) agent[key] = meta[key]
  return agent
}

// Re-check at use time. A missing list stays empty. It never grows into the catalog.
export function toolsFor(agent: AgentDef) {
  return agent.tools.filter((name) => getTool(name))
}

function oneLine(value: string) {
  return value.replace(/\s*[\r\n]+\s*/g, ' ').trim()
}

export function serializeManifest(agent: AgentDef) {
  const lines = [
    `id: ${oneLine(agent.id)}`,
    `name: ${oneLine(agent.name)}`
  ]
  if (agent.role) lines.push(`role: ${oneLine(agent.role)}`)
  if (agent.description) lines.push(`description: ${oneLine(agent.description)}`)
  if (agent.greeting) lines.push(`greeting: ${oneLine(agent.greeting)}`)
  if (agent.goals) lines.push(`goals: ${oneLine(agent.goals)}`)
  lines.push(`tools: ${agent.tools.map(oneLine).join(', ')}`)
  if (agent.license) lines.push(`license: ${oneLine(agent.license)}`)
  if (agent.watermark) lines.push(`watermark: ${oneLine(agent.watermark)}`)
  return `---\n${lines.join('\n')}\n---\n${agent.systemPrompt.trim()}\n`
}
