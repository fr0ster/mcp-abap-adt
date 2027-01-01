/**
 * Streamable HTTP makes an instance per request, and an instance takes what
 * its server has selected for it: what the resource providers serve from
 * the start — the run tools' library section, the prompts, the guide pages
 * and the tool cards — is asked of them once for the server, whatever the
 * number of requests. Counted at the providers, so no clock decides. A
 * session that switches its profile selects once more, at the switch, for
 * itself alone; another server selects for itself. On core and on compact,
 * whose requests this cost the most.
 *
 * Runs in the unit suite: the real Streamable HTTP server on 127.0.0.1:0
 * beside an ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { ResourceProvider } from '@mcp-abap-adt/lib/embeddable';
import {
  fullToolSet,
  restrictedStart,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { compactToolSets } from '../../../../compact/src/launcher';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { stand } from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { launcherStart } from '../../profiles';
import { launcherResourceProviders } from '../../resourceProviders';
import { MemoryResourceStore } from '../../resourceStore';
import { StreamableHttpServer } from '../StreamableHttpServer';

/** What a start asks of the providers, by how often it was asked. */
interface Asked {
  scriptInterfaces: number;
  prompts: number;
  guidePages: number;
  toolCards: number;
}

/** The launcher's providers, each question a start asks counted. */
function counted(asked: Asked): ResourceProvider[] {
  return launcherResourceProviders({}).map((provider) => {
    const { scriptInterfaces, prompts, guidePages, toolCards } = provider;
    return {
      prefix: provider.prefix,
      list: (view) => provider.list(view),
      read: (uri, view) => provider.read(uri, view),
      ...(scriptInterfaces === undefined
        ? {}
        : {
            scriptInterfaces: (view) => {
              asked.scriptInterfaces += 1;
              return scriptInterfaces.call(provider, view);
            },
          }),
      ...(prompts === undefined
        ? {}
        : {
            prompts: (kit) => {
              asked.prompts += 1;
              return prompts.call(provider, kit);
            },
          }),
      ...(guidePages === undefined
        ? {}
        : {
            guidePages: (view) => {
              asked.guidePages += 1;
              return guidePages.call(provider, view);
            },
          }),
      ...(toolCards === undefined
        ? {}
        : {
            toolCards: (view) => {
              asked.toolCards += 1;
              return toolCards.call(provider, view);
            },
          }),
    };
  });
}

const ONCE: Asked = {
  scriptInterfaces: 1,
  prompts: 1,
  guidePages: 1,
  toolCards: 1,
};

let standIn: AdtStandIn;
before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});

interface RpcAnswer {
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** A server under the launcher's `tiny`, its switch beside it, on the counted providers. */
async function served(
  asked: Asked,
  toolSet: ToolSet = fullToolSet,
): Promise<{
  rpc(
    method: string,
    params?: Record<string, unknown>,
    handle?: string,
  ): Promise<RpcAnswer>;
  stop(): Promise<void>;
}> {
  const owner = stand().owner;
  Object.assign(owner, { resources: new MemoryResourceStore() });
  const start = launcherStart(
    {},
    toolSet,
    'http',
    { dataTools: false },
    {
      resourceTools: true,
      scriptRuns: true,
      sessionKeys: 16,
      nestingDepth: 1,
      systemType: 'onprem',
    },
    undefined,
  );
  assert.ok(!('refusal' in start));
  const { registry } = restrictedStart(
    toolSet,
    'http',
    { dataTools: false },
    undefined,
    true,
    start.options,
  );
  assert.ok(start.profileSwitch !== undefined);
  const server = new StreamableHttpServer(registry, {
    systemType: 'onprem',
    host: '127.0.0.1',
    port: 0,
    scriptRunOwner: owner,
    resourceProviders: counted(asked),
    profileSwitch: start.profileSwitch,
  });
  await server.start();
  const port = server.listeningPort();
  assert.ok(port !== undefined);
  let id = 0;
  return {
    async rpc(method, params = {}, handle) {
      id += 1;
      const response = await fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'x-sap-url': standIn.url,
          'x-sap-client': '100',
          'x-sap-login': 'START_USER',
          'x-sap-password': 'start-password',
          ...(handle === undefined ? {} : { 'x-mcp-state-handle': handle }),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      const text = await response.text();
      assert.equal(response.status, 200, text);
      const answer: RpcAnswer = JSON.parse(text);
      assert.ok(answer.error === undefined, text);
      return answer;
    },
    stop: () => server.stop(),
  };
}

const none = (): Asked => ({
  scriptInterfaces: 0,
  prompts: 0,
  guidePages: 0,
  toolCards: 0,
});

/** Each family's `rw` set, and the call that opens its long session. */
const FAMILIES = [
  ['core', fullToolSet, 'SessionOpen', {}],
  ['compact', compactToolSets.rw, 'HandlerSession', { action: 'open' }],
] as const;

describe('what the providers serve from the start of a Streamable HTTP server', () => {
  for (const [family, toolSet, opener, open] of FAMILIES) {
    it(`is selected once for the server, whatever the number of requests (${family})`, async () => {
      const asked = none();
      const http = await served(asked, toolSet);
      try {
        const tools = await http.rpc('tools/list');
        const prompts = await http.rpc('prompts/list');
        assert.deepEqual(asked, ONCE);
        for (let request = 0; request < 3; request += 1) {
          assert.deepEqual((await http.rpc('tools/list')).result, tools.result);
          assert.deepEqual(
            (await http.rpc('prompts/list')).result,
            prompts.result,
          );
          // Compact's FindTool is HandlerHelp's find_tool (spec §7).
          const found = await http.rpc(
            'tools/call',
            family === 'core'
              ? { name: 'FindTool', arguments: { query: 'class' } }
              : {
                  name: 'HandlerHelp',
                  arguments: { action: 'find_tool', query: 'class' },
                },
          );
          assert.notEqual(
            found.result?.isError,
            true,
            JSON.stringify(found.result),
          );
        }
        assert.deepEqual(asked, ONCE);
      } finally {
        await http.stop();
      }
    });

    it(`is selected once more at a profile switch, for its session alone (${family})`, async () => {
      const asked = none();
      const http = await served(asked, toolSet);
      try {
        const start = await http.rpc('tools/list');
        const opened = await http.rpc('tools/call', {
          name: opener,
          arguments: open,
        });
        const content = opened.result?.content;
        assert.ok(Array.isArray(content));
        const { state_handle: handle } = JSON.parse(String(content[0].text));
        assert.equal(typeof handle, 'string');
        assert.deepEqual(asked, ONCE);
        // Compact's switch is HandlerHelp's use_profile (spec §7).
        const switched = await http.rpc('tools/call', {
          name: family === 'core' ? 'UseProfile' : 'HandlerHelp',
          arguments: {
            ...(family === 'core' ? {} : { action: 'use_profile' }),
            name: 'read-code',
            state_handle: handle,
          },
        });
        assert.notEqual(
          switched.result?.isError,
          true,
          JSON.stringify(switched.result),
        );
        const TWICE: Asked = {
          scriptInterfaces: 2,
          prompts: 2,
          guidePages: 2,
          toolCards: 2,
        };
        assert.deepEqual(asked, TWICE);
        const inSession = await http.rpc('tools/list', {}, handle);
        assert.notDeepEqual(inSession.result, start.result);
        // Any other request is served the start's, as before the switch.
        assert.deepEqual((await http.rpc('tools/list')).result, start.result);
        assert.deepEqual(
          (await http.rpc('tools/list', {}, handle)).result,
          inSession.result,
        );
        assert.deepEqual(asked, TWICE);
      } finally {
        await http.stop();
      }
    });
  }

  it('is another server’s own', async () => {
    const [one, other] = [none(), none()];
    const servers = [await served(one), await served(other)];
    try {
      for (const http of servers) await http.rpc('tools/list');
      assert.deepEqual([one, other], [ONCE, ONCE]);
    } finally {
      for (const http of servers) await http.stop();
    }
  });
});
