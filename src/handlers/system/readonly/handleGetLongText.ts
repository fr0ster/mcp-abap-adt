/**
 * `GetLongText`: SAPscript texts — a form's definition and its texts, a
 * standard text, a document's long text — read from the tables they are
 * stored in, by this server's own code: the headers from `STXH`, the lines
 * from `STXL`, whose cluster (`CLUSTD`) is decoded here
 * (`lib/clusters/longTextLines.ts`). No RFC module, no class: ADT serves no
 * read of these texts, so the table route is the one an analysis tool
 * takes (spec, part 4); `READ_TEXT` through a helper class stays the
 * library script's fallback.
 *
 * Both reads go through the free-style data preview (`getSqlQuery`). The
 * tool is no data tool: every text object is read without
 * `--enable-data-tools` (owner, 2026-12-24); its tables (`STXH`, `STXL`)
 * are checked by the table lists, and it is refused first where the
 * system's discovery lists the data preview without `datapreview/freestyle`
 * (`toolNeeds.ts`).
 *
 * The preview may refuse `ORDER BY` (it appends its own `INTO` after the
 * statement, which some releases refuse there), so the rows are sorted
 * here: each text's `STXL` rows joined in `SRTF2` order. A name pattern's
 * `*` is sent as `LIKE`'s `%`, and the rows SAP answers are then held to the
 * pattern here, since `LIKE` also reads `_` and `%` in a name as wildcards.
 * The selection is the caller's; the row count asked of the preview is the
 * largest SAP accepts, so no count of this server's cuts it. A text whose
 * rows cannot be decoded is named unread with its key and the reason, first
 * in the answer.
 */
import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  CLUSTER_REFUSAL_WORDS,
  type ClusterRow,
} from '../../../lib/clusters/exportCluster';
import {
  type LongTextRefusal,
  longTextLines,
  NOT_A_TEXT_TABLE_WORDS,
} from '../../../lib/clusters/longTextLines';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  kindObjectProblem,
  kindObjectWords,
  LONG_TEXT_KIND_NAMES,
  type LongTextKind,
  presetObject,
} from '../../../lib/longTexts/kinds';
import { analyseException } from '../../../lib/readings';
import type { AdtReading } from '../../../lib/strategies/reading';
import { ourUtils } from '../../../lib/strategies/resultSets';
import type { SqlPreview } from '../../../lib/strategies/sqlPreview';

/**
 * The largest row count the data preview accepts (measured on the BTP ABAP
 * environment, 2026-11-27: 2147483646 accepted, 2147483647 refused; and on
 * premise, 2026-12-24: the long-text live run read with it): SAP's bound, so
 * the caller's selection alone decides what is read.
 */
export const LARGEST_ROW_COUNT = 2147483646;

/** SAPscript texts' area of `STXL` (`RELID`). */
const TEXT_AREA = 'TX';

/** The `STXH` columns read: the text's key and its header. */
const HEADER_COLUMNS = [
  'TDOBJECT',
  'TDNAME',
  'TDID',
  'TDSPRAS',
  'TDTITLE',
  'TDSTYLE',
  'TDFORM',
  'TDFUSER',
  'TDFDATE',
  'TDLUSER',
  'TDLDATE',
] as const;

/** The `STXL` columns read: the text's key and its cluster rows. */
const LINE_COLUMNS = [
  'TDOBJECT',
  'TDNAME',
  'TDID',
  'TDSPRAS',
  'SRTF2',
  'CLUSTR',
  'CLUSTD',
] as const;

/** Core's names of the kind and the object, in the rule's words. */
const CORE_NAMES = { kind: 'kind', object: 'object' } as const;

/** The shared rule of a kind and an object (`kindObjectProblem`), in core's words. */
function kindAndObject(
  args: { kind?: LongTextKind | undefined; object?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  const found = kindObjectProblem(args.kind, args.object);
  if (found === undefined) return;
  ctx.addIssue({
    code: 'custom',
    message: kindObjectWords(found, CORE_NAMES),
    path: ['object'],
  });
}

export const TOOL_DEFINITION = {
  name: 'GetLongText',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads SAPscript texts — forms, styles, standard texts, business object texts — each with its header; an undecodable text comes first, with key and reason.',
    ),
  }),
  inputSchema: z
    .object({
      kind: z
        .enum(LONG_TEXT_KIND_NAMES)
        .optional()
        .describe(
          'FORM (SE71), STYLE (SE72), STANDARD_TEXT (SO10) set their own text object; LONG_TEXT reads the one given as object. Not given: object names it.',
        ),
      object: z
        .string()
        .optional()
        .describe(
          'Text object (TDOBJECT), such as VBBK. Required with LONG_TEXT or without kind; refused beside FORM, STYLE and STANDARD_TEXT.',
        ),
      name: requiredText('name is required').describe(
        'Text name (TDNAME), or a pattern with * for any characters.',
      ),
      id: z
        .string()
        .optional()
        .describe(
          "Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.",
        ),
      language: z
        .string()
        .optional()
        .describe(
          "SAP's one-character language key (TDSPRAS) as stored. Not given: every language.",
        ),
    })
    .superRefine(kindAndObject),
} as const;

type GetLongTextArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The selection as sent: object and ID upper-cased, the name and the language key as given. */
interface Selection {
  readonly object: string;
  readonly name: string;
  readonly id?: string | undefined;
  readonly language?: string | undefined;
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

/** Whether `name` matches `pattern`, whose `*` stands for any characters and nothing else is special. */
export function matchesPattern(name: string, pattern: string): boolean {
  const parts = pattern.split('*');
  const [first, ...rest] = parts;
  if (rest.length === 0) return name === pattern;
  if (first === undefined || !name.startsWith(first)) return false;
  let at = first.length;
  const last = rest.pop() ?? '';
  for (const part of rest) {
    const found = name.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return name.length - at >= last.length && name.endsWith(last);
}

/** The conditions of the selection, one per line. */
function conditions(selection: Selection): string[] {
  const lines = [
    `TDOBJECT = ${literal(selection.object)}`,
    selection.name.includes('*')
      ? `TDNAME LIKE ${literal(likePattern(selection.name))}`
      : `TDNAME = ${literal(selection.name)}`,
  ];
  if (selection.id !== undefined) lines.push(`TDID = ${literal(selection.id)}`);
  if (selection.language !== undefined) {
    lines.push(`TDSPRAS = ${literal(selection.language)}`);
  }
  return lines;
}

/** The `STXH` read of the selection. */
export function headerQuery(selection: Selection): string {
  return [
    `SELECT ${HEADER_COLUMNS.join(', ')}`,
    'FROM STXH',
    `WHERE ${conditions(selection).join('\nAND ')}`,
  ].join('\n');
}

/** The `STXL` read of the selection: the same conditions, in the texts' area. */
export function linesQuery(selection: Selection): string {
  return [
    `SELECT ${LINE_COLUMNS.join(', ')}`,
    'FROM STXL',
    `WHERE RELID = ${literal(TEXT_AREA)}`,
    `AND ${conditions(selection).join('\nAND ')}`,
  ].join('\n');
}

/** A cell of a preview row: its text without trailing blanks, a blank cell empty. */
function cell(row: Readonly<Record<string, string | null>>, column: string) {
  return (row[column] ?? '').trimEnd();
}

/** A text's key, as the answer names it. */
interface TextKey {
  readonly object: string;
  readonly name: string;
  readonly id: string;
  readonly language: string;
}

function keyOf(row: Readonly<Record<string, string | null>>): TextKey {
  return {
    object: cell(row, 'TDOBJECT'),
    name: cell(row, 'TDNAME'),
    id: cell(row, 'TDID'),
    language: cell(row, 'TDSPRAS'),
  };
}

/** One string per key, for grouping: the four fields joined by a character none of them holds. */
function keyText(key: TextKey): string {
  return [key.object, key.name, key.id, key.language].join('\u0000');
}

/** A text read: its key, its header and its lines, each `[format, line]`. */
export interface LongText extends TextKey {
  readonly title: string;
  readonly style: string;
  readonly form: string;
  readonly created_by: string;
  readonly created_on: string;
  readonly changed_by: string;
  readonly changed_on: string;
  readonly lines: readonly (readonly [string, string])[];
}

/** A text not read: its key, the reason and its words. */
export interface UnreadText extends TextKey {
  readonly reason: LongTextRefusal;
  readonly words: string;
}

/** The answer: the texts not read first, then the texts. */
export interface LongTextAnswer {
  readonly unread?: readonly UnreadText[] | undefined;
  /** When SAP answered fewer rows than a selection holds: which read, of how many. */
  readonly incomplete?: string | undefined;
  readonly texts: readonly LongText[];
}

function wordsOf(reason: LongTextRefusal): string {
  return reason === 'not-a-text-table'
    ? NOT_A_TEXT_TABLE_WORDS
    : CLUSTER_REFUSAL_WORDS[reason];
}

/** What cut a read: its table and how many rows came of how many, when SAP reports fewer than it holds. */
function cutOf(table: string, preview: SqlPreview): string | undefined {
  return preview.total_rows !== undefined &&
    preview.rows.length < preview.total_rows
    ? `${table} ${preview.rows.length} of ${preview.total_rows} rows`
    : undefined;
}

/**
 * The answer from the `STXH` rows and, when any header was selected, the
 * `STXL` rows: the headers held to the name pattern, each text's rows
 * decoded, a text that cannot be decoded named unread.
 */
export function longTextAnswer(
  selection: Selection,
  headers: SqlPreview,
  lines: SqlPreview | undefined,
): LongTextAnswer {
  const selected = headers.rows.filter((row) =>
    matchesPattern(cell(row, 'TDNAME'), selection.name),
  );
  const rowsByKey = new Map<string, ClusterRow[]>();
  for (const row of lines?.rows ?? []) {
    const key = keyText(keyOf(row));
    const rows = rowsByKey.get(key) ?? [];
    rows.push({
      srtf2: cell(row, 'SRTF2'),
      clustr: cell(row, 'CLUSTR'),
      clustd: cell(row, 'CLUSTD'),
    });
    rowsByKey.set(key, rows);
  }
  const texts: LongText[] = [];
  const unread: UnreadText[] = [];
  for (const header of selected) {
    const key = keyOf(header);
    const decoded = longTextLines(rowsByKey.get(keyText(key)) ?? []);
    if (!decoded.ok) {
      unread.push({
        ...key,
        reason: decoded.reason,
        words: wordsOf(decoded.reason),
      });
      continue;
    }
    texts.push({
      ...key,
      title: cell(header, 'TDTITLE'),
      style: cell(header, 'TDSTYLE'),
      form: cell(header, 'TDFORM'),
      created_by: cell(header, 'TDFUSER'),
      created_on: cell(header, 'TDFDATE'),
      changed_by: cell(header, 'TDLUSER'),
      changed_on: cell(header, 'TDLDATE'),
      lines: decoded.value.map((line) => [line.format, line.line] as const),
    });
  }
  const cuts = [
    cutOf('STXH', headers),
    ...(lines === undefined ? [] : [cutOf('STXL', lines)]),
  ].filter((cut): cut is string => cut !== undefined);
  return {
    ...(unread.length === 0 ? {} : { unread }),
    ...(cuts.length === 0 ? {} : { incomplete: cuts.join('; ') }),
    texts,
  };
}

/**
 * The selection of `args`: object and ID upper-cased; the language key as
 * stored, trimmed only — SAP's internal keys (T002-SPRAS) are of either
 * case (`i` Indonesian, `I` Italian); a blank ID or language not given.
 */
function selectionOf(args: GetLongTextArgs): Selection | undefined {
  const id = args.id?.trim().toUpperCase();
  const language = args.language?.trim();
  const object =
    (args.kind === undefined ? undefined : presetObject(args.kind)) ??
    args.object;
  // The schema's rule leaves none without an object; a caller past it gets
  // the rule's words, never a read of an empty object.
  if (object === undefined || object.trim() === '') return undefined;
  return {
    object: object.trim().toUpperCase(),
    name: args.name.trim(),
    ...(id === undefined || id === '' ? {} : { id }),
    ...(language === undefined || language === '' ? {} : { language }),
  };
}

export async function handleGetLongText(
  context: HandlerContext,
  args: GetLongTextArgs,
) {
  const { connection, logger } = context;
  const selection = selectionOf(args);
  if (selection === undefined) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: kindObjectWords({ problem: 'required' }, CORE_NAMES),
        },
      ],
    };
  }
  const read = (sqlQuery: string) =>
    withAdtHeaders(context, 'utils.getSqlQuery', (headers) =>
      createAdtClient(connection, logger)
        .getUtils(ourUtils)
        .getSqlQuery(
          {
            sql_query: sqlQuery,
            row_number: LARGEST_ROW_COUNT,
            // The destination's line break (`--sql-line-break`); absent,
            // none is passed and adt-clients sends CRLF.
            ...(context.sqlLineBreak !== undefined && {
              lineBreak: context.sqlLineBreak,
            }),
          },
          { headers, analyse: analyseException },
        ),
    );
  // The headers' reading, kept for the projection of the lines' one; none
  // selected, the lines are not read and the headers' reading is answered.
  let headers: AdtReading<SqlPreview> | undefined;
  let linesRead = false;
  return answer(
    { tool: 'GetLongText', detail: 'full' },
    async () => {
      const head = await read(headerQuery(selection));
      if (!head.ok) return head;
      const reading = head.getResult().value;
      headers = reading;
      const any = reading.value.rows.some((row) =>
        matchesPattern(cell(row, 'TDNAME'), selection.name),
      );
      if (!any) return head;
      linesRead = true;
      return read(linesQuery(selection));
    },
    (reading) =>
      headers !== undefined && linesRead
        ? longTextAnswer(selection, headers.value, reading.value)
        : longTextAnswer(selection, reading.value, undefined),
  );
}
