#!/usr/bin/env node
// ============================================================
// PropFlow MCP server — entry point.
//
// A stdio Model Context Protocol server that exposes the PropFlow
// public API (`/api/v1`) as MCP tools, so an MCP client (Claude
// Desktop, Cursor, etc.) can query and drive your real estate CRM
// in natural language (Pro plan API access).
//
// Transport is stdio: logs MUST go to stderr, never stdout (stdout
// is the protocol channel). Configuration comes from the environment
// — see .env.example / README.md.
// ============================================================

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { WacrmClient } from './client.js';
import { registerTools } from './tools/index.js';

// Kept in sync with package.json & server.json.
const VERSION = '0.2.0';

async function main(): Promise<void> {
  const config = loadConfig();
  const client = new WacrmClient(config);

  const server = new McpServer({ name: 'propflow-mcp', version: VERSION });
  const groups = registerTools(server, client, config);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Stderr only — stdout is reserved for the MCP protocol.
  console.error(
    `PropFlow MCP server v${VERSION} ready — instance ${config.baseUrl}, ` +
      `tool groups: ${groups.join(', ')}` +
      (config.enableWrites
        ? ''
        : ' (read-only; set PROPFLOW_ENABLE_WRITES=true to allow changes)')
  );
}

main().catch((err) => {
  console.error(
    `Failed to start PropFlow MCP server: ${(err as Error).message}`
  );
  process.exit(1);
});
