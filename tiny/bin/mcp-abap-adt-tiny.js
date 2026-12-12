#!/usr/bin/env node

/**
 * mcp-abap-adt-tiny — the tiny MCP ABAP ADT server over stdio.
 *
 * Starts the server in THIS process so stdin/stdout stay wired to the MCP protocol
 * with no intermediate layer, exactly as `mcp-abap-adt` does: the runtime's stdio `main`
 * (@mcp-abap-adt/server-runtime/stdio) with the tiny tool set — the model sees the script runs and the resources; scripts reach core's set.
 */
const { main } = require('../dist/launcher.js');
const { launcherFailedLine } = require('@mcp-abap-adt/server-runtime/stdio');

void main().catch((err) => {
  console.error(launcherFailedLine(err));
  process.exit(1);
});
