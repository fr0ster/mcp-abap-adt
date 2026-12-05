import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
/**
 * The resource tools over Streamable HTTP (spec §1.2, §4): inside a long
 * session a call reaches the session's resources and the global ones;
 * without a `state_handle` `ReadResource` reaches the global resources and
 * the operator scripts, `ListResources` and `DiscardResource` the global
 * resources only, and `WriteResource` is refused `long_session_required`,
 * nothing kept. The handle as the argument and as the header alike.
 *
 * Runs in `npm test` over real sockets; temporary directories, no system.
 */
import { stand } from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { standaloneResourceStore } from '../../resourceStore';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
} from './shutdown/harness';

let s: HttpStand;
let root: string;

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  root = await mkdtemp(join(tmpdir(), 'mcp-test-http-resources-'));
  await mkdir(join(root, 'operator'));
  await writeFile(join(root, 'operator', 'report.js'), 'return 5;');
  const resources = standaloneResourceStore({
    directory: join(root, 'dir'),
    scriptDirectory: join(root, 'operator'),
  });
  s = await httpStand({
    server: { scriptRunOwner: Object.assign(stand().owner, { resources }) },
  });
});

afterEach(async () => {
  await turns(20);
  await s.close();
  await rm(root, { recursive: true, force: true });
  mock.restoreAll();
});

const json = (text: string): Record<string, unknown> => JSON.parse(text);

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return String(json(opened.text).state_handle);
}

const OPERATOR = 'mcp-abap://scripts/report.js';

for (const form of ['argument', 'header'] as const) {
  describe(`resources over Streamable HTTP, the handle as the ${form}`, () => {
    const inSession = (
      handle: string,
      tool: string,
      args: Record<string, unknown>,
    ) =>
      form === 'argument'
        ? s.call(tool, { ...args, state_handle: handle })
        : s.call(tool, args, {
            ...basicHeaders(s.standIn.url),
            'x-mcp-state-handle': handle,
          });

    it('without a long session: globals and operator scripts only; no write', async () => {
      const handle = await open();
      const session = json(
        (await inSession(handle, 'WriteResource', { text: 'mine' })).text,
      );
      const global = json(
        (
          await inSession(handle, 'WriteResource', {
            kind: 'checkpoint',
            text: 'shared',
          })
        ).text,
      );
      assert.equal(session.scope, 'session');
      assert.equal(global.scope, 'global');

      const listedInside = json(
        (await inSession(handle, 'ListResources', {})).text,
      ).resources;
      assert.deepEqual(listedInside, [session, global]);

      // No handle: a call outside any long session.
      const readGlobal = await s.call('ReadResource', { uri: global.uri });
      assert.equal(readGlobal.isError, false, readGlobal.text);
      assert.equal(json(readGlobal.text).text, 'shared');
      const readOperator = await s.call('ReadResource', { uri: OPERATOR });
      assert.equal(json(readOperator.text).scope, 'operator');
      const readSession = await s.call('ReadResource', { uri: session.uri });
      assert.equal(json(readSession.text).error, 'resource_not_available');
      assert.deepEqual(
        json((await s.call('ListResources', {})).text).resources,
        [global],
      );
      assert.equal(
        json((await s.call('DiscardResource', { uri: session.uri })).text)
          .error,
        'resource_not_available',
      );
      const refused = await s.call('WriteResource', { text: 'outside' });
      assert.equal(json(refused.text).error, 'long_session_required');

      // The session's own resource stayed; the global one is discarded by a
      // call outside any session.
      assert.equal(
        json(
          (await inSession(handle, 'ReadResource', { uri: session.uri })).text,
        ).text,
        'mine',
      );
      assert.deepEqual(
        json((await s.call('DiscardResource', { uri: global.uri })).text),
        { discarded: global.uri },
      );
      assert.deepEqual(
        json((await inSession(handle, 'ListResources', {})).text).resources,
        [session],
      );
    });

    it('another long session reaches the globals and none of the first one’s', async () => {
      const first = await open();
      const second = await open();
      const mine = json(
        (await inSession(first, 'WriteResource', { text: 'first' })).text,
      );
      const global = json(
        (
          await inSession(first, 'WriteResource', {
            kind: 'script',
            text: 'return 1',
          })
        ).text,
      );
      assert.deepEqual(
        json((await inSession(second, 'ListResources', {})).text).resources,
        [global],
      );
      assert.equal(
        json((await inSession(second, 'ReadResource', { uri: mine.uri })).text)
          .error,
        'resource_not_available',
      );
    });
  });
}
