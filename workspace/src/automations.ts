import { randomBytes } from 'node:crypto'
import { ApprovalRequiredError, callToolDirect, getTool } from './tools.ts'

export type Automation = {
  id: string
  userId: string
  kind: 'tool' | 'agent'
  tool?: string
  agentId?: string
  cron: string
  message?: string
}

export function saveAutomation(userId: string, body: {
  kind?: string
  tool?: string
  agentId?: string
  cron?: string
  message?: string
}): Automation {
  const cron = String(body.cron || '').trim()
  if (!cron) throw new Error('cron is required')
  if (body.kind === 'tool') {
    const name = String(body.tool || '')
    const tool = getTool(name)
    if (!tool) throw new Error(`unknown tool "${name}"`)
    if (tool.risk === 'approval') {
      throw new Error(`tool automations cannot call approval-required tool "${name}"`)
    }
    return { id: randomBytes(6).toString('hex'), userId, kind: 'tool', tool: name, cron }
  }
  if (body.kind !== 'agent') throw new Error('kind must be tool or agent')
  return {
    id: randomBytes(6).toString('hex'),
    userId,
    kind: 'agent',
    agentId: body.agentId,
    cron,
    message: body.message
  }
}

export function runAutomation(auto: Automation): { status: 'ok' | 'blocked' | 'error'; output?: string; error?: string } {
  if (auto.kind === 'tool') {
    try {
      const result = callToolDirect(auto.tool || '')
      return { status: 'ok', output: result.output }
    } catch (error) {
      if (error instanceof ApprovalRequiredError) return { status: 'blocked', error: error.message }
      return { status: 'error', error: error instanceof Error ? error.message : String(error) }
    }
  }
  return { status: 'ok', output: 'agent automations do not call tools directly' }
}
