/**
 * The resource store's contract (spec §2.2, §3): what an embedder's store
 * answers, keyed by the long session's key, never by a SAP user.
 *
 * The contract names the operations only. Where a resource goes, who
 * reaches it, how long it is kept and what its URI looks like are each
 * implementation's: the library routes nothing and parses no URI. A store
 * may offer scopes (`scopes`), which WriteResource shows the model as its
 * optional `scope` argument; a write that names one is the store's to
 * honour or refuse (`ResourceRefused`).
 */
import '../instance.js';
import type { SessionKey, SessionScopedStore } from '../state/sessionKeys.js';

/**
 * Every kind a resource is written with. `guide` is one `SKILL.md` document,
 * `profile` a tool profile in YAML, `prompt` an MCP prompt: one Markdown
 * document with a YAML frontmatter.
 */
export const RESOURCE_KINDS = [
  'transfer',
  'script',
  'checkpoint',
  'guide',
  'profile',
  'prompt',
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/**
 * The kinds a resource provider's entry may carry (`ResourceProvider`): the
 * writable kinds and `catalog`, a read-only description of a group of
 * entries. `RESOURCE_KINDS` stays the writable set, so `catalog` is never
 * writable.
 */
export const PROVIDER_KINDS = [...RESOURCE_KINDS, 'catalog'] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

/**
 * The scope names this project's servers use (`standaloneResourceStore`):
 * `session`, `global` and `operator`.
 *
 * @deprecated A scope is any name a store offers (`IResourceStore.scopes`);
 * nothing in the library depends on these. Kept as the names our servers
 * use.
 */
export const RESOURCE_SCOPES = ['session', 'global', 'operator'] as const;
/**
 * @deprecated A reference's `scope` is a `string`, the store's name; see
 * `RESOURCE_SCOPES`. Code that assigned `ResourceReference.scope` to this
 * type needs a `string` (or a check of its own).
 */
export type ResourceScope = (typeof RESOURCE_SCOPES)[number];

/** The prefix of a written resource's URI in this project's servers; 32 lowercase hex follow it. */
export const RESOURCE_URI_PREFIX = 'mcp-abap://resource/';
/** A written resource's URI: the prefix and 32 lowercase hex characters. */
export const RESOURCE_URI_LENGTH = RESOURCE_URI_PREFIX.length + 32;
/** The prefix of an operator script's URI (`MCP_SCRIPT_DIR`). */
export const OPERATOR_SCRIPT_URI_PREFIX = 'mcp-abap://scripts/';

/** The longest `mime_type`, in UTF-16 code units. */
export const MIME_TYPE_MAX_LENGTH = 127;

const MEBIBYTE = 1024 * 1024;

/**
 * The bound of one resource's text and description together by default,
 * in MiB (spec §3.3, the owner's exception).
 */
export const DEFAULT_RESOURCE_MAX_MB = 4;

/** One scope a store offers: what WriteResource shows the model. */
export interface ResourceScopeInfo {
  /** A value of WriteResource's `scope` argument. */
  readonly name: string;
  /** Its words in the tool's schema. */
  readonly description: string;
  /** The kinds a write may name with this scope. */
  readonly kinds: readonly ResourceKind[];
}

export interface ResourceInput {
  readonly kind: ResourceKind;
  readonly text: string;
  readonly mime_type?: string | undefined;
  /** The scope the write asks for; absent: the store decides where it goes. */
  readonly scope?: string | undefined;
  /**
   * What the resource holds, in one line, beside its URI: printable text
   * (`isPrintableResourceText`), counted in the bound of one resource with
   * the text, never parsed and not unique.
   */
  readonly description?: string | undefined;
}

export interface ResourceReference {
  readonly uri: string;
  readonly kind: ResourceKind;
  /** The scope the write actually got: a name of the store's. */
  readonly scope: string;
  readonly mime_type: string;
  /** The text's size in UTF-8 bytes. */
  readonly bytes: number;
  /** The description the store kept for the resource; absent when it has none. */
  readonly description?: string | undefined;
}

export interface ResourceRecord extends ResourceReference {
  readonly text: string;
}

/** A script the finder looks through: its reference, and its text where it could be read. */
export interface FindableScript extends ResourceReference {
  readonly text?: string | undefined;
}

/** What `IResourceStore.findableScripts` answers. */
export interface FindableScripts {
  readonly scripts: readonly FindableScript[];
  /** Whether a script, or a place scripts are kept in, could not be read. */
  readonly unread: boolean;
}

/**
 * A write refused because the text and the description together are
 * larger than the store's bound.
 */
export interface ResourceTooLarge {
  readonly refused: 'too-large';
  /** The store's bound, in MiB. */
  readonly maxMegabytes: number;
}

/**
 * A write refused for its scope. Why — no such scope, the kind is not
 * taken there, the caller is refused — is the store's and is never stated:
 * the server answers it in fixed words.
 */
export interface ResourceRefused {
  readonly refused: 'scope';
  /** The scope the write asked for. */
  readonly scope: string;
}

/**
 * The store of resources. Every operation takes the session key the server
 * resolved for the call — `undefined` for a call outside a long session.
 * The server calls it through its one port, which refuses a key that is
 * not live; the store trusts the key it is given and keeps no record of
 * ended ones. What a key reaches, and what a call without one reaches, is
 * the store's to decide.
 */
export interface IResourceStore extends SessionScopedStore {
  /**
   * The scopes this store offers. The library only shows them: as
   * WriteResource's optional `scope` argument, each name with its
   * description. Absent or empty: WriteResource has no `scope`. The kinds
   * they list are the kinds the store is asked to write
   * (`offeredResourceKinds`). Read once, when a server is built.
   */
  readonly scopes?: readonly ResourceScopeInfo[] | undefined;
  /**
   * A new resource: its reference (with the `scope` it got), refused for
   * its size, or refused for its scope. `input.scope` absent: the store
   * decides where it goes. A caller reading `maxMegabytes` after
   * `'refused' in` the answer distinguishes `refused === 'too-large'` from
   * `refused === 'scope'` first.
   */
  write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused>;
  /** The record at `uri` the caller reaches; `undefined` when none is available. */
  read(
    key: SessionKey | undefined,
    uri: string,
  ): Promise<ResourceRecord | undefined>;
  /** The resources the caller reaches. */
  list(key: SessionKey | undefined): Promise<readonly ResourceReference[]>;
  /**
   * The scripts the script finder looks through for the caller, each with
   * its text: those `list` holds and any more the caller may read and run
   * that `list` leaves out (an operator's files). Asked at each search, and
   * for the names scripts share at each save and each run by URI. One
   * place that cannot be read hides no other: `unread` says so. Absent: the
   * finder reads the scripts `list` names.
   */
  findableScripts?(key: SessionKey | undefined): Promise<FindableScripts>;
  /** Whether a resource the caller reaches at `uri` was discarded. */
  discard(key: SessionKey | undefined, uri: string): Promise<boolean>;
  /** The session of `key` ended: what the store kept for it alone may go. */
  endSession(key: SessionKey): Promise<void>;
}

/** The words a server is refused in when its store offers a malformed set of scopes. */
export const RESOURCE_SCOPES_REFUSAL_WORDS =
  "the resource store's scopes must be a list of distinct non-empty string names, each with a string description and kinds among transfer, script, checkpoint, guide, profile and prompt";

/**
 * The scopes `store` offers, read once and checked for what WriteResource's
 * schema needs — the store is an embedder's value, outside the schema: a
 * list; each name a non-empty string, distinct; each description a string;
 * each kind one of `RESOURCE_KINDS`. No other rule on names. A frozen copy;
 * `[]` when none is offered. Throws a `TypeError` in
 * `RESOURCE_SCOPES_REFUSAL_WORDS` for a malformed set.
 */
export function offeredResourceScopes(
  store: IResourceStore,
): readonly ResourceScopeInfo[] {
  const offered: unknown = store.scopes;
  if (offered === undefined) return Object.freeze([]);
  if (!Array.isArray(offered)) {
    throw new TypeError(RESOURCE_SCOPES_REFUSAL_WORDS);
  }
  const entries: readonly unknown[] = offered;
  const names = new Set<string>();
  const scopes: ResourceScopeInfo[] = [];
  for (const entry of entries) {
    const scope = scopeInfoOf(entry);
    if (scope === undefined || names.has(scope.name)) {
      throw new TypeError(RESOURCE_SCOPES_REFUSAL_WORDS);
    }
    names.add(scope.name);
    scopes.push(scope);
  }
  return Object.freeze(scopes);
}

/**
 * The kinds a store offering `scopes` is asked to write: those its scopes
 * list, none where they list none; every kind only for a store that offers
 * no scope. The server refuses a write of another before the store is asked.
 */
export function offeredResourceKinds(
  scopes: readonly ResourceScopeInfo[],
): readonly ResourceKind[] {
  if (scopes.length === 0) return RESOURCE_KINDS;
  return RESOURCE_KINDS.filter((kind) =>
    scopes.some((scope) => scope.kinds.includes(kind)),
  );
}

/** One offered scope, copied, when its fields are what the schema needs. */
function scopeInfoOf(entry: unknown): ResourceScopeInfo | undefined {
  if (typeof entry !== 'object' || entry === null) return undefined;
  const name: unknown = Reflect.get(entry, 'name');
  const description: unknown = Reflect.get(entry, 'description');
  const kinds: unknown = Reflect.get(entry, 'kinds');
  if (
    typeof name !== 'string' ||
    name.length === 0 ||
    typeof description !== 'string' ||
    !Array.isArray(kinds)
  ) {
    return undefined;
  }
  const listed: readonly unknown[] = kinds;
  const taken: ResourceKind[] = [];
  for (const kind of listed) {
    const known = RESOURCE_KINDS.find((candidate) => candidate === kind);
    if (known === undefined) return undefined;
    taken.push(known);
  }
  return Object.freeze({
    name,
    description,
    kinds: Object.freeze(taken),
  });
}

/**
 * The largest size in bytes of a global record on disk whose text and
 * description are bound together by `maxBytes` (spec §3.4):
 * `6 × maxBytes + FIELDS_MAX`. `JSON.stringify` writes one UTF-8 byte of
 * the two as at most 6 bytes (`\u00XX`), so their escaped bytes are inside
 * `6 × maxBytes`; the other fields are bound by the input domain, each at
 * its worst — the 64-hex owner key of a 26.5.0 record, the URI, the longest
 * kind, every `mime_type` code unit escaped, `bytes` as the bound itself —
 * and the key of `description` with an empty value.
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
        description: '',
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

/** Inclusive code point ranges. */
type CodePointRanges = readonly (readonly [number, number])[];

/**
 * Code points a description never holds: the C0 and C1 controls
 * with DEL, the line and paragraph separators, the bidi marks, embeddings,
 * overrides and isolates (a listed description must not display as
 * something else), and the surrogates (a lone one, as `for … of` meets it).
 */
const REFUSED_CODE_POINTS: CodePointRanges = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x061c, 0x061c],
  [0x200e, 0x200f],
  [0x2028, 0x2029],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
  [0xd800, 0xdfff],
];

/**
 * Code points that show nothing: the space, Unicode white space and the
 * whole Default_Ignorable_Code_Point set (zero-width and format
 * characters, invisible operators, variation selectors, fillers, tags). A
 * text of these alone is blank. The refused ones among them (the bidi marks
 * and controls) are refused first.
 */
const INVISIBLE_CODE_POINTS: CodePointRanges = [
  // White space.
  [0x0020, 0x0020],
  [0x00a0, 0x00a0],
  [0x1680, 0x1680],
  [0x2000, 0x200a],
  [0x202f, 0x202f],
  [0x205f, 0x205f],
  [0x3000, 0x3000],
  // Default_Ignorable_Code_Point.
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0x2800, 0x2800],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfff8],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
];

function inRanges(code: number, ranges: CodePointRanges): boolean {
  return ranges.some(([first, last]) => code >= first && code <= last);
}

/**
 * Whether `value` is printable, single-line text, the rule of a resource's
 * `description`: at least one character that shows something
 * (not a space, Unicode white space, a zero-width or format character, a
 * variation selector or another default-ignorable character), and no code
 * point among the controls (U+0000–U+001F, U+007F–U+009F), the line and
 * paragraph separators (U+2028, U+2029), the bidi marks (U+061C, U+200E,
 * U+200F) and controls (U+202A–U+202E, U+2066–U+2069) and the lone
 * surrogates. Its length is not
 * looked at: the bound of one resource counts it (`resourceContentBytes`).
 */
export function isPrintableResourceText(value: string): boolean {
  let visible = false;
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code === undefined || inRanges(code, REFUSED_CODE_POINTS)) {
      return false;
    }
    if (!inRanges(code, INVISIBLE_CODE_POINTS)) visible = true;
  }
  return visible;
}

/**
 * The UTF-8 bytes of a resource's text and description, summed: what the
 * bound of one resource counts.
 */
export function resourceContentBytes(
  input: Pick<ResourceInput, 'text' | 'description'>,
): number {
  return (
    Buffer.byteLength(input.text) + Buffer.byteLength(input.description ?? '')
  );
}

/**
 * Whether a `description` from outside the type system (an
 * embedder's input, a record read from disk) is absent or a string
 * `isPrintableResourceText` accepts.
 */
export function isAbsentOrPrintable(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === 'string' && isPrintableResourceText(value))
  );
}

/**
 * The description of `source`, its key only when it has a value: what a
 * store keeps and a tool answers, with no `undefined` key.
 */
export function descriptionOf(
  source: Pick<ResourceReference, 'description'>,
): Pick<ResourceReference, 'description'> {
  return source.description === undefined
    ? {}
    : { description: source.description };
}

/**
 * What a store checks on every `write` (spec §3.4), because values from an
 * embedder are not schema-checked: `kind` one of `RESOURCE_KINDS`, `mime_type`
 * absent or 1–127 UTF-16 code units, `text` a string, `description`
 * absent or printable text (`isPrintableResourceText`) — else
 * `outside-domain`; `too-large` when the UTF-8 bytes of the text and the
 * description together exceed `maxBytes` (`resourceContentBytes`). `undefined` when the input is in the domain.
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
        mimeType.length > MIME_TYPE_MAX_LENGTH)) ||
    !isAbsentOrPrintable(input.description)
  ) {
    return 'outside-domain';
  }
  return resourceContentBytes(input) > maxBytes ? 'too-large' : undefined;
}

/** The words a store throws for an input outside its domain. */
export const RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS =
  "the resource input is outside the store's domain: kind transfer, script, checkpoint, guide, profile or prompt, mime_type of 1 to 127 characters, text a string, description absent or printable text";

/**
 * The words of a `description` refused by WriteResource's and
 * WriteScript's schemas (`isPrintableResourceText`).
 */
export const RESOURCE_DESCRIPTION_WORDS =
  'must be printable text on one line, with at least one character other than a space';

/** The MIME type of each kind where a write gives none. */
const KIND_MIME_TYPES: Readonly<Record<ResourceKind, string>> = Object.freeze({
  transfer: 'text/plain',
  script: 'text/javascript',
  checkpoint: 'text/plain',
  guide: 'text/markdown',
  profile: 'application/yaml',
  prompt: 'text/markdown',
});

/** A resource's MIME type: the one given, else the kind's. */
export function mimeTypeOf(input: ResourceInput): string {
  return input.mime_type ?? KIND_MIME_TYPES[input.kind];
}
