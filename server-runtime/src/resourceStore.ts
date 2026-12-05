import { isUtf8 } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  IResourceStore,
  ResourceInput,
  ResourceOwner,
  ResourceRecord,
  ResourceReference,
} from '@mcp-abap-adt/lib/embeddable';

const URI_PREFIX = 'mcp-abap://resource/';
const SCRIPT_URI_PREFIX = 'mcp-abap://scripts/';
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const TRANSFER_TTL_MS = 60 * 60 * 1000;
const RESOURCE_SUBDIRECTORIES = {
  script: 'scripts',
  checkpoint: 'checkpoints',
  transfer: '',
} as const;

interface StoredResource {
  readonly owner: string;
  readonly record: ResourceRecord;
}

function keyOf(owner: ResourceOwner): string {
  return createHash('sha256')
    .update(JSON.stringify([owner.system, owner.client, owner.user]))
    .digest('hex');
}

function recordOf(input: ResourceInput): ResourceRecord {
  const bytes = Buffer.byteLength(input.text);
  if (bytes > MAX_BODY_BYTES) throw new Error('Resource body exceeds 4 MiB');
  return {
    uri: URI_PREFIX + randomBytes(16).toString('hex'),
    kind: input.kind,
    mime_type:
      input.mime_type ??
      (input.kind === 'script' ? 'text/javascript' : 'text/plain'),
    bytes,
    text: input.text,
  };
}

function ownedResource(
  stored: StoredResource | undefined,
  owner: ResourceOwner,
): ResourceRecord | undefined {
  return stored?.owner === keyOf(owner) ? { ...stored.record } : undefined;
}

function reference(record: ResourceRecord): ResourceReference {
  const { uri, kind, mime_type, bytes } = record;
  return { uri, kind, mime_type, bytes };
}

export class MemoryResourceStore implements IResourceStore {
  private readonly records = new Map<
    string,
    StoredResource & { expires: number }
  >();
  private bytes = 0;

  async write(
    owner: ResourceOwner,
    input: ResourceInput,
  ): Promise<ResourceReference> {
    const now = Date.now();
    for (const [uri, stored] of this.records) {
      if (stored.expires <= now) {
        this.records.delete(uri);
        this.bytes -= stored.record.bytes;
      }
    }
    const record = recordOf(input);
    if (
      this.records.size >= 1024 ||
      this.bytes + record.bytes > 64 * 1024 * 1024
    ) {
      throw new Error('Resource memory limit reached');
    }
    this.records.set(record.uri, {
      owner: keyOf(owner),
      record,
      expires: now + TRANSFER_TTL_MS,
    });
    this.bytes += record.bytes;
    return reference(record);
  }

  async read(
    owner: ResourceOwner,
    uri: string,
  ): Promise<ResourceRecord | undefined> {
    const stored = this.records.get(uri);
    if (stored === undefined || stored.expires <= Date.now()) return undefined;
    return ownedResource(stored, owner);
  }
}

function resourceId(uri: string): string | undefined {
  if (uri.length !== URI_PREFIX.length + 32 || !uri.startsWith(URI_PREFIX)) {
    return undefined;
  }
  const id = uri.slice(URI_PREFIX.length);
  return [...id].every((character) => '0123456789abcdef'.includes(character))
    ? id
    : undefined;
}

function storedResource(raw: unknown): StoredResource | undefined {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    !('owner' in raw) ||
    typeof raw.owner !== 'string' ||
    !('record' in raw)
  ) {
    return undefined;
  }
  const record = raw.record;
  if (
    typeof record !== 'object' ||
    record === null ||
    !('uri' in record) ||
    typeof record.uri !== 'string' ||
    !('kind' in record) ||
    (record.kind !== 'script' &&
      record.kind !== 'checkpoint' &&
      record.kind !== 'transfer') ||
    !('text' in record) ||
    typeof record.text !== 'string' ||
    !('mime_type' in record) ||
    typeof record.mime_type !== 'string' ||
    !('bytes' in record) ||
    record.bytes !== Buffer.byteLength(record.text) ||
    record.bytes > MAX_BODY_BYTES
  ) {
    return undefined;
  }
  const { uri, kind, text, mime_type, bytes } = record;
  return { owner: raw.owner, record: { uri, kind, text, mime_type, bytes } };
}

export class FileResourceStore implements IResourceStore {
  constructor(private readonly directory: string) {}

  async write(
    owner: ResourceOwner,
    input: ResourceInput,
  ): Promise<ResourceReference> {
    const record = recordOf(input);
    const id = record.uri.slice(URI_PREFIX.length);
    const directory = join(this.directory, RESOURCE_SUBDIRECTORIES[input.kind]);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    // Each record has a fresh, opaque name. It is visible to callers once written.
    await writeFile(
      join(directory, `${id}.json`),
      JSON.stringify({ owner: keyOf(owner), record }),
      { flag: 'wx', mode: 0o600 },
    );
    return reference(record);
  }

  async read(
    owner: ResourceOwner,
    uri: string,
  ): Promise<ResourceRecord | undefined> {
    const id = resourceId(uri);
    if (id === undefined) return undefined;
    for (const subdirectory of Object.values(RESOURCE_SUBDIRECTORIES)) {
      const stored = await this.readRecord(
        join(this.directory, subdirectory, `${id}.json`),
      );
      if (stored?.record.uri === uri) return ownedResource(stored, owner);
    }
    return undefined;
  }

  private async readRecord(path: string): Promise<StoredResource | undefined> {
    try {
      return storedResource(JSON.parse(await readFile(path, 'utf8')));
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return undefined;
      }
      throw error;
    }
  }
}

function scriptName(uri: string): string | undefined {
  const encoded = uri.slice(SCRIPT_URI_PREFIX.length);
  if (encoded.includes('?') || encoded.includes('#')) return undefined;
  try {
    const name = decodeURIComponent(encoded);
    return name.length > '.js'.length &&
      name.endsWith('.js') &&
      [...name].every(
        (character) => character >= ' ' && !'/\\:*?"<>|'.includes(character),
      )
      ? name
      : undefined;
  } catch {
    return undefined;
  }
}

/** Read a regular script placed in the catalog by the server operator. */
async function readNamedScript(
  directory: string,
  uri: string,
): Promise<ResourceRecord | undefined> {
  const name = scriptName(uri);
  if (name === undefined) return undefined;
  const path = join(directory, name);
  try {
    if (!(await lstat(path)).isFile()) return undefined;
    const file = await open(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > MAX_BODY_BYTES) return undefined;
      const content: Buffer[] = [];
      const stream: AsyncIterable<unknown> = file.createReadStream({
        end: MAX_BODY_BYTES,
        autoClose: false,
      });
      for await (const chunk of stream) {
        if (!Buffer.isBuffer(chunk)) throw new Error('Expected script bytes');
        content.push(chunk);
      }
      const data = Buffer.concat(content);
      if (data.length > MAX_BODY_BYTES || !isUtf8(data)) return undefined;
      return {
        uri,
        kind: 'script',
        mime_type: 'text/javascript',
        bytes: data.length,
        text: data.toString('utf8'),
      };
    } finally {
      await file.close();
    }
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ENOENT' ||
        error.code === 'ENOTDIR' ||
        error.code === 'ELOOP')
    ) {
      return undefined;
    }
    throw error;
  }
}

/** Temporary transfers stay in memory; file-backed resources are optional. */
export function standaloneResourceStore(
  directory?: string,
  scriptDirectory?: string,
): IResourceStore {
  const memory = new MemoryResourceStore();
  const files = directory?.trim()
    ? new FileResourceStore(directory)
    : undefined;
  const namedDirectory = scriptDirectory?.trim() ? scriptDirectory : undefined;
  if (files === undefined && namedDirectory === undefined) return memory;
  return {
    write: (owner, input) =>
      (input.kind === 'transfer' ? memory : (files ?? memory)).write(
        owner,
        input,
      ),
    read: async (owner, uri) => {
      if (namedDirectory !== undefined && uri.startsWith(SCRIPT_URI_PREFIX)) {
        return readNamedScript(namedDirectory, uri);
      }
      return (await memory.read(owner, uri)) ?? files?.read(owner, uri);
    },
  };
}
