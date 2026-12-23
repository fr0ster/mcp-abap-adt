/**
 * The long-text view of a cluster (`exportCluster.ts`): the lines of a
 * SAPscript text, as `STXL` keeps them — one table `TLINE` of two
 * character fields, `TDFORMAT` (2 characters) and `TDLINE` (132), in
 * UTF-16LE (version 6). Each line is its format and its text, trailing
 * blanks trimmed, as `READ_TEXT` gives them (measured on premise,
 * 2026-12-23).
 */
import {
  type ClusterRefusal,
  type ClusterRow,
  type Decoded,
  decodedCluster,
  rowValues,
} from './exportCluster';

/** One line of a long text. */
export interface LongTextLine {
  /** `TDFORMAT`: the paragraph format or command mark (`*`, `/:`, …). */
  readonly format: string;
  /** `TDLINE`: the line's text. */
  readonly line: string;
}

/** The refusals of the long-text view beside the cluster's. */
export type LongTextRefusal = ClusterRefusal | 'not-a-text-table';

/** The words of the long-text view's own refusal. */
export const NOT_A_TEXT_TABLE_WORDS =
  'the cluster holds no single TLINE table of a 2-character format and a 132-character line';

/** The table and its fields' byte lengths, in UTF-16LE. */
const TEXT_TABLE = 'TLINE';
const FORMAT_BYTES = 4;
const LINE_BYTES = 264;

/** The lines the `STXL` rows of one text hold, or why they are not read. */
export function longTextLines(
  rows: readonly ClusterRow[],
): Decoded<readonly LongTextLine[], LongTextRefusal> {
  const cluster = decodedCluster(rows);
  if (!cluster.ok) return cluster;
  const { version, objects } = cluster.value;
  const [table, ...more] = objects;
  const [format, line, ...others] = table?.fields ?? [];
  if (
    version !== 6 ||
    table === undefined ||
    more.length > 0 ||
    table.kind !== 'table' ||
    table.name !== TEXT_TABLE ||
    others.length > 0 ||
    format?.type !== 'C' ||
    format.padding ||
    format.length !== FORMAT_BYTES ||
    line?.type !== 'C' ||
    line.padding ||
    line.length !== LINE_BYTES
  ) {
    return { ok: false, reason: 'not-a-text-table' };
  }
  const lines: LongTextLine[] = [];
  for (const row of table.rows) {
    const values = rowValues(table, row, version);
    if (!values.ok) return values;
    const [tdformat, tdline] = values.value;
    lines.push({ format: String(tdformat ?? ''), line: String(tdline ?? '') });
  }
  return { ok: true, value: lines };
}
