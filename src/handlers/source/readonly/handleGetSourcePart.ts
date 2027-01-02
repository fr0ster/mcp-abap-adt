/**
 * `GetSourcePart` (spec §5.4, design §5, §8): one or several elements of an
 * ABAP object's source, each located in its one include by the analyzer
 * (`codeAnalyzerOf`, the requests of design §4.5's `part` row), or a line
 * range inside one. Each element answers its lines as SAP holds them, its
 * first and last line in the include, its line count, whether it shares a
 * line or a statement, and the include's `source_hash` and `etag`; a report
 * event handler its `header`. A handler `part` refuses `crosses_include` is
 * read through `expand` (the active version, no range, an analyzer with
 * `expand`): its entry is `expanded`, the segments in reading order with
 * their origins.
 *
 * Refused before any request: no target (`targets_empty`), a range with
 * more than one target (`range_needs_one_target`), a stated legacy system.
 * A range outside the element is `range_outside`, after the read. One
 * target's refusal is its own entry beside the others' answers; a refusal
 * of the call (the outline, the envelope) is the call's answer.
 */

import type { AdtReadVersion } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import {
  answerFailure,
  answerThrown,
  type McpResult,
} from '../../../lib/answer';
import {
  purpose,
  sourcePartTargets,
  toolDescription,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  cutSource,
  numberedLines,
  withLfLineEnds,
} from '../../../lib/handlers/sourceRange';
import type { AnswerObject } from '../../../lib/json';
import {
  addressFields,
  failedEntry,
  refusalAnswer,
} from '../../../lib/sourceParts/answers';
import {
  codeAnalyzerOf,
  type HeldText,
} from '../../../lib/sourceParts/codeAnalyzer';
import type { ElementType } from '../../../lib/sourceParts/elementTypes';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import {
  PART_DETAIL_SHAPE,
  SOURCE_PART_SHAPE,
} from '../../../lib/sourceParts/schema';
import { isShortRef, shortRefTarget } from '../../../lib/sourceParts/shortRefs';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  CodeAnalyzer,
  ExpandedPart,
  Located,
  LocatedPart,
  SapAnswer,
  SourceObject,
  SourceOutline,
  SourcePartRefusal,
  Target,
} from '../../../lib/sourceParts/types';
import { type AnswerDetail, detailOf } from '../../../lib/strategies/detail';
import { moduleGroupOf } from '../../../lib/strategies/functionModuleGroup';
import {
  type ExpandedSourcePart,
  GetSourcePartSchema,
  type IncludeText,
  type ItemError,
  type LocatedSourcePart,
  listingStructure,
  locatedError,
  sourceObjectRecord,
  structuredLocatedFailure,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetSourcePart',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose('Reads selected ABAP source elements or ranges.'),
    notes: [sourcePartTargets],
  }),
  inputSchema: z.object({ ...SOURCE_PART_SHAPE, ...PART_DETAIL_SHAPE }),
  outputSchema: GetSourcePartSchema,
} as const;

export type GetSourcePartArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The object a call names, as the analyzer takes it. */
function sourceObjectOf(args: GetSourcePartArgs): SourceObject | Error {
  const name = args.object_name.toUpperCase();
  if (args.object_type === 'FUGR/FF') {
    if (args.function_group === undefined || args.function_group === '') {
      return new Error(
        'function_group is required with object_type FUGR/FF: the repository search named none',
      );
    }
    return {
      type: 'FUGR/FF',
      name,
      group: args.function_group.toUpperCase(),
    };
  }
  return { type: args.object_type, name };
}

/** A target as the analyzer takes it: only the fields the call gave. */
function targetOf(target: GetSourcePartArgs['targets'][number]): Target {
  if ('ref' in target) return { ref: target.ref };
  const { type, name, include, scope, side, occurrence } = target.address;
  return {
    address: {
      type,
      name,
      ...(include === undefined ? {} : { include }),
      ...(scope === undefined ? {} : { scope }),
      ...(side === undefined ? {} : { side }),
      ...(occurrence === undefined ? {} : { occurrence }),
    },
  };
}

/** The call with each address of `type`. */
function typedTargets(
  args: GetSourcePartArgs,
  type: ElementType,
): GetSourcePartArgs {
  return {
    ...args,
    targets: args.targets.map((target) =>
      'ref' in target ? target : { address: { ...target.address, type } },
    ),
  };
}

/**
 * How a call cuts the element it located: `element` — `GetSourcePart`'s
 * range, counted from the element's first line; `include` — a range in the
 * include's numbering, as a unit list gives an element's lines (the granular
 * reads); `signature` — a function module's `FUNCTION` statement and the
 * interface comment lines (`*"`) right after it.
 */
export type PartRange =
  | { kind: 'element'; start: number | undefined; end: number | undefined }
  | { kind: 'include'; start: number | undefined; end: number | undefined }
  | { kind: 'signature' };

/**
 * The line, counted from 1, on which the statement opening `lines` ends:
 * the first `.` outside a string literal (`'…'`, `` `…` ``, `|…|`), a
 * comment line (`*` in column 1) and a `"` comment; 1 when none ends it.
 * Plain code.
 */
function statementEnd(lines: readonly string[]): number {
  for (const [at, line] of lines.entries()) {
    if (line.startsWith('*')) continue;
    let quote: string | undefined;
    for (const character of line) {
      if (quote !== undefined) {
        if (character === quote) quote = undefined;
        continue;
      }
      if (character === '"') break;
      if (character === "'" || character === '`' || character === '|') {
        quote = character;
        continue;
      }
      if (character === '.') return at + 1;
    }
  }
  return 1;
}

/**
 * A function module's signature, its last line counted from the element:
 * the `FUNCTION` statement to its end — the parameters SAP serves inside it
 * (`FUNCTION … IMPORTING … EXPORTING … .`) — then every line right after it
 * that opens with `*"` (the interface comment of the older form).
 */
function signatureEnd(part: LocatedPart): number {
  const cut = cutSource(part.text, {
    start: part.firstLine,
    end: part.lastLine,
  });
  const lines = cut instanceof Error ? [] : cut.text.split('\n');
  let end = statementEnd(lines);
  while (end < lines.length && (lines[end] ?? '').trimStart().startsWith('*"'))
    end += 1;
  return end;
}

/**
 * The element-relative lines `range` asks of `part`, and whether the answer
 * states them (`start_line` / `end_line` count from the element for
 * `GetSourcePart`'s own range and a method's), or the words of `range_outside`.
 */
function relativeRange(
  part: LocatedPart,
  range: PartRange,
): { start: number; end: number; stated: boolean } | { outside: string } {
  const count = part.lastLine - part.firstLine + 1;
  if (range.kind === 'signature')
    return { start: 1, end: signatureEnd(part), stated: false };
  if (range.kind === 'element') {
    const start = range.start ?? 1;
    const end = range.end ?? count;
    if (start > count || end > count)
      return {
        outside: `the range lies outside the element: it has ${count} lines, counted from its first, line ${part.firstLine} of its include`,
      };
    return { start, end, stated: true };
  }
  const start = range.start ?? part.firstLine;
  const end = range.end ?? part.lastLine;
  if (start < part.firstLine || end > part.lastLine || start > part.lastLine)
    return {
      outside: `the range lies outside the element: it holds lines ${part.firstLine} to ${part.lastLine} of its include`,
    };
  return {
    start: start - part.firstLine + 1,
    end: end - part.firstLine + 1,
    stated: false,
  };
}

/** The lines of an element, or of a range of it. */
function partEntry(
  part: LocatedPart,
  range: PartRange | undefined,
):
  | Omit<z.infer<typeof LocatedSourcePart>, 'target_index'>
  | { outside: string } {
  const count = part.lastLine - part.firstLine + 1;
  const asked =
    range === undefined
      ? { start: 1, end: count, stated: false }
      : relativeRange(part, range);
  if ('outside' in asked) return asked;
  const { start, end, stated } = asked;
  const cut = cutSource(part.text, {
    start: part.firstLine + start - 1,
    end: part.firstLine + end - 1,
  });
  if (cut instanceof Error)
    return {
      outside: `the range lies outside the element: it has ${count} lines`,
    };
  return {
    kind: 'part',
    address: { ...part.address, scope: [...part.address.scope] },
    include: part.include,
    // LF line ends answered; the hash is of the include as SAP holds it.
    text: withLfLineEnds(cut.text),
    first_line: cut.start_line,
    last_line: cut.end_line,
    line_count: count,
    ...(stated ? { start_line: start, end_line: end } : {}),
    shares: part.shares,
    source_hash: sourceHash(part.text),
    ...(part.etag === undefined ? {} : { etag: part.etag }),
    ...(part.header === undefined ? {} : { header: part.header }),
  };
}

/**
 * A handler read across `INCLUDE`: its segments in reading order, each with
 * its origin; a `sap` gap's `error` is SAP's answer as `gapError` renders it.
 */
function expandedEntry<E>(
  part: ExpandedPart,
  gapError: (failed: SapAnswer) => E,
) {
  return {
    kind: 'expanded' as const,
    address: { ...part.address, scope: [...part.address.scope] },
    header: part.header,
    complete: part.complete,
    segments: part.segments.map((segment) => {
      if (segment.kind === 'source') {
        return {
          kind: 'source' as const,
          include: segment.include,
          first_line: segment.firstLine,
          last_line: segment.lastLine,
          text: withLfLineEnds(segment.text),
          ...(segment.etag === undefined ? {} : { etag: segment.etag }),
        };
      }
      const gap = {
        kind: 'gap' as const,
        include: segment.include,
        line: segment.line,
        name: segment.name,
      };
      return segment.reason === 'sap'
        ? {
            ...gap,
            reason: 'sap' as const,
            error: gapError({ kind: 'sap', error: segment.error }),
          }
        : { ...gap, reason: 'not_resolvable' as const };
    }),
  };
}

/** One target's read: `part`'s answer, or `expand`'s where it read the target. */
type TargetRead =
  | Located<LocatedPart>
  | { kind: 'expanded'; value: ExpandedPart };

/**
 * `parts` with each target `part` refused `crosses_include` read through
 * `expand` instead: only in the active version, with no range, and when the
 * analyzer has `expand`. One `expand` call for all of them; its answers
 * merged back by index, a refusal of the whole call being each one's.
 */
async function withExpansions(
  analyzer: CodeAnalyzer,
  object: SourceObject,
  read: {
    version: AdtReadVersion;
    range: PartRange | undefined;
    outline?: SourceOutline | undefined;
  },
  targets: readonly Target[],
  parts: readonly Located<LocatedPart>[],
): Promise<readonly TargetRead[]> {
  if (
    read.version !== 'active' ||
    read.range !== undefined ||
    analyzer.expand === undefined
  )
    return parts;
  const crossing: [number, Target][] = [];
  for (const [index, located] of parts.entries()) {
    const target = targets[index];
    if (
      target !== undefined &&
      located.kind === 'refusal' &&
      located.refusal.code === 'crosses_include'
    )
      crossing.push([index, target]);
  }
  if (crossing.length === 0) return parts;
  const expanded = await analyzer.expand(
    object,
    crossing.map(([, target]) => target),
    read.outline === undefined ? {} : { outline: read.outline },
  );
  const reads: TargetRead[] = [...parts];
  for (const [position, [index]] of crossing.entries()) {
    const answer = expanded.kind === 'ok' ? expanded.value[position] : expanded;
    // The contract answers one entry per target; the check is for
    // noUncheckedIndexedAccess.
    if (answer === undefined) continue;
    reads[index] =
      answer.kind === 'ok' ? { kind: 'expanded', value: answer.value } : answer;
  }
  return reads;
}

/** What a read of parts answers beside its parts, and how it cuts them. */
export interface PartsReadOptions {
  /** The tool whose call this is: a thrown failure names it. */
  readonly tool: string;
  /** How each located part is cut; `undefined`: whole. */
  readonly range?: PartRange | undefined;
  /**
   * What a success answers (`detail`, as `detailOf` reads it): `terse` the
   * source with a head line per part (`terseParts`), `full` the JSON text
   * with the typed record (`raw`, which no part read offers, as full). A
   * refusal is the same at every level. `undefined`: full.
   */
  readonly detail?: AnswerDetail | undefined;
  /**
   * The read was redirected to another object than the one the call named
   * (an interface method's declaration): the terse head names the object.
   */
  readonly nameObject?: boolean | undefined;
  /**
   * One unit read by name (the granular reads): a refusal of the one target
   * (`not_found` above all) is the call's error answer, not an entry.
   */
  readonly single?: boolean | undefined;
  /**
   * The targets' element type, told by the object's outline (a form of a
   * program or of a function group): the outline is read first, and the
   * parts are located in it, so it is read once.
   */
  readonly typedBy?: ((outline: SourceOutline) => ElementType) | undefined;
}

/**
 * A part's head line at `detail: terse`: what the model needs to act next —
 * the unit (its type and name, an event's occurrence), its include, its lines
 * (of how many, for a range), and the include's `source_hash`, which a
 * partial update (`UpdateSourcePart`) takes beside the include; `shares` only
 * when the part shares a line or a statement. No address, `etag`, version or
 * object identity: those are full's.
 */
function terseHead(
  part: z.infer<typeof LocatedSourcePart>,
  object: string | undefined,
): string {
  const occurrence =
    part.address.occurrence === undefined
      ? ''
      : ` occurrence ${part.address.occurrence}`;
  const lines = `${part.first_line ?? ''}-${part.last_line ?? ''}`;
  const whole =
    part.first_line !== null &&
    part.last_line !== null &&
    part.last_line - part.first_line + 1 === part.line_count;
  return [
    `# ${part.address.type} ${part.address.name}${occurrence}`,
    // A read redirected to another object (an interface method's
    // declaration) names it: a partial update addresses that object.
    ...(object === undefined ? [] : [`in ${object}`]),
    part.include,
    // A range counted from the element says both numberings: its own, and
    // the include's, which number the lines below.
    whole
      ? lines
      : part.start_line === undefined || part.end_line === undefined
        ? `${lines} of ${part.line_count}`
        : `${lines} (lines ${part.start_line}-${part.end_line} of its ${part.line_count})`,
    `source_hash ${part.source_hash ?? ''}`,
    ...(part.shares === 'none' ? [] : [`shares ${part.shares}`]),
  ].join(' ');
}

/**
 * The parts at `detail: terse`: each part's head line, then its lines as SAP
 * holds them (LF line ends), each after its number in the include
 * (`numberedLines`); an expanded handler's head, then each segment's
 * include and lines and its text, a gap as its `INCLUDE` and why; a target's
 * refusal as its index, code and words.
 */
function terseParts(
  parts: readonly PartRecord[],
  errors: readonly ItemError[],
  object: string | undefined,
): string {
  const blocks: string[] = [];
  for (const part of parts) {
    if (part.kind === 'part') {
      blocks.push(
        `${terseHead(part, object)}\n${part.first_line === null ? part.text : numberedLines(part.text, part.first_line)}`,
      );
      continue;
    }
    blocks.push(
      `# ${part.address.type} ${part.address.name} ${part.header} ${part.complete ? 'expanded' : 'expanded, incomplete'}`,
    );
    for (const segment of part.segments) {
      if (segment.kind === 'source')
        blocks.push(
          `## ${segment.include} ${segment.first_line}-${segment.last_line}\n${numberedLines(segment.text, segment.first_line)}`,
        );
      else
        blocks.push(
          `## gap ${segment.include} ${segment.line} INCLUDE ${segment.name}: ${segment.reason}`,
        );
    }
  }
  for (const error of errors)
    blocks.push(
      `# target ${error.target_index ?? ''} refused ${error.code}: ${error.message}`,
    );
  return blocks.join('\n');
}

type PartRecord =
  | z.infer<typeof LocatedSourcePart>
  | z.infer<typeof ExpandedSourcePart>;

/** One target's read as its record: the part, its refusal, or the range's outside. */
function targetRecord(
  object: SourceObject,
  located: TargetRead,
  target_index: number,
  target: AnswerObject,
  range: PartRange | undefined,
):
  | { kind: 'part'; part: PartRecord }
  | { kind: 'error'; error: ItemError }
  | { kind: 'outside'; outside: string; part: LocatedPart } {
  const identity = sourceObjectRecord(object);
  const errorTarget = {
    object_type: identity.object_type,
    object_name: identity.object_name,
    ...(identity.parent === null ? {} : { parent: identity.parent }),
    target_index,
  };
  if (located.kind === 'expanded')
    return {
      kind: 'part',
      part: {
        ...expandedEntry(located.value, (failed) =>
          locatedError(failed, errorTarget),
        ),
        target_index,
      },
    };
  if (located.kind !== 'ok')
    return { kind: 'error', error: locatedError(located, errorTarget, target) };
  const entry = partEntry(located.value, range);
  return 'outside' in entry
    ? { kind: 'outside', outside: entry.outside, part: located.value }
    : { kind: 'part', part: { ...entry, target_index } };
}

/** The answer of a call whose targets the analyzer located. */
function partsAnswer(
  args: GetSourcePartArgs,
  object: SourceObject,
  parts: readonly TargetRead[],
  options: PartsReadOptions,
): McpResult {
  const entries: AnswerObject[] = [];
  const successes: PartRecord[] = [];
  const errors: ItemError[] = [];
  const identity = sourceObjectRecord(object);
  for (const [target_index, located] of parts.entries()) {
    if (
      located.kind !== 'ok' &&
      located.kind !== 'expanded' &&
      options.single === true
    )
      return structuredLocatedFailure(located, {
        object_type: identity.object_type,
        object_name: identity.object_name,
        ...(identity.parent === null ? {} : { parent: identity.parent }),
      });
    const record = targetRecord(
      object,
      located,
      target_index,
      args.targets[target_index] ?? {},
      options.range,
    );
    if (record.kind === 'outside') {
      return refusalAnswer({
        code: 'range_outside',
        message: record.outside,
        address: record.part.address,
        line_count: record.part.lastLine - record.part.firstLine + 1,
      });
    }
    if (record.kind === 'error') errors.push(record.error);
    else successes.push(record.part);
    if (located.kind === 'expanded')
      entries.push({
        ...expandedEntry(located.value, failedEntry),
        address: addressFields(located.value.address),
      });
    else if (located.kind !== 'ok') entries.push(failedEntry(located));
    else if (record.kind === 'part') {
      const { target_index: _index, ...entry } = record.part;
      entries.push({ ...entry, address: addressFields(located.value.address) });
    }
  }
  const payload: AnswerObject = {
    success: true,
    object_type: object.type,
    object_name: object.name,
    ...(object.type === 'FUGR/FF' ? { function_group: object.group } : {}),
    version: args.version ?? 'active',
    parts: entries,
  };
  const detail = options.detail ?? 'full';
  if (detail === 'terse') {
    const text = terseParts(
      successes,
      errors,
      options.nameObject === true ? `${object.type} ${object.name}` : undefined,
    );
    return {
      structuredContent: listingStructure({
        answer: { kind: 'answer', detail: 'terse', data: { text } },
      }),
      isError: false,
      content: [{ type: 'text', text }],
    };
  }
  return {
    structuredContent: listingStructure({
      answer: {
        kind: 'answer',
        data: {
          object: identity,
          version: args.version ?? 'active',
          ...(object.type === 'FUGR/FF'
            ? { function_group: object.group }
            : {}),
          parts: successes,
          errors,
        },
      },
    }),
    isError: false,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

/** `not_found` for a short ref that names no element of the outline read now. */
function staleRef(ref: string): Located<LocatedPart> {
  const refusal: SourcePartRefusal = {
    code: 'not_found',
    message:
      'the ref names no element of the outline at this version: read the outline again',
    target: { ref },
  };
  return { kind: 'refusal', refusal };
}

/**
 * The parts of `given`, each short ref (`shortRefs.ts`) read against the
 * outline at `version`: one outline read when any target is a short ref,
 * handed to `part` so it reads none again; a short ref that names no element
 * is its own `not_found`. Any other target goes to the analyzer as given.
 * `held`: the outline at `version` when the caller has read it; none is read.
 */
async function locatedParts(
  analyzer: CodeAnalyzer,
  object: SourceObject,
  given: readonly Target[],
  version: AdtReadVersion,
  held?: SourceOutline,
): Promise<
  | {
      kind: 'ok';
      targets: readonly Target[];
      parts: readonly Located<LocatedPart>[];
    }
  | Exclude<Located<SourceOutline>, { kind: 'ok' }>
> {
  if (!given.some((target) => 'ref' in target && isShortRef(target.ref))) {
    const located = await analyzer.part(
      object,
      given,
      held === undefined ? { version } : { version, outline: held },
    );
    return located.kind === 'ok'
      ? { kind: 'ok', targets: given, parts: located.value }
      : located;
  }
  const outline =
    held === undefined
      ? await analyzer.outline(object, { version })
      : { kind: 'ok' as const, value: held };
  if (outline.kind !== 'ok') return outline;
  const targets: Target[] = [];
  const asked: number[] = [];
  const parts: (Located<LocatedPart> | undefined)[] = given.map(
    () => undefined,
  );
  for (const [index, target] of given.entries()) {
    if (!('ref' in target) || !isShortRef(target.ref)) {
      targets.push(target);
      asked.push(index);
      continue;
    }
    const named = shortRefTarget(outline.value, target.ref);
    if (named === undefined) {
      parts[index] = staleRef(target.ref);
      continue;
    }
    targets.push(named);
    asked.push(index);
  }
  if (targets.length > 0) {
    const located = await analyzer.part(object, targets, {
      version,
      outline: outline.value,
    });
    if (located.kind !== 'ok') return located;
    for (const [position, index] of asked.entries())
      parts[index] = located.value[position];
  }
  // One entry per target given, in its place: the analyzer answers one per
  // target asked; the fallback is for noUncheckedIndexedAccess.
  const used = given.map((target, index) => {
    const at = asked.indexOf(index);
    return at < 0 ? target : (targets[at] ?? target);
  });
  return {
    kind: 'ok',
    targets: used,
    parts: used.map(
      (target, index): Located<LocatedPart> =>
        parts[index] ?? {
          kind: 'refusal',
          refusal: {
            code: 'not_found',
            message: 'the analyzer answered no part for this target',
            target,
          },
        },
    ),
  };
}

/**
 * The sources of the elements `wanted` of an outline already read, whole, as
 * `GetSourcePart` at `detail: full` records them, each under its own `index`:
 * what `GetObjectOutline`'s parts view answers with `source_of`.
 */
export async function sourcesOfElements(
  analyzer: CodeAnalyzer,
  object: SourceObject,
  wanted: readonly {
    readonly index: number;
    readonly target: GetSourcePartArgs['targets'][number];
  }[],
  version: AdtReadVersion,
  outline: SourceOutline,
  heldText: (include: string) => HeldText | undefined,
): Promise<
  Located<{
    parts: PartRecord[];
    errors: ItemError[];
    includes: z.infer<typeof IncludeText>[];
  }>
> {
  const located = await locatedParts(
    analyzer,
    object,
    wanted.map(({ target }) => targetOf(target)),
    version,
    outline,
  );
  if (located.kind !== 'ok') return located;
  const reads = await withExpansions(
    analyzer,
    object,
    { version, range: undefined, outline },
    located.targets,
    located.parts,
  );
  const parts: PartRecord[] = [];
  const errors: ItemError[] = [];
  for (const [at, { index, target }] of wanted.entries()) {
    const read = reads[at];
    if (read === undefined) continue;
    const record = targetRecord(object, read, index, target, undefined);
    if (record.kind === 'part') parts.push(record.part);
    else if (record.kind === 'error') errors.push(record.error);
  }
  return {
    kind: 'ok',
    value: {
      parts,
      errors,
      includes: includeTexts(located.parts, reads, heldText),
    },
  };
}

/**
 * Each include the located parts were read from, once, in order: its whole
 * text as the analyzer read it (LF line ends, as a whole source read
 * answers it) and the `etag` SAP sent with it — so a caller that wants the
 * whole include need not read it again. Then each include an expanded part
 * reached through `INCLUDE`, as `heldText` gives it: the call reads each
 * include once, so that is the answer its segment was cut from.
 */
function includeTexts(
  parts: readonly Located<LocatedPart>[],
  reads: readonly TargetRead[],
  heldText: (include: string) => HeldText | undefined,
): z.infer<typeof IncludeText>[] {
  const texts = new Map<string, z.infer<typeof IncludeText>>();
  for (const each of parts) {
    if (each.kind !== 'ok' || texts.has(each.value.include)) continue;
    const { include, etag, text } = each.value;
    texts.set(include, {
      include,
      ...(etag === undefined ? {} : { etag }),
      text: withLfLineEnds(text),
    });
  }
  for (const read of reads) {
    if (read.kind !== 'expanded') continue;
    for (const segment of read.value.segments) {
      if (segment.kind !== 'source' || texts.has(segment.include)) continue;
      const held = heldText(segment.include);
      if (held === undefined) continue;
      texts.set(segment.include, {
        include: segment.include,
        ...(held.etag === undefined ? {} : { etag: held.etag }),
        text: withLfLineEnds(held.text),
      });
    }
  }
  return [...texts.values()];
}

async function readSourcePart(
  context: HandlerContext,
  given: GetSourcePartArgs,
  options: PartsReadOptions,
) {
  let args = given;
  const ctx = { tool: options.tool, detail: 'terse' } as const;
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return legacy;
  if (args.targets.length === 0) {
    return refusalAnswer({
      code: 'targets_empty',
      message: 'targets names no element: give at least one',
    });
  }
  if (
    (args.start_line !== undefined || args.end_line !== undefined) &&
    args.targets.length !== 1
  ) {
    return refusalAnswer({
      code: 'range_needs_one_target',
      message: `start_line and end_line cut one element: ${args.targets.length} targets were given`,
      targets: args.targets.length,
    });
  }
  const range = options.range;
  if (
    range !== undefined &&
    range.kind !== 'signature' &&
    range.start !== undefined &&
    range.end !== undefined &&
    range.end < range.start
  ) {
    return return_error(new Error('end_line must not be before start_line'));
  }
  const object = sourceObjectOf(args);
  if (object instanceof Error) return return_error(object);
  try {
    const analyzer = codeAnalyzerOf(context);
    const version = args.version ?? 'active';
    const asked = {
      object_type: object.type,
      object_name: object.name,
      ...(object.type === 'FUGR/FF'
        ? { parent: sourceObjectRecord(object).parent ?? undefined }
        : {}),
    };
    let outline: SourceOutline | undefined;
    if (options.typedBy !== undefined) {
      const read = await analyzer.outline(object, { version });
      if (read.kind !== 'ok') return structuredLocatedFailure(read, asked);
      outline = read.value;
      args = typedTargets(args, options.typedBy(outline));
    }
    const located = await locatedParts(
      analyzer,
      object,
      args.targets.map(targetOf),
      version,
      outline,
    );
    if (located.kind !== 'ok') return structuredLocatedFailure(located, asked);
    return partsAnswer(
      args,
      object,
      await withExpansions(
        analyzer,
        object,
        { version, range },
        located.targets,
        located.parts,
      ),
      options,
    );
  } catch (thrown) {
    return answerThrown(thrown, ctx);
  }
}

/** `GetSourcePart`'s own range: element-relative, when the call gave one. */
function elementRange(args: GetSourcePartArgs): PartRange | undefined {
  return args.start_line === undefined && args.end_line === undefined
    ? undefined
    : { kind: 'element', start: args.start_line, end: args.end_line };
}

/**
 * A read of parts as `GetSourcePart` reads them, cut and answered as
 * `options` says: the granular reads call it with one target, their range
 * and their tool's name. A function module without its group is read at the
 * group SAP's repository search names (one search).
 */
export async function readSourceParts(
  context: HandlerContext,
  given: GetSourcePartArgs,
  options: PartsReadOptions,
) {
  let args = given;
  if (given.object_type === 'FUGR/FF' && !given.function_group?.trim()) {
    const found = await moduleGroupOf(context, given.object_name, undefined);
    if (!found.ok) {
      return withStructuredFailure(answerFailure(found.getError()), {
        object_type: given.object_type,
        object_name: given.object_name.toUpperCase() || null,
      });
    }
    args = { ...given, function_group: found.getResult().value };
  }
  const object = sourceObjectOf(args);
  const target =
    object instanceof Error
      ? {
          object_type: args.object_type,
          object_name: args.object_name.toUpperCase() || null,
        }
      : sourceObjectRecord(object);
  return withStructuredFailure(await readSourcePart(context, args, options), {
    object_type: target.object_type,
    object_name: target.object_name,
    ...('parent' in target && target.parent !== null
      ? { parent: target.parent }
      : {}),
  });
}

export async function handleGetSourcePart(
  context: HandlerContext,
  given: GetSourcePartArgs,
) {
  return readSourceParts(context, given, {
    tool: 'GetSourcePart',
    range: elementRange(given),
    detail: detailOf(given),
  });
}
