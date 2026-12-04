import { readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { businessPrefix } from '../workspace/src/ids.ts'
import { TOOL_CATALOG } from '../workspace/src/tools.ts'
import { proposeRoster } from './proposer.ts'
import { createRegistry } from './registry.ts'
import { buildWorkspaceZip } from './zip.ts'

const publicDir = join(import.meta.dirname, '..', 'public')
const staticFiles = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/styles.css': 'styles.css',
  '/app.js': 'app.js'
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
}

function send(res, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
  const isJson = !Buffer.isBuffer(body) && typeof body !== 'string'
  res.writeHead(status, {
    'content-type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    ...headers
  })
  res.end(payload)
}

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

export function createFactoryServer(options = {}) {
  const env = options.env ?? process.env
  const dataDir = options.dataDir || env.DATA_DIR || join(import.meta.dirname, '..', 'data')
  const registry = createRegistry(join(dataDir, 'registry.json'))

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      const path = url.pathname
      if (req.method === 'GET' && (path === '/health' || path === '/health/')) {
        return send(res, 200, { ok: true, service: 'agent-factory' })
      }
      if (req.method === 'GET' && staticFiles[path]) {
        const name = staticFiles[path]
        const ext = name.slice(name.lastIndexOf('.'))
        const file = readFileSync(join(publicDir, name))
        res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-store' })
        return res.end(file)
      }
      if (req.method === 'GET' && path === '/api/factory/tools') {
        return send(res, 200, { tools: TOOL_CATALOG })
      }
      if (req.method === 'POST' && path === '/api/factory/propose') {
        return send(res, 200, await proposeRoster(await readJson(req), { env }))
      }
      if (req.method === 'POST' && path === '/api/factory/validate') {
        const body = await readJson(req)
        const zip = await buildWorkspaceZip(body)
        return send(res, 200, { ok: true, bytes: zip.byteLength, prefix: businessPrefix(String(body.businessName || '')) })
      }
      if (req.method === 'POST' && path === '/api/factory/export') {
        const body = await readJson(req)
        const zip = Buffer.from(await buildWorkspaceZip(body))
        const prefix = businessPrefix(String(body.businessName || 'workspace'))
        res.writeHead(200, {
          'content-type': 'application/zip',
          'content-disposition': `attachment; filename="${prefix}-workspace.zip"`,
          'cache-control': 'no-store'
        })
        return res.end(zip)
      }
      if (req.method === 'POST' && path === '/api/registry/register') {
        const saved = await registry.record(await readJson(req))
        return send(res, 201, saved)
      }
      if (req.method === 'GET' && path === '/api/registry') {
        return send(res, 200, { entries: registry.list() })
      }
      send(res, 404, { error: 'not found' })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      send(res, 400, { error: message, errors: [message] })
    }
  })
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
  const port = Number(process.env.PORT || 8080)
  const server = createFactoryServer()
  server.listen(port, '0.0.0.0', () => {
    console.log(`agent factory listening on ${port}`)
  })
}
