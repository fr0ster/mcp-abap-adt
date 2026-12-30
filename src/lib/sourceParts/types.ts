/**
 * The source-parts contracts lib declares (spec §1.4, §1.5): the analyzer its
 * tools call (`CodeAnalyzer`), the factory an embedder replaces it by
 * (`CodeAnalyzerFactory`), and lib's own refusals beside the analyzer's.
 *
 * The data the calls carry (addresses, outline elements, located parts, the
 * analyzer's refusals) is declared by `@mcp-abap-adt/adt-code-analyzer`,
 * which accepts it; lib reads it by type only. The calls of the partial
 * update (`member`, `insertion`, `part`'s locked form) are the next minor's
 * and not declared here.
 */

import type {
  AnalyzerMembersFactory,
  ExpandedPart,
  FullAddress,
  InterfaceAnswer,
  Located,
  LocatedPart,
  OutlineElement,
  Resolved,
  SourceObject,
  SourceOutline,
  SourcePartRefusal,
  Target,
} from '@mcp-abap-adt/adt-code-analyzer';
import type { AdtReadVersion } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { DiffRefusal } from './diff';
import type { MergeRefusal } from './merge';

export type {
  AnalyzerMembers,
  AnalyzerMembersFactory,
  AnalyzerRefusal,
  DroppedCandidate,
  ElementInterface,
  ExpandedPart,
  FullAddress,
  InterfaceAnswer,
  Located,
  LocatedPart,
  OutlineElement,
  Resolved,
  SapAnswer,
  Segment,
  Shares,
  ShortAddress,
  Side,
  SourceObject,
  SourceOutline,
  SourcePartRefusal,
  Target,
} from '@mcp-abap-adt/adt-code-analyzer';

/**
 * What lib's tools call to read a source in parts. Each call's requests are
 * design §4.5's row for it (`docs/architecture/SOURCE_PARTS.md`); a
 * call-level refusal is the outer `Located`, one target's or element's its
 * own inner `Located`. The shipped `AdtCodeAnalyzer` satisfies it
 * structurally; an embedder passes its own through `codeAnalyzer`.
 */
export interface CodeAnalyzer {
  outline(
    object: SourceObject,
    options: { version: AdtReadVersion },
  ): Promise<Located<SourceOutline>>;
  resolve(
    object: SourceObject,
    targets: readonly Target[],
    options: { version: AdtReadVersion; outline: SourceOutline },
  ): Promise<Located<readonly Located<Resolved>[]>>;
  part(
    object: SourceObject,
    targets: readonly Target[],
    options: { version: AdtReadVersion; outline?: SourceOutline | undefined },
  ): Promise<Located<readonly Located<LocatedPart>[]>>;
  /**
   * The parts of the targets' report-event handlers expanded into their
   * segments (adt-code-analyzer 0.2.0). Optional: an embedder's analyzer
   * without it answers no expansion.
   */
  expand?(
    object: SourceObject,
    targets: readonly Target[],
    options: { outline?: SourceOutline | undefined },
  ): Promise<Located<readonly Located<ExpandedPart>[]>>;
  interfaces(
    object: SourceObject,
    elements: readonly OutlineElement[],
    options: { version: AdtReadVersion; outline: SourceOutline },
  ): Promise<Located<InterfaceAnswer>>;
}

/**
 * Builds the analyzer of one call: `client` builds the members it calls over
 * any connection it is given (the call's, or an envelope over it);
 * `connection` is the call's.
 */
export type CodeAnalyzerFactory = (
  client: AnalyzerMembersFactory,
  connection: IAbapConnection,
) => CodeAnalyzer;

/** lib's own refusals of the reads (spec §1.5, the lib rows), each with its payload. */
export type LibRefusal =
  | {
      code: 'range_outside';
      message: string;
      address: FullAddress;
      line_count: number;
    }
  | { code: 'range_needs_one_target'; message: string; targets: number }
  | { code: 'range_with_size'; message: string }
  | { code: 'filter_without_parts'; message: string; filters: string[] }
  | { code: 'targets_empty'; message: string }
  /**
   * A list of an include's events or forms: SAP's outline is `outline_of`'s
   * and holds no such include (`unitsOf`).
   */
  | {
      code: 'include_not_listed';
      message: string;
      include: string;
      outline_of: string;
    }
  /**
   * A source-parts read on a stated legacy system (SAP_BASIS 7.40, not
   * measured): refused before anything is sent (design §11).
   */
  | { code: 'not_served_on_legacy'; message: string }
  /**
   * The partial update's refusals (spec §6), their words fixed by
   * `refusalFields` where a variant carries none.
   */
  | { code: 'edits_empty' }
  | { code: 'include_not_member'; include: string }
  /**
   * A compact partial write of an object under the wrong type (spec §8):
   * the include is the object's, written as `write_as` (a program's include
   * as INCLUDE, a function module as FUNCTION_MODULE).
   */
  | {
      code: 'include_not_member';
      include: string;
      write_as: 'INCLUDE' | 'FUNCTION_MODULE';
      message: string;
    }
  | { code: 'not_writable'; include: string }
  /**
   * A full-set `UpdateSourcePart` call on an include the deny list closes:
   * `tool`, the `Update<Type>` tool that writes it, is denied.
   */
  | { code: 'include_denied'; include: string; tool: string }
  | {
      code: 'source_changed';
      version: 'active' | 'inactive';
      source_hash: string;
    }
  | { code: 'inactive_version' }
  | (DiffRefusal & { edit: number })
  | MergeRefusal;

/** Every refusal a source-parts read answers: the analyzer's and lib's. */
export type SourcePartsRefusal = SourcePartRefusal | LibRefusal;
