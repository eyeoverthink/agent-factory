import { realpathSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAgentStore } from './agents.ts'
import { saveAutomation } from './automations.ts'
import { adminCallTool } from './mcp.ts'
import { registerOnLaunch } from './register.ts'
import { decideApproval, invokeGrantedTool } from './runtime.ts'
import { ApprovalRequiredError } from './tools.ts'

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > 1_000_000) throw new Error('body too large')
    chunks.push(buf)
  }
  if (!size) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('request body must be JSON')
  }
}

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

function userIdOf(req) {
  const header = req.headers['x-user-id']
  const value = Array.isArray(header) ? header[0] : header
  return value && value.trim() ? value.trim() : 'local'
}

export function createWorkspaceServer(options = {}) {
  const env = options.env || process.env
  const root = options.root || join(import.meta.dirname, '..')
  const meta = JSON.parse(readFileSync(join(root, 'workspace.json'), 'utf8'))
  const store = createAgentStore({
    root,
    dataDir: env.DATA_DIR || join(root, 'data'),
    businessPrefix: meta.businessPrefix,
    licenseId: meta.licenseId,
    watermark: `${meta.watermark} ${meta.licenseId}`
  })
  let registered = false

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      const path = url.pathname
      if (req.method === 'GET' && path === '/health') {
        return send(res, 200, {
          ok: true,
          service: 'agent-workspace',
          businessPrefix: meta.businessPrefix,
          licenseId: meta.licenseId,
          watermark: meta.watermark,
          registered
        })
      }
      if (req.method === 'GET' && path === '/api/agents') {
        const agents = store.list(userIdOf(req)).map(({ systemPrompt, ...agent }) => agent)
        return send(res, 200, { agents })
      }
      if (req.method === 'POST' && path === '/api/agents') {
        const created = store.create(userIdOf(req), await readJson(req))
        const { systemPrompt, ...agent } = created
        return send(res, 201, agent)
      }
      if (req.method === 'POST' && path === '/api/automations') {
        return send(res, 201, saveAutomation(userIdOf(req), await readJson(req)))
      }
      if (req.method === 'POST' && path === '/api/agent/runs') {
        const body = await readJson(req)
        const agent = store.list(userIdOf(req)).find((item) => item.id === body.agentId)
        if (!agent) return send(res, 404, { error: 'agent not found' })
        if (!body.toolRequest?.name) return send(res, 200, { status: 'ok', reply: `Noted. ${String(body.message || '')}`.trim() })
        const result = invokeGrantedTool(agent, String(body.toolRequest.name), body.toolRequest.input || {})
        if (result.status === 'needs_approval') {
          return send(res, 200, { status: 'needs_approval', approvalId: result.approvalId })
        }
        return send(res, 200, { status: 'ok', output: result.output })
      }
      if (req.method === 'POST' && path.startsWith('/api/agent/approvals/')) {
        const id = decodeURIComponent(path.slice('/api/agent/approvals/'.length))
        const body = await readJson(req)
        return send(res, 200, decideApproval(id, Boolean(body.approve)))
      }
      if (req.method === 'POST' && path === '/mcp') {
        const body = await readJson(req)
        if (body.method !== 'tools/call') return send(res, 400, { error: 'unsupported mcp method' })
        const result = adminCallTool(String(body.params?.name || ''), body.params?.input || {})
        return send(res, 200, result)
      }
      send(res, 404, { error: 'not found' })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const status = error instanceof ApprovalRequiredError || /unknown tool|approval|prefix|explicit tools|required|invalid|not granted|not found|JSON|body too large/.test(message) ? 400 : 500
      send(res, status, { error: message })
    }
  })

  return {
    server,
    async boot() {
      const result = await registerOnLaunch({
        registryUrl: env.REGISTRY_URL,
        businessPrefix: meta.businessPrefix,
        licenseId: meta.licenseId,
        agentIds: meta.agentIds
      })
      registered = result.registered
      return result
    }
  }
}

function isMainModule() {
  if (!process.argv[1]) return false
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
  } catch {
    return false
  }
}

if (isMainModule()) {
  const { server, boot } = createWorkspaceServer()
  boot().then(() => {
    const port = Number(process.env.PORT || 8787)
    server.listen(port, '0.0.0.0', () => {
      console.log(`workspace listening on ${port}`)
    })
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
