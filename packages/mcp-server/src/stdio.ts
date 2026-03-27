#!/usr/bin/env node
/**
 * Atomic Rig MCP stdio entry point
 *
 * Starts an MCP server on stdin/stdout. Compatible with:
 *   - VS Code Copilot agent mode (.vscode/mcp.json)
 *   - Claude Desktop (claude_desktop_config.json)
 *   - Any MCP-compatible client
 *
 * Required env: ATOMIC_RIG_API_KEY, ATOMIC_RIG_BASE_URL (default: http://localhost:3000)
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { registerTools } from './tools.js'

const server = new Server(
  { name: 'atomic-rig', version: '0.1.0' },
  { capabilities: { tools: {} } }
)

registerTools(server)

const transport = new StdioServerTransport()
await server.connect(transport)

// Keep process alive — server runs until killed
process.once('SIGINT', async () => {
  await server.close()
  process.exit(0)
})
