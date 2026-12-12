#!/usr/bin/env node

/**
 * mcp-abap-adt-tiny-http-ro — the read-only tiny MCP ABAP ADT server over Streamable HTTP.
 *
 * `@mcp-abap-adt/server-runtime/http`'s launcher with the read-only tiny tool set, started in this
 * process.
 */
const { main } = require('../dist/launcher.js');

void main().catch(() => {
  // Fixed words: an error's message may quote a file or a header.
  console.error('[MCP] launcher failed');
  process.exit(1);
});
