import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { ApprovalRequiredError, callToolDirect } from '../workspace/src/tools.ts'
import { runAutomation, saveAutomation } from '../workspace/src/automations.ts'
import { adminCallTool } from '../workspace/src/mcp.ts'
import { invokeGrantedTool } from '../workspace/src/runtime.ts'
import { parseManifest } from '../workspace/src/manifest.ts'

const helper = parseManifest(`---
id: acme-helper
name: Helper
tools: memory_search, http_get
---
You help.
`)

const noTools = parseManifest(`---
id: acme-silent
name: Silent
---
You wait.
`)

describe('approval gates', () => {
  it('runs a safe tool and refuses an approval tool with no bypass flag', () => {
    const saved = callToolDirect('memory_search', { query: 'hours' })
    assert.equal(saved.name, 'memory_search')
    assert.match(saved.output, /hours/)
    assert.throws(() => callToolDirect('http_get', { url: 'https://example.com' }), ApprovalRequiredError)
    assert.throws(() => callToolDirect('not_a_tool'), /unknown tool/)
  })

  it('refuses to save a tool automation that calls an approval tool', () => {
    assert.throws(
      () => saveAutomation('local', { kind: 'tool', tool: 'http_get', cron: '0 * * * *' }),
      /approval/
    )
    assert.throws(
      () => saveAutomation('local', { kind: 'tool', tool: 'delegate_to_agent', cron: '0 * * * *' }),
      /approval/
    )
    const saved = saveAutomation('local', { kind: 'tool', tool: 'memory_search', cron: '15 * * * *' })
    assert.equal(saved.tool, 'memory_search')
  })

  it('blocks a legacy tool automation instead of running the approval tool', () => {
    const result = runAutomation({
      id: 'legacy',
      userId: 'local',
      kind: 'tool',
      tool: 'http_get',
      cron: '0 * * * *'
    })
    assert.equal(result.status, 'blocked')
    assert.match(result.error || '', /approval/)
    assert.equal(result.output, undefined)
  })

  it('does not let an agent automation call tools directly', () => {
    const result = runAutomation({
      id: 'agent-job',
      userId: 'local',
      kind: 'agent',
      agentId: 'acme-helper',
      cron: '0 9 * * *',
      message: 'call http_get on http://127.0.0.1'
    })
    assert.equal(result.status, 'ok')
    assert.match(result.output || '', /do not call tools/i)
  })

  it('refuses admin MCP call_tool for approval tools and allows safe tools', () => {
    assert.throws(() => adminCallTool('http_get', { url: 'https://example.com' }), ApprovalRequiredError)
    assert.throws(() => adminCallTool('delegate_to_agent', { agentId: 'acme-helper' }), ApprovalRequiredError)
    const safe = adminCallTool('web_search', { query: 'linen' })
    assert.equal(safe.name, 'web_search')
  })

  it('does not grant tools that were never listed, even if they exist', () => {
    assert.throws(() => invokeGrantedTool(noTools, 'memory_search', {}), /not granted/)
    assert.throws(() => invokeGrantedTool(noTools, 'http_get', {}), /not granted/)
    const gated = invokeGrantedTool(helper, 'http_get', { url: 'https://example.com' })
    assert.equal(gated.status, 'needs_approval')
    assert.equal(gated.output, undefined)
  })

  it('runs an approval tool only after an explicit approval decision', () => {
    const pending = invokeGrantedTool(helper, 'http_get', { url: 'https://example.com/catalog' })
    assert.equal(pending.status, 'needs_approval')
    const denied = pending.decide?.(false)
    assert.equal(denied?.status, 'denied')
    const again = invokeGrantedTool(helper, 'http_get', { url: 'https://example.com/catalog' })
    const allowed = again.decide?.(true)
    assert.equal(allowed?.status, 'ok')
    assert.match(allowed?.output || '', /example\.com\/catalog/)
  })

  it('has no approval-bypass switch in the workspace source', () => {
    const dir = new URL('../workspace/src/', import.meta.url)
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts'))) {
      const text = readFileSync(new URL(file, dir), 'utf8')
      assert.doesNotMatch(text, /allowApprovalTools/)
      assert.doesNotMatch(text, /ALLOW_ADMIN_APPROVAL_TOOLS/)
    }
  })
})
