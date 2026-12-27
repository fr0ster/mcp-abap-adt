/**
 * `GetLongText` over a connection that records each request and answers
 * the data preview: real adt-clients code (`getSqlQuery`), no SAP. Pinned:
 * the `STXH` and `STXL` reads sent, the lines answered from a real text's
 * rows (`tests/fixtures/long-texts`), a text that cannot be decoded named
 * first with its key and reason, a name pattern held to the pattern here;
 * and, on the server, a call refused first with nothing sent where the
 * system's discovery lists the data preview without its free-style read.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  TOOL_DEFINITION as HANDLER_GET,
  handleHandlerGet,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerGet';
import { TOOL_DEFINITION as HANDLER_READ } from '../../../compact-readonly-entries/src/handlers/handleHandlerRead';
import {
  handleGetLongText,
  matchesPattern,
  TOOL_DEFINITION,
} from '../../handlers/system/readonly/handleGetLongText';
import { parseTableEntry } from '../../lib/access/accessLists';
import {
  accessCallOf,
  checkedArgumentsOf,
} from '../../lib/access/checkedArguments';
import {
  listedAccessChecks,
  requestsAndTables,
} from '../../lib/access/listedAccessChecks';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { capabilityNotServedWords } from '../../lib/capabilities/capabilityCheck';
import { schemaOn } from '../../lib/handlers';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { declareSystemKind } from '../../lib/systemKind';
import type { InnerRequest } from '../helpers/batchEnvelope';
import { batchStand } from '../helpers/batchStand';
import {
  longTextFixture as fixture,
  HEADER_COLUMNS,
  headerRow,
  LINE_COLUMNS,
  lineRows,
  previewXml,
  type PreviewRow as Row,
} from '../helpers/longTextPreview';

const FREESTYLE = '/sap/bc/adt/datapreview/freestyle';

/** A connection answering the `STXH` read with `headers`, the `STXL` read with `lines`; every body recorded. */
function textConnection(headers: readonly Row[], lines: readonly Row[]) {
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
      let body = '';
      if (options.url.startsWith(FREESTYLE)) {
        const sent = String(options.data);
        bodies.push(sent);
        body = sent.includes('FROM STXH')
          ? previewXml(HEADER_COLUMNS, headers)
          : previewXml(LINE_COLUMNS, lines);
      }
      // The body is text; `T` is the caller's view of it, which a replay
      // does not narrow — the assertion every fake connection makes.
      return {
        data: body as T,
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/xml' },
      };
    },
  };
  declareSystemKind(connection, 'onprem');
  const context: HandlerContext = { connection, logger: undefined };
  return { context, bodies };
}

function payloadOf(answered: { content?: Array<{ text?: string }> }) {
  const [first] = answered.content ?? [];
  return JSON.parse(first?.text ?? 'null');
}

/** A statement's text with its line breaks as blanks. */
const flat = (sql: string) => sql.split('\r\n').join(' ').split('\n').join(' ');

describe('GetLongText reads STXH, then STXL, and decodes the lines', () => {
  it('a text: both reads sent, the header and the lines answered', async () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json');
    const { context, bodies } = textConnection(
      [headerRow('EDI_RECHNUNG')],
      [...lineRows(f, 'EDI_RECHNUNG')].reverse(),
    );
    const answered = await handleGetLongText(context, {
      object: 'text',
      name: 'EDI_RECHNUNG',
      id: 'st',
      language: 'E',
    });
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    assert.equal(bodies.length, 2);
    const [stxh, stxl] = bodies.map(flat);
    assert.ok(stxh?.includes('FROM STXH'), stxh);
    assert.ok(
      stxh?.includes(
        "WHERE TDOBJECT = 'TEXT' AND TDNAME = 'EDI_RECHNUNG' AND TDID = 'ST' AND TDSPRAS = 'E'",
      ),
      stxh,
    );
    assert.ok(stxl?.includes('FROM STXL'), stxl);
    assert.ok(stxl?.includes("WHERE RELID = 'TX' AND TDOBJECT = 'TEXT'"), stxl);
    assert.equal(stxl?.includes('ORDER BY'), false);
    const payload = payloadOf(answered);
    assert.equal(payload.unread, undefined);
    assert.equal(payload.texts.length, 1);
    const [text] = payload.texts;
    assert.equal(text.name, 'EDI_RECHNUNG');
    assert.equal(text.title, 'A title');
    assert.equal(text.created_by, 'SAPUSER01');
    assert.equal(text.created_on, '19920922');
    assert.deepEqual(
      text.lines,
      f.expected.map((l) => [l.TDFORMAT, l.TDLINE]),
    );
  });

  it('no header selected: STXL is not read, no text answered', async () => {
    const { context, bodies } = textConnection([], []);
    const answered = await handleGetLongText(context, {
      object: 'TEXT',
      name: 'NOTHING*',
    });
    assert.notEqual(answered.isError, true);
    assert.equal(bodies.length, 1);
    assert.deepEqual(payloadOf(answered), { texts: [] });
  });

  it('a text whose rows cannot be decoded is named first, with its key and reason', async () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json');
    const broken = lineRows(f, 'BROKEN').filter((_, i) => i !== 1);
    const good = lineRows(fixture('TEXT_HG-E_ST_E.json'), 'GOOD');
    const { context } = textConnection(
      [headerRow('BROKEN'), headerRow('GOOD')],
      [...broken, ...good],
    );
    const answered = await handleGetLongText(context, {
      object: 'TEXT',
      name: '*',
    });
    const payload = payloadOf(answered);
    assert.deepEqual(Object.keys(payload)[0], 'unread');
    assert.equal(payload.unread.length, 1);
    assert.equal(payload.unread[0].name, 'BROKEN');
    assert.equal(payload.unread[0].id, 'ST');
    assert.equal(payload.unread[0].reason, 'row-number-gap');
    assert.ok(payload.unread[0].words.length > 0);
    assert.deepEqual(
      payload.texts.map((t: { name: string }) => t.name),
      ['GOOD'],
    );
  });

  it('a text with a header and no rows is named unread', async () => {
    const { context } = textConnection([headerRow('EMPTY')], []);
    const payload = payloadOf(
      await handleGetLongText(context, { object: 'TEXT', name: 'EMPTY' }),
    );
    assert.equal(payload.unread[0].reason, 'no-rows');
  });

  it("a pattern goes as LIKE, and a name only LIKE's `_` matched is dropped", async () => {
    const f = fixture('TEXT_HG-E_ST_E.json');
    const { context, bodies } = textConnection(
      [headerRow('Z_A1'), headerRow('ZXA1')],
      [...lineRows(f, 'Z_A1'), ...lineRows(f, 'ZXA1')],
    );
    const payload = payloadOf(
      await handleGetLongText(context, { object: 'TEXT', name: 'Z_A*' }),
    );
    assert.ok(flat(bodies[0] ?? '').includes("TDNAME LIKE 'Z_A%'"));
    assert.deepEqual(
      payload.texts.map((t: { name: string }) => t.name),
      ['Z_A1'],
    );
  });

  it('the language key goes as stored: a lower-case key is not upper-cased', async () => {
    const { context, bodies } = textConnection([], []);
    await handleGetLongText(context, {
      object: 'TEXT',
      name: 'X',
      language: ' i ',
    });
    const [stxh] = bodies.map(flat);
    assert.ok(stxh?.includes("AND TDSPRAS = 'i'"), stxh);
  });

  it('a quote in a name is doubled in the literal', async () => {
    const { context, bodies } = textConnection([], []);
    await handleGetLongText(context, { object: 'TEXT', name: "O'NAME" });
    assert.ok(flat(bodies[0] ?? '').includes("TDNAME = 'O''NAME'"));
  });

  it('the pattern match: * for any characters, nothing else special', () => {
    assert.equal(matchesPattern('ABC', 'ABC'), true);
    assert.equal(matchesPattern('ABC', 'A*'), true);
    assert.equal(matchesPattern('ABC', '*C'), true);
    assert.equal(matchesPattern('ABC', 'A*B*C'), true);
    assert.equal(matchesPattern('AB', 'AB*B'), false);
    assert.equal(matchesPattern('A_C', 'A%C'), false);
    assert.equal(matchesPattern('', '*'), true);
  });
});

describe('the table lists speak for the tables GetLongText reads', () => {
  const checked = checkedArgumentsOf(TOOL_DEFINITION, new Set());
  const call = (() => {
    assert.ok(checked !== undefined);
    const made = accessCallOf('GetLongText', checked, {
      object: 'TEXT',
      name: 'ANY',
    });
    assert.ok(made !== undefined);
    return made;
  })();

  it('STXH and STXL are named whatever the arguments', () => {
    assert.deepEqual(
      call.tables.map((t) => t.value),
      ['STXH', 'STXL'],
    );
  });

  it('a denied STXL refuses the call; a list allowing only STXH too', async () => {
    const denied = await requestsAndTables(call, {
      deniedTables: [parseTableEntry('STXL', 'denied-tables')],
    });
    assert.equal(denied.allowed, false);
    const allowed = await requestsAndTables(call, {
      allowedTables: [parseTableEntry('STXH', 'allowed-tables')],
    });
    assert.equal(allowed.allowed, false);
    const both = await requestsAndTables(call, {
      allowedTables: [
        parseTableEntry('STXH', 'allowed-tables'),
        parseTableEntry('STXL', 'allowed-tables'),
      ],
    });
    assert.equal(both.allowed, true);
  });
});

describe('on the server, GetLongText is refused first where the free-style read is not served', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });

  const NO_FREESTYLE =
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom"><app:workspace><atom:title>Data Preview</atom:title><app:collection href="/sap/bc/adt/datapreview/ddic"/></app:workspace></app:service>';

  it('the refusal in its words, nothing sent to the preview', async () => {
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    const sent: InnerRequest[] = [];
    const s = await batchStand({
      tools: ['GetLongText'],
      part: (inner) => {
        if (inner.url.startsWith('/sap/bc/adt/discovery')) {
          return { status: 200, body: NO_FREESTYLE };
        }
        sent.push(inner);
        return { status: 200, body: '' };
      },
    });
    const call = { object: 'TEXT', name: 'ANY' };
    // The first call logs on and reads the discovery; the second sees the map.
    await s.call('GetLongText', call);
    sent.length = 0;
    const before = s.built.flatMap((fake) => fake.envelopes).length;
    const answer = await s.call('GetLongText', call);
    assert.equal(answer.isError, true);
    const text = (answer.content ?? []).map((p) => p.text ?? '').join('\n');
    assert.ok(
      text.includes(capabilityNotServedWords('datapreview/freestyle')),
      text,
    );
    assert.equal(
      sent.some((r) => r.url.startsWith(FREESTYLE)) ||
        s.built
          .flatMap((fake) => fake.envelopes)
          .slice(before)
          .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE))),
      false,
    );
    await s.close();
  });
});

describe('GetLongText takes the kind of text, the text object a preset kind fixes', () => {
  const f = fixture('TEXT_HG-E_ST_E.json');
  const bodiesOf = async (args: Record<string, unknown>) => {
    const via = textConnection([headerRow('HG-E')], lineRows(f, 'HG-E'));
    const answered = await handleGetLongText(
      via.context,
      TOOL_DEFINITION.inputSchema.parse(args),
    );
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    return via.bodies;
  };

  for (const [kind, object] of [
    ['FORM', 'FORM'],
    ['STYLE', 'STYLE'],
    ['STANDARD_TEXT', 'TEXT'],
  ] as const) {
    it(`${kind}: reads ${object}, the same requests as object ${object}`, async () => {
      const byKind = await bodiesOf({ kind, name: 'HG-E', language: 'E' });
      const byObject = await bodiesOf({ object, name: 'HG-E', language: 'E' });
      assert.deepEqual(byKind, byObject);
      assert.ok(byKind.every((b) => b.includes(`TDOBJECT = '${object}'`)));
    });
  }

  it('LONG_TEXT: the object given; no kind reads as before', async () => {
    const withKind = await bodiesOf({
      kind: 'LONG_TEXT',
      object: 'vbbk',
      name: 'HG-E',
    });
    const without = await bodiesOf({ object: 'VBBK', name: 'HG-E' });
    assert.deepEqual(withKind, without);
    assert.ok(withKind.every((b) => b.includes("TDOBJECT = 'VBBK'")));
  });

  /** The words the schema refuses `args` in, `undefined` when it takes them. */
  const refusalOf = (args: Record<string, unknown>) => {
    const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
    return parsed.success
      ? undefined
      : parsed.error.issues.map((issue) => issue.message).join('; ');
  };

  it('refused by its schema, each in its words: an object beside a preset kind (blank too), LONG_TEXT given an object a kind reads, no object, an unknown kind', () => {
    for (const [args, words] of [
      [
        { kind: 'FORM', object: 'VBBK', name: 'X' },
        'object is not given with kind FORM, which reads FORM',
      ],
      [
        { kind: 'STYLE', object: 'STYLE', name: 'X' },
        'object is not given with kind STYLE, which reads STYLE',
      ],
      [
        { kind: 'STANDARD_TEXT', object: '', name: 'X' },
        'object is not given with kind STANDARD_TEXT, which reads TEXT',
      ],
      [
        { kind: 'LONG_TEXT', object: 'text', name: 'X' },
        'object TEXT is read as kind STANDARD_TEXT',
      ],
      [
        { kind: 'LONG_TEXT', object: 'FORM', name: 'X' },
        'object FORM is read as kind FORM',
      ],
      [
        { kind: 'LONG_TEXT', object: 'STYLE', name: 'X' },
        'object STYLE is read as kind STYLE',
      ],
      [{ kind: 'LONG_TEXT', name: 'X' }, 'object is required'],
      [{ kind: 'LONG_TEXT', object: ' ', name: 'X' }, 'object is required'],
      [{ name: 'X' }, 'object is required'],
    ] as const) {
      assert.equal(refusalOf(args), words, JSON.stringify(args));
    }
    assert.notEqual(refusalOf({ kind: 'TEXT', name: 'X' }), undefined);
  });

  it('without a kind, any object is read as before, a form or a standard text too', () => {
    for (const object of ['FORM', 'STYLE', 'TEXT', 'VBBK']) {
      assert.equal(refusalOf({ object, name: 'X' }), undefined, object);
    }
  });
});

describe('on the server, GetLongText and compact HandlerRead send nothing for an object the kind rule refuses', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });

  for (const kind of ['FORM', 'STYLE', 'STANDARD_TEXT'] as const) {
    it(`${kind} with an object: refused, no request sent`, async () => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const sent: InnerRequest[] = [];
      const s = await batchStand({
        tools: ['GetLongText'],
        part: (inner) => {
          sent.push(inner);
          return { status: 200, body: '' };
        },
      });
      const answer = await s.call('GetLongText', {
        kind,
        object: 'VBBK',
        name: 'ANY',
      });
      assert.equal(answer.isError, true);
      const text = (answer.content ?? []).map((p) => p.text ?? '').join('\n');
      assert.ok(text.includes(`object is not given with kind ${kind}`), text);
      assert.equal(
        sent.some((r) => r.url.startsWith(FREESTYLE)) ||
          s.built
            .flatMap((fake) => fake.envelopes)
            .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE))),
        false,
      );
      await s.close();
    });
  }

  /** Whether any request reached the data preview. */
  const previewed = (
    sent: readonly InnerRequest[],
    s: Awaited<ReturnType<typeof batchStand>>,
  ) =>
    sent.some((r) => r.url.startsWith(FREESTYLE)) ||
    s.built
      .flatMap((fake) => fake.envelopes)
      .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE)));

  for (const [tool, args, words] of [
    [
      'GetLongText',
      { kind: 'LONG_TEXT', object: 'TEXT', name: 'ANY' },
      'object TEXT is read as kind STANDARD_TEXT',
    ],
    [
      'HandlerRead',
      {
        part: 'source',
        object_type: 'LONG_TEXT',
        text_object: 'TEXT',
        object_name: 'ANY',
      },
      'text_object TEXT is read as object_type STANDARD_TEXT',
    ],
    [
      'HandlerRead',
      {
        part: 'source',
        object_type: 'FORM',
        text_object: 'VBBK',
        object_name: 'ANY',
      },
      'text_object is not an argument of part source of a FORM',
    ],
    [
      'HandlerRead',
      { part: 'source', object_type: 'LONG_TEXT', object_name: 'ANY' },
      'text_object is required',
    ],
  ] as const) {
    it(`${tool} ${JSON.stringify(args)}: refused in its set's words, no request sent`, async () => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const sent: InnerRequest[] = [];
      const s = await batchStand({
        tools: [tool],
        part: (inner) => {
          sent.push(inner);
          return { status: 200, body: '' };
        },
      });
      const answer = await s.call(tool, args);
      assert.equal(answer.isError, true);
      const text = (answer.content ?? []).map((p) => p.text ?? '').join('\n');
      assert.ok(text.includes(words), text);
      assert.equal(previewed(sent, s), false);
      await s.close();
    });
  }
});

describe('compact HandlerRead reads SAPscript texts as GetLongText does', () => {
  const schema = schemaOn(HANDLER_GET, 'onprem');
  const f = fixture('TEXT_HG-E_ST_E.json');

  /** The bodies and answer of GetLongText on `core`, and of HandlerRead with `args` on a fresh connection. */
  async function both(
    core: Record<string, unknown>,
    compactArgs: Record<string, unknown>,
  ) {
    const viaCore = textConnection([headerRow('HG-E')], lineRows(f, 'HG-E'));
    const viaCompact = textConnection([headerRow('HG-E')], lineRows(f, 'HG-E'));
    const coreAnswer = await handleGetLongText(
      viaCore.context,
      TOOL_DEFINITION.inputSchema.parse(core),
    );
    const compactAnswer = await handleHandlerGet(
      viaCompact.context,
      schema.parse(compactArgs),
    );
    return { viaCore, viaCompact, coreAnswer, compactAnswer };
  }

  for (const [type, object] of [
    ['FORM', 'FORM'],
    ['STYLE', 'STYLE'],
    ['STANDARD_TEXT', 'TEXT'],
  ] as const) {
    it(`${type}: the object ${object}, the same reads sent and the same answer`, async () => {
      const { viaCore, viaCompact, coreAnswer, compactAnswer } = await both(
        { object, name: 'HG-E', id: 'ST', language: 'E' },
        {
          object_type: type,
          text_name: 'HG-E',
          text_id: 'ST',
          text_language: 'E',
        },
      );
      assert.notEqual(
        compactAnswer.isError,
        true,
        JSON.stringify(compactAnswer),
      );
      assert.deepEqual(viaCompact.bodies, viaCore.bodies);
      assert.ok(
        viaCompact.bodies.some((b) => b.includes(`TDOBJECT = '${object}'`)),
      );
      assert.deepEqual(payloadOf(compactAnswer), payloadOf(coreAnswer));
    });
  }

  it('LONG_TEXT: the object given as text_object; no ID given reads every ID', async () => {
    const { viaCore, viaCompact, compactAnswer } = await both(
      { object: 'VBBK', name: 'HG-E' },
      { object_type: 'LONG_TEXT', text_object: 'vbbk', text_name: 'HG-E' },
    );
    assert.notEqual(compactAnswer.isError, true, JSON.stringify(compactAnswer));
    assert.deepEqual(viaCompact.bodies, viaCore.bodies);
    assert.ok(viaCompact.bodies.every((b) => !b.includes('TDID = ')));
  });

  it('object_name names the text where text_name is not given', async () => {
    const { viaCore, viaCompact } = await both(
      { object: 'TEXT', name: 'HG-E' },
      { object_type: 'STANDARD_TEXT', object_name: 'HG-E' },
    );
    assert.deepEqual(viaCompact.bodies, viaCore.bodies);
  });

  it('refused before anything is sent: text_object beside a type of its own, a form, style or standard text as LONG_TEXT, no name, no object', async () => {
    for (const args of [
      { object_type: 'FORM', text_object: 'VBBK', text_name: 'X' },
      { object_type: 'LONG_TEXT', text_object: 'text', text_name: 'X' },
      { object_type: 'LONG_TEXT', text_object: 'FORM', text_name: 'X' },
      { object_type: 'LONG_TEXT', text_object: 'STYLE', text_name: 'X' },
      { object_type: 'STANDARD_TEXT' },
      { object_type: 'LONG_TEXT', text_name: 'X' },
    ]) {
      assert.equal(schema.safeParse(args).success, false, JSON.stringify(args));
    }
  });

  it('the table lists: STXH and STXL for each text type, nothing for another type', () => {
    const checked = checkedArgumentsOf(HANDLER_READ, new Set());
    assert.ok(checked !== undefined);
    for (const type of ['FORM', 'STYLE', 'STANDARD_TEXT', 'LONG_TEXT']) {
      const call = accessCallOf('HandlerRead', checked, {
        object_type: type,
        object_name: 'ANY',
      });
      assert.deepEqual(
        call?.tables.map((t) => t.value),
        ['STXH', 'STXL'],
        type,
      );
    }
    const program = accessCallOf('HandlerRead', checked, {
      object_type: 'PROGRAM',
      object_name: 'ZX',
    });
    assert.deepEqual(program?.tables.map((t) => t.value) ?? [], []);
  });
});

describe('on the server, compact HandlerRead sends no text read the table lists or the system refuse', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });

  const NO_FREESTYLE =
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom"><app:workspace><atom:title>Data Preview</atom:title><app:collection href="/sap/bc/adt/datapreview/ddic"/></app:workspace></app:service>';
  const CALLS = [
    { object_type: 'FORM', object_name: 'ANY' },
    { object_type: 'STYLE', object_name: 'ANY' },
    { object_type: 'STANDARD_TEXT', object_name: 'ANY' },
    { object_type: 'LONG_TEXT', text_object: 'VBBK', object_name: 'ANY' },
  ] as const;
  const textOf = (answer: { content?: Array<{ text?: string }> }) =>
    (answer.content ?? []).map((p) => p.text ?? '').join('\n');

  for (const call of CALLS) {
    it(`${call.object_type}: a denied STXL refuses it, nothing sent to the preview`, async () => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const sent: InnerRequest[] = [];
      const s = await batchStand({
        tools: ['HandlerRead'],
        accessChecks: listedAccessChecks({
          deniedTables: [parseTableEntry('STXL', 'denied-tables')],
        }),
        part: (inner) => {
          sent.push(inner);
          return { status: 200, body: '' };
        },
      });
      const answer = await s.call('HandlerRead', { part: 'source', ...call });
      assert.equal(answer.isError, true, textOf(answer));
      assert.ok(textOf(answer).includes('STXL'), textOf(answer));
      assert.equal(
        sent.some((r) => r.url.startsWith(FREESTYLE)) ||
          s.built
            .flatMap((fake) => fake.envelopes)
            .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE))),
        false,
      );
      await s.close();
    });

    it(`${call.object_type}: refused in the capability's words where the free-style read is not served, nothing sent`, async () => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const sent: InnerRequest[] = [];
      const s = await batchStand({
        tools: ['HandlerRead'],
        part: (inner) => {
          if (inner.url.startsWith('/sap/bc/adt/discovery')) {
            return { status: 200, body: NO_FREESTYLE };
          }
          sent.push(inner);
          return { status: 200, body: '' };
        },
      });
      const args = { part: 'source', ...call };
      // The first call logs on and reads the discovery; the second sees the map.
      await s.call('HandlerRead', args);
      sent.length = 0;
      const before = s.built.flatMap((fake) => fake.envelopes).length;
      const answer = await s.call('HandlerRead', args);
      assert.equal(answer.isError, true);
      assert.ok(
        textOf(answer).includes(
          capabilityNotServedWords('datapreview/freestyle'),
        ),
        textOf(answer),
      );
      assert.equal(
        sent.some((r) => r.url.startsWith(FREESTYLE)) ||
          s.built
            .flatMap((fake) => fake.envelopes)
            .slice(before)
            .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE))),
        false,
      );
      await s.close();
    });
  }
});
