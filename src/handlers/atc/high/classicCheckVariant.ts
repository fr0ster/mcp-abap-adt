/**
 * A classic (Code Inspector) check variant, read from the tables it is
 * stored in: ADT serves none (its address answers `404`). One read through
 * the free-style data preview — the variant's row of `SCICHKV_HD`, its text
 * in the logon language of `SCICHKV_TX` and its content of `SCICHKV_PA`,
 * decoded by `lib/clusters/checkVariantCluster.ts` (measured on premise,
 * 2026-12-30). Only the system's own variants: one a user keeps for himself
 * is stored under his name and is not the variant a run names.
 *
 * The tables are read where the table lists allow them (`OPTIONAL_TABLES`)
 * and the system serves the data preview; where they are not read, the
 * reason is answered beside ADT's own answer.
 */
import { CLASSIC_CHECK_VARIANT_TABLES } from '../../../lib/access/checkedArguments';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answerFailure, answerPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  type ClassicVariantContent,
  classicVariantContent,
} from '../../../lib/clusters/checkVariantCluster';
import { CLUSTER_REFUSAL_WORDS } from '../../../lib/clusters/exportCluster';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';
import { LARGEST_ROW_COUNT } from '../../system/readonly/handleGetLongText';

/** A classic variant as read. */
export interface ClassicCheckVariant extends ClassicVariantContent {
  readonly name: string;
  /** Its text in the logon language; empty when it has none. */
  readonly description: string;
}

/** The variant, or in words why it is not answered. */
export type ClassicRead =
  | { readonly variant: ClassicCheckVariant }
  | { readonly notRead: string };

/** `value` as an ABAP SQL literal: quoted, a quote inside doubled. */
function literal(value: string): string {
  let quoted = "'";
  for (const char of value) quoted += char === "'" ? "''" : char;
  return `${quoted}'`;
}

/** The read of the system's classic variant `name`: a row per row of its content. */
export function classicVariantQuery(name: string): string {
  return [
    'SELECT h~CHECKVID, t~TEXT, p~SRTF2, p~CLUSTR, p~CLUSTD',
    'FROM SCICHKV_HD AS h',
    'LEFT OUTER JOIN SCICHKV_TX AS t ON t~CHECKVID = h~CHECKVID AND t~CIUSER = h~CIUSER AND t~LANGUAGE = @sy-langu',
    "LEFT OUTER JOIN SCICHKV_PA AS p ON p~RELID = 'AR' AND p~CHKVKEY = concat( h~CHECKVID, '_' )",
    `WHERE h~CIUSER = ' ' AND h~IS_CHKV = ' ' AND h~CHECKVNAME = ${literal(name)}`,
  ].join('\n');
}

const TABLES_WORDS = CLASSIC_CHECK_VARIANT_TABLES.join(', ');

/** The classic variant `name`, where the tables may be read. */
export async function readClassicCheckVariant(
  context: HandlerContext,
  name: string,
): Promise<ClassicRead> {
  const notRead = (why: string): ClassicRead => ({
    notRead: `Whether ${name} is a classic check variant is not known: ${TABLES_WORDS}, which hold those, ${why}`,
  });
  if (context.readableTables === undefined) {
    return notRead(
      'are not read: this call came by a path that does not check the table lists',
    );
  }
  const readable = await context.readableTables();
  if (CLASSIC_CHECK_VARIANT_TABLES.some((table) => !readable.includes(table))) {
    return notRead('are not read: the table lists do not allow them');
  }
  if (context.capabilities?.['datapreview/freestyle'].state === 'not-served') {
    return notRead(
      'are not read: this system does not serve the free-style data preview',
    );
  }
  const { connection, logger } = context;
  const read = await withAdtHeaders(context, 'utils.getSqlQuery', (headers) =>
    createAdtClient(connection, logger)
      .getUtils(ourUtils)
      .getSqlQuery(
        {
          sql_query: classicVariantQuery(name),
          row_number: LARGEST_ROW_COUNT,
          ...(context.sqlLineBreak !== undefined && {
            lineBreak: context.sqlLineBreak,
          }),
        },
        { headers, analyse: analyseException },
      ),
  );
  if (!read.ok) {
    const error = answerPayload(
      answerFailure(read.getError(), {
        tool: 'GetCheckVariant',
        detail: 'terse',
      }),
    );
    return notRead(`could not be read: ${JSON.stringify(error)}`);
  }
  const { rows } = read.getResult().value.value;
  const [first] = rows;
  if (first === undefined) {
    return { notRead: `${name} is no classic check variant either.` };
  }
  const content = classicVariantContent(
    rows
      .filter((row) => row.CLUSTD !== null)
      .map((row) => ({
        srtf2: row.SRTF2 ?? '',
        clustr: row.CLUSTR ?? '',
        clustd: row.CLUSTD ?? '',
      })),
  );
  if (!content.ok) {
    return {
      notRead: `${name} is a classic check variant, and its content is not read: ${CLUSTER_REFUSAL_WORDS[content.reason]}.`,
    };
  }
  return {
    variant: {
      name,
      description: (first.TEXT ?? '').trimEnd(),
      ...content.value,
    },
  };
}
