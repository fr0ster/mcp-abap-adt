#!/usr/bin/env node

/**
 * MCP ABAP ADT — the compact command over stdio.
 *
 * Starts the server in THIS process so stdin/stdout stay wired to the MCP protocol
 * with no intermediate layer, exactly as `mcp-abap-adt` does: the runtime's stdio `main`
 * (@mcp-abap-adt/server-runtime/stdio) with the compact sets. `--set ro` (the default) serves
 * the tools that change no development object, `--set rw` every compact tool;
 * `--profile` says what the model sees of them.
 */
const { main } = require('../dist/launcher.js');
const { launcherFailedLine } = require('@mcp-abap-adt/server-runtime/stdio');

void main().catch((err) => {
  console.error(launcherFailedLine(err));
  process.exit(1);
});
