import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { knownToolNames } from '../workspace/src/tools.ts'
import { parseManifest, toolsFor, validId } from '../workspace/src/manifest.ts'

const all = knownToolNames()

function manifest(body: string) {
  return `---\n${body}\n---\nYou help the business.\n`
}

describe('manifest validator', () => {
  it('gives a manifest with no tools line no tools', () => {
    const agent = parseManifest(manifest('id: acme-helper\nname: Helper'))
    assert.deepEqual(agent.tools, [])
    assert.deepEqual(toolsFor(agent), [])
    assert.notDeepEqual(toolsFor(agent), all)
    assert.ok(all.length > 1)
  })

  it('gives an empty tools line no tools', () => {
    const agent = parseManifest(manifest('id: acme-helper\nname: Helper\ntools:'))
    assert.deepEqual(agent.tools, [])
  })

  it('rejects an unknown tool instead of granting it', () => {
    assert.throws(
      () => parseManifest(manifest('id: acme-helper\nname: Helper\ntools: memory_search, root_shell')),
      /unknown tool "root_shell"/
    )
  })

  it('rejects a wildcard so it never means every tool', () => {
    assert.throws(
      () => parseManifest(manifest('id: acme-helper\nname: Helper\ntools: *')),
      /unknown tool "\*"/
    )
  })

  it('rejects a prefix wildcard', () => {
    assert.throws(
      () => parseManifest(manifest('id: acme-helper\nname: Helper\ntools: memory_*')),
      /unknown tool "memory_\*"/
    )
  })

  it('keeps an explicit allow-list and nothing else', () => {
    const agent = parseManifest(manifest('id: acme-helper\nname: Helper\ntools: memory_search, memory_save'))
    assert.deepEqual(agent.tools, ['memory_search', 'memory_save'])
    assert.deepEqual(toolsFor(agent), ['memory_search', 'memory_save'])
  })

  it('accepts one business-prefixed id and rejects a second hyphen', () => {
    assert.equal(validId('northwind_goods-guide'), true)
    assert.equal(validId('guide'), true)
    assert.equal(validId('northwind-goods-guide'), false)
    assert.throws(
      () => parseManifest(manifest('id: northwind-goods-guide\nname: Helper\ntools: memory_search')),
      /invalid agent id/
    )
  })

  it('requires a name and a prompt body', () => {
    assert.throws(() => parseManifest('---\nid: acme-helper\ntools: memory_search\n---\nPrompt.\n'), /name/)
    assert.throws(() => parseManifest('---\nid: acme-helper\nname: Helper\ntools: memory_search\n---\n'), /prompt/)
  })
})
