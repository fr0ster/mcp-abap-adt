#!/usr/bin/env node

/**
 * mcp-abap-adt — the MCP ABAP ADT server over stdio, its set and profile chosen by --set and --profile.
 *
 * NOTE: Using direct require() instead of spawn() to ensure proper stdio handling.
 * spawn() with stdio: 'inherit' can cause issues with MCP protocol
 * because the parent process becomes an unnecessary intermediate layer.
 *
 * The launcher is required and started in THIS process, so stdin/stdout stay
 * wired to the MCP protocol with no intermediate layer. It starts nothing on
 * import: `main` is called here with the two sets this command serves, and a
 * sibling command (@mcp-abap-adt/compact) calls the same `main` with its own.
 * The launcher is @mcp-abap-adt/server-runtime's; the version is core's own.
 */
const {
  main,
  launcherFailedLine,
} = require('@mcp-abap-adt/server-runtime/stdio');
const { CORE_VERSION, CORE_PACKAGE } = require('../dist/coreVersion.js');
const { coreToolSets } = require('@mcp-abap-adt/lib/tool-set');

void main({
  toolSet: coreToolSets,
  program: 'mcp-abap-adt',
  version: CORE_VERSION,
  packageName: CORE_PACKAGE,
}).catch((err) => {
  console.error(launcherFailedLine(err));
  process.exit(1);
});
