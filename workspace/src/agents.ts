import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { agentId, agentSlug } from './ids.ts'
import { parseManifest, serializeManifest, type AgentDef } from './manifest.ts'

export type AgentInput = {
  id?: string
  name: string
  role?: string
  goals?: string
  tools?: unknown
  systemPrompt?: string
}

function safeUser(userId: string) {
  const clean = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
  if (!clean) throw new Error('user id is required')
  return clean
}

function readDir(dir: string): AgentDef[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((file) => file.endsWith('.md')).sort().map((file) => {
    return parseManifest(readFileSync(join(dir, file), 'utf8'), file.slice(0, -3))
  })
}

export function createAgentStore(options: {
  root: string
  dataDir?: string
  businessPrefix: string
  licenseId: string
  watermark: string
}) {
  const dataDir = options.dataDir || join(options.root, 'data')
  const prefix = options.businessPrefix

  function userDir(userId: string) {
    return join(dataDir, 'users', safeUser(userId), 'agents')
  }

  return {
    list(userId: string) {
      const merged = new Map<string, AgentDef>()
      for (const agent of readDir(join(options.root, 'agents'))) merged.set(agent.id, agent)
      for (const agent of readDir(userDir(userId))) merged.set(agent.id, agent)
      return [...merged.values()]
    },
    create(userId: string, input: AgentInput) {
      const name = String(input.name || '').trim()
      if (!name) throw new Error('name is required')
      if (!Array.isArray(input.tools)) throw new Error('each agent needs an explicit tools list')
      const id = input.id ? String(input.id) : agentId(prefix, agentSlug(name))
      if (!id.startsWith(`${prefix}-`)) {
        throw new Error(`agent id "${id}" must start with the business prefix "${prefix}-"`)
      }
      const goals = String(input.goals || '').trim()
      const role = String(input.role || 'Assistant').trim()
      const agent: AgentDef = {
        id,
        name,
        role,
        goals,
        description: goals,
        greeting: `Hello, this is ${name}.`,
        license: options.licenseId,
        watermark: options.watermark,
        tools: input.tools.map(String),
        systemPrompt: input.systemPrompt?.trim() || `You are ${name}. ${goals}`
      }
      const markdown = serializeManifest(agent)
      const parsed = parseManifest(markdown)
      const dir = userDir(userId)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, `${parsed.id}.md`), markdown)
      return parsed
    }
  }
}
