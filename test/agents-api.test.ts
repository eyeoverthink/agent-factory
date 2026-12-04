import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createAgentStore } from '../workspace/src/agents.ts'

describe('per-user agents', () => {
  it('keeps custom agents on the business prefix and private to the user', () => {
    const dir = mkdtempSync(join(tmpdir(), 'factory-agents-'))
    const store = createAgentStore({
      root: dir,
      businessPrefix: 'northwind_goods',
      licenseId: 'lic_0123abcd0123abcd',
      watermark: 'AGENT-FACTORY-FREE-TIER lic_0123abcd0123abcd'
    })
    const created = store.create('ada', {
      name: 'Window',
      role: 'Display',
      goals: 'Describe the window goods.',
      tools: ['memory_search']
    })
    assert.equal(created.id, 'northwind_goods-window')
    assert.deepEqual(created.tools, ['memory_search'])
    assert.ok(store.list('ada').some((agent) => agent.id === 'northwind_goods-window'))
    assert.equal(store.list('bea').some((agent) => agent.id === 'northwind_goods-window'), false)

    assert.throws(
      () => store.create('ada', { name: 'Other', id: 'other_shop-window', role: 'x', goals: 'y', tools: [] }),
      /prefix/
    )
    assert.throws(
      () => store.create('ada', { name: 'Bad', role: 'x', goals: 'y', tools: ['root_shell'] }),
      /unknown tool/
    )
  })
})
