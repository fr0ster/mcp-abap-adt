/**
 * The instructions our launchers' servers send at initialize (spec §5):
 * they name the run tool of the set's family, resolved once from the
 * registry the launcher builds — `RunScript` on the core sets,
 * `HandlerScriptRun` on the compact ones.
 *
 * Runs in `npm test`: stdio over an in-memory transport, Streamable HTTP on
 * 127.0.0.1:0 beside an ADT stand-in on 127.0.0.1; nothing leaves the
 * machine.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { after, afterEach, before, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  compactToolSetOf,
  fullToolSet,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../src/__tests__/helpers/adtStandIn';
import { clientTransport } from '../../../src/__tests__/helpers/clientTransport';
import { startOfSet } from '../../../src/__tests__/helpers/tinySets';
import { readHttpConfig } from '../http/config/httpParameters';
import { launch as launchHttp } from '../http/launcher';
import { readCoreConfig } from '../stdio/config/coreParameters';
import { launch as launchStdio } from '../stdio/launcher';

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

let standIn: AdtStandIn;
before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

function cleanEnv(): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = {
    ...clean,
    SAP_SYSTEM_TYPE: 'onprem',
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
  };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** The opening line of the instructions the stdio launcher of `toolSet` sends. */
async function stdioOpening(toolSet: ToolSet): Promise<string> {
  cleanEnv();
  const exits: number[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await launchStdio(
    readCoreConfig(startOfSet(toolSet).argv, process.env, null),
    {
      toolSet: startOfSet(toolSet).toolSet,
      program: 'instructions-stdio',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/core',
    },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: () => {},
      exit: (code) => {
        exits.push(code);
      },
      processLike: processLike(),
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, []);
  const client = new Client({ name: 'instructions', version: '1' });
  await client.connect(clientSide);
  try {
    return (client.getInstructions() ?? '').split('\n')[0] ?? '';
  } finally {
    await client.close();
  }
}

describe("the launchers' instructions name the set's family", () => {
  it('stdio: RunScript on core, HandlerScriptRun on compact', async () => {
    const core = await stdioOpening(fullToolSet);
    assert.ok(core.includes('RunScript'), core);
    assert.equal(core.includes('HandlerScriptRun'), false);
    const compact = await stdioOpening(compactSet);
    assert.ok(compact.includes('HandlerScriptRun'), compact);
    assert.equal(compact.includes('RunScript'), false);
  });

  it('Streamable HTTP: HandlerScriptRun on compact', async () => {
    cleanEnv();
    const exits: number[] = [];
    const server = await launchHttp(
      readHttpConfig(
        ['--host=127.0.0.1', '--port=0', ...startOfSet(compactSet).argv],
        process.env,
        null,
      ),
      {
        toolSet: startOfSet(compactSet).toolSet,
        program: 'instructions-http',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/compact-http',
      },
      {
        stderr: () => {},
        exit: (code) => exits.push(code),
        processLike: processLike(),
      },
    );
    assert.ok(server !== undefined, `the HTTP launcher exited: ${exits}`);
    const port = server.listeningPort();
    assert.ok(port !== undefined);
    const client = new Client({ name: 'instructions-http', version: '1' });
    try {
      await client.connect(
        clientTransport(
          new StreamableHTTPClientTransport(
            new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
            {
              requestInit: {
                headers: {
                  'x-sap-url': standIn.url,
                  'x-sap-client': '100',
                  'x-sap-login': 'INSTRUCTIONS_USER',
                  'x-sap-password': 'instructions-password',
                },
              },
            },
          ),
        ),
      );
      const opening = (client.getInstructions() ?? '').split('\n')[0] ?? '';
      assert.ok(opening.includes('HandlerScriptRun'), opening);
      assert.equal(opening.includes('RunScript'), false);
    } finally {
      await client.close();
      await server.stop();
    }
  });
});
