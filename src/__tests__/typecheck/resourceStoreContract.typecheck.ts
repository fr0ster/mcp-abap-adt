/**
 * `npm run test:check` compiles this file: a resource store written against
 * the 26.5.14 contract — no name, no description — still implements
 * `IResourceStore`, and an input without a name is still a `ResourceInput`
 * (design §8). The two fields are optional on `ResourceInput` and
 * `ResourceReference`, so the compiler proves an older store compiles; no
 * runtime guard does. A reference with `name: undefined` (the
 * `exactOptionalPropertyTypes` form) is accepted too. Nothing runs here: it
 * is not a test file, and the runner never loads it.
 *
 * An older store whose own reference type already had a `name` or
 * `description` of another type does not compile any more: the embedder
 * guide's 26.6.0 migration note asks it to rename that field.
 */
import type {
  IResourceStore,
  ResourceInput,
  ResourceRecord,
  ResourceReference,
  ResourceTooLarge,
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

/** An input with no name, as a 26.5.14 caller writes one. */
export const unnamedInput: ResourceInput = { kind: 'transfer', text: 'text' };

/** A reference whose name is present as `undefined`. */
export const nameUndefined: ResourceReference = {
  uri: 'embedder:0',
  kind: 'transfer',
  scope: 'session',
  mime_type: 'text/plain',
  bytes: 4,
  name: undefined,
  description: undefined,
};
