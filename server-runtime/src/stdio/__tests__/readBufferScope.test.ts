/**
 * The stdio instance's calls read through its buffer under the instance's
 * one scope (ARCHITECTURE.md "Transport Servers"; on stdio the process's
 * one instance, its destination fixed for the process): every call's
 * context carries a scope, and two calls' scopes are one. The server is built by the
 * launcher itself (`launch`, on an in-memory transport); a handler is
 * replaced by one recording the context it is called in.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { browserCallbackStrategy } from '@mcp-abap-adt/lib/auth';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { coreToolSets } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { everyTool } from '../../../../src/__tests__/helpers/everyTool';
import * as searchSourceHandler from '../../../../src/handlers/system/readonly/handleSearchSource';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import type { Entry } from '../../../../src/lib/sourceParts/readBuffer';
import { readCoreConfig } from '../config/coreParameters';
import { launch } from '../launcher.js';

const seen: HandlerContext[] = [];
// handleSearchSource replaced on the module that defines it (the search
// group reads it at call time); its other names
// stay real.
mock.method(
  searchSourceHandler,
  'handleSearchSource',
  async (context: HandlerContext) => {
    seen.push(context);
    return { isError: false, content: [{ type: 'text', text: 'recorded' }] };
  },
);

let standIn: AdtStandIn;
let root: string;
const savedEnv = { ...process.env };
beforeEach(async () => {
  resetProcessLatchForTests();
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'strategies-')));
  standIn = await adtStandIn();
  delete process.env.SAP_SYSTEM_TYPE;
  delete process.env.MCP_ENV_PATH;
});
afterEach(async () => {
  await standIn.close();
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

/** An outline entry, its response never read here. */
const OUTLINE_ENTRY: Entry = {
  kind: 'outline',
  kept: {
    response: {
      ok: true,
      getResult: () => {
        throw new Error('not read here');
      },
    },
    etag: 'm1',
    textBytes: 2,
  },
};

it("every stdio call's context carries the instance's scope, one for every call", async () => {
  seen.length = 0;
  const envFile = path.join(root, 'scope.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      'SAP_USERNAME=SCOPE_USER',
      'SAP_PASSWORD=scope-password',
      '',
    ].join('\n'),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const processLike = Object.assign(new EventEmitter(), {
    stdin: new EventEmitter(),
  });
  await launch(
    everyTool(
      readCoreConfig(
        [
          `--env-path=${envFile}`,
          `--auth-broker-path=${root}`,
          '--system-type=onprem',
        ],
        process.env,
        null,
      ),
    ),
    {
      toolSet: coreToolSets,
      program: 'mcp-abap-adt',
      version: '0.0.0-test',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: browserCallbackStrategy,
      stderr: () => {},
      exit: () => {},
      processLike,
      platform: 'linux',
      transport: serverSide,
    },
  );
  const client = new Client({ name: 'stdio-scope', version: '1.0.0' });
  await client.connect(clientSide);
  try {
    for (let call = 0; call < 2; call += 1)
      await client.callTool({
        name: 'SearchSource',
        arguments: { query: 'x', packages: ['Z'], background: false },
      });
    assert.equal(seen.length, 2);
    const [first, second] = seen.map((context) => context.readBuffer);
    assert.ok(first !== undefined && second !== undefined);
    first.keep('outline|ZCL|-', OUTLINE_ENTRY);
    assert.equal(second.outline('outline|ZCL|-'), OUTLINE_ENTRY.kept);
  } finally {
    await client.close();
  }
});
