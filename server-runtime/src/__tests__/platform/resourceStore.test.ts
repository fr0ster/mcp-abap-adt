/**
 * The launchers' resource store (spec §3, §11 "Resources"): session
 * resources in memory under the session key, global resources on disk under
 * `MCP_RESOURCE_DIR`, operator scripts read only. Nothing expires and
 * nothing is counted; the one bound is the size of one resource. The global
 * directory keeps its confinement on every operation: a link, a FIFO, a
 * directory, an oversized file, a record whose header does not match and
 * invalid UTF-8 are not available; a directory swapped for a link (or for
 * another directory) between two calls makes the store unavailable.
 *
 * Runs in `npm test`: temporary directories only, nothing leaves the
 * process.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fsPromises, {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  type IResourceStore,
  RESOURCE_MAX_MB_LIMIT,
  type ResourceInput,
  type ResourceReference,
  type ResourceRefused,
  type ResourceTooLarge,
  recordMaxBytes,
  resourceMaxMbRefusal,
} from '@mcp-abap-adt/lib/embeddable';
import { LiveSessionKeys, type SessionKey } from '@mcp-abap-adt/lib/state';
import {
  FileResourceStore,
  GLOBAL_RESOURCE_SCOPE,
  MemoryResourceStore,
  RESOURCE_DIRECTORY_REFUSAL_WORDS,
  ResourceDirectoryRefusal,
  SESSION_RESOURCE_SCOPE,
  standaloneResourceStore,
} from '../../resourceStore.js';

const MiB = 1024 * 1024;
const posix = process.platform !== 'win32';

const keys = new LiveSessionKeys();
const alice: SessionKey = keys.begin();
const bob: SessionKey = keys.begin();

function written(
  answer: ResourceReference | ResourceTooLarge | ResourceRefused,
): ResourceReference {
  assert.ok(!('refused' in answer), 'the write was refused');
  return answer;
}

const idOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-resources-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('session resources (memory)', () => {
  it('are the session key’s alone: another key and no key see nothing', async () => {
    const store = new MemoryResourceStore();
    const ref = written(
      await store.write(alice, { kind: 'transfer', text: 'mine' }),
    );
    assert.equal(ref.scope, 'session');
    assert.equal((await store.read(alice, ref.uri))?.text, 'mine');
    assert.equal(await store.read(bob, ref.uri), undefined);
    assert.equal(await store.read(undefined, ref.uri), undefined);
    assert.deepEqual(await store.list(bob), []);
    assert.equal(await store.discard(bob, ref.uri), false);
    assert.deepEqual(await store.list(alice), [ref]);
  });

  it('nothing expires: the clock moves on a year and every resource stays', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    const store = standaloneResourceStore({ directory: root });
    const transfer = written(
      await store.write(alice, { kind: 'transfer', text: 'kept' }),
    );
    const script = written(
      await store.write(alice, { kind: 'script', text: 'return 1' }),
    );
    t.mock.timers.tick(365 * 24 * 60 * 60 * 1000);
    assert.equal((await store.read(alice, transfer.uri))?.text, 'kept');
    assert.equal((await store.read(bob, script.uri))?.text, 'return 1');
  });

  it('there is no count or total: past 1,024 records and past 64 MiB, every write is kept', async () => {
    const store = new MemoryResourceStore();
    const big = 'x'.repeat(4 * MiB);
    const refs: ResourceReference[] = [];
    for (let i = 0; i < 17; i += 1) {
      refs.push(
        written(await store.write(alice, { kind: 'transfer', text: big })),
      );
    }
    for (let i = 0; i < 1100; i += 1) {
      refs.push(
        written(await store.write(alice, { kind: 'transfer', text: `${i}` })),
      );
    }
    assert.equal((await store.list(alice)).length, 1117);
    const first = refs[0];
    assert.ok(first !== undefined);
    assert.equal((await store.read(alice, first.uri))?.bytes, 4 * MiB);
  });

  it('a discard and the session’s end drop session resources; globals stay', async () => {
    const store = standaloneResourceStore({ directory: root });
    const one = written(
      await store.write(alice, { kind: 'transfer', text: '1' }),
    );
    const two = written(
      await store.write(alice, { kind: 'transfer', text: '2' }),
    );
    const global = written(
      await store.write(alice, { kind: 'checkpoint', text: 'g' }),
    );
    assert.equal(global.scope, 'global');
    assert.equal(await store.discard(alice, one.uri), true);
    assert.equal(await store.read(alice, one.uri), undefined);
    await store.endSession(alice);
    assert.equal(await store.read(alice, two.uri), undefined);
    assert.deepEqual(await store.list(alice), [global]);
    assert.equal((await store.read(bob, global.uri))?.text, 'g');
  });
});

describe('the bound of one resource', () => {
  it('is 4 MiB by default: 4 MiB is kept, one byte more is refused too-large', async () => {
    for (const store of [
      new MemoryResourceStore(),
      standaloneResourceStore({ directory: root }),
    ]) {
      const kind = store instanceof MemoryResourceStore ? 'transfer' : 'script';
      written(await store.write(alice, { kind, text: 'x'.repeat(4 * MiB) }));
      assert.deepEqual(
        await store.write(alice, { kind, text: 'x'.repeat(4 * MiB + 1) }),
        { refused: 'too-large', maxMegabytes: 4 },
      );
    }
    // UTF-8 bytes, not characters: 2-byte characters reach the bound at half.
    assert.deepEqual(
      await new MemoryResourceStore().write(alice, {
        kind: 'transfer',
        text: 'é'.repeat(2 * MiB + 1),
      }),
      { refused: 'too-large', maxMegabytes: 4 },
    );
  });

  it('a raised bound keeps a larger text, also on disk', async () => {
    const store = standaloneResourceStore({ directory: root, maxMegabytes: 5 });
    const ref = written(
      await store.write(alice, {
        kind: 'script',
        text: 'y'.repeat(4 * MiB + 1),
      }),
    );
    assert.equal((await store.read(bob, ref.uri))?.bytes, 4 * MiB + 1);
    assert.deepEqual(
      await store.write(alice, {
        kind: 'transfer',
        text: 'y'.repeat(5 * MiB + 1),
      }),
      { refused: 'too-large', maxMegabytes: 5 },
    );
  });

  it('a value below 4, a fraction or one above the representable limit is refused', () => {
    for (const maxMegabytes of [3, 0, -4, 4.5, RESOURCE_MAX_MB_LIMIT + 1]) {
      assert.throws(
        () => new MemoryResourceStore({ maxMegabytes }),
        (error: unknown) =>
          error instanceof RangeError &&
          error.message === resourceMaxMbRefusal('maxMegabytes'),
      );
    }
    new MemoryResourceStore({ maxMegabytes: RESOURCE_MAX_MB_LIMIT });
  });

  it('the limit is the largest bound whose record size is a safe integer', () => {
    assert.ok(
      Number.isSafeInteger(recordMaxBytes(RESOURCE_MAX_MB_LIMIT * MiB)),
    );
    assert.ok(
      !Number.isSafeInteger(recordMaxBytes((RESOURCE_MAX_MB_LIMIT + 1) * MiB)),
    );
  });

  it('an input outside the domain is thrown, nothing kept', async () => {
    const store = new MemoryResourceStore();
    for (const input of [
      { kind: 'other', text: 'x' },
      { kind: 'transfer', text: 7 },
      { kind: 'transfer', text: 'x', mime_type: '' },
      { kind: 'transfer', text: 'x', mime_type: 'm'.repeat(128) },
    ]) {
      // An embedder's value, outside the types on purpose.
      const outside: ResourceInput = JSON.parse(JSON.stringify(input));
      await assert.rejects(store.write(alice, outside));
    }
    assert.deepEqual(await store.list(alice), []);
  });
});

/** A record file as the store writes one: `{owner, record}`. */
async function recordFile(
  kind: 'scripts' | 'checkpoints',
  id: string,
  record: Record<string, unknown>,
  owner: unknown = null,
): Promise<string> {
  await mkdir(join(root, kind), { recursive: true });
  const path = join(root, kind, `${id}.json`);
  await writeFile(path, JSON.stringify({ owner, record }));
  return path;
}

const ID = '0123456789abcdef0123456789abcdef';
const URI = `mcp-abap://resource/${ID}`;
const valid = (text = 'return 26') => ({
  uri: URI,
  kind: 'script',
  mime_type: 'text/javascript',
  bytes: Buffer.byteLength(text),
  text,
});

describe('global resources (MCP_RESOURCE_DIR)', () => {
  it('keeps the 26.5.0 layout, writes owner null, mode 0600, and is read, listed and discarded by any caller', async () => {
    const store = standaloneResourceStore({ directory: root });
    const script = written(
      await store.write(alice, { kind: 'script', text: 'return 7' }),
    );
    const checkpoint = written(
      await store.write(alice, { kind: 'checkpoint', text: 'Завершено' }),
    );
    assert.deepEqual((await readdir(root)).sort(), ['checkpoints', 'scripts']);
    assert.deepEqual(await readdir(join(root, 'scripts')), [
      `${idOf(script.uri)}.json`,
    ]);
    const onDisk = JSON.parse(
      await readFile(
        join(root, 'checkpoints', `${idOf(checkpoint.uri)}.json`),
        'utf8',
      ),
    );
    assert.equal(onDisk.owner, null);
    assert.deepEqual(Object.keys(onDisk.record), [
      'uri',
      'kind',
      'mime_type',
      'bytes',
      'text',
    ]);
    if (posix) {
      const mode = (
        await stat(join(root, 'scripts', `${idOf(script.uri)}.json`))
      ).mode;
      assert.equal(mode & 0o077, 0);
    }
    for (const caller of [alice, bob, undefined]) {
      assert.equal((await store.read(caller, script.uri))?.scope, 'global');
      assert.deepEqual(
        (await store.list(caller)).map((ref) => ref.uri).sort(),
        [script.uri, checkpoint.uri].sort(),
      );
    }
    assert.equal(await store.discard(undefined, script.uri), true);
    assert.equal(await store.discard(bob, checkpoint.uri), true);
    assert.deepEqual(await store.list(alice), []);
    assert.deepEqual(await readdir(join(root, 'scripts')), []);
  });

  it('a 26.5.0 record with an owner key is read by any caller', async () => {
    new FileResourceStore(root);
    await recordFile('scripts', ID, valid(), 'a'.repeat(64));
    const store = standaloneResourceStore({ directory: root });
    for (const caller of [alice, bob, undefined]) {
      assert.equal((await store.read(caller, URI))?.text, 'return 26');
    }
    assert.deepEqual(
      (await store.list(undefined)).map((ref) => ref.scope),
      ['global'],
    );
  });

  it('another directory at restart: that directory’s records only', async () => {
    const first = standaloneResourceStore({ directory: join(root, 'one') });
    const kept = written(
      await first.write(alice, { kind: 'script', text: '1' }),
    );
    const second = standaloneResourceStore({ directory: join(root, 'two') });
    assert.equal(await second.read(alice, kept.uri), undefined);
    assert.deepEqual(await second.list(alice), []);
    const again = standaloneResourceStore({ directory: join(root, 'one') });
    assert.equal((await again.read(bob, kept.uri))?.text, '1');
  });

  it('only the subdirectories: a record at the directory’s root is not read', async () => {
    const store = new FileResourceStore(root);
    await writeFile(
      join(root, `${ID}.json`),
      JSON.stringify({ owner: null, record: valid() }),
    );
    assert.equal(await store.read(URI), undefined);
    assert.deepEqual(await store.list(), []);
  });

  it('an id that is not 32 lowercase hex builds no path', async () => {
    const store = new FileResourceStore(root);
    await recordFile('scripts', ID, valid());
    for (const uri of [
      URI.toUpperCase(),
      `mcp-abap://resource/${ID.toUpperCase()}`,
      `mcp-abap://resource/../scripts/${ID.slice(10)}`,
      `${URI}x`,
    ]) {
      assert.equal(await store.read(uri), undefined);
      assert.equal(await store.discard(uri), false);
    }
  });

  it('a link, a directory, a FIFO in an entry’s place are not available, and stay', async () => {
    const store = new FileResourceStore(root);
    const outside = join(root, 'outside.json');
    await writeFile(outside, JSON.stringify({ owner: null, record: valid() }));
    await mkdir(join(root, 'scripts'));
    const entry = join(root, 'scripts', `${ID}.json`);
    if (posix) {
      await symlink(outside, entry);
      assert.equal(await store.read(URI), undefined);
      assert.equal(await store.discard(URI), false);
      assert.deepEqual(await store.list(), []);
      await rm(entry);
      execFileSync('mkfifo', [entry]);
      // Opened, a FIFO with no writer would block the read for ever.
      assert.equal(await store.read(URI), undefined);
      assert.deepEqual(await store.list(), []);
      await rm(entry);
    }
    await mkdir(entry);
    assert.equal(await store.read(URI), undefined);
    assert.equal(await store.discard(URI), false);
    assert.deepEqual(await readdir(join(root, 'scripts')), [`${ID}.json`]);
  });

  it('an oversized file is not available and is not read', async () => {
    const store = new FileResourceStore(root);
    // A valid record padded past RECORD_MAX with whitespace: still valid
    // JSON, so only the size check keeps it out.
    const path = await recordFile('scripts', ID, valid());
    const padded = Buffer.alloc(store.recordMax + 1, 0x20);
    (await readFile(path)).copy(padded);
    await writeFile(path, padded);
    assert.equal((await stat(path)).size, store.recordMax + 1);
    assert.equal(await store.read(URI), undefined);
    assert.equal(await store.discard(URI), false);
    assert.deepEqual(await store.list(), []);
    assert.equal((await stat(path)).size, store.recordMax + 1);
  });

  it('a record of exactly RECORD_MAX is read', async () => {
    const store = new FileResourceStore(root);
    const path = await recordFile('scripts', ID, valid());
    const padded = Buffer.alloc(store.recordMax, 0x20);
    (await readFile(path)).copy(padded);
    await writeFile(path, padded);
    assert.equal((await store.read(URI))?.text, 'return 26');
  });

  it('a header whose uri, bytes, kind or text does not match is not available, and stays', async () => {
    const store = new FileResourceStore(root);
    const other = '00000000000000000000000000000000';
    for (const record of [
      { ...valid(), uri: `mcp-abap://resource/${other}` },
      { ...valid(), bytes: 3 },
      { ...valid(), kind: 'transfer' },
      { ...valid(), mime_type: 'm'.repeat(128) },
      { ...valid(), text: 7 },
    ]) {
      await recordFile('scripts', ID, record);
      assert.equal(await store.read(URI), undefined);
      assert.equal(await store.discard(URI), false);
      assert.deepEqual(await store.list(), []);
    }
    assert.deepEqual(await readdir(join(root, 'scripts')), [`${ID}.json`]);
  });

  it('a text over the bound is not available though its header matches', async () => {
    const store = new FileResourceStore(root);
    await recordFile('scripts', ID, valid('z'.repeat(4 * MiB + 1)));
    assert.equal(await store.read(URI), undefined);
  });

  it('invalid UTF-8 is not available', async () => {
    const store = new FileResourceStore(root);
    // The text holds a lone 0xFF byte; decoded leniently it would read as
    // U+FFFD, whose 3 bytes the header states — only the UTF-8 check refuses it.
    const json = JSON.stringify({
      owner: null,
      record: { ...valid('a�b'), text: 'a#b' },
    });
    const bytes = Buffer.from(json, 'utf8');
    bytes[bytes.indexOf('a#b') + 1] = 0xff;
    await mkdir(join(root, 'scripts'));
    await writeFile(join(root, 'scripts', `${ID}.json`), bytes);
    assert.equal(await store.read(URI), undefined);
    assert.deepEqual(await store.list(), []);
  });

  it('a discard removes only a valid record of the store', async () => {
    const store = new FileResourceStore(root);
    await mkdir(join(root, 'scripts'));
    await writeFile(join(root, 'scripts', `${ID}.json`), 'not a record');
    assert.equal(await store.discard(URI), false);
    assert.deepEqual(await readdir(join(root, 'scripts')), [`${ID}.json`]);
  });

  it('a directory that is a link is refused at construction, naming no path', async () => {
    if (!posix) return;
    const real = join(root, 'real');
    await mkdir(real);
    await symlink(real, join(root, 'alias'));
    assert.throws(
      () => new FileResourceStore(join(root, 'alias')),
      (error: unknown) =>
        error instanceof ResourceDirectoryRefusal &&
        error.message === RESOURCE_DIRECTORY_REFUSAL_WORDS,
    );
    await mkdir(join(root, 'linked'));
    await symlink(real, join(root, 'linked', 'scripts'));
    assert.throws(
      () => new FileResourceStore(join(root, 'linked')),
      ResourceDirectoryRefusal,
    );
    await writeFile(join(root, 'file'), '');
    assert.throws(
      () => new FileResourceStore(join(root, 'file')),
      ResourceDirectoryRefusal,
    );
  });

  it('a list skips an entry it cannot read; a read of it is unavailable', async () => {
    // Permissions do not hold for root.
    if (!posix || process.getuid?.() === 0) return;
    const store = new FileResourceStore(root);
    const kept = written(await store.write({ kind: 'script', text: 'kept' }));
    const locked = written(
      await store.write({ kind: 'script', text: 'locked' }),
    );
    const path = join(root, 'scripts', `${idOf(locked.uri)}.json`);
    await chmod(path, 0o000);
    try {
      assert.deepEqual(await store.list(), [kept]);
      await assert.rejects(store.read(locked.uri));
    } finally {
      await chmod(path, 0o600);
    }
  });

  it('a configured `link/..` keeps the meaning the file system gives it', async () => {
    if (!posix) return;
    const elsewhere = join(root, 'elsewhere');
    await mkdir(join(elsewhere, 'inner'), { recursive: true });
    await mkdir(join(root, 'here'));
    await symlink(join(elsewhere, 'inner'), join(root, 'here', 'link'));
    // Lexically `<root>/here`; through the link, `<root>/elsewhere`.
    const configured = `${join(root, 'here', 'link')}/..`;
    const store = new FileResourceStore(configured);
    const ref = written(await store.write({ kind: 'script', text: 'x' }));
    assert.deepEqual(await readdir(join(elsewhere, 'scripts')), [
      `${idOf(ref.uri)}.json`,
    ]);
    assert.deepEqual((await readdir(join(root, 'here'))).sort(), ['link']);
  });

  it('creates the directory when missing, and a subdirectory at its first write, mode 0700', async () => {
    const directory = join(root, 'a', 'b');
    const store = new FileResourceStore(directory);
    assert.deepEqual(await readdir(directory), []);
    written(await store.write({ kind: 'script', text: 'x' }));
    assert.deepEqual(await readdir(directory), ['scripts']);
    for (const path of [directory, join(directory, 'scripts')]) {
      const info = await stat(path);
      assert.ok(info.isDirectory());
      if (posix) assert.equal(info.mode & 0o077, 0);
    }
  });
});

/** The kinds of a user's own guides, profiles and prompts: directory, MIME type. */
const OWN_KINDS = [
  ['guide', 'guides', 'text/markdown'],
  ['profile', 'profiles', 'application/yaml'],
  ['prompt', 'prompts', 'text/markdown'],
] as const;

describe('own guides, profiles and prompts', () => {
  for (const [kind, subdirectory, mimeType] of OWN_KINDS) {
    it(`${kind}: written, listed, read and discarded in the session, the writer's alone`, async () => {
      const directory = join(root, 'dir');
      for (const store of [
        new MemoryResourceStore(),
        standaloneResourceStore({ directory }),
      ]) {
        const ref = written(
          await store.write(alice, { kind, text: 'own', scope: 'session' }),
        );
        assert.equal(ref.kind, kind);
        assert.equal(ref.scope, 'session');
        assert.equal(ref.mime_type, mimeType);
        assert.deepEqual(await store.list(alice), [ref]);
        assert.deepEqual(await store.list(bob), []);
        assert.equal((await store.read(alice, ref.uri))?.text, 'own');
        assert.equal(await store.read(bob, ref.uri), undefined);
        assert.equal(await store.discard(bob, ref.uri), false);
        assert.equal(await store.discard(alice, ref.uri), true);
        assert.deepEqual(await store.list(alice), []);
      }
      // A session's resource makes no directory.
      assert.deepEqual(await readdir(directory), []);
    });

    it(`${kind}: global on disk in ${subdirectory}/, made at the first write, reached by any caller and after a restart`, async () => {
      const store = standaloneResourceStore({ directory: root });
      assert.deepEqual(await store.list(undefined), []);
      assert.equal(await store.read(alice, URI), undefined);
      assert.equal(await store.discard(alice, URI), false);
      assert.deepEqual(await readdir(root), []);
      const ref = written(
        await store.write(alice, { kind, text: 'own', description: 'mine' }),
      );
      assert.equal(ref.scope, 'global');
      assert.equal(ref.mime_type, mimeType);
      assert.deepEqual(await readdir(root), [subdirectory]);
      assert.deepEqual(await readdir(join(root, subdirectory)), [
        `${idOf(ref.uri)}.json`,
      ]);
      if (posix) {
        const directory = await stat(join(root, subdirectory));
        assert.equal(directory.mode & 0o777, 0o700);
      }
      const restarted = standaloneResourceStore({ directory: root });
      for (const reader of [store, restarted]) {
        for (const caller of [alice, bob, undefined]) {
          assert.deepEqual(await reader.list(caller), [ref]);
          assert.deepEqual(await reader.read(caller, ref.uri), {
            ...ref,
            text: 'own',
          });
        }
      }
      assert.equal(await restarted.discard(undefined, ref.uri), true);
      assert.deepEqual(await store.list(alice), []);
    });

    it(`${kind}: first writes at the same time are all kept`, async () => {
      const store = new FileResourceStore(root);
      const refs = await Promise.all(
        ['1', '2', '3', '4'].map(async (text) =>
          written(await store.write({ kind, text })),
        ),
      );
      assert.deepEqual(
        (await store.list()).map((ref) => ref.uri).sort(),
        refs.map((ref) => ref.uri).sort(),
      );
    });

    it(`${kind}: two servers write the first one at the same time, and each reads both`, async () => {
      const stores = [new FileResourceStore(root), new FileResourceStore(root)];
      const refs = await Promise.all(
        stores.map(async (store, at) =>
          written(await store.write({ kind, text: `${at}` })),
        ),
      );
      const uris = refs.map((ref) => ref.uri).sort();
      for (const store of stores) {
        assert.deepEqual(
          (await store.list()).map((ref) => ref.uri).sort(),
          uris,
        );
        for (const [at, ref] of refs.entries()) {
          assert.equal((await store.read(ref.uri))?.text, `${at}`);
        }
      }
    });

    it(`${kind}: a directory another server made after this one's start is read`, async () => {
      const first = new FileResourceStore(root);
      const ref = written(
        await new FileResourceStore(root).write({ kind, text: 'own' }),
      );
      assert.deepEqual(await first.list(), [ref]);
      assert.equal((await first.read(ref.uri))?.text, 'own');
    });

    it(`${kind}: ${subdirectory}/ a link stops the start; one made later is never followed`, async () => {
      if (!posix) return;
      const elsewhere = join(root, 'elsewhere');
      const ref = written(
        await new FileResourceStore(elsewhere).write({ kind, text: 'x' }),
      );
      const directory = join(root, 'dir');
      const store = new FileResourceStore(directory);
      await symlink(
        join(elsewhere, subdirectory),
        join(directory, subdirectory),
      );
      assert.throws(
        () => new FileResourceStore(directory),
        ResourceDirectoryRefusal,
      );
      await assert.rejects(store.read(ref.uri));
      await assert.rejects(store.list());
      await assert.rejects(store.discard(ref.uri));
      await assert.rejects(store.write({ kind, text: 'y' }));
      assert.deepEqual(await readdir(join(elsewhere, subdirectory)), [
        `${idOf(ref.uri)}.json`,
      ]);
    });

    it(`${kind}: ${subdirectory}/ swapped for another directory after its first write is refused`, async () => {
      const store = new FileResourceStore(root);
      const ref = written(await store.write({ kind, text: 'x' }));
      await rename(join(root, subdirectory), join(root, 'old'));
      await mkdir(join(root, subdirectory));
      await assert.rejects(store.read(ref.uri));
      await assert.rejects(store.list());
      await assert.rejects(store.write({ kind, text: 'y' }));
      assert.deepEqual(await readdir(join(root, subdirectory)), []);
    });

    it(`${kind}: ${subdirectory}/ there at start and swapped before the first operation is refused`, async () => {
      const ref = written(
        await new FileResourceStore(root).write({ kind, text: 'x' }),
      );
      const store = new FileResourceStore(root);
      await rename(join(root, subdirectory), join(root, 'old'));
      await mkdir(join(root, subdirectory));
      await assert.rejects(store.list());
      await assert.rejects(store.read(ref.uri));
    });
  }

  it('a read-only directory of 26.5 starts, lists and reads as before; a write of a new kind fails and makes nothing', async () => {
    // Permissions do not hold for root.
    if (!posix || process.getuid?.() === 0) return;
    await mkdir(join(root, 'scripts'));
    await mkdir(join(root, 'checkpoints'));
    await recordFile('scripts', ID, valid(), 'a'.repeat(64));
    await chmod(root, 0o500);
    try {
      const store = standaloneResourceStore({ directory: root });
      assert.deepEqual(
        (await store.list(undefined)).map((ref) => ref.uri),
        [URI],
      );
      assert.equal((await store.read(undefined, URI))?.text, 'return 26');
      for (const [kind] of OWN_KINDS) {
        await assert.rejects(store.write(alice, { kind, text: 'x' }));
      }
      assert.deepEqual((await readdir(root)).sort(), [
        'checkpoints',
        'scripts',
      ]);
    } finally {
      await chmod(root, 0o700);
    }
  });

  it('old and new kinds on disk are listed together; one discarded, the rest stay', async () => {
    const store = standaloneResourceStore({ directory: root });
    let refs: ResourceReference[] = [];
    for (const kind of GLOBAL_RESOURCE_SCOPE.kinds) {
      refs.push(written(await store.write(alice, { kind, text: kind })));
    }
    const sorted = (uris: readonly { uri: string }[]) =>
      uris.map((ref) => ref.uri).sort();
    assert.deepEqual(sorted(await store.list(bob)), sorted(refs));
    for (const gone of ['checkpoint', 'profile']) {
      const ref = refs.find((each) => each.kind === gone);
      assert.ok(ref !== undefined, `no ${gone} was written`);
      refs = refs.filter((each) => each !== ref);
      assert.equal(await store.discard(bob, ref.uri), true);
      assert.equal(await store.read(bob, ref.uri), undefined);
      assert.deepEqual(sorted(await store.list(bob)), sorted(refs));
      for (const kept of refs) {
        assert.equal((await store.read(bob, kept.uri))?.text, kept.kind);
      }
    }
  });

  it('a record is written whole under another name and then renamed: no moment shows half of it', async (t) => {
    const store = new FileResourceStore(root);
    written(await store.write({ kind: 'profile', text: 'first' }));
    const { rename: realRename } = fsPromises;
    const seen: string[][] = [];
    t.mock.method(
      fsPromises,
      'rename',
      async (...args: Parameters<typeof realRename>) => {
        seen.push(await readdir(join(root, 'profiles')));
        assert.deepEqual(await store.broken('profile'), []);
        assert.equal((await store.list()).length, 1);
        const whole = JSON.parse(await readFile(String(args[0]), 'utf8'));
        assert.equal(whole.record.text, 'second');
        return realRename(...args);
      },
    );
    const ref = written(await store.write({ kind: 'profile', text: 'second' }));
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.includes(`${idOf(ref.uri)}.json`), false);
    assert.deepEqual(
      (await readdir(join(root, 'profiles'))).every((name) =>
        name.endsWith('.json'),
      ),
      true,
    );
    assert.equal((await store.read(ref.uri))?.text, 'second');
  });

  it('a write that fails leaves no record and no file', async (t) => {
    const store = new FileResourceStore(root);
    written(await store.write({ kind: 'profile', text: 'first' }));
    const { open: realOpen } = fsPromises;
    t.mock.method(
      fsPromises,
      'open',
      async (...args: Parameters<typeof realOpen>) => {
        const handle = await realOpen(...args);
        t.mock.method(handle, 'writeFile', async () => {
          await handle.write('{"owner":');
          throw new Error('no space left');
        });
        return handle;
      },
    );
    await assert.rejects(store.write({ kind: 'profile', text: 'second' }));
    t.mock.restoreAll();
    assert.equal((await readdir(join(root, 'profiles'))).length, 1);
    assert.deepEqual(await store.broken('profile'), []);
    assert.equal((await store.list()).length, 1);
  });

  it('a temporary file left behind is no record and stops nothing', async () => {
    const store = new FileResourceStore(root);
    const ref = written(await store.write({ kind: 'profile', text: 'own' }));
    await writeFile(join(root, 'profiles', `${ID}.tmp`), '{"owner":');
    assert.deepEqual(await store.broken('profile'), []);
    assert.deepEqual(await store.list(), [ref]);
    assert.equal(await store.read(URI), undefined);
    assert.equal(await store.discard(URI), false);
  });

  it('files the store did not write are no resources', async () => {
    const store = new FileResourceStore(root);
    for (const [, subdirectory] of OWN_KINDS) {
      await mkdir(join(root, subdirectory));
      await writeFile(join(root, subdirectory, 'SKILL.md'), '---\n');
      await writeFile(join(root, subdirectory, 'own.yaml'), 'name: x\n');
      await writeFile(join(root, subdirectory, `${ID}.json`), '{}');
    }
    await mkdir(join(root, 'notes'));
    await writeFile(join(root, 'notes', `${ID}.json`), '{}');
    assert.deepEqual(await store.list(), []);
    assert.equal(await store.read(URI), undefined);
    assert.equal(await store.discard(URI), false);
  });
});

describe('confinement: a directory swapped between two calls', () => {
  /** Every operation of `store` on `uri` throws: nothing is read, written or removed. */
  async function unavailable(store: FileResourceStore, uri: string) {
    await assert.rejects(store.read(uri));
    await assert.rejects(store.list());
    await assert.rejects(store.discard(uri));
    await assert.rejects(store.write({ kind: 'script', text: 'x' }));
  }

  it('a subdirectory swapped for a link to a copy: every operation is refused', async () => {
    if (!posix) return;
    const store = new FileResourceStore(root);
    const ref = written(
      await store.write({ kind: 'script', text: 'return 1' }),
    );
    const elsewhere = join(root, '..', `${idOf(root)}-elsewhere`);
    await rename(join(root, 'scripts'), elsewhere);
    try {
      await symlink(elsewhere, join(root, 'scripts'));
      await unavailable(store, ref.uri);
      // Nothing was removed or added behind the link.
      assert.deepEqual(await readdir(elsewhere), [`${idOf(ref.uri)}.json`]);
      // The real one back: the store reaches it again.
      await rm(join(root, 'scripts'));
      await rename(elsewhere, join(root, 'scripts'));
      assert.equal((await store.read(ref.uri))?.text, 'return 1');
    } finally {
      await rm(elsewhere, { recursive: true, force: true });
    }
  });

  it('the configured directory swapped for a link to a copy: every operation is refused', async () => {
    if (!posix) return;
    const directory = join(root, 'store');
    const store = new FileResourceStore(directory);
    const ref = written(await store.write({ kind: 'checkpoint', text: 'c' }));
    await rename(directory, join(root, 'moved'));
    await symlink(join(root, 'moved'), directory);
    await unavailable(store, ref.uri);
    assert.deepEqual(await readdir(join(root, 'moved', 'checkpoints')), [
      `${idOf(ref.uri)}.json`,
    ]);
  });

  it('a subdirectory replaced by another directory of the same name: refused', async () => {
    const store = new FileResourceStore(root);
    const ref = written(
      await store.write({ kind: 'script', text: 'return 2' }),
    );
    await rename(join(root, 'scripts'), join(root, 'old-scripts'));
    await mkdir(join(root, 'scripts'));
    await writeFile(
      join(root, 'scripts', `${idOf(ref.uri)}.json`),
      await readFile(join(root, 'old-scripts', `${idOf(ref.uri)}.json`)),
    );
    await unavailable(store, ref.uri);
  });
});

describe('confinement within one operation', () => {
  const realLstat = fsPromises.lstat;
  const realOpen = fsPromises.open;

  it('a descriptor that is not the entry looked up (fstat ≠ lstat) is refused, nothing read', async (t) => {
    const store = new FileResourceStore(root);
    const ref = written(
      await store.write({ kind: 'script', text: 'return 1' }),
    );
    const entry = join(root, 'scripts', `${idOf(ref.uri)}.json`);
    const other = join(root, 'other.json');
    await writeFile(other, await readFile(entry));
    const otherStat = await realLstat(other, { bigint: true });
    t.mock.method(fsPromises, 'lstat', ((path, options) =>
      path === entry
        ? Promise.resolve(otherStat)
        : realLstat(path, options)) as typeof fsPromises.lstat);
    await assert.rejects(store.read(ref.uri));
    await assert.rejects(store.discard(ref.uri));
    t.mock.restoreAll();
    assert.equal((await store.read(ref.uri))?.text, 'return 1');
  });

  it('a subdirectory swapped for a link while an entry is open: refused after the open', async (t) => {
    if (!posix) return;
    const store = new FileResourceStore(root);
    const ref = written(
      await store.write({ kind: 'script', text: 'return 1' }),
    );
    const scripts = join(root, 'scripts');
    const entry = join(scripts, `${idOf(ref.uri)}.json`);
    const moved = join(root, 'moved');
    t.mock.method(fsPromises, 'open', (async (
      ...args: Parameters<typeof fsPromises.open>
    ) => {
      const handle = await realOpen(...args);
      if (args[0] === entry) {
        await rename(scripts, moved);
        await symlink(moved, scripts);
      }
      return handle;
    }) as typeof fsPromises.open);
    await assert.rejects(store.read(ref.uri));
  });

  // The validation keeps the entry open until the discard ends, and Windows
  // refuses to replace a file held open: there the replacement cannot happen.
  it('a discard removes nothing when the entry was replaced after its validation', {
    skip:
      process.platform === 'win32' &&
      'Windows refuses to replace a file held open',
  }, async (t) => {
    const store = new FileResourceStore(root);
    const ref = written(
      await store.write({ kind: 'script', text: 'return 1' }),
    );
    const entry = join(root, 'scripts', `${idOf(ref.uri)}.json`);
    const replacement = join(root, 'replacement.json');
    await writeFile(replacement, await readFile(entry));
    let looked = 0;
    t.mock.method(fsPromises, 'lstat', (async (
      ...args: Parameters<typeof fsPromises.lstat>
    ) => {
      if (args[0] === entry) {
        looked += 1;
        // The discard's second look at the entry: another file is in its place.
        if (looked === 2) await rename(replacement, entry);
      }
      return realLstat(...args);
    }) as typeof fsPromises.lstat);
    assert.equal(await store.discard(ref.uri), false);
    t.mock.restoreAll();
    assert.equal(looked, 2);
    assert.equal((await store.read(ref.uri))?.text, 'return 1');
  });
});

describe('operator scripts (MCP_SCRIPT_DIR)', () => {
  it('are read with scope operator and picked up when edited; neither listed nor discarded', async () => {
    const scripts = join(root, 'operator');
    await mkdir(scripts);
    const path = join(scripts, 'my script.js');
    await writeFile(path, 'return 7;');
    const uri = 'mcp-abap://scripts/my%20script.js';
    const store: IResourceStore = standaloneResourceStore({
      scriptDirectory: scripts,
    });
    for (const caller of [alice, undefined]) {
      assert.deepEqual(await store.read(caller, uri), {
        uri,
        kind: 'script',
        scope: 'operator',
        mime_type: 'text/javascript',
        bytes: Buffer.byteLength('return 7;'),
        text: 'return 7;',
      });
    }
    await writeFile(path, 'return 11;');
    assert.equal((await store.read(alice, uri))?.text, 'return 11;');
    assert.deepEqual(await store.list(alice), []);
    assert.equal(await store.discard(alice, uri), false);
    assert.equal(await store.discard(undefined, uri), false);
    assert.equal(await readFile(path, 'utf8'), 'return 11;');
    assert.equal(await standaloneResourceStore().read(alice, uri), undefined);

    await writeFile(join(root, 'outside.js'), 'return 9;');
    assert.equal(
      await store.read(alice, 'mcp-abap://scripts/..%2Foutside.js'),
      undefined,
    );
    if (posix) {
      await symlink(join(root, 'outside.js'), join(scripts, 'alias.js'));
      assert.equal(
        await store.read(alice, 'mcp-abap://scripts/alias.js'),
        undefined,
      );
    }
  });
});

describe('scopes (#474): session, and global where a directory is configured', () => {
  it('offers session alone without a directory, session and global with one; the memory store offers none', () => {
    assert.deepEqual(standaloneResourceStore().scopes, [
      SESSION_RESOURCE_SCOPE,
    ]);
    assert.deepEqual(
      standaloneResourceStore({ directory: join(root, 'dir') }).scopes,
      [SESSION_RESOURCE_SCOPE, GLOBAL_RESOURCE_SCOPE],
    );
    assert.deepEqual(SESSION_RESOURCE_SCOPE.kinds, [
      'transfer',
      'script',
      'checkpoint',
      'guide',
      'profile',
      'prompt',
    ]);
    assert.deepEqual(GLOBAL_RESOURCE_SCOPE.kinds, [
      'script',
      'checkpoint',
      'guide',
      'profile',
      'prompt',
    ]);
    const memory: IResourceStore = new MemoryResourceStore();
    assert.equal(memory.scopes, undefined);
  });

  it('without scope: by kind, as before — a transfer in the session, every other kind global', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    for (const [kind, scope] of [
      ['transfer', 'session'],
      ['script', 'global'],
      ['checkpoint', 'global'],
      ['guide', 'global'],
      ['profile', 'global'],
      ['prompt', 'global'],
    ] as const) {
      assert.equal(
        written(await store.write(alice, { kind, text: 'x' })).scope,
        scope,
      );
    }
    const memoryOnly = standaloneResourceStore();
    assert.equal(
      written(await memoryOnly.write(alice, { kind: 'script', text: 'x' }))
        .scope,
      'session',
    );
  });

  it('with scope: session keeps a script in the session, global keeps a checkpoint on disk', async () => {
    const directory = join(root, 'dir');
    const store = standaloneResourceStore({ directory });
    const session = written(
      await store.write(alice, { kind: 'script', text: 's', scope: 'session' }),
    );
    assert.equal(session.scope, 'session');
    assert.equal((await store.read(alice, session.uri))?.text, 's');
    assert.equal(await store.read(bob, session.uri), undefined);
    assert.deepEqual(await readdir(directory), []);

    const global = written(
      await store.write(alice, {
        kind: 'checkpoint',
        text: 'g',
        scope: 'global',
      }),
    );
    assert.equal(global.scope, 'global');
    assert.equal((await store.read(bob, global.uri))?.text, 'g');
    assert.deepEqual(await readdir(join(directory, 'checkpoints')), [
      `${idOf(global.uri)}.json`,
    ]);
  });

  it('refused: global without a directory, a transfer into global, an unknown scope — nothing kept', async () => {
    const memoryOnly = standaloneResourceStore();
    assert.deepEqual(
      await memoryOnly.write(alice, {
        kind: 'script',
        text: 'x',
        scope: 'global',
      }),
      { refused: 'scope', scope: 'global' },
    );
    assert.deepEqual(await memoryOnly.list(alice), []);

    const directory = join(root, 'dir');
    const store = standaloneResourceStore({ directory });
    assert.deepEqual(
      await store.write(alice, {
        kind: 'transfer',
        text: 'x',
        scope: 'global',
      }),
      { refused: 'scope', scope: 'global' },
    );
    for (const scope of ['operator', 'user', '']) {
      assert.deepEqual(
        await store.write(alice, { kind: 'script', text: 'x', scope }),
        { refused: 'scope', scope },
      );
    }
    assert.deepEqual(await store.list(alice), []);
    assert.deepEqual(await readdir(directory), []);
  });
});

describe('descriptions', () => {
  const described = {
    description: 'OBJECT_A / PART_B: the source of a part',
  } as const;

  it('memory: kept, answered by write, read and list', async () => {
    const store = new MemoryResourceStore();
    const ref = written(
      await store.write(alice, { kind: 'transfer', text: 'abc', ...described }),
    );
    assert.deepEqual(ref, {
      uri: ref.uri,
      kind: 'transfer',
      scope: 'session',
      mime_type: 'text/plain',
      bytes: 3,
      ...described,
    });
    assert.deepEqual(await store.read(alice, ref.uri), { ...ref, text: 'abc' });
    assert.deepEqual(await store.list(alice), [ref]);
  });

  it('memory and disk: a name in the input is neither kept nor answered', async () => {
    const store = standaloneResourceStore({ directory: root });
    for (const kind of ['transfer', 'checkpoint'] as const) {
      // An embedder's value, outside the types on purpose.
      const input: ResourceInput = JSON.parse(
        JSON.stringify({ kind, text: 'abc', name: 'OBJECT_A', ...described }),
      );
      const ref = written(await store.write(alice, input));
      assert.equal('name' in ref, false, kind);
      const record = await store.read(alice, ref.uri);
      assert.ok(record !== undefined);
      assert.equal('name' in record, false, kind);
    }
    for (const listed of await store.list(alice)) {
      assert.equal('name' in listed, false);
    }
    for (const file of await readdir(join(root, 'checkpoints'))) {
      const onDisk = JSON.parse(
        await readFile(join(root, 'checkpoints', file), 'utf8'),
      );
      assert.equal('name' in onDisk.record, false);
    }
  });

  it('memory: an undescribed resource has no description key', async () => {
    const store = new MemoryResourceStore();
    const ref = written(
      await store.write(alice, { kind: 'transfer', text: 'abc' }),
    );
    assert.deepEqual(Object.keys(ref).sort(), [
      'bytes',
      'kind',
      'mime_type',
      'scope',
      'uri',
    ]);
    const record = await store.read(alice, ref.uri);
    assert.ok(record !== undefined);
    assert.deepEqual(Object.keys(record).sort(), [
      'bytes',
      'kind',
      'mime_type',
      'scope',
      'text',
      'uri',
    ]);
  });

  it('disk: kept in the record, read back by a new store on the same directory', async () => {
    const first = standaloneResourceStore({ directory: root });
    const ref = written(
      await first.write(alice, {
        kind: 'checkpoint',
        text: 'done',
        ...described,
      }),
    );
    assert.equal(ref.scope, 'global');
    assert.equal(ref.description, described.description);
    const second = standaloneResourceStore({ directory: root });
    assert.deepEqual(await second.read(undefined, ref.uri), {
      ...ref,
      text: 'done',
    });
    assert.deepEqual(await second.list(bob), [ref]);
  });

  it('disk: a 26.5 record without a description reads and lists undescribed', async () => {
    new FileResourceStore(root);
    await recordFile('scripts', ID, valid());
    const store = standaloneResourceStore({ directory: root });
    const record = await store.read(undefined, URI);
    assert.ok(record !== undefined);
    assert.equal('description' in record, false);
    const [listed, ...more] = await store.list(undefined);
    assert.deepEqual(more, []);
    assert.ok(listed !== undefined);
    assert.deepEqual(Object.keys(listed).sort(), [
      'bytes',
      'kind',
      'mime_type',
      'scope',
      'uri',
    ]);
  });

  it('disk: a record an earlier build wrote with a name reads without it', async () => {
    new FileResourceStore(root);
    await recordFile('scripts', ID, {
      ...valid(),
      name: 'OBJECT_A',
      ...described,
    });
    await recordFile('checkpoints', ID.replace('0', 'f'), {
      ...valid(),
      uri: URI.replace('0', 'f'),
      kind: 'checkpoint',
      name: 5,
    });
    const store = standaloneResourceStore({ directory: root });
    const record = await store.read(undefined, URI);
    assert.ok(record !== undefined);
    assert.equal('name' in record, false);
    assert.equal(record.description, described.description);
    const other = await store.read(undefined, URI.replace('0', 'f'));
    assert.ok(other !== undefined);
    assert.equal('name' in other, false);
    assert.equal((await store.list(undefined)).length, 2);
  });

  it('disk: a record whose description is not printable text is not available, and stays', async () => {
    new FileResourceStore(root);
    const paths = [
      await recordFile('scripts', ID, { ...valid(), description: 'A\u0001' }),
      await recordFile('checkpoints', ID.replace('0', 'f'), {
        ...valid(),
        uri: URI.replace('0', 'f'),
        kind: 'checkpoint',
        description: 5,
      }),
      await recordFile('scripts', ID.replace('1', 'e'), {
        ...valid(),
        uri: URI.replace('1', 'e'),
        description: '   ',
      }),
    ];
    const store = standaloneResourceStore({ directory: root });
    assert.equal(await store.read(undefined, URI), undefined);
    assert.equal(await store.read(undefined, URI.replace('0', 'f')), undefined);
    assert.equal(await store.read(undefined, URI.replace('1', 'e')), undefined);
    assert.deepEqual(await store.list(undefined), []);
    for (const path of paths) await stat(path);
  });

  // The disk store takes no bound below 4 MiB (`resourceMaxBytes`), so the
  // summed bound itself is proved on small data through
  // `resourceInputProblem` (resourceDescriptions.test.ts); this proves that
  // `bytes` in a described record stays the text's size, not the sum.
  it("disk: a described record's bytes header is the text's size, and it reads back", async () => {
    new FileResourceStore(root);
    await recordFile('scripts', ID, { ...valid(), ...described });
    const store = standaloneResourceStore({ directory: root });
    const record = await store.read(undefined, URI);
    assert.equal(record?.text, 'return 26');
    assert.equal(record?.description, described.description);
    assert.equal(record?.bytes, Buffer.byteLength('return 26'));
  });

  it('two writes of one description: two URIs, both listed', async () => {
    const store = new MemoryResourceStore();
    const one = written(
      await store.write(alice, { kind: 'transfer', text: 'one', ...described }),
    );
    const two = written(
      await store.write(alice, { kind: 'transfer', text: 'two', ...described }),
    );
    assert.notEqual(one.uri, two.uri);
    assert.deepEqual(await store.list(alice), [one, two]);
  });
});
