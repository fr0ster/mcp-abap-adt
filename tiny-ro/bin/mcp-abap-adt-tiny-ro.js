#!/usr/bin/env node

/**
 * mcp-abap-adt-tiny-ro — the read-only tiny MCP ABAP ADT server over stdio.
 *
 * Starts the server in THIS process so stdin/stdout stay wired to the MCP protocol
 * with no intermediate layer, exactly as `mcp-abap-adt` does: the runtime's stdio `main`
 * (@mcp-abap-adt/server-runtime/stdio) with the read-only tiny tool set — the model sees the script runs and the resources; scripts reach the read-only set.
 */
const { main } = require('../dist/launcher.js');
const { launcherFailedLine } = require('@mcp-abap-adt/server-runtime/stdio');

void main().catch((err) => {
  console.error(launcherFailedLine(err));
  process.exit(1);
});
