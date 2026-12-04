import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { buildWorkspaceZip } from '../src/zip.ts'
import { WATERMARK } from '../workspace/src/watermark.ts'
import { parseManifest } from '../workspace/src/manifest.ts'

const roster = {
  businessName: 'Northwind Goods',
  businessModel: 'shop' as const,
  goals: 'Answer product questions.',
  source: 'template' as const,
  agents: [
    {
      name: 'Harbor',
      role: 'Customer guide',
      goals: 'Answer from saved notes.',
      tools: ['memory_search', 'memory_save']
    }
  ]
}

function filesOf(zip: Uint8Array) {
  const raw = unzipSync(zip)
  const text = new Map<string, string>()
  for (const [path, bytes] of Object.entries(raw)) text.set(path, strFromU8(bytes))
  return { raw, text }
}

describe('workspace zip', () => {
  it('ships an explicit manifest, a blank env example, and the free-tier mark', async () => {
    process.env.LLM_API_KEY = 'sk-testsecret12345678'
    process.env.OPENAI_API_KEY = 'sk-anothersecret123456'
    const zip = await buildWorkspaceZip(roster)
    const { raw, text } = filesOf(zip)
    assert.equal(text.has('.env'), false)
    assert.equal(text.has('.env.example'), true)
    const example = text.get('.env.example') || ''
    assert.match(example, /LLM_API_KEY=/)
    for (const line of example.split('\n')) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
      if (match) assert.equal(match[2], '', `${match[1]} must be blank`)
    }

    const joined = [...text.values()].join('\n')
    assert.equal(joined.includes('sk-testsecret12345678'), false)
    assert.equal(joined.includes('sk-anothersecret123456'), false)
    assert.doesNotMatch(joined, /sk-[a-zA-Z0-9]{8,}/)
    assert.equal(joined.includes('fraymus-fly-io'), false)

    const agentPath = [...text.keys()].find((path) => path.startsWith('agents/') && path.endsWith('.md'))
    assert.ok(agentPath)
    const agent = parseManifest(text.get(agentPath!) || '')
    assert.equal(agent.id, 'northwind_goods-harbor')
    assert.deepEqual(agent.tools, ['memory_search', 'memory_save'])
    assert.match(agent.watermark || '', new RegExp(WATERMARK))
    assert.match(agent.license || '', /^lic_[a-f0-9]{16}$/)

    const readme = text.get('README.md') || ''
    assert.match(readme, new RegExp(WATERMARK))
    assert.match(readme, new RegExp(agent.license || 'missing'))
    const svg = text.get('assets/watermark.svg') || ''
    assert.match(svg, new RegExp(WATERMARK))
    assert.match(svg, new RegExp(agent.license || 'missing'))
    const png = Buffer.from(raw['assets/watermark.png'])
    assert.ok(png.includes(Buffer.from(WATERMARK)))
    assert.ok(png.includes(Buffer.from(agent.license || '')))

    const meta = JSON.parse(text.get('workspace.json') || '{}')
    assert.equal(meta.businessPrefix, 'northwind_goods')
    assert.equal(meta.licenseId, agent.license)
    assert.deepEqual(meta.agentIds, ['northwind_goods-harbor'])
    assert.equal(meta.watermark, WATERMARK)

    const runtime = readFileSync(new URL('../workspace/src/tools.ts', import.meta.url), 'utf8')
    assert.equal(text.get('src/tools.ts'), runtime)
  })

  it('rejects an unknown tool before writing a zip', async () => {
    await assert.rejects(
      () => buildWorkspaceZip({
        ...roster,
        agents: [{ ...roster.agents[0], tools: ['memory_search', 'root_shell'] }]
      }),
      /unknown tool/
    )
  })

  it('rejects a missing tools list instead of implying every tool', async () => {
    await assert.rejects(
      () => buildWorkspaceZip({
        ...roster,
        agents: [{ name: 'Harbor', role: 'Guide', goals: 'Help.' } as any]
      }),
      /explicit tools list/
    )
  })
})
