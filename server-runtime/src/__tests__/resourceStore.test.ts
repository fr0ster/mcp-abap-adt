import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { standaloneResourceStore } from '../resourceStore.js';

it('reads a dropped script by name and picks up edits at the same URI', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mcp-test-script-folder-'));
  const alice = { system: 'E19', client: '100', user: 'ALICE' };
  const uri = 'mcp-abap://scripts/my%20script.js';
  const scripts = join(root, 'scripts');
  const path = join(scripts, 'my script.js');
  try {
    await mkdir(scripts);
    await writeFile(path, 'return 7;');
    const store = standaloneResourceStore(undefined, scripts);
    assert.deepEqual(await store.read(alice, uri), {
      uri,
      kind: 'script',
      mime_type: 'text/javascript',
      bytes: Buffer.byteLength('return 7;'),
      text: 'return 7;',
    });

    await writeFile(path, 'return 11;');
    assert.equal((await store.read(alice, uri))?.text, 'return 11;');
    assert.equal(await standaloneResourceStore().read(alice, uri), undefined);

    await writeFile(join(root, 'outside.js'), 'return 9;');
    assert.equal(
      await store.read(alice, 'mcp-abap://scripts/..%2Foutside.js'),
      undefined,
    );
    if (process.platform !== 'win32') {
      await symlink(join(root, 'outside.js'), join(scripts, 'alias.js'));
      assert.equal(
        await store.read(alice, 'mcp-abap://scripts/alias.js'),
        undefined,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('stores scripts and checkpoints apart and isolates transfer resources and callers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mcp-test-resources-'));
  const alice = { system: 'E19', client: '100', user: 'ALICE' };
  try {
    const first = standaloneResourceStore(root);
    const script = await first.write(alice, {
      kind: 'script',
      text: 'return 7',
    });
    const checkpoint = await first.write(alice, {
      kind: 'checkpoint',
      text: 'Завершено',
    });
    const transfer = await first.write(alice, {
      kind: 'transfer',
      text: 'temporary',
    });
    const scriptFile = `${script.uri.slice(script.uri.lastIndexOf('/') + 1)}.json`;
    const checkpointFile = `${checkpoint.uri.slice(checkpoint.uri.lastIndexOf('/') + 1)}.json`;
    assert.deepEqual((await readdir(root)).sort(), ['checkpoints', 'scripts']);
    assert.deepEqual(await readdir(join(root, 'scripts')), [scriptFile]);
    assert.deepEqual(await readdir(join(root, 'checkpoints')), [
      checkpointFile,
    ]);
    assert.equal((await first.read(alice, transfer.uri))?.text, 'temporary');

    const restarted = standaloneResourceStore(root);
    assert.equal(await restarted.read(alice, transfer.uri), undefined);
    assert.equal((await restarted.read(alice, script.uri))?.text, 'return 7');
    assert.equal(
      (await restarted.read(alice, checkpoint.uri))?.bytes,
      Buffer.byteLength('Завершено'),
    );
    assert.equal(
      await restarted.read({ ...alice, client: '200' }, script.uri),
      undefined,
    );
    assert.equal(
      await restarted.read({ ...alice, user: 'BOB' }, checkpoint.uri),
      undefined,
    );
    assert.equal(
      await restarted.read(alice, 'mcp-abap://resource/../package.json'),
      undefined,
    );

    await rename(
      join(root, 'checkpoints', checkpointFile),
      join(root, checkpointFile),
    );
    assert.equal(
      (await restarted.read(alice, checkpoint.uri))?.text,
      'Завершено',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
