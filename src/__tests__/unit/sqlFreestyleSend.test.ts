/**
 * What the data tools send to the freestyle data preview, and what they
 * answer when SAP refuses `ORDER BY`.
 *
 * Replayed over a connection that records each request and answers it —
 * real adt-clients code (`getSqlQuery`, `wrapSqlLines`), no SAP — so what is
 * pinned is the body the preview receives and the tool's answer.
 *
 * - **A line longer than 255 goes out wrapped** (adt-clients, #350): the
 *   preview keeps 255 characters of each line, so a long one-line statement
 *   was refused "Literals across more than one line are not allowed"
 *   (measured on premise, 2026-12-23, posted directly, not through the tool).
 *   Each line sent is at most 255, and a literal is never split.
 * - **`ORDER BY` refused for the `INTO` the preview appends**
 *   (`sqlOrderBy.ts`): the answer opens with `hint`, the fixed words, and
 *   keeps SAP's own answer; another refusal, or an `ORDER BY` only inside a
 *   literal, gets no hint, and a statement SAP sorted is answered as it is.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleHandlerGetData } from '../../../compact-readonly-entries/src/handlers/handleHandlerGetData';
import { handleGetSqlQuery } from '../../handlers/system/readonly/handleGetSqlQuery';
import {
  hasOrderBy,
  ORDER_BY_WORDS,
} from '../../handlers/system/readonly/sqlOrderBy';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { declareSystemKind } from '../../lib/systemKind';
import { corpusBody } from '../helpers/adtCorpus';
import { statusError } from '../helpers/batchEnvelope';

const PREVIEW = corpusBody(
  'read-sql-query-with-blank-cells--01-datapreview-freestyle',
);

/** SAP's measured refusal of a statement holding `ORDER BY` (2026-12-23). */
const INTO_REFUSAL =
  '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="http://www.sap.com/adt/wda/dataPreview"/><type id="ExceptionDataPreviewGeneral"/><message lang="EN">"INTO" is invalid here (due to grammar).</message><localizedMessage lang="EN">"INTO" is invalid here (due to grammar).</localizedMessage><properties><entry key="T100KEY-ID">ADT_DATAPREVIEW_MSG</entry><entry key="T100KEY-NO">004</entry><entry key="T100KEY-V1">"INTO" is invalid here (due to grammar).</entry></properties></exc:exception>';

/** Another refusal of the same endpoint, naming no `INTO`. */
const OTHER_REFUSAL =
  '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="http://www.sap.com/adt/wda/dataPreview"/><type id="ExceptionDataPreviewGeneral"/><message lang="EN">"ZNOFIELD" is unknown.</message><localizedMessage lang="EN">"ZNOFIELD" is unknown.</localizedMessage></exc:exception>';

/** A connection answering the preview `200` with `PREVIEW`, or refusing it `400` with `refusal`. */
function previewConnection(refusal?: string) {
  const bodies: string[] = [];
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      if (options.url.startsWith('/sap/bc/adt/datapreview/freestyle')) {
        bodies.push(String(options.data));
        if (refusal !== undefined) {
          throw statusError(400, 'Bad Request', refusal, {
            'content-type': 'application/xml',
          });
        }
      }
      // The body is text; `T` is the caller's view of it, which a replay
      // does not narrow — the assertion every fake connection makes.
      return {
        data: PREVIEW as T,
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/xml' },
      };
    },
  };
  return { connection, bodies };
}

function contextOver(connection: IAbapConnection): HandlerContext {
  declareSystemKind(connection, 'onprem');
  return { connection, logger: undefined };
}

/** An answer's JSON payload. */
function payloadOf(answered: { content?: Array<{ text?: string }> }) {
  const [first] = answered.content ?? [];
  return JSON.parse(first?.text ?? 'null');
}

/** A literal with blanks a wrap must not break at. */
const LITERAL = `'${'AB '.repeat(13)}AB'`;

/** A statement of one line, about `length` characters, a 43-character literal holding blanks across column 255. */
function longStatement(length: number): string {
  let text = "SELECT TDNAME, SRTF2 FROM STXL WHERE RELID = 'TX'";
  for (let n = 0; text.length < 220; n += 1) {
    text += ` AND TDNAME <> 'N${n}'`;
  }
  text += ` AND TDOBJECT <> ${LITERAL}`;
  while (text.length < length) text += " AND TDID <> 'ST'";
  return text;
}

describe('a long line goes out wrapped, a literal whole', () => {
  const statement = longStatement(300);

  it('the statement is one line of 300 or more', () => {
    assert.ok(statement.length >= 300 && statement.length < 320);
    assert.equal(statement.includes('\n'), false);
  });

  for (const [tool, call] of [
    [
      'GetSqlQuery',
      (context: HandlerContext) =>
        handleGetSqlQuery(context, {
          sql_query: statement,
          row_number: 5,
        }),
    ],
    [
      'HandlerGetData',
      (context: HandlerContext) =>
        handleHandlerGetData(context, {
          sql_query: statement,
          max_rows: 5,
        } as never),
    ],
  ] as const) {
    it(`${tool}: every line sent is at most 255, and the literal is on one line`, async () => {
      const { connection, bodies } = previewConnection();
      const answered = await call(contextOver(connection));
      assert.equal(answered.isError, false);
      assert.equal(bodies.length, 1);
      const lines = (bodies[0] ?? '').split('\r\n');
      assert.ok(lines.length > 1, 'the line is wrapped');
      for (const line of lines) assert.ok(line.length <= 255, line);
      assert.equal(lines.filter((line) => line.includes(LITERAL)).length, 1);
      // Only whitespace changed.
      assert.equal(lines.join(' '), statement);
    });
  }
});

describe('hasOrderBy', () => {
  const cases: ReadonlyArray<readonly [string, boolean]> = [
    ['SELECT * FROM T000 ORDER BY MANDT', true],
    ['select * from t000 order\r\n  by mandt', true],
    ['SELECT * FROM T000 ORDER BY PRIMARY KEY', true],
    ["SELECT * FROM T000 WHERE MTEXT = 'ORDER BY'", false],
    ["SELECT * FROM T000 WHERE MTEXT = 'it''s ORDER BY'", false],
    ['SELECT * FROM T000 WHERE MTEXT = `ORDER BY`', false],
    ['SELECT * FROM T000 " ORDER BY MANDT', false],
    ['SELECT * FROM T000\n* ORDER BY MANDT\nWHERE MANDT = 000', false],
    ['SELECT * FROM ZORDER BY_X', false],
    ['SELECT ORDER, BY FROM ZT', false],
    ['SELECT * FROM T000', false],
  ];
  for (const [statement, expected] of cases) {
    it(`${JSON.stringify(statement)} → ${expected}`, () => {
      assert.equal(hasOrderBy(statement), expected);
    });
  }
});

describe('ORDER BY refused for the INTO the preview appends', () => {
  const ordered = 'SELECT MANDT, MTEXT FROM T000 ORDER BY MANDT';

  for (const [tool, call] of [
    [
      'GetSqlQuery',
      (context: HandlerContext, sql: string) =>
        handleGetSqlQuery(context, { sql_query: sql, row_number: 5 }),
    ],
    [
      'HandlerGetData',
      (context: HandlerContext, sql: string) =>
        handleHandlerGetData(context, {
          sql_query: sql,
          max_rows: 5,
        } as never),
    ],
  ] as const) {
    it(`${tool}: the answer opens with the fixed words and keeps SAP's`, async () => {
      const { connection, bodies } = previewConnection(INTO_REFUSAL);
      const answered = await call(contextOver(connection), ordered);
      assert.equal(answered.isError, true);
      assert.equal(bodies.length, 1, 'one request, nothing resent');
      const payload = payloadOf(answered);
      assert.equal(Object.keys(payload)[0], 'hint');
      assert.equal(payload.hint, ORDER_BY_WORDS);
      assert.equal(payload.status, 400);
      assert.equal(
        payload.messages[0].text,
        '"INTO" is invalid here (due to grammar).',
      );
      assert.equal(payload.raw_body, INTO_REFUSAL);
    });

    it(`${tool}: another refusal of an ORDER BY statement gets no hint`, async () => {
      const { connection } = previewConnection(OTHER_REFUSAL);
      const payload = payloadOf(await call(contextOver(connection), ordered));
      assert.equal(payload.hint, undefined);
      assert.equal(payload.status, 400);
    });

    it(`${tool}: the INTO refusal of a statement without ORDER BY gets no hint`, async () => {
      const { connection } = previewConnection(INTO_REFUSAL);
      const payload = payloadOf(
        await call(
          contextOver(connection),
          "SELECT MANDT FROM T000 WHERE MTEXT = 'ORDER BY'",
        ),
      );
      assert.equal(payload.hint, undefined);
    });

    it(`${tool}: a sorted answer is answered as it is`, async () => {
      const { connection, bodies } = previewConnection();
      const answered = await call(contextOver(connection), ordered);
      assert.equal(answered.isError, false);
      assert.equal(bodies[0], ordered);
      assert.equal(
        JSON.stringify(answered).includes(ORDER_BY_WORDS.slice(0, 40)),
        false,
      );
    });
  }
});
