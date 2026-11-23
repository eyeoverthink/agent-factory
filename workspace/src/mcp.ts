import { callToolDirect } from './tools.ts'

// Admin MCP call_tool uses the same direct path as a tool automation.
// There is no switch that lets this call skip approval.
export function adminCallTool(name: string, input: Record<string, unknown> = {}) {
  return callToolDirect(name, input)
}
