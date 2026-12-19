/**
 * `npm run test:check` compiles this file: a resource store written against
 * the 26.5.14 contract — no description — still implements
 * `IResourceStore`, and an input without a description is still a
 * `ResourceInput`. The field is optional on `ResourceInput` and
 * `ResourceReference`, so the compiler proves an older store compiles; no
 * runtime guard does. A reference with `description: undefined` (the
 * `exactOptionalPropertyTypes` form) is accepted too. Nothing runs here: it
 * is not a test file, and the runner never loads it.
 *
 * `guide`, `profile` and `prompt` (26.6.0) came without widening what an older store
 * reads: `ResourceKind`, `ResourceInput` and `IResourceStore` by name alone
 * mean the three kinds of 26.5.14, so its tables and exhaustive switches
 * over them compile. What it answers (`ResourceReference`, `ResourceRecord`)
 * and offers (`ResourceScopeInfo`) may carry every kind, so rows checked
 * with `RESOURCE_KINDS` and a wrapper over another store compile too. A
 * server takes it where it passes every kind; a store that takes them says
 * `IResourceStore<AnyResourceKind>`. The one thing that does not compile is
 * the kind of a reference or a record read back as a `ResourceKind`.
 *
 * An older store whose own reference type already had a `description` of
 * another type does not compile any more: the embedder guide's 26.6.0
 * migration note asks it to rename that field.
 */
import {
  type AnyResourceKind,
  type IResourceStore,
  RESOURCE_KINDS,
  type ResourceInput,
  type ResourceKind,
  type ResourceRecord,
  type ResourceReference,
  type ResourceRefused,
  type ResourceScopeInfo,
  type ResourceTooLarge,
  resourceInputProblem,
} from '@mcp-abap-adt/lib/embeddable';
import type { SessionKey } from '@mcp-abap-adt/lib/state';

/** A store as an embedder wrote it for 26.5.14: it keeps the five reference fields. */
class StoreOf26_5_14 implements IResourceStore {
  private readonly records = new Map<
    string,
    {
      uri: string;
      kind: ResourceInput['kind'];
      scope: string;
      mime_type: string;
      bytes: number;
      text: string;
    }
  >();

  async write(
    _key: SessionKey,
    input: ResourceInput,
  ): Promise<
    | {
        uri: string;
        kind: ResourceInput['kind'];
        scope: string;
        mime_type: string;
        bytes: number;
      }
    | ResourceTooLarge
  > {
    const uri = `embedder:${this.records.size}`;
    const record = {
      uri,
      kind: input.kind,
      scope: 'session',
      mime_type: input.mime_type ?? 'text/plain',
      bytes: Buffer.byteLength(input.text),
      text: input.text,
    };
    this.records.set(uri, record);
    const { text: _text, ...reference } = record;
    return reference;
  }

  async read(
    _key: SessionKey | undefined,
    uri: string,
  ): Promise<ResourceRecord | undefined> {
    return this.records.get(uri);
  }

  async list(_key: SessionKey | undefined): Promise<
    readonly {
      uri: string;
      kind: ResourceInput['kind'];
      scope: string;
      mime_type: string;
      bytes: number;
    }[]
  > {
    return [...this.records.values()].map(({ text: _text, ...rest }) => rest);
  }

  async discard(_key: SessionKey | undefined, uri: string): Promise<boolean> {
    return this.records.delete(uri);
  }

  async endSession(_key: SessionKey): Promise<void> {}
}

export const olderStore: IResourceStore = new StoreOf26_5_14();

/** A table per kind, as a database store of 26.5.14 has: the three, no more. */
const TABLES: Record<ResourceKind, string> = {
  transfer: 'transfers',
  script: 'scripts',
  checkpoint: 'checkpoints',
};

/** A `switch` over the three with nothing left over. */
function lifetimeOf(kind: ResourceKind): string {
  switch (kind) {
    case 'transfer':
      return 'session';
    case 'script':
    case 'checkpoint':
      return 'kept';
    default: {
      const none: never = kind;
      return none;
    }
  }
}

interface Row {
  readonly uri: string;
  readonly kind: string;
  readonly text: string;
}

/** A row's kind checked with the exported list, as the record it answers. */
function recordOfRow(row: Row): ResourceRecord | undefined {
  const kind = RESOURCE_KINDS.find((known) => known === row.kind);
  if (kind === undefined) return undefined;
  const { uri, text } = row;
  const bytes = Buffer.byteLength(text);
  return { uri, kind, scope: 'user', mime_type: 'text/plain', bytes, text };
}

const rows = new Map<string, Row>();

/** A database store of 26.5.14 as an annotated object: scopes, tables, rows. */
export const olderTableStore: IResourceStore = {
  scopes: [
    { name: 'user', description: 'the user', kinds: RESOURCE_KINDS },
  ] satisfies readonly ResourceScopeInfo[],
  write: async (
    _key,
    input,
  ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused> => {
    if (resourceInputProblem(input, 4) === 'too-large') {
      return { refused: 'too-large', maxMegabytes: 4 };
    }
    const three: 'transfer' | 'script' | 'checkpoint' = input.kind;
    const uri = `${TABLES[input.kind]}/${lifetimeOf(three)}/${rows.size}`;
    rows.set(uri, { uri, kind: input.kind, text: input.text });
    return { refused: 'scope', scope: input.scope ?? '' };
  },
  read: async (_key, uri) => {
    const row = rows.get(uri);
    return row === undefined ? undefined : recordOfRow(row);
  },
  list: async () => [...rows.values()].flatMap((row) => recordOfRow(row) ?? []),
  discard: async (_key, uri) => rows.delete(uri),
  endSession: async () => {},
};

/** A store of 26.5.14 over another store, its own signatures written out. */
export class OlderWrapper implements IResourceStore {
  constructor(private readonly inner: IResourceStore) {}

  write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused> {
    return this.inner.write(key, input);
  }

  read(
    key: SessionKey | undefined,
    uri: string,
  ): Promise<ResourceRecord | undefined> {
    return this.inner.read(key, uri);
  }

  list(key: SessionKey | undefined): Promise<readonly ResourceReference[]> {
    return this.inner.list(key);
  }

  discard(key: SessionKey | undefined, uri: string): Promise<boolean> {
    return this.inner.discard(key, uri);
  }

  endSession(key: SessionKey): Promise<void> {
    return this.inner.endSession(key);
  }
}

/** What a server does with an older store: it passes every kind. */
export const askedWithEveryKind: IResourceStore<AnyResourceKind> = olderStore;

/** A store that takes every kind goes wherever an `IResourceStore` is asked for. */
export const newerAsOlder: IResourceStore = askedWithEveryKind;

/** The new kinds are written by who names them, and never appear to a store that does not. */
export const guideInput: ResourceInput<AnyResourceKind> = {
  kind: 'guide',
  text: 'text',
};
// @ts-expect-error -- an input by its name alone is one of the three kinds.
export const notAnOlderInput: ResourceInput = { kind: 'guide', text: 'text' };

/** Every kind has its entry in a table over `AnyResourceKind`. */
// @ts-expect-error -- `guide`, `profile` and `prompt` are missing.
export const incompleteTable: Record<AnyResourceKind, string> = TABLES;

/** An input with no description, as a 26.5.14 caller writes one. */
export const unnamedInput: ResourceInput = { kind: 'transfer', text: 'text' };

/** A reference whose description is present as `undefined`. */
export const descriptionUndefined: ResourceReference = {
  uri: 'embedder:0',
  kind: 'transfer',
  scope: 'session',
  mime_type: 'text/plain',
  bytes: 4,
  description: undefined,
};
