/**
 * The sources of the use cases and the workaround guides (spec §7): pages
 * of steps, each linking to what it builds on — tool hints, workarounds,
 * library scripts and tools — instead of repeating it. Their finished
 * words are made at build (`makePieces.ts`); which of them a page shows is
 * decided from the view when it is read (`select.ts`): a link is named only where this server
 * serves it, a step that needs what is not served is left out, and a page
 * whose requirements are not served, or with no step left, is neither
 * listed nor read. The guides check no value of their own: a tool or a
 * value counts as served where the caller's map has the tool and its
 * registered schema offers the value (lib's `offersValue`).
 */
import type {
  AbapSystemKind,
  Caller,
  ProviderSetKind,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';

/** Words, the same on every set or one text per set's names. */
export type SetText =
  | string
  | { readonly core: string; readonly compact: string };

/**
 * A tool by its name on each set; a set without one has none. On compact,
 * with `compactValue`, only where the tool's registered schema offers that
 * value of one of its dispatch fields (`HandlerCreate` with `CLASS`); with
 * `compactProperty`, only where its schema has that argument
 * (`HandlerGetData`'s `sql_query`, gone where `sql` is denied); with
 * `compactPart`, only where its schema's `part` enum lists that part
 * (`HandlerGet` `PACKAGE` with `contents`) — or, with `compactField`, that
 * field's enum (`HandlerGetPartial` `PROGRAM` with `list` `EVENTS`).
 */
export interface ToolNames {
  readonly core?: string;
  readonly compact?: string;
  readonly compactValue?: string;
  readonly compactProperty?: string;
  readonly compactPart?: string;
  /** The field whose enum lists `compactPart`; absent, `part`. */
  readonly compactField?: string;
}

/** What a page links to. */
export type Link =
  | { readonly hint: ToolGroup }
  | { readonly workaround: string }
  /** A library script by `<group>/<name>`: `mcp-abap://library/<group>/<name>.js`. */
  | { readonly script: string }
  | { readonly tool: ToolNames }
  /** The scripts guide, `mcp-abap://guide/scripts`. */
  | { readonly scriptsGuide: true }
  /** Served where any one of them is; never named. */
  | { readonly anyOf: readonly Link[] }
  /** Served where a script may run a script by its URI, a level below itself; never named. */
  | { readonly nestedRuns: true }
  /** Served where a script run has at least this many session keys; never named. */
  | { readonly sessionKeys: number }
  /** On the set `on`, served where `link` is; on the other, always; never named. */
  | { readonly on: ProviderSetKind; readonly link: Link }
  /** Served where the server states this system kind; nowhere where it states none; never named. */
  | { readonly kind: AbapSystemKind }
  /** Served where `link` is, its tools checked for `caller` alone; never named. */
  | { readonly caller: Caller; readonly link: Link }
  /** Served where code runs on the system (`view.codeRuns`: not on legacy); never named. */
  | { readonly codeRuns: true }
  /** Served where the script library beside the guides lists a catalog in this view; never named. */
  | { readonly library: true };

/** One step of a page. */
export interface Step {
  readonly text: SetText;
  /** A step that organizes evidence already collected for the answer. */
  readonly output?: true;
  /** A step that states facts and needs no tool call. */
  readonly facts?: true;
  /** Shown on this set only. */
  readonly only?: ProviderSetKind;
  /** Each must be served, else the step is left out; each is named after the text. */
  readonly needs?: readonly Link[];
  /** The step is left out where every one of these is served: a fallback. */
  readonly unless?: readonly Link[];
  /** Named after the text where served; the step stays where none is. */
  readonly see?: readonly Link[];
  /**
   * Worded as work inside a script of the model's own ("in one script"):
   * left out of a tools prompt, whose model calls each tool itself and
   * hears of no script (owner, 2026-12-15); a guide page shows it.
   */
  readonly inScript?: true;
}

/** A use case or a workaround. */
export interface Page {
  readonly name: string;
  readonly title: string;
  /** Its line in the index. */
  readonly summary: string;
  /** Each must be served, else the page is neither listed nor read. */
  readonly requires: readonly Link[];
  readonly steps: readonly Step[];
  /** How to shape the answer: a use case's last section. */
  readonly answer?: SetText;
}
