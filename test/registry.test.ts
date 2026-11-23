import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createRegistry } from '../src/registry.ts'
import { registerOnLaunch } from '../workspace/src/register.ts'

describe('registry', () => {
  it('records business prefix, license id, agent ids, and timestamp', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'factory-reg-'))
    const registry = createRegistry(join(dir, 'registry.json'))
    const timestamp = '2026-11-23T15:00:00.000Z'
    const saved = await registry.record({
      businessPrefix: 'northwind_goods',
      licenseId: 'lic_0123abcd0123abcd',
      agentIds: ['northwind_goods-guide', 'northwind_goods-catalog'],
      timestamp
    })
    assert.equal(saved.businessPrefix, 'northwind_goods')
    assert.equal(saved.licenseId, 'lic_0123abcd0123abcd')
    assert.deepEqual(saved.agentIds, ['northwind_goods-guide', 'northwind_goods-catalog'])
    assert.equal(saved.timestamp, timestamp)
    assert.equal(registry.list().length, 1)
  })

  it('rejects a registration whose agent id lacks the business prefix', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'factory-reg-'))
    const registry = createRegistry(join(dir, 'registry.json'))
    await assert.rejects(
      () => registry.record({
        businessPrefix: 'northwind_goods',
        licenseId: 'lic_0123abcd0123abcd',
        agentIds: ['other-guide'],
        timestamp: '2026-11-23T15:00:00.000Z'
      }),
      /prefix/
    )
    assert.equal(registry.list().length, 0)
  })

  it('posts a launch registration and skips cleanly when no registry url is set', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'factory-reg-'))
    const registry = createRegistry(join(dir, 'registry.json'))
    let seen: unknown
    const result = await registerOnLaunch({
      registryUrl: 'http://registry.test',
      businessPrefix: 'northwind_goods',
      licenseId: 'lic_0123abcd0123abcd',
      agentIds: ['northwind_goods-guide'],
      now: () => Date.parse('2026-11-23T15:04:00.000Z'),
      fetchImpl: async (url, init) => {
        assert.equal(url, 'http://registry.test/api/registry/register')
        seen = JSON.parse(String(init?.body))
        const saved = await registry.record(seen as any)
        return new Response(JSON.stringify(saved), { status: 201 })
      }
    })
    assert.equal(result.registered, true)
    assert.equal((seen as any).businessPrefix, 'northwind_goods')
    assert.equal((seen as any).licenseId, 'lic_0123abcd0123abcd')
    assert.deepEqual((seen as any).agentIds, ['northwind_goods-guide'])
    assert.equal((seen as any).timestamp, '2026-11-23T15:04:00.000Z')

    const skipped = await registerOnLaunch({
      businessPrefix: 'northwind_goods',
      licenseId: 'lic_0123abcd0123abcd',
      agentIds: ['northwind_goods-guide'],
      fetchImpl: async () => {
        throw new Error('should not be called')
      }
    })
    assert.equal(skipped.registered, false)
  })
})
