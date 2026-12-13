/**
 * Native MCP resources over Streamable HTTP (spec §5; plan Review Focus 5):
 * a session is named there only by its `state_handle`, which a native
 * request cannot carry, so `resources/list` and `resources/read` serve the
 * providers' entries alone — never a written resource, the session's or a
 * global one, even with a valid `x-mcp-state-handle` header. The written
 * resources stay reachable through `ListResources` with the handle.
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0, set
 * up as its launcher sets it up but given a resource provider, beside an
 * ADT stand-in on 127.0.0.1; a resource directory in a temporary
 * directory. Nothing leaves the machine.
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fullToolSet, restrictedStart } from '@mcp-abap-adt/lib/tool-set';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../src/__tests__/helpers/adtStandIn';
import {
  fakeProvider,
  GUIDE_INDEX_URI,
  GUIDE_SCRIPT_URI,
} from '../../../src/__tests__/unit/resources/providerStand';
import { stand } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { StreamableHttpServer } from '../http/StreamableHttpServer';
import { standaloneResourceStore } from '../resourceStore';

/** MCP's "resource not found". */
const RESOURCE_NOT_FOUND = -32002;

let standIn: AdtStandIn;
let directory: string;
before(async () => {
  standIn = await adtStandIn();
  directory = await mkdtemp(join(tmpdir(), 'native-resources-'));
});
after(async () => {
  await standIn.close();
  await rm(directory, { recursive: true, force: true });
});

/** One JSON-RPC answer: its result or its error. */
interface RpcAnswer {
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** A Streamable HTTP server serving the full set, its store with a global scope, and the fake provider. */
async function served(): Promise<{
  rpc(
    method: string,
    params: Record<string, unknown>,
    handle?: string,
  ): Promise<RpcAnswer>;
  call(
    name: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  stop(): Promise<void>;
}> {
  const owner = stand().owner;
  Object.assign(owner, { resources: standaloneResourceStore({ directory }) });
  const restricted = restrictedStart(
    fullToolSet,
    'http',
    { dataTools: false },
    undefined,
    true,
  );
  const server = new StreamableHttpServer(restricted.registry, {
    systemType: 'onprem',
    host: '127.0.0.1',
    port: 0,
    scriptRunOwner: owner,
    resourceProviders: [fakeProvider()],
  });
  await server.start();
  const port = server.listeningPort();
  assert.ok(port !== undefined);
  let id = 0;
  const rpc = async (
    method: string,
    params: Record<string, unknown>,
    handle?: string,
  ): Promise<RpcAnswer> => {
    id += 1;
    const response = await fetch(`http://127.0.0.1:${port}/mcp/stream/http`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-sap-url': standIn.url,
        'x-sap-client': '100',
        'x-sap-login': 'NATIVE_USER',
        'x-sap-password': 'native-password',
        ...(handle === undefined ? {} : { 'x-mcp-state-handle': handle }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    const text = await response.text();
    assert.equal(response.status, 200, text);
    const answer: RpcAnswer = JSON.parse(text);
    return answer;
  };
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await rpc('tools/call', { name, arguments: args });
    const result = answer.result;
    assert.ok(result !== undefined, JSON.stringify(answer));
    assert.notEqual(result.isError, true, JSON.stringify(result));
    const content = result.content;
    assert.ok(Array.isArray(content));
    const first: { text?: unknown } = content[0];
    assert.equal(typeof first.text, 'string');
    return JSON.parse(String(first.text));
  };
  return { rpc, call, stop: () => server.stop() };
}

describe('native resources over Streamable HTTP', () => {
  it('list and read the providers alone, never a written resource, with a valid handle', async () => {
    const http = await served();
    let handle: string | undefined;
    try {
      const opened = await http.call('SessionOpen', {});
      handle = String(opened.state_handle);
      const session = await http.call('WriteResource', {
        state_handle: handle,
        text: 'session text',
        description: 'a session resource',
      });
      const global = await http.call('WriteResource', {
        state_handle: handle,
        text: 'return 1',
        kind: 'script',
        scope: 'global',
        description: 'a global script',
      });
      assert.equal(session.scope, 'session');
      assert.equal(global.scope, 'global');
      const listed = await http.call('ListResources', { state_handle: handle });
      const toolUris = (listed.resources as { uri: string }[]).map(
        (entry) => entry.uri,
      );
      assert.ok(toolUris.includes(String(session.uri)), toolUris.join(' '));
      assert.ok(toolUris.includes(String(global.uri)), toolUris.join(' '));

      const native = await http.rpc('resources/list', {}, handle);
      assert.ok(native.result !== undefined, JSON.stringify(native));
      const resources = native.result.resources;
      assert.ok(Array.isArray(resources));
      assert.deepEqual(
        resources.map((entry: { uri: string }) => entry.uri),
        [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI],
      );
      for (const uri of [session.uri, global.uri]) {
        const read = await http.rpc('resources/read', { uri }, handle);
        assert.equal(
          read.error?.code,
          RESOURCE_NOT_FOUND,
          JSON.stringify(read),
        );
      }
      const guide = await http.rpc(
        'resources/read',
        { uri: GUIDE_INDEX_URI },
        handle,
      );
      assert.ok(guide.result !== undefined, JSON.stringify(guide));
    } finally {
      if (handle !== undefined) {
        await http
          .call('SessionClose', { state_handle: handle })
          .catch(() => undefined);
      }
      await http.stop();
    }
  });
});
