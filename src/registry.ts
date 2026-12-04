import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { validId } from '../workspace/src/ids.ts'

export type RegistryInput = {
  businessPrefix: string
  licenseId: string
  agentIds: string[]
  timestamp: string
}

export type RegistryRecord = RegistryInput & { receivedAt: string }

export function createRegistry(filePath: string) {
  mkdirSync(dirname(filePath), { recursive: true })
  let chain = Promise.resolve()

  function read(): RegistryRecord[] {
    if (!existsSync(filePath)) return []
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  }

  function write(entries: RegistryRecord[]) {
    const temp = `${filePath}.tmp`
    writeFileSync(temp, JSON.stringify(entries, null, 2))
    renameSync(temp, filePath)
  }

  return {
    list() {
      return read()
    },
    record(input: RegistryInput) {
      const run = chain.then(() => {
        const businessPrefix = String(input?.businessPrefix || '')
        const licenseId = String(input?.licenseId || '')
        const timestamp = String(input?.timestamp || '')
        const agentIds = Array.isArray(input?.agentIds) ? input.agentIds.map(String) : []
        if (!/^[a-z][a-z0-9_]{0,40}$/.test(businessPrefix)) throw new Error('businessPrefix must be a lowercase slug')
        if (!/^lic_[a-f0-9]{16}$/.test(licenseId)) throw new Error('licenseId must look like lic_ and 16 hex characters')
        if (!agentIds.length) throw new Error('agentIds are required')
        for (const id of agentIds) {
          if (!validId(id) || !id.startsWith(`${businessPrefix}-`)) {
            throw new Error(`agent id "${id}" must use the business prefix "${businessPrefix}-"`)
          }
        }
        if (Number.isNaN(Date.parse(timestamp))) throw new Error('timestamp must be a date')
        const saved: RegistryRecord = {
          businessPrefix,
          licenseId,
          agentIds,
          timestamp,
          receivedAt: new Date().toISOString()
        }
        const entries = read()
        entries.push(saved)
        write(entries)
        return saved
      })
      chain = run.then(() => undefined, () => undefined)
      return run
    }
  }
}
