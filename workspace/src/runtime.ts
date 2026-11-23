import { randomBytes } from 'node:crypto'
import type { AgentDef } from './manifest.ts'
import { getTool, runToolBody } from './tools.ts'

type Pending = { name: string; input: Record<string, unknown> }
const pending = new Map<string, Pending>()

export function decideApproval(id: string, approve: boolean) {
  const row = pending.get(id)
  if (!row) throw new Error('approval not found')
  pending.delete(id)
  if (!approve) return { status: 'denied' as const }
  return { status: 'ok' as const, output: runToolBody(row.name, row.input) }
}

export function invokeGrantedTool(agent: AgentDef, name: string, input: Record<string, unknown> = {}) {
  if (!agent.tools.includes(name)) throw new Error(`tool "${name}" is not granted to this agent`)
  const tool = getTool(name)
  if (!tool) throw new Error(`unknown tool "${name}"`)
  if (tool.risk === 'safe') return { status: 'ok' as const, output: runToolBody(name, input) }
  const approvalId = randomBytes(8).toString('hex')
  pending.set(approvalId, { name, input })
  return {
    status: 'needs_approval' as const,
    approvalId,
    decide: (approve: boolean) => decideApproval(approvalId, approve)
  }
}
