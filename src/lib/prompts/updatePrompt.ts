/**
 * The update prompt: read the object, then write its new content — one
 * call on the full set; on compact under the family's lock, unlocked after
 * the write whatever it answered.
 */
import * as z from 'zod';
import { COMPACT_UPDATE_TAKES } from '../compact/compactSchemas.js';
import { takesArgument } from '../compact/messageArguments.js';
import { jsonLiteral } from './instruction.js';
import {
  compactNamed,
  familyRows,
  headline,
  lockToolsFor,
  objectPrompt,
  optionalArguments,
  type PromptArguments,
  readStep,
  type ServedRow,
  type StepArguments,
  servedRows,
  stepValue,
  TRANSPORT_REQUEST_WORDS,
  takesLine,
  underLock,
  userValue,
} from './objectPrompts.js';
import {
  COMPACT_ROWS,
  CORE_ORDER,
  FULL_ROWS,
  READ_PART,
  readTypeOf,
  WRITTEN_PART,
} from './objectRows.js';
import { requiredArgument } from './served.js';
import { toolStep } from './source.js';
import type { AbapPrompt, PromptSource, PromptStep } from './types.js';

const CHANGE_WORDS =
  'What to change, in words; the model writes the new content.';

/** The new content's argument, written by the model: a metadata document for a type with no source. */
function contentArgument(row: ServedRow): StepArguments {
  if (row.content === undefined) return [];
  return [
    [
      row.content,
      {
        from: 'model',
        writes:
          WRITTEN_PART(row.type) === 'layout'
            ? 'the whole new layout (the XDP)'
            : READ_PART(row.type) === 'metadata' ||
                WRITTEN_PART(row.type) === 'metadata'
              ? 'the whole new metadata document'
              : 'the whole new source',
      },
    ],
  ];
}

/** The change line, when `change` is given. */
function changeNotes(args: PromptArguments): readonly string[] {
  const change = requiredArgument(args, 'change');
  return change === undefined ? [] : [`The change: ${jsonLiteral(change)}`];
}

/** `update`: read the object, then write it. */
export function updatePrompt(source: PromptSource): AbapPrompt | undefined {
  // A write reads with its own family's read: a full read listed beside
  // the compact tools serves no compact write.
  const reads = {
    full: familyRows(source, FULL_ROWS.get, COMPACT_ROWS.get, 'full'),
    compact: familyRows(source, FULL_ROWS.get, COMPACT_ROWS.get, 'compact'),
  };
  const readOf = (row: ServedRow): ServedRow | undefined => {
    const readType = readTypeOf(row.type);
    return reads[row.family].find((read) => read.type === readType);
  };
  const rows = servedRows(
    source,
    FULL_ROWS.update,
    COMPACT_ROWS.update,
    CORE_ORDER.update,
  ).filter(
    (row) =>
      readOf(row) !== undefined &&
      (row.family === 'full' || lockToolsFor(source, row.type) !== undefined),
  );
  return objectPrompt(
    'update',
    'Changes an ABAP object of object_type named name as change says: reads the object, then writes its new content.',
    rows,
    {
      change: z.string().optional().describe(CHANGE_WORDS),
      transport_request: z
        .string()
        .optional()
        .describe(TRANSPORT_REQUEST_WORDS),
    },
    (row, named, args) => {
      const read = readOf(row);
      const locks = lockToolsFor(source, row.type);
      const write = (handle: StepArguments, state: StepArguments): PromptStep =>
        toolStep(
          row.tool,
          [
            ...compactNamed(row, named),
            ...handle,
            ...contentArgument(row),
            // Compact's write of one part of an Adobe form names the part.
            ...(row.family === 'compact' && WRITTEN_PART(row.type) === 'layout'
              ? [['part', userValue('layout')] as const]
              : []),
            ...(row.family === 'full' ||
            takesArgument(COMPACT_UPDATE_TAKES, row.type, 'transport_request')
              ? optionalArguments(row.tool, args, ['transport_request'])
              : []),
            ...state,
          ],
          { lead: 'Write it' },
        );
      const written = WRITTEN_PART(row.type);
      const readSteps =
        read === undefined
          ? []
          : [
              readStep(read, named, {
                lead: 'Read it',
                ...(written === undefined ? {} : { part: written }),
              }),
            ];
      // A compact Adobe form's layout goes in SAP's measured order: an
      // upload straight onto an active form is refused (422 "The model could
      // not be retrieved from the database"), so under the one lock its
      // metadata is read and written back first, then the layout; after the
      // unlock the form is activated. The full family's UpdateAdobeForm runs
      // that order itself.
      const formLayout =
        row.family === 'compact' && WRITTEN_PART(row.type) === 'layout';
      const lockedAt = readSteps.length + 1;
      const formWrite = (
        handle: StepArguments,
        state: StepArguments,
      ): readonly PromptStep[] =>
        read === undefined
          ? [write(handle, state)]
          : [
              readStep(read, named, {
                lead: 'Read its metadata',
                part: 'metadata',
              }),
              toolStep(
                row.tool,
                [
                  ...compactNamed(row, named),
                  ...handle,
                  ['source_code', stepValue(lockedAt + 1, 'metadata')],
                  ['part', userValue('metadata')],
                  ...(takesArgument(
                    COMPACT_UPDATE_TAKES,
                    row.type,
                    'transport_request',
                  )
                    ? optionalArguments(row.tool, args, ['transport_request'])
                    : []),
                  ...state,
                ],
                { lead: 'Write the metadata back as read' },
              ),
              write(handle, state),
            ];
      const activation = formLayout
        ? familyRows(
            source,
            FULL_ROWS.activate,
            COMPACT_ROWS.activate,
            'compact',
          ).find((active) => active.type === row.type)
        : undefined;
      const steps =
        row.family === 'compact' && locks !== undefined
          ? [
              ...readSteps,
              ...underLock(
                source,
                locks,
                row.type,
                named,
                formLayout ? formWrite : write,
                lockedAt,
              ),
              ...(activation === undefined
                ? []
                : [
                    toolStep(activation.tool, compactNamed(activation, named), {
                      lead: 'Activate it',
                    }),
                  ]),
            ]
          : [...readSteps, write([], [])];
      return {
        headline: headline('Update', row.type, named.name),
        steps,
        notes: [
          ...(row.family === 'compact' ? [takesLine(row.type, row.token)] : []),
          ...changeNotes(args),
        ],
      };
    },
  );
}
