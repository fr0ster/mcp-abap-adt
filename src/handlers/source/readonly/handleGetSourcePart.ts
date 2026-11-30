/**
 * `GetSourcePart` (spec §5.4, design §5, §8): one or several elements of an
 * ABAP object's source, each located in its one include by the analyzer
 * (`codeAnalyzerOf`, the requests of design §4.5's `part` row), or a line
 * range inside one. Each element answers its lines as SAP holds them, its
 * first and last line in the include, its line count, whether it shares a
 * line or a statement, and the include's `source_hash` and `etag`.
 *
 * Refused before any request: no target (`targets_empty`), a range with
 * more than one target (`range_needs_one_target`), a stated legacy system.
 * A range outside the element is `range_outside`, after the read. One
 * target's refusal is its own entry beside the others' answers; a refusal
 * of the call (the outline, the envelope) is the call's answer.
 */

import * as z from 'zod';
import { answerThrown, type McpResult } from '../../../lib/answer';
import {
  purpose,
  sourcePartTargets,
  toolDescription,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { cutSource } from '../../../lib/handlers/sourceRange';
import type { AnswerObject } from '../../../lib/json';
import {
  addressFields,
  failedAnswer,
  failedEntry,
  refusalAnswer,
} from '../../../lib/sourceParts/answers';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import { SOURCE_PART_SHAPE } from '../../../lib/sourceParts/schema';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  Located,
  LocatedPart,
  SourceObject,
  Target,
} from '../../../lib/sourceParts/types';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetSourcePart',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads one or several elements of the source of an ABAP class, interface, program, include or function group, whole or in a range.',
    ),
    notes: [sourcePartTargets],
  }),
  inputSchema: z.object(SOURCE_PART_SHAPE),
} as const;

export type GetSourcePartArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The object a call names, as the analyzer takes it. */
function sourceObjectOf(args: GetSourcePartArgs): SourceObject | Error {
  const name = args.object_name.toUpperCase();
  if (args.object_type === 'FUGR/FF') {
    if (args.function_group === undefined || args.function_group === '') {
      return new Error('function_group is required with object_type FUGR/FF');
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
): AnswerObject | 'outside' {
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
    address: addressFields(part.address),
    include: part.include,
    text: cut.text,
    first_line: cut.start_line,
    last_line: cut.end_line,
    line_count: count,
    ...(range === undefined ? {} : { start_line: start, end_line: end }),
    shares: part.shares,
    source_hash: sourceHash(part.text),
    ...(part.etag === undefined ? {} : { etag: part.etag }),
  };
}

/** The answer of a call whose targets the analyzer located. */
function partsAnswer(
  args: GetSourcePartArgs,
  object: SourceObject,
  parts: readonly Located<LocatedPart>[],
): McpResult {
  const range =
    args.start_line === undefined && args.end_line === undefined
      ? undefined
      : { start: args.start_line, end: args.end_line };
  const entries: AnswerObject[] = [];
  for (const located of parts) {
    if (located.kind !== 'ok') {
      entries.push(failedEntry(located));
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
    entries.push(entry);
  }
  return {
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

export async function handleGetSourcePart(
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
    const located = await codeAnalyzerOf(context).part(
      object,
      args.targets.map(targetOf),
      { version: args.version ?? 'active' },
    );
    if (located.kind !== 'ok') return failedAnswer(located);
    return partsAnswer(args, object, located.value);
  } catch (thrown) {
    return answerThrown(thrown, ctx);
  }
}
