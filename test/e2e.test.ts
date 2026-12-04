import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { unzipSync, strFromU8 } from 'fflate'
import { createFactoryServer } from '../src/server.ts'

async function listen(server: ReturnType<typeof createFactoryServer>) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no port')
  return address.port
}

describe('factory end to end', () => {
  it('proposes without a key, downloads a zip, and the workspace registers on launch', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'factory-e2e-'))
    const server = createFactoryServer({ dataDir, env: {} })
    const port = await listen(server)
    const base = `http://127.0.0.1:${port}`
    try {
      const health = await fetch(`${base}/health`)
      assert.equal(health.status, 200)
      assert.equal((await health.json()).ok, true)

      const proposed = await fetch(`${base}/api/factory/propose`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          businessName: 'Northwind Goods',
          businessModel: 'shop',
          goals: 'Help shoppers find the right linen.',
          agentCount: 1,
          agentNames: ['Harbor']
        })
      })
      assert.equal(proposed.status, 200)
      const roster = await proposed.json()
      assert.equal(roster.source, 'template')
      assert.equal(roster.agents[0].id, 'northwind_goods-harbor')

      const exported = await fetch(`${base}/api/factory/export`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          businessName: roster.businessName,
          businessModel: 'shop',
          goals: 'Help shoppers find the right linen.',
          source: roster.source,
          agents: roster.agents
        })
      })
      assert.equal(exported.status, 200)
      assert.match(exported.headers.get('content-type') || '', /zip/)
      const zip = new Uint8Array(await exported.arrayBuffer())
      const files = unzipSync(zip)
      const root = mkdtempSync(join(tmpdir(), 'workspace-e2e-'))
      for (const [path, bytes] of Object.entries(files)) {
        const dest = join(root, path)
        mkdirSync(join(dest, '..'), { recursive: true })
        writeFileSync(dest, bytes)
      }
      const meta = JSON.parse(strFromU8(files['workspace.json']))
      const wsPort = await freePort()
      const child = spawn(process.execPath, ['--experimental-strip-types', 'src/server.ts'], {
        cwd: root,
        env: {
          ...process.env,
          PORT: String(wsPort),
          REGISTRY_URL: base,
          DATA_DIR: join(root, 'data'),
          LLM_API_KEY: '',
          OPENAI_API_KEY: ''
        },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let logs = ''
      child.stdout?.on('data', (chunk) => { logs += chunk })
      child.stderr?.on('data', (chunk) => { logs += chunk })
      try {
        await waitFor(`${`http://127.0.0.1:${wsPort}`}/health`)
        const entries = await (await fetch(`${base}/api/registry`)).json()
        const row = entries.entries.find((item: any) => item.licenseId === meta.licenseId)
        assert.ok(row, logs)
        assert.equal(row.businessPrefix, 'northwind_goods')
        assert.deepEqual(row.agentIds, meta.agentIds)

        const blocked = await fetch(`http://127.0.0.1:${wsPort}/api/automations`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: 'tool', tool: 'http_get', cron: '0 * * * *' })
        })
        assert.equal(blocked.status, 400)

        const mcp = await fetch(`http://127.0.0.1:${wsPort}/mcp`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-mcp-scope': 'admin' },
          body: JSON.stringify({ method: 'tools/call', params: { name: 'http_get' } })
        })
        assert.equal(mcp.status, 400)

        const created = await fetch(`http://127.0.0.1:${wsPort}/api/agents`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-user-id': 'ada' },
          body: JSON.stringify({ name: 'Window', role: 'Display', goals: 'Describe goods.', tools: ['memory_search'] })
        })
        assert.equal(created.status, 201)
        const gated = await fetch(`http://127.0.0.1:${wsPort}/api/agents`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-user-id': 'ada' },
          body: JSON.stringify({ name: 'Fetcher', role: 'Lookup', goals: 'Fetch a public page when approved.', tools: ['http_get'] })
        })
        assert.equal(gated.status, 201)
        const fetcher = await gated.json()
        const run = await fetch(`http://127.0.0.1:${wsPort}/api/agent/runs`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-user-id': 'ada' },
          body: JSON.stringify({
            agentId: fetcher.id,
            message: 'Look up the catalog',
            toolRequest: { name: 'http_get', input: { url: 'https://example.com/catalog' } }
          })
        })
        assert.equal(run.status, 200)
        const pending = await run.json()
        assert.equal(pending.status, 'needs_approval')
        const denied = await fetch(`http://127.0.0.1:${wsPort}/api/agent/approvals/${pending.approvalId}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ approve: false })
        })
        assert.equal((await denied.json()).status, 'denied')
        const ada = await (await fetch(`http://127.0.0.1:${wsPort}/api/agents`, { headers: { 'x-user-id': 'ada' } })).json()
        const bea = await (await fetch(`http://127.0.0.1:${wsPort}/api/agents`, { headers: { 'x-user-id': 'bea' } })).json()
        assert.ok(ada.agents.some((agent: any) => agent.id === 'northwind_goods-window'))
        assert.equal(bea.agents.some((agent: any) => agent.id === 'northwind_goods-window'), false)
      } finally {
        child.kill()
        rmSync(root, { recursive: true, force: true })
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      rmSync(dataDir, { recursive: true, force: true })
    }
  })
})

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createNetServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('no port'))
        return
      }
      server.close(() => resolve(address.port))
    })
  })
}

async function waitFor(url: string) {
  const started = Date.now()
  let last = ''
  while (Date.now() - started < 8000) {
    try {
      const res = await fetch(url)
      if (res.ok) return
      last = String(res.status)
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`timed out waiting for ${url}: ${last}`)
}
