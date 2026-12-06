/**
 * The resource store's contract (spec §2.2, §3): what an embedder's store
 * answers, keyed by the long session's key, never by a SAP user.
 *
 * - A **session** resource lives in memory under the session key: every
 *   `transfer`, and a `script` or `checkpoint` where no file store is
 *   configured. It ends by its discard or by its session's end
 *   (`endSession`).
 * - A **global** resource is a `script` or `checkpoint` on disk, where the
 *   operator configured a directory: every caller of the server reads, lists
 *   and discards it, from any long session, and with no session at all.
 * - An **operator** script (`mcp-abap://scripts/<name>.js`) is read only;
 *   it is neither listed nor discarded.
 *
 * Nothing expires and nothing is counted: the one bound is the size of one
 * resource's text (`maxMegabytes`, at least 4 MiB).
 */
import '../instance.js';
import type { SessionKey, SessionScopedStore } from '../state/sessionKeys.js';

export const RESOURCE_KINDS = ['transfer', 'script', 'checkpoint'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** Whose a resource is: the session's, every caller's, or the operator's catalog's. */
export const RESOURCE_SCOPES = ['session', 'global', 'operator'] as const;
export type ResourceScope = (typeof RESOURCE_SCOPES)[number];

/** The prefix of a written resource's URI, both scopes; 32 lowercase hex follow it. */
export const RESOURCE_URI_PREFIX = 'mcp-abap://resource/';
/** A written resource's URI: the prefix and 32 lowercase hex characters. */
export const RESOURCE_URI_LENGTH = RESOURCE_URI_PREFIX.length + 32;
/** The prefix of an operator script's URI (`MCP_SCRIPT_DIR`). */
export const OPERATOR_SCRIPT_URI_PREFIX = 'mcp-abap://scripts/';

/** The longest `mime_type`, in UTF-16 code units. */
export const MIME_TYPE_MAX_LENGTH = 127;

const MEBIBYTE = 1024 * 1024;

/** The bound of one resource's text by default, in MiB (spec §3.3, the owner's exception). */
export const DEFAULT_RESOURCE_MAX_MB = 4;

export interface ResourceInput {
  readonly kind: ResourceKind;
  readonly text: string;
  readonly mime_type?: string | undefined;
}

export interface ResourceReference {
  readonly uri: string;
  readonly kind: ResourceKind;
  readonly scope: ResourceScope;
  readonly mime_type: string;
  readonly bytes: number;
}

export interface ResourceRecord extends ResourceReference {
  readonly text: string;
}

/** A write refused because the text is larger than the store's bound. */
export interface ResourceTooLarge {
  readonly refused: 'too-large';
  /** The store's bound, in MiB. */
  readonly maxMegabytes: number;
}

/**
 * The store of resources. Every operation takes the session key the server
 * resolved for the call — `undefined` for a call outside a long session,
 * which reaches the global resources and the operator scripts only. The
 * server calls it through its one port, which refuses a key that is not
 * live; the store trusts the key it is given and keeps no record of ended
 * ones. Under a key, an unknown URI and another session's answer alike: not
 * available.
 */
export interface IResourceStore extends SessionScopedStore {
  /** A new resource: its reference (with its `scope`), or refused for its size. */
  write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge>;
  /** The record at `uri` the caller reaches; `undefined` when none is available. */
  read(
    key: SessionKey | undefined,
    uri: string,
  ): Promise<ResourceRecord | undefined>;
  /** The key's session resources and every global one (no operator script). */
  list(key: SessionKey | undefined): Promise<readonly ResourceReference[]>;
  /** Whether a resource the caller reaches at `uri` was discarded (a global one by any caller). */
  discard(key: SessionKey | undefined, uri: string): Promise<boolean>;
  /** Every session resource of `key` dropped; globals untouched. */
  endSession(key: SessionKey): Promise<void>;
}

/**
 * The largest size in bytes of a global record on disk whose text is bound
 * by `maxBytes` (spec §3.4): `6 × maxBytes + FIELDS_MAX`. `JSON.stringify`
 * writes one UTF-8 byte of the text as at most 6 bytes (`\u00XX`); the other
 * fields are bound by the input domain, each at its worst — the 64-hex owner
 * key of a 26.5.0 record, the URI, the longest kind, every `mime_type` code
 * unit escaped, `bytes` as the bound itself.
 */
export function recordMaxBytes(maxBytes: number): number {
  const fields = Buffer.byteLength(
    JSON.stringify({
      owner: '0'.repeat(64),
      record: {
        uri: 'x'.repeat(RESOURCE_URI_LENGTH),
        kind: RESOURCE_KINDS.reduce<string>(
          (longest, kind) => (kind.length > longest.length ? kind : longest),
          '',
        ),
        mime_type: '\u0000'.repeat(MIME_TYPE_MAX_LENGTH),
        bytes: maxBytes,
        text: '',
      },
    }),
  );
  return 6 * maxBytes + fields;
}

function largestRepresentableBound(): number {
  let megabytes = Math.floor(Number.MAX_SAFE_INTEGER / (6 * MEBIBYTE));
  while (!Number.isSafeInteger(recordMaxBytes(megabytes * MEBIBYTE))) {
    megabytes -= 1;
  }
  return megabytes;
}

/** The largest bound, in MiB, whose `recordMaxBytes` is still a safe integer (computed). */
export const RESOURCE_MAX_MB_LIMIT: number = largestRepresentableBound();

/** The refusal of a bound of one resource, in fixed words: the value is never echoed. */
export function resourceMaxMbRefusal(name: string): string {
  return `Invalid ${name}: must be a whole number of megabytes from ${DEFAULT_RESOURCE_MAX_MB} to ${RESOURCE_MAX_MB_LIMIT}`;
}

/** Whether `value` is an accepted bound of one resource, in MiB. */
export function isResourceMaxMb(value: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    value >= DEFAULT_RESOURCE_MAX_MB &&
    value <= RESOURCE_MAX_MB_LIMIT
  );
}

/**
 * The bound in bytes of `maxMegabytes` (a store's constructor option);
 * throws in `resourceMaxMbRefusal`'s words for a value `isResourceMaxMb`
 * refuses.
 */
export function resourceMaxBytes(
  maxMegabytes: number = DEFAULT_RESOURCE_MAX_MB,
  name = 'maxMegabytes',
): number {
  if (!isResourceMaxMb(maxMegabytes)) {
    throw new RangeError(resourceMaxMbRefusal(name));
  }
  return maxMegabytes * MEBIBYTE;
}

/**
 * What a store checks on every `write` (spec §3.4), because values from an
 * embedder are not schema-checked: `kind` one of the three, `mime_type`
 * absent or 1–127 UTF-16 code units, `text` a string — else
 * `outside-domain`; `too-large` when the text's UTF-8 bytes exceed
 * `maxBytes`. `undefined` when the input is in the domain.
 */
export function resourceInputProblem(
  input: ResourceInput,
  maxBytes: number,
): 'outside-domain' | 'too-large' | undefined {
  const mimeType: unknown = input.mime_type;
  const text: unknown = input.text;
  if (
    !RESOURCE_KINDS.includes(input.kind) ||
    typeof text !== 'string' ||
    (mimeType !== undefined &&
      (typeof mimeType !== 'string' ||
        mimeType.length < 1 ||
        mimeType.length > MIME_TYPE_MAX_LENGTH))
  ) {
    return 'outside-domain';
  }
  return Buffer.byteLength(text) > maxBytes ? 'too-large' : undefined;
}

/** The words a store throws for an input outside its domain. */
export const RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS =
  "the resource input is outside the store's domain: kind transfer, script or checkpoint, mime_type of 1 to 127 characters, text a string";

/** A resource's MIME type: the one given, else the kind's. */
export function mimeTypeOf(input: ResourceInput): string {
  return (
    input.mime_type ??
    (input.kind === 'script' ? 'text/javascript' : 'text/plain')
  );
}
