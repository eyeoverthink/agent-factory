import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { knownToolNames } from '../workspace/src/tools.ts'
import { proposeRoster } from '../src/proposer.ts'

const input = {
  businessName: 'Northwind Goods',
  businessModel: 'shop' as const,
  goals: 'Answer product questions and keep the catalog accurate.',
  agentCount: 2,
  agentNames: ['Harbor', '']
}

describe('roster proposal', () => {
  it('uses the deterministic template when no API key is set', async () => {
    const roster = await proposeRoster(input, { env: {} })
    assert.equal(roster.source, 'template')
    assert.equal(roster.prefix, 'northwind_goods')
    assert.equal(roster.agents.length, 2)
    assert.equal(roster.agents[0].name, 'Harbor')
    assert.equal(roster.agents[0].id, 'northwind_goods-harbor')
    assert.ok(roster.agents[1].name.length > 0)
    for (const agent of roster.agents) {
      assert.ok(agent.id.startsWith('northwind_goods-'))
      assert.ok(agent.tools.length > 0)
      for (const tool of agent.tools) assert.ok(knownToolNames().includes(tool))
      assert.equal(agent.tools.includes('*' as never), false)
    }
    assert.match(roster.note || '', /template/i)
  })

  it('keeps the same template roster for the same answers', async () => {
    const a = await proposeRoster(input, { env: {} })
    const b = await proposeRoster(input, { env: {} })
    assert.deepEqual(a.agents, b.agents)
  })

  it('accepts a valid model roster and drops an invalid one back to the template', async () => {
    const good = await proposeRoster(input, {
      env: { LLM_API_KEY: 'test-key', LLM_BASE_URL: 'http://llm.test/v1', LLM_MODEL: 'demo' },
      fetchImpl: async (url, init) => {
        assert.equal(url, 'http://llm.test/v1/chat/completions')
        const headers = init?.headers as Record<string, string>
        assert.equal(headers.authorization, 'Bearer test-key')
        const body = JSON.parse(String(init?.body))
        assert.equal(body.model, 'demo')
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                agents: [
                  { name: 'Pier', role: 'Dock hand', goals: 'Track shipments.', tools: ['memory_search'] },
                  { name: 'Ledger', role: 'Books', goals: 'Summarize the day.', tools: ['memory_search', 'memory_save'] }
                ]
              })
            }
          }]
        }))
      }
    })
    assert.equal(good.source, 'llm')
    assert.deepEqual(good.agents.map((agent) => agent.id), ['northwind_goods-pier', 'northwind_goods-ledger'])

    const bad = await proposeRoster(input, {
      env: { LLM_API_KEY: 'test-key', LLM_BASE_URL: 'http://llm.test/v1' },
      fetchImpl: async () => new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              agents: [
                { name: 'Pier', role: 'Dock hand', goals: 'Track shipments.', tools: ['root_shell'] }
              ]
            })
          }
        }]
      }))
    })
    assert.equal(bad.source, 'template')
    assert.equal(bad.agents.length, 2)
    assert.match(bad.note || '', /template/i)
  })

  it('rejects a count outside 1 to 5', async () => {
    await assert.rejects(() => proposeRoster({ ...input, agentCount: 0 }, { env: {} }), /1 and 5/)
    await assert.rejects(() => proposeRoster({ ...input, agentCount: 6 }, { env: {} }), /1 and 5/)
  })
})
