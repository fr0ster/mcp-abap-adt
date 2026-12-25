/**
 * `GetProgramVariant`: a program's selection-screen variants — each
 * variant's header and its values — read from the tables they are stored
 * in, by this server's own code: the headers from `VARID`, the texts from
 * `VARIT` in a language asked for, the values from `VARI` (`RELID` `VA`, one
 * cluster per variant), decoded here (`lib/clusters/variantValues.ts`). No
 * RFC module, no class: ADT serves no read of a program's variants (its
 * discovery lists ATC check variants and feed variants only), so the table
 * route is the one an analysis tool takes (spec, part 4).
 *
 * Every read goes through the free-style data preview (`getSqlQuery`). The
 * tool is no data tool: a variant's values are development and support data,
 * read without `--enable-data-tools` as long texts are (owner, 2026-12-24);
 * the tables it reads are checked by the table lists, and it is refused first
 * where the system's discovery lists the data preview without
 * `datapreview/freestyle` (`toolNeeds.ts`).
 *
 * The preview may refuse `ORDER BY` (it appends its own `INTO` after the
 * statement, which some releases refuse there), so the rows are sorted here.
 * A variant pattern's `*` is sent as `LIKE`'s `%` and the rows SAP
 * answers are then held to the pattern here. A variant whose values cannot
 * be decoded is named unread with the reason, first in the answer; a read
 * that fails after the headers leaves what was read and is named first.
 */
import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer, answerFailure, answerPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import type { ClusterRow } from '../../../lib/clusters/exportCluster';
import {
  type UnmeasuredType,
  VARIANT_VALUE_REFUSAL_WORDS,
  type VariantRead,
  type VariantRefusal,
  type VariantValue,
  variantValues,
} from '../../../lib/clusters/variantValues';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonValue } from '../../../lib/json';
import { analyseException } from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';
import type { SqlPreview } from '../../../lib/strategies/sqlPreview';
import { LARGEST_ROW_COUNT, matchesPattern } from './handleGetLongText';

/** The variants' values area of `VARI` (`RELID`). */
const VALUES_AREA = 'VA';

/** The `VARID` columns read: the variant's key and its header. */
const HEADER_COLUMNS = [
  'VARIANT',
  'ENAME',
  'EDAT',
  'ETIME',
  'AENAME',
  'AEDAT',
  'AETIME',
  'PROTECTED',
  'ENVIRONMNT',
  'TRANSPORT',
] as const;

/** Whether `value` holds no control character (CR, LF, tab, …): a statement line is never split by a value. */
function printable(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

const LANGUAGE_WORDS =
  "language is SAP's one-character key as VARIT stores it (E, D, 1, …), not an ISO code such as EN";

export const TOOL_DEFINITION = {
  name: 'GetProgramVariant',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      "Reads a program's selection-screen variants — each header and its parameter and select-option values; undecodable values come first, with the reason.",
    ),
  }),
  inputSchema: z.object({
    program: z
      .string()
      .refine((value) => value.trim() !== '', {
        message: 'program is required',
      })
      .refine(printable, { message: 'program holds no control character' })
      .describe('Program (REPORT) whose variants are read.'),
    variant: z
      .string()
      .refine(printable, { message: 'variant holds no control character' })
      .optional()
      .describe('Variant name, or a pattern with *. Not given: every variant.'),
    language: z
      .string()
      .refine((value) => [...value.trim()].length === 1 && printable(value), {
        message: LANGUAGE_WORDS,
      })
      .optional()
      .describe(
        "SAP's one-character language key of the variant texts (VARIT), as stored: E, D, 1, …. Not given: no texts, VARIT not read.",
      ),
    values: z
      .boolean()
      .optional()
      .describe(
        'Default true: each variant with its values. false: the headers alone, VARI not read.',
      ),
  }),
} as const;

type GetProgramVariantArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The selection as sent: the program and variant upper-cased as SAP keeps them, the language key as given. */
interface Selection {
  readonly program: string;
  readonly variant?: string | undefined;
  readonly language?: string | undefined;
  readonly values: boolean;
}

/** `value` as an ABAP SQL literal: quoted, a quote inside doubled. */
function literal(value: string): string {
  let quoted = "'";
  for (const char of value) quoted += char === "'" ? "''" : char;
  return `${quoted}'`;
}

/** `pattern` as a `LIKE` pattern: each `*` a `%`. */
function likePattern(pattern: string): string {
  let like = '';
  for (const char of pattern) like += char === '*' ? '%' : char;
  return like;
}

/** The program's and variant's conditions. */
function conditions(selection: Selection): string[] {
  const lines = [`REPORT = ${literal(selection.program)}`];
  const variant = selection.variant;
  if (variant !== undefined) {
    lines.push(
      variant.includes('*')
        ? `VARIANT LIKE ${literal(likePattern(variant))}`
        : `VARIANT = ${literal(variant)}`,
    );
  }
  return lines;
}

/** The `VARID` read of the selection. */
function headerQuery(selection: Selection): string {
  return [
    `SELECT ${HEADER_COLUMNS.join(', ')}`,
    'FROM VARID',
    `WHERE ${conditions(selection).join('\nAND ')}`,
  ].join('\n');
}

/** The `VARIT` read of the selection's texts in `language`. */
function textsQuery(selection: Selection, language: string): string {
  return [
    'SELECT VARIANT, VTEXT',
    'FROM VARIT',
    `WHERE LANGU = ${literal(language)}`,
    `AND ${conditions(selection).join('\nAND ')}`,
  ].join('\n');
}

/** The `VARI` read of the selection's values. */
function valuesQuery(selection: Selection): string {
  return [
    'SELECT VARIANT, SRTF2, CLUSTR, CLUSTD',
    'FROM VARI',
    `WHERE RELID = ${literal(VALUES_AREA)}`,
    `AND ${conditions(selection).join('\nAND ')}`,
  ].join('\n');
}

type PreviewRow = Readonly<Record<string, string | null>>;

/** A cell of a preview row: its text without trailing blanks, a blank cell empty. */
function cell(row: PreviewRow, column: string): string {
  return (row[column] ?? '').trimEnd();
}

/** The headers the selection holds, held to its pattern, in their names' order. */
function selectedHeaders(selection: Selection, headers: SqlPreview) {
  const pattern = selection.variant;
  return headers.rows
    .filter(
      (row) =>
        pattern === undefined ||
        !pattern.includes('*') ||
        matchesPattern(cell(row, 'VARIANT'), pattern),
    )
    .sort((a, b) => {
      const x = cell(a, 'VARIANT');
      const y = cell(b, 'VARIANT');
      return x < y ? -1 : x > y ? 1 : 0;
    });
}

/** Why a variant's values are not answered: the decoder's reasons and the header's. */
export type UnreadReason = VariantRefusal | 'values-not-stored';

const VALUES_NOT_STORED_WORDS =
  'VARID names the variant, but VARI holds no values (VA) for it';

function wordsOf(reason: UnreadReason): string {
  return reason === 'values-not-stored'
    ? VALUES_NOT_STORED_WORDS
    : VARIANT_VALUE_REFUSAL_WORDS[reason];
}

/** A variant not read: its name, the reason, its words and the element it is about. */
export interface UnreadVariant {
  readonly variant: string;
  readonly reason: UnreadReason;
  readonly words: string;
  readonly element?: string | undefined;
}

/** An element of an answered variant whose value is not read: the variant, the element, the reason and its words. */
export interface UnreadElement {
  readonly variant: string;
  readonly element: string;
  readonly reason: VariantRefusal;
  readonly words: string;
}

/** An element answered whose type was not measured against `RS_VARIANT_CONTENTS_RFC`: the variant, the element, the type and what that means. */
export interface UnmeasuredValue {
  readonly variant: string;
  readonly element: string;
  readonly type: UnmeasuredType;
  readonly words: string;
}

const UNMEASURED_WORDS: Readonly<Record<UnmeasuredType, string>> = {
  X: 'type X, answered as upper-case hex: not compared with RS_VARIANT_CONTENTS_RFC, which may render it otherwise',
  I: 'type I, answered as a number in text: not compared with RS_VARIANT_CONTENTS_RFC, which may render it otherwise',
};

/** A read that failed after the headers: its table, what the answer lacks for it, and SAP's answer as a failure reads it. */
export interface FailedRead {
  readonly table: 'VARIT' | 'VARI';
  readonly words: string;
  readonly error: JsonValue;
}

const FAILED_WORDS: Readonly<Record<FailedRead['table'], string>> = {
  VARIT: 'the VARIT read failed: the variants are answered without texts',
  VARI: "the VARI read failed: the variants' headers are answered, their values are not",
};

/** A variant read: its name, its header and, when asked, its text (absent where VARIT holds no row in the language) and values. */
export interface ProgramVariant {
  readonly variant: string;
  readonly text?: string | undefined;
  readonly created_by: string;
  readonly created_on: string;
  readonly created_at: string;
  readonly changed_by: string;
  readonly changed_on: string;
  readonly changed_at: string;
  readonly protected: boolean;
  /** `ENVIRONMNT`: where the variant may be used, SAP's code as stored. */
  readonly environment: string;
  /** `TRANSPORT`: SAP's code as stored. */
  readonly transport: string;
  readonly values?: readonly VariantValue[] | undefined;
}

/** The answer: what is not read first, then the variants. */
export interface ProgramVariantAnswer {
  readonly unread?: readonly UnreadVariant[] | undefined;
  /** Elements of answered variants that are not read: the variant answers the others. */
  readonly elements_unread?: readonly UnreadElement[] | undefined;
  /** Elements answered whose type is not measured. */
  readonly unmeasured?: readonly UnmeasuredValue[] | undefined;
  readonly failed?: readonly FailedRead[] | undefined;
  /** When SAP answered fewer rows than a selection holds: which read, of how many. */
  readonly incomplete?: string | undefined;
  readonly program: string;
  readonly variants: readonly ProgramVariant[];
}

/** What cut a read: its table and how many rows came of how many, when SAP reports fewer than it holds. */
function cutOf(table: string, preview: SqlPreview): string | undefined {
  return preview.total_rows !== undefined &&
    preview.rows.length < preview.total_rows
    ? `${table} ${preview.rows.length} of ${preview.total_rows} rows`
    : undefined;
}

/** A variant's decoded values, or why they are not answered. */
type DecodedVariant =
  | { readonly ok: true; readonly read: VariantRead }
  | {
      readonly ok: false;
      readonly reason: UnreadReason;
      readonly element?: string | undefined;
    };

/** The values of every selected variant, by name, decoded once. */
function decodedVariants(
  headers: readonly PreviewRow[],
  rows: SqlPreview,
): ReadonlyMap<string, DecodedVariant> {
  const byVariant = new Map<string, ClusterRow[]>();
  for (const row of rows.rows) {
    const name = cell(row, 'VARIANT');
    const list = byVariant.get(name) ?? [];
    list.push({
      srtf2: cell(row, 'SRTF2'),
      clustr: cell(row, 'CLUSTR'),
      clustd: cell(row, 'CLUSTD'),
    });
    byVariant.set(name, list);
  }
  const decoded = new Map<string, DecodedVariant>();
  for (const header of headers) {
    const name = cell(header, 'VARIANT');
    const stored = byVariant.get(name);
    if (stored === undefined) {
      decoded.set(name, { ok: false, reason: 'values-not-stored' });
      continue;
    }
    const read = variantValues(stored);
    decoded.set(
      name,
      read.ok
        ? { ok: true, read: read.value }
        : {
            ok: false,
            reason: read.reason,
            ...(read.object === undefined ? {} : { element: read.object }),
          },
    );
  }
  return decoded;
}

/** What was read: the headers always, then what the chain got to. */
interface VariantReads {
  readonly headers: SqlPreview;
  readonly texts?: SqlPreview | undefined;
  readonly values?:
    | {
        readonly preview: SqlPreview;
        readonly decoded: ReadonlyMap<string, DecodedVariant>;
      }
    | undefined;
  readonly failed: readonly FailedRead[];
}

/** The answer from what was read: the headers held to the pattern, each variant's values; what is not read named first. */
function programVariantAnswer(
  selection: Selection,
  reads: VariantReads,
): ProgramVariantAnswer {
  const chosen = selectedHeaders(selection, reads.headers);
  const texts = new Map<string, string>();
  for (const row of reads.texts?.rows ?? []) {
    texts.set(cell(row, 'VARIANT'), cell(row, 'VTEXT'));
  }
  const unread: UnreadVariant[] = [];
  const elementsUnread: UnreadElement[] = [];
  const unmeasured: UnmeasuredValue[] = [];
  const variants: ProgramVariant[] = [];
  for (const header of chosen) {
    const name = cell(header, 'VARIANT');
    const read = reads.values?.decoded.get(name);
    if (read !== undefined && !read.ok) {
      unread.push({
        variant: name,
        reason: read.reason,
        words: wordsOf(read.reason),
        ...(read.element === undefined ? {} : { element: read.element }),
      });
      continue;
    }
    for (const refused of read?.read.refused ?? []) {
      elementsUnread.push({
        variant: name,
        element: refused.element,
        reason: refused.reason,
        words: VARIANT_VALUE_REFUSAL_WORDS[refused.reason],
      });
    }
    for (const each of read?.read.unmeasured ?? []) {
      unmeasured.push({
        variant: name,
        element: each.element,
        type: each.type,
        words: UNMEASURED_WORDS[each.type],
      });
    }
    const text = texts.get(name);
    variants.push({
      variant: name,
      ...(text === undefined ? {} : { text }),
      created_by: cell(header, 'ENAME'),
      created_on: cell(header, 'EDAT'),
      created_at: cell(header, 'ETIME'),
      changed_by: cell(header, 'AENAME'),
      changed_on: cell(header, 'AEDAT'),
      changed_at: cell(header, 'AETIME'),
      protected: cell(header, 'PROTECTED') !== '',
      environment: cell(header, 'ENVIRONMNT'),
      transport: cell(header, 'TRANSPORT'),
      ...(read === undefined ? {} : { values: read.read.values }),
    });
  }
  const cuts = [
    cutOf('VARID', reads.headers),
    ...(reads.texts === undefined ? [] : [cutOf('VARIT', reads.texts)]),
    ...(reads.values === undefined
      ? []
      : [cutOf('VARI', reads.values.preview)]),
  ].filter((cut): cut is string => cut !== undefined);
  return {
    ...(unread.length === 0 ? {} : { unread }),
    ...(elementsUnread.length === 0 ? {} : { elements_unread: elementsUnread }),
    ...(unmeasured.length === 0 ? {} : { unmeasured }),
    ...(reads.failed.length === 0 ? {} : { failed: reads.failed }),
    ...(cuts.length === 0 ? {} : { incomplete: cuts.join('; ') }),
    program: selection.program,
    variants,
  };
}

/** The selection of `args`: trimmed, the program and the variant upper-cased as SAP keeps them, a blank variant or language not given. */
function selectionOf(args: GetProgramVariantArgs): Selection {
  const variant = args.variant?.trim().toUpperCase();
  const language = args.language?.trim();
  return {
    program: args.program.trim().toUpperCase(),
    ...(variant === undefined || variant === '' ? {} : { variant }),
    ...(language === undefined || language === '' ? {} : { language }),
    values: args.values !== false,
  };
}

export async function handleGetProgramVariant(
  context: HandlerContext,
  args: GetProgramVariantArgs,
) {
  const { connection, logger } = context;
  const selection = selectionOf(args);
  const read = (sqlQuery: string) =>
    withAdtHeaders(context, 'utils.getSqlQuery', (headers) =>
      createAdtClient(connection, logger)
        .getUtils(ourUtils)
        .getSqlQuery(
          {
            sql_query: sqlQuery,
            row_number: LARGEST_ROW_COUNT,
            ...(context.sqlLineBreak !== undefined && {
              lineBreak: context.sqlLineBreak,
            }),
          },
          { headers, analyse: analyseException },
        ),
    );
  const ctx = { tool: 'GetProgramVariant', detail: 'full' } as const;
  // What the chain read after the headers, for the projection: each variant
  // decoded once, a later read's failure kept beside what was read.
  let texts: SqlPreview | undefined;
  let values: VariantReads['values'];
  const failed: FailedRead[] = [];
  const failure = (
    table: FailedRead['table'],
    error: Parameters<typeof answerFailure>[0],
  ) => {
    failed.push({
      table,
      words: FAILED_WORDS[table],
      error: answerPayload(answerFailure(error, ctx)),
    });
  };
  return answer(
    ctx,
    async () => {
      const head = await read(headerQuery(selection));
      if (!head.ok) return head;
      const chosen = selectedHeaders(selection, head.getResult().value.value);
      if (chosen.length === 0) return head;
      if (selection.language !== undefined) {
        const text = await read(textsQuery(selection, selection.language));
        if (text.ok) texts = text.getResult().value.value;
        else failure('VARIT', text.getError());
      }
      if (selection.values) {
        const data = await read(valuesQuery(selection));
        if (data.ok) {
          const preview = data.getResult().value.value;
          values = { preview, decoded: decodedVariants(chosen, preview) };
        } else {
          failure('VARI', data.getError());
        }
      }
      return head;
    },
    (reading) =>
      programVariantAnswer(selection, {
        headers: reading.value,
        texts,
        values,
        failed,
      }),
  );
}
