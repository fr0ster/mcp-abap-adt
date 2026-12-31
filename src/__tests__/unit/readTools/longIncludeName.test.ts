/**
 * An include whose name ADT refuses for its length (`longIncludeName.ts`):
 * SAP's include resource answers a name longer than 30 characters `500`
 * `SADT_RESOURCE 028` before reading anything (`CL_SEDI_ADT_RES_SOURCE`
 * `check_resource_id_length`). On exactly that answer the read tool asks
 * the include's version list once: where it holds the entry for the version
 * asked (`00000` active; `99999` inactive, else `00000`), that entry's
 * content is the answer, marked `read_from`; else an error that says what
 * the include is: absent (`404` `WB_VERSIONING 001`), present with the ways
 * to its source, or open (any other failure of the list) with the ways.
 * Both families: core `GetInclude`, compact `HandlerRead` `INCLUDE`, each
 * naming its own version tools. Runs anywhere: a connection double answers
 * ADT.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../../handlers/interfaces';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { stateSystemKind } from '../../helpers/systemKind';

stateSystemKind('onprem');

/** A class enhancement's declarations include: 31 characters. */
const LONG = 'ZSALESGROUP_DB_ENH============E';

/** An ADT exception document of `type`, `text`, under the T100 key `id` `no` with `values`. */
function exceptionDocument(
  type: string,
  text: string,
  id: string,
  no: string,
  values: readonly string[],
): string {
  const entries = values
    .map(
      (value, index) => `<entry key="T100KEY-V${index + 1}">${value}</entry>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
    `<namespace id="com.sap.adt"/><type id="${type}"/>` +
    `<message lang="EN">${text}</message><localizedMessage lang="EN">${text}</localizedMessage>` +
    `<properties><entry key="T100KEY-ID">${id}</entry><entry key="T100KEY-NO">${no}</entry>${entries}</properties>` +
    '</exc:exception>'
  );
}

/** SAP's refusal of a read of `name`, under the T100 key `id` `no`. */
const refusalDocument = (name: string, id: string, no: string) =>
  exceptionDocument(
    'ExceptionResourceReadFailure',
    `Resource PROGRAM ${name} could not be successfully read.`,
    id,
    no,
    ['PROGRAM', name],
  );

/** The version list's answer for an include that does not exist. */
const absentDocument = (name: string) =>
  exceptionDocument(
    'ExceptionResourceNotFound',
    `Object REPS ${name} does not exist`,
    'WB_VERSIONING',
    '001',
    ['REPS', name],
  );

const SEGMENT = 'zsalesgroup_db_enh%3d%3d%3d%3d%3d%3d%3d%3d%3d%3d%3d%3de';

/** An entry's content URI. */
const contentOf = (id: string) =>
  `/sap/bc/adt/programs/includes/${SEGMENT}/source/main/versions/19700101071123/${id}/content`;

/** A version list of `ids`, `00000` carrying a transport. */
function feed(...ids: string[]): string {
  const entries = ids
    .map(
      (id) =>
        `<atom:entry><atom:author><atom:name>${id === '99999' ? 'DEV2' : 'DEV1'}</atom:name></atom:author>` +
        `<atom:content type="text/plain" src="${contentOf(id)}"/><atom:id>${id}</atom:id>` +
        (id === '00000'
          ? '<atom:link adtcore:name="E19K900632" href="/sap/bc/adt/cts/transportrequests/E19K900632" rel="http://www.sap.com/adt/relations/transport/request" type="application/vnd.sap.adt.transportrequests.v1+xml" title="test objects"/>'
          : '') +
        `<atom:updated>${id === '99999' ? '2026-04-21T13:44:52Z' : '2025-03-24T08:03:45Z'}</atom:updated></atom:entry>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:adtcore="http://www.sap.com/adt/core">' +
    `<atom:title>Version List of ${LONG} (REPS)</atom:title>${entries}</atom:feed>`
  );
}

const ACTIVE_TEXT =
  'ENHANCEMENT 1 .\r\n  data M_IGNATS type NAME .\r\nENDENHANCEMENT.';
const INACTIVE_TEXT =
  'ENHANCEMENT 1 .\r\n  data M_CHANGED type NAME .\r\nENDENHANCEMENT.';

/** The content SAP answers per entry. */
const CONTENTS: Readonly<Record<string, Answer>> = {
  '00000': { status: 200, data: ACTIVE_TEXT },
  '99999': { status: 200, data: INACTIVE_TEXT },
};

/** An answer of SAP: a status and a body. */
interface Answer {
  readonly status: number;
  readonly data: string;
}

/**
 * A connection whose include reads SAP answers `read` and whose include
 * version list it answers `versions`, each as the HTTP connection gives or
 * throws it; every URL sent to the include resource is recorded.
 */
function answering(
  read: Answer,
  versions: Answer,
  contents: Readonly<Record<string, Answer>> = CONTENTS,
) {
  const base = recordingConnection();
  const sent: string[] = [];
  const connection = {
    ...base,
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      if (!options.url.startsWith('/sap/bc/adt/programs/includes/')) {
        // Anything else (the discovery a client may read): an empty 200.
        return {
          data: '',
          status: 200,
          statusText: 'OK',
          headers: {},
        } as IAdtWireResponse<T, D>;
      }
      sent.push(options.url);
      const id = options.url.endsWith('/content')
        ? options.url.split('/').at(-2)
        : undefined;
      const answer =
        id !== undefined
          ? (contents[id] ?? { status: 404, data: '' })
          : options.url.includes('/versions')
            ? versions
            : read;
      if (answer.status < 400) {
        return {
          data: answer.data,
          status: answer.status,
          statusText: 'OK',
          headers: {},
        } as IAdtWireResponse<T, D>;
      }
      throw Object.assign(
        new Error(`Request failed with status code ${answer.status}`),
        {
          isAxiosError: true,
          response: {
            status: answer.status,
            statusText: 'Error',
            data: answer.data,
            headers: {},
          },
        },
      );
    },
  };
  return { connection, sent };
}

const REFUSED: Answer = {
  status: 500,
  data: refusalDocument(LONG, 'SADT_RESOURCE', '028'),
};

/** The two families' read of an include and the version tools each names. */
const FAMILIES = [
  {
    family: 'core GetInclude',
    tool: 'GetInclude',
    args: (name: string, extra: Record<string, unknown> = {}) => ({
      include_name: name,
      ...extra,
    }),
    list: `GetObjectVersions (object_type include, object_name ${LONG})`,
    source: `GetObjectVersionSource (object_type include, object_name ${LONG}, version_id)`,
    foreign: 'HandlerRead',
  },
  {
    family: 'compact HandlerRead INCLUDE',
    tool: 'HandlerRead',
    args: (name: string, extra: Record<string, unknown> = {}) => ({
      object_type: 'INCLUDE',
      object_name: name,
      ...extra,
    }),
    list: `HandlerRead (object_type INCLUDE, object_name ${LONG}, part versions)`,
    source: `HandlerRead (object_type INCLUDE, object_name ${LONG}, part version_source, version_id)`,
    foreign: 'GetObjectVersion',
  },
] as const;

async function call(
  tool: string,
  context: HandlerContext,
  args: Record<string, unknown>,
): Promise<{ isError?: boolean; content: { text: string }[] }> {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, `${tool} is served on premise`);
  return (await entry.call(context, args)) as {
    isError?: boolean;
    content: { text: string }[];
  };
}

const payloadOf = (result: { content: { text: string }[] }) =>
  JSON.parse(result.content[0]?.text ?? 'null');

/** SAP's refusal kept in the error: status, type, its T100 message. */
function assertSapKept(payload: {
  status: unknown;
  adt_type: unknown;
  messages: { t100: unknown }[];
}) {
  assert.equal(payload.status, 500);
  assert.equal(payload.adt_type, 'ExceptionResourceReadFailure');
  assert.deepEqual(payload.messages[0]?.t100, {
    id: 'SADT_RESOURCE',
    no: '028',
    values: ['PROGRAM', LONG],
  });
}

const WAYS = [
  'RPY_PROGRAM_READ (PROGRAM_NAME ZSALESGROUP_DB_ENH============E)',
  'mcp.rfc lists it',
  'read-class-enhancement',
];

for (const { family, tool, args, list, source, foreign } of FAMILIES) {
  describe(`${family}: a name ADT refuses for its length, read from the version history`, () => {
    const mark = (id: string, state: string) => ({
      via: 'version history',
      reason:
        'ADT refuses a read by a name over 30 characters (HTTP 500, SADT_RESOURCE 028)',
      version_id: id,
      state,
      ...(id === '00000'
        ? {
            updated: '2025-03-24T08:03:45Z',
            author: 'DEV1',
            transport: 'E19K900632',
          }
        : { updated: '2026-04-21T13:44:52Z', author: 'DEV2' }),
    });
    const ACTIVE_LF =
      'ENHANCEMENT 1 .\n  data M_IGNATS type NAME .\nENDENHANCEMENT.';

    it('active (the default): the 00000 entry’s content, marked', async () => {
      const { connection, sent } = answering(REFUSED, {
        status: 200,
        data: feed('99999', '00000'),
      });
      const result = await call(tool, { connection }, args(LONG));
      assert.equal(result.isError, false, result.content[0]?.text);
      const payload = payloadOf(result);
      assert.equal(payload.include_name, LONG);
      assert.equal(payload.part, 'source');
      assert.equal(payload.source, ACTIVE_LF);
      assert.deepEqual(payload.read_from, mark('00000', 'active'));
      assert.equal(sent.length, 3);
      assert.ok(sent[1]?.endsWith('/source/main/versions'), sent[1]);
      assert.equal(sent[2], contentOf('00000'));
    });

    it('inactive: the 99999 entry’s content, marked inactive', async () => {
      const { connection, sent } = answering(REFUSED, {
        status: 200,
        data: feed('99999', '00000'),
      });
      const result = await call(
        tool,
        { connection },
        args(LONG, { version: 'inactive' }),
      );
      assert.equal(result.isError, false, result.content[0]?.text);
      const payload = payloadOf(result);
      assert.ok(payload.source.includes('M_CHANGED'), payload.source);
      assert.deepEqual(payload.read_from, mark('99999', 'inactive'));
      assert.equal(sent[2], contentOf('99999'));
    });

    it('inactive with no inactive entry: the 00000 entry, marked active (ADT’s own fallback)', async () => {
      const { connection, sent } = answering(REFUSED, {
        status: 200,
        data: feed('00000'),
      });
      const result = await call(
        tool,
        { connection },
        args(LONG, { version: 'inactive' }),
      );
      assert.equal(result.isError, false, result.content[0]?.text);
      assert.deepEqual(payloadOf(result).read_from, mark('00000', 'active'));
      assert.equal(sent[2], contentOf('00000'));
    });

    it('a range: the lines named, numbered, marked', async () => {
      const { connection } = answering(REFUSED, {
        status: 200,
        data: feed('00000'),
      });
      const result = await call(
        tool,
        { connection },
        args(LONG, { start_line: 2, end_line: 3 }),
      );
      const payload = payloadOf(result);
      assert.equal(
        payload.source,
        '2:   data M_IGNATS type NAME .\n3: ENDENHANCEMENT.',
      );
      assert.equal(payload.line_count, 3);
      assert.deepEqual(payload.read_from, mark('00000', 'active'));
    });

    it('part size: the size of the 00000 entry’s content, marked', async () => {
      const { connection } = answering(REFUSED, {
        status: 200,
        data: feed('00000'),
      });
      const result = await call(
        tool,
        { connection },
        args(LONG, { part: 'size' }),
      );
      assert.equal(result.isError, false, result.content[0]?.text);
      const payload = payloadOf(result);
      assert.equal(payload.part, 'size');
      assert.equal(payload.lines, 3);
      assert.equal(payload.bytes, Buffer.byteLength(ACTIVE_LF));
      assert.deepEqual(payload.read_from, mark('00000', 'active'));
    });

    const errors = [
      {
        what: 'active with only an inactive entry',
        list: feed('99999'),
        extra: {},
      },
      {
        what: 'the working area',
        list: feed('99999', '00000'),
        extra: { version: 'workingArea' },
      },
      {
        what: 'part metadata',
        list: feed('99999', '00000'),
        extra: { part: 'metadata' },
      },
    ];
    for (const one of errors) {
      it(`${one.what}: the include exists, the ways named with this family’s tools, SAP’s answer kept`, async () => {
        const { connection, sent } = answering(REFUSED, {
          status: 200,
          data: one.list,
        });
        const result = await call(tool, { connection }, args(LONG, one.extra));
        assert.equal(result.isError, true);
        const payload = payloadOf(result);
        assert.equal(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
        assertSapKept(payload);
        assert.equal(payload.read_from, undefined);
        assert.ok(
          payload.message.startsWith(`Include ${LONG} exists on this system`),
          payload.message,
        );
        assert.ok(payload.message.includes('at most 30 characters'));
        assert.ok(payload.message.includes(list), payload.message);
        assert.ok(payload.message.includes(source), payload.message);
        assert.equal(payload.message.includes(foreign), false);
        for (const way of WAYS) {
          assert.ok(
            payload.message.includes(way),
            `${way}: ${payload.message}`,
          );
        }
        assert.equal(sent.length, 2);
      });
    }

    it('the entry’s content fails: the include exists, the content’s failure quoted, the ways named', async () => {
      const { connection, sent } = answering(
        REFUSED,
        { status: 200, data: feed('00000') },
        {},
      );
      const result = await call(tool, { connection }, args(LONG));
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.equal(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
      assert.equal(payload.read_from, undefined);
      assert.ok(payload.message.startsWith(`Include ${LONG} exists`));
      assert.ok(
        payload.message.includes('Its version content failed ('),
        payload.message,
      );
      assert.ok(payload.message.includes(list));
      assert.equal(sent.length, 3);
    });

    it('the version list answers WB_VERSIONING 001: the include is absent, no ways', async () => {
      const { connection, sent } = answering(REFUSED, {
        status: 404,
        data: absentDocument(LONG),
      });
      const result = await call(tool, { connection }, args(LONG));
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.equal(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
      assertSapKept(payload);
      assert.ok(
        payload.message.startsWith(
          `Include ${LONG} is absent from this system`,
        ),
        payload.message,
      );
      assert.ok(payload.message.includes('WB_VERSIONING 001'));
      assert.equal(payload.message.includes('exists on this system'), false);
      assert.equal(payload.message.includes('RPY_PROGRAM_READ'), false);
      assert.equal(sent.length, 2);
    });

    const open = [
      {
        what: 'a 404 under another key',
        answer: {
          status: 404,
          data: exceptionDocument(
            'ExceptionResourceNotFound',
            'Object type REPS is not supported',
            'WB_VERSIONING',
            '005',
            ['REPS'],
          ),
        },
      },
      {
        what: 'a 500 under WB_VERSIONING 001',
        answer: { status: 500, data: absentDocument(LONG) },
      },
      { what: 'a 403', answer: { status: 403, data: 'Forbidden' } },
    ];
    for (const one of open) {
      it(`the version list fails otherwise (${one.what}): open, the ways named, the list’s failure quoted`, async () => {
        const { connection, sent } = answering(REFUSED, one.answer);
        const result = await call(tool, { connection }, args(LONG));
        assert.equal(result.isError, true);
        const payload = payloadOf(result);
        assert.equal(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
        assertSapKept(payload);
        assert.ok(
          payload.message.startsWith('ADT reads an include only by a name'),
          payload.message,
        );
        assert.ok(payload.message.includes('version list failed too ('));
        assert.ok(payload.message.includes(`whether ${LONG} exists is open`));
        assert.ok(payload.message.includes(list));
        assert.equal(sent.length, 2);
      });
    }

    for (const part of ['metadata', 'size'] as const) {
      it(`part ${part}, the include absent: the same error`, async () => {
        const { connection, sent } = answering(REFUSED, {
          status: 404,
          data: absentDocument(LONG),
        });
        const result = await call(tool, { connection }, args(LONG, { part }));
        assert.equal(result.isError, true);
        const payload = payloadOf(result);
        assert.equal(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
        assert.ok(payload.message.startsWith(`Include ${LONG} is absent`));
        assert.equal(sent.length, 2);
      });
    }
  });

  describe(`${family}: any other refusal is SAP's as it came, the list unasked`, () => {
    const cases = [
      {
        what: 'a name of 30 characters, 500 SADT_RESOURCE 028',
        name: 'ZSALESGROUP_DB_ENH============',
        status: 500,
        id: 'SADT_RESOURCE',
        no: '028',
      },
      {
        what: 'a long name, 500 under another key',
        name: LONG,
        status: 500,
        id: 'SADT_RESOURCE',
        no: '027',
      },
      {
        what: 'a long name, 404 under the same key',
        name: LONG,
        status: 404,
        id: 'SADT_RESOURCE',
        no: '028',
      },
    ];
    for (const one of cases) {
      it(one.what, async () => {
        const { connection, sent } = answering(
          {
            status: one.status,
            data: refusalDocument(one.name, one.id, one.no),
          },
          { status: 200, data: feed('00000') },
        );
        const result = await call(tool, { connection }, args(one.name));
        assert.equal(result.isError, true);
        const payload = payloadOf(result);
        assert.notEqual(payload.code, 'ADT_INCLUDE_NAME_TOO_LONG');
        assert.equal(payload.status, one.status);
        assert.ok(
          payload.message.startsWith('Request failed with status'),
          payload.message,
        );
        assert.equal(sent.length, 1);
      });
    }
  });
}

/** A class pool's include of one method: the class padded to 30 characters, then CM003. */
const METHOD_INCLUDE = 'CL_OO_ADT_RES_CLASSRUN========CM003';

/** A short include name the source answers 404. */
const ABSENT_SHORT = 'ZXM06U43';

/** SAP's 404 to the source of an include that is not there (measured on premise 2026-12-28). */
const NOT_FOUND: Answer = {
  status: 404,
  data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">I::000</message><localizedMessage lang="EN">I::000</localizedMessage><properties><entry key="T100KEY-ID"/><entry key="T100KEY-NO">000</entry></properties></exc:exception>',
};

const CLASS_ROUTES: Readonly<Record<string, string>> = {
  GetInclude:
    'GetSourcePart (object_type CLAS/OC, object_name CL_OO_ADT_RES_CLASSRUN, targets [{ address: { type: CLAS/OM, name: <the method>, side: implementation } }])',
  HandlerRead:
    'HandlerRead (object_type CLASS, object_name CL_OO_ADT_RES_CLASSRUN, part elements, targets [{ address: { type: CLAS/OM, name: <the method>, side: implementation } }])',
};

const SEARCHES: Readonly<Record<string, string>> = {
  GetInclude: 'SearchObject (object_name <pattern>, object_type PROG/I)',
  HandlerRead:
    'HandlerSearch (action search_object, query <pattern>, object_type PROG/I)',
};

for (const { family, tool, args } of FAMILIES) {
  describe(`${family}: a class method's include and an include that is not there`, () => {
    it('a class pool method include (…CMnnn): its class and the read through the class, no version list asked', async () => {
      const { connection, sent } = answering(
        {
          status: 500,
          data: refusalDocument(METHOD_INCLUDE, 'SADT_RESOURCE', '028'),
        },
        { status: 404, data: absentDocument(METHOD_INCLUDE) },
      );
      const result = await call(tool, { connection }, args(METHOD_INCLUDE));
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.equal(payload.code, 'ADT_CLASS_METHOD_INCLUDE');
      assert.ok(
        payload.message.startsWith(
          `${METHOD_INCLUDE} is the include of one method's implementation in the class pool of CL_OO_ADT_RES_CLASSRUN.`,
        ),
        payload.message,
      );
      assert.ok(
        payload.message.includes(CLASS_ROUTES[tool] ?? '?'),
        payload.message,
      );
      assert.ok(
        !payload.message.includes('absent from this system'),
        payload.message,
      );
      assert.equal(payload.status, 500);
      assert.equal(sent.length, 1);
    });

    it('a short include SAP answers 404 ExceptionResourceNotFound: none at that version, how to find one, in that one request', async () => {
      // A version list that would answer, were it asked: it is not.
      const { connection, sent } = answering(NOT_FOUND, {
        status: 200,
        data: feed('99999'),
      });
      const result = await call(tool, { connection }, args(ABSENT_SHORT));
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.equal(payload.code, 'ADT_INCLUDE_NOT_FOUND');
      assert.ok(
        payload.message.startsWith(
          `Include ${ABSENT_SHORT} has no active source on this system: SAP answers HTTP 404 ExceptionResourceNotFound.`,
        ),
        payload.message,
      );
      assert.ok(
        payload.message.includes(SEARCHES[tool] ?? '?'),
        payload.message,
      );
      assert.equal(payload.status, 404);
      assert.equal(payload.adt_type, 'ExceptionResourceNotFound');
      assert.equal(sent.length, 1);
    });

    it("a short include answered 404 without ADT's exception (the ICF's own page): SAP's 404 as it came, in that one request", async () => {
      const { connection, sent } = answering(
        {
          status: 404,
          data: '<html><body>Not Found</body></html>',
        },
        { status: 404, data: absentDocument(ABSENT_SHORT) },
      );
      const result = await call(tool, { connection }, args(ABSENT_SHORT));
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.notEqual(payload.code, 'ADT_INCLUDE_NOT_FOUND');
      assert.equal(payload.status, 404);
      assert.equal(sent.length, 1);
    });
  });
}
