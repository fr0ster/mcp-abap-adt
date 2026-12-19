/**
 * Plain-node scenario for `modernEraStdio.test.ts`: the core stdio binary
 * as a client starts it — the stdio launcher's `main` with the full tool
 * set, on this process's own stdin, stdout, arguments and environment. The
 * test owns this process's streams as an MCP client does.
 */
import { coreToolSets } from '@mcp-abap-adt/lib/tool-set';
import { main } from '../../../stdio/launcher';

void main({
  toolSet: coreToolSets,
  program: 'mcp-abap-adt',
  version: '0.0.0-test',
  packageName: '@mcp-abap-adt/core',
}).catch(() => {
  process.stderr.write('[scenario] the launcher failed\n');
  process.exit(1);
});
