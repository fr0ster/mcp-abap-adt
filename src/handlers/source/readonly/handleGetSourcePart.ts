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
import { cutSource, withLfLineEnds } from '../../../lib/handlers/sourceRange';
import type { AnswerObject } from '../../../lib/json';
import {
  addressFields,
  failedEntry,
  refusalAnswer,
} from '../../../lib/sourceParts/answers';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import { SOURCE_PART_SHAPE } from '../../../lib/sourceParts/schema';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  CodeAnalyzer,
  ExpandedPart,
  Located,
  LocatedPart,
  SapAnswer,
  SourceObject,
  Target,
} from '../../../lib/sourceParts/types';
import { moduleGroupOf } from '../../../lib/strategies/functionModuleGroup';
import {
  type ExpandedSourcePart,
  GetSourcePartSchema,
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
  inputSchema: z.object(SOURCE_PART_SHAPE),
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

/** The lines of an element, or of a range relative to it. */
function partEntry(
  part: LocatedPart,
  range: { start: number | undefined; end: number | undefined } | undefined,
): Omit<z.infer<typeof LocatedSourcePart>, 'target_index'> | 'outside' {
  const count = part.lastLine - part.firstLine + 1;
  const start = range?.start ?? 1;
  const end = range?.end ?? count;
  if (start > count || end > count) return 'outside';
  const cut = cutSource(part.text, {
    start: part.firstLine + start - 1,
    end: part.firstLine + end - 1,
  });
  if (cut instanceof Error) return 'outside';
  return {
    kind: 'part',
    address: { ...part.address, scope: [...part.address.scope] },
    include: part.include,
    // LF line ends answered; the hash is of the include as SAP holds it.
    text: withLfLineEnds(cut.text),
    first_line: cut.start_line,
    last_line: cut.end_line,
    line_count: count,
    ...(range === undefined ? {} : { start_line: start, end_line: end }),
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
  args: GetSourcePartArgs,
  parts: readonly Located<LocatedPart>[],
): Promise<readonly TargetRead[]> {
  if (
    (args.version ?? 'active') !== 'active' ||
    args.start_line !== undefined ||
    args.end_line !== undefined ||
    analyzer.expand === undefined
  )
    return parts;
  const crossing: [number, GetSourcePartArgs['targets'][number]][] = [];
  for (const [index, located] of parts.entries()) {
    const target = args.targets[index];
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
    crossing.map(([, target]) => targetOf(target)),
    {},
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

/** The answer of a call whose targets the analyzer located. */
function partsAnswer(
  args: GetSourcePartArgs,
  object: SourceObject,
  parts: readonly TargetRead[],
): McpResult {
  const range =
    args.start_line === undefined && args.end_line === undefined
      ? undefined
      : { start: args.start_line, end: args.end_line };
  const entries: AnswerObject[] = [];
  const successes: (
    | z.infer<typeof LocatedSourcePart>
    | z.infer<typeof ExpandedSourcePart>
  )[] = [];
  const errors: ItemError[] = [];
  const identity = sourceObjectRecord(object);
  const errorTarget = (target_index: number) => ({
    object_type: identity.object_type,
    object_name: identity.object_name,
    ...(identity.parent === null ? {} : { parent: identity.parent }),
    target_index,
  });
  for (const [target_index, located] of parts.entries()) {
    if (located.kind === 'expanded') {
      const expanded = located.value;
      successes.push({
        ...expandedEntry(expanded, (failed) =>
          locatedError(failed, errorTarget(target_index)),
        ),
        target_index,
      });
      entries.push({
        ...expandedEntry(expanded, failedEntry),
        address: addressFields(expanded.address),
      });
      continue;
    }
    if (located.kind !== 'ok') {
      entries.push(failedEntry(located));
      const target = args.targets[target_index];
      errors.push(
        locatedError(
          located,
          errorTarget(target_index),
          target === undefined ? {} : target,
        ),
      );
      continue;
    }
    const entry = partEntry(located.value, range);
    if (entry === 'outside') {
      return refusalAnswer({
        code: 'range_outside',
        message: `the range lies outside the element: it has ${located.value.lastLine - located.value.firstLine + 1} lines`,
        address: located.value.address,
        line_count: located.value.lastLine - located.value.firstLine + 1,
      });
    }
    successes.push({ ...entry, target_index });
    entries.push({ ...entry, address: addressFields(located.value.address) });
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
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          success: true,
          object_type: object.type,
          object_name: object.name,
          ...(object.type === 'FUGR/FF'
            ? { function_group: object.group }
            : {}),
          version: args.version ?? 'active',
          parts: entries,
        }),
      },
    ],
  };
}

async function readSourcePart(
  context: HandlerContext,
  args: GetSourcePartArgs,
) {
  const ctx = { tool: 'GetSourcePart', detail: 'terse' } as const;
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
  if (
    args.start_line !== undefined &&
    args.end_line !== undefined &&
    args.end_line < args.start_line
  ) {
    return return_error(new Error('end_line must not be before start_line'));
  }
  const object = sourceObjectOf(args);
  if (object instanceof Error) return return_error(object);
  try {
    const analyzer = codeAnalyzerOf(context);
    const located = await analyzer.part(object, args.targets.map(targetOf), {
      version: args.version ?? 'active',
    });
    if (located.kind !== 'ok')
      return structuredLocatedFailure(located, {
        object_type: object.type,
        object_name: object.name,
        ...(object.type === 'FUGR/FF'
          ? { parent: sourceObjectRecord(object).parent ?? undefined }
          : {}),
      });
    return partsAnswer(
      args,
      object,
      await withExpansions(analyzer, object, args, located.value),
    );
  } catch (thrown) {
    return answerThrown(thrown, ctx);
  }
}

export async function handleGetSourcePart(
  context: HandlerContext,
  given: GetSourcePartArgs,
) {
  // A function module without its group: at the group SAP's repository
  // search names (one search).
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
  return withStructuredFailure(await readSourcePart(context, args), {
    object_type: target.object_type,
    object_name: target.object_name,
    ...('parent' in target && target.parent !== null
      ? { parent: target.parent }
      : {}),
  });
}
