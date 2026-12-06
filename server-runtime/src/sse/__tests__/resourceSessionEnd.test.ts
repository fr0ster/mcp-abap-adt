/**
 * The SSE host's own live-key registry (none given) holds the script-run
 * owner's resource store (spec §2.3, ruling c): a session resource written
 * on an SSE connection is dropped when the connection — the long session —
 * closes; a global one stays.
 *
 * Runs in `npm test` over real sockets; temporary directories, no system.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, it, mock } from 'node:test';
import type { IResourceStore } from '@mcp-abap-adt/lib/embeddable';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import { stand } from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { standaloneResourceStore } from '../../resourceStore';
import { type SseStand, sseStand, turns } from './shutdown/harness';

let s: SseStand;
let root: string;
let inner: IResourceStore;
let writtenWith: SessionKey[];

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  root = await mkdtemp(join(tmpdir(), 'mcp-test-sse-resources-'));
  inner = standaloneResourceStore({ directory: join(root, 'dir') });
  writtenWith = [];
  const resources: IResourceStore = {
    write: (key, input) => {
      writtenWith.push(key);
      return inner.write(key, input);
    },
    read: (key, uri) => inner.read(key, uri),
    list: (key) => inner.list(key),
    discard: (key, uri) => inner.discard(key, uri),
    endSession: (key) => inner.endSession(key),
  };
  s = await sseStand({
    server: { scriptRunOwner: Object.assign(stand().owner, { resources }) },
  });
});

afterEach(async () => {
  mock.restoreAll();
  await s.close();
  await rm(root, { recursive: true, force: true });
});

it('the connection’s close drops its session resources; the global ones stay', async () => {
  const connection = await s.open();
  await connection.call('WriteResource', { text: 'session' }, 1);
  assert.equal((await connection.answer(1)).isError, false);
  await connection.call('WriteResource', { kind: 'script', text: 'g' }, 2);
  const global = await connection.answer(2);
  assert.equal(global.isError, false);
  const globalUri = JSON.parse(global.text).uri;
  const [key] = writtenWith;
  assert.ok(key !== undefined);
  assert.equal((await inner.list(key)).length, 2);

  connection.close();
  let left = await inner.list(key);
  for (let i = 0; i < 500 && left.length !== 1; i += 1) {
    await turns(5);
    left = await inner.list(key);
  }
  assert.deepEqual(
    left.map((ref) => ref.uri),
    [globalUri],
  );
});
