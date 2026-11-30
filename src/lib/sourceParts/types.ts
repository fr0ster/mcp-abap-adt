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

export type {
  AnalyzerMembers,
  AnalyzerMembersFactory,
  AnalyzerRefusal,
  DroppedCandidate,
  ElementInterface,
  FullAddress,
  InterfaceAnswer,
  Located,
  LocatedPart,
  OutlineElement,
  Resolved,
  SapAnswer,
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
   * A source-parts read on a stated legacy system (SAP_BASIS 7.40, not
   * measured): refused before anything is sent (design §11).
   */
  | { code: 'not_served_on_legacy'; message: string };

/** Every refusal a source-parts read answers: the analyzer's and lib's. */
export type SourcePartsRefusal = SourcePartRefusal | LibRefusal;
