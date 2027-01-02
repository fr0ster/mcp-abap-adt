/**
 * An include of a class pool, as a short dump names it, read through its
 * class (`classPoolInclude.ts`), by both families: ADT refuses the name for
 * its length, its mapping says where the include is in the class, and the
 * answer is the include's own text, numbered as the dump numbers it. The
 * mapping's answers are the documents measured on premise 2027-01-02, named
 * for the class of the source-parts world. Runs anywhere.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classPoolOf } from '../../../handlers/include/readonly/classPoolInclude';
import type { HandlerContext } from '../../../handlers/interfaces';
import { servedEntries } from '../../helpers/servedEntries';
import {
  type Answer,
  CLASS_IMPLEMENTATIONS,
  CLASS_MAIN,
  type Refusals,
  world,
} from '../../helpers/sourcePartsWorld';
import { stateSystemKind } from '../../helpers/systemKind';

stateSystemKind('onprem');

const NAME = 'ZMCP_D1_276D_CL';
const POOL = NAME.padEnd(30, '=');
const MAPPING = '/sap/bc/adt/crosstrace/urimapping';

const exception = (type: string, text: string, id: string, no: string) =>
  `<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="${type}"/><message lang="EN">${text}</message><localizedMessage lang="EN">${text}</localizedMessage><properties><entry key="T100KEY-ID">${id}</entry><entry key="T100KEY-NO">${no}</entry></properties></exc:exception>`;

const TOO_LONG: Answer = {
  status: 500,
  data: exception(
    'ExceptionResourceReadFailure',
    'Resource PROGRAM could not be successfully read.',
    'SADT_RESOURCE',
    '028',
  ),
};

const mapped = (uri: string, type: string): Answer => ({
  status: 200,
  data: `<?xml version="1.0" encoding="utf-8"?><sxt:uriMapping xmlns:sxt="http://www.sap.com/adt/crosstrace/traces"><adtcore:objectReference adtcore:uri="${uri}" adtcore:type="${type}" adtcore:name="${NAME}" xmlns:adtcore="http://www.sap.com/adt/core"/></sxt:uriMapping>`,
});

const PRIV = mapped(`${CLASS_MAIN}#start=14`, 'CLAS/OC');
const PUB = mapped(`${CLASS_MAIN}#start=10`, 'CLAS/OC');

/** The class's world, whose include resource refuses every name and whose mapping answers `mapping`. */
function dumped(mapping: Answer, refusals: Refusals = {}) {
  const connection = world(refusals);
  const sent: string[] = [];
  const asked: string[] = [];
  const toWorld = connection.makeAdtRequest.bind(connection);
  connection.makeAdtRequest = async (options) => {
    sent.push(options.url.split('?')[0] ?? '');
    const answer = options.url.startsWith('/sap/bc/adt/programs/includes/')
      ? TOO_LONG
      : options.url.startsWith(MAPPING)
        ? mapping
        : undefined;
    if (answer === undefined) return toWorld(options);
    if (options.url.startsWith(MAPPING)) asked.push(options.url);
    const response = {
      status: answer.status,
      statusText: 'X',
      headers: {},
      data: answer.data ?? '',
    };
    if (answer.status < 300) return response;
    throw Object.assign(
      new Error(`Request failed with status code ${answer.status}`),
      { response },
    );
  };
  return { connection, sent, asked };
}

const FAMILIES = [
  {
    tool: 'GetInclude',
    args: (name: string, extra: Record<string, unknown>) => ({
      include_name: name,
      ...extra,
    }),
  },
  {
    tool: 'HandlerRead',
    args: (name: string, extra: Record<string, unknown>) => ({
      object_type: 'INCLUDE',
      object_name: name,
      ...extra,
    }),
  },
] as const;

const REASON =
  'ADT refuses a read by a name over 30 characters (HTTP 500, SADT_RESOURCE 028)';

describe('classPoolOf: the class pool an include name belongs to', () => {
  it('names the class and its main program for every section of the pool', () => {
    for (const section of ['CM003', 'CCIMP', 'CU', 'CP'])
      assert.deepEqual(classPoolOf(`${POOL}${section}`), {
        className: NAME,
        program: `${POOL}CP`,
      });
  });

  it('a class name of 30 characters has no padding', () => {
    const full = 'Z'.repeat(30);
    assert.equal(classPoolOf(`${full}CM001`)?.className, full);
  });

  it('none for an enhancement, a short name or a name with an inner =', () => {
    assert.equal(classPoolOf(`${POOL}EM001`), undefined);
    assert.equal(classPoolOf('ZXM06U43'), undefined);
    assert.equal(classPoolOf(`${'Z=A'.padEnd(30, '=')}CM001`), undefined);
  });
});

for (const { tool, args } of FAMILIES) {
  const read = async (
    context: HandlerContext,
    name: string,
    extra: Record<string, unknown> = {},
  ) => {
    const entry = servedEntries('onprem').get(tool);
    assert.ok(entry !== undefined);
    const result = (await entry.call(context, args(name, extra))) as {
      isError?: boolean;
      content: { text: string }[];
    };
    return {
      isError: result.isError === true,
      payload: JSON.parse(result.content[0]?.text ?? 'null'),
    };
  };

  describe(`${tool}: a class pool's include read through its class`, () => {
    it("a method's include: the method alone, where it is in the class", async () => {
      const { connection, sent, asked } = dumped(PUB);
      const { isError, payload } = await read({ connection }, `${POOL}CM001`);
      assert.equal(isError, false, JSON.stringify(payload));
      assert.equal(payload.include_name, `${POOL}CM001`);
      assert.equal(
        payload.source,
        '  METHOD pub.\n    helper = NEW #( ).\n    helper->help( iv ).\n  ENDMETHOD.',
      );
      assert.deepEqual(payload.read_from, {
        via: 'class',
        reason: REASON,
        class_name: NAME,
        method: 'PUB',
        first_line: 10,
      });
      assert.ok(!JSON.stringify(payload).includes('/sap/bc/adt'));
      const query = new URLSearchParams(asked[0]?.split('?')[1]);
      assert.equal(query.get('program'), `${POOL}CP`);
      assert.equal(query.get('include'), `${POOL}CM001`);
      assert.equal(query.get('line'), '1');
      assert.ok(!sent.some((url) => url.includes('/versions')));
    });

    it("a range: the include's own line numbers, as a dump states them", async () => {
      const { connection } = dumped(PUB);
      const { payload } = await read({ connection }, `${POOL}CM001`, {
        start_line: 3,
        end_line: 3,
      });
      assert.equal(payload.source, '3:     helper->help( iv ).');
      assert.equal(payload.line_count, 4);
    });

    it('another method of the same class is not the first one', async () => {
      const { connection } = dumped(PRIV);
      const { payload } = await read({ connection }, `${POOL}CM002`);
      assert.equal(payload.source, '  METHOD priv.\n  ENDMETHOD.');
      assert.equal(payload.read_from.method, 'PRIV');
    });

    it('part size: the size of the method, not of the class', async () => {
      const { connection } = dumped(PUB);
      const { payload } = await read({ connection }, `${POOL}CM001`, {
        part: 'size',
      });
      assert.equal(payload.lines, 4);
      assert.equal(payload.read_from.method, 'PUB');
    });

    it('the local implementations: that source, line for line', async () => {
      const { connection } = dumped(
        mapped(`${CLASS_IMPLEMENTATIONS}#start=1`, 'CLAS/OCN/implementations'),
      );
      const { isError, payload } = await read({ connection }, `${POOL}CCIMP`, {
        start_line: 3,
        end_line: 3,
      });
      assert.equal(isError, false, JSON.stringify(payload));
      assert.equal(payload.source, '3:   METHOD help.');
      assert.deepEqual(payload.read_from, {
        via: 'class',
        reason: REASON,
        class_name: NAME,
        local_include: 'implementations',
        first_line: 1,
      });
    });

    it('a place where no method starts is not read, and says so', async () => {
      const { connection, sent } = dumped(
        mapped(`${CLASS_MAIN}#start=4`, 'CLAS/OC'),
      );
      const { isError, payload } = await read({ connection }, `${POOL}CI`);
      assert.equal(isError, true);
      assert.equal(payload.code, 'ADT_CLASS_POOL_INCLUDE');
      assert.equal(payload.status, 500);
      assert.ok(
        payload.message.includes(
          `it starts at line 4 of the source of class ${NAME}`,
        ),
        payload.message,
      );
      assert.ok(!sent.includes(CLASS_MAIN));
    });

    it("a mapping SAP refuses: the include's refusal with SAP's words and the read that works", async () => {
      const { connection, sent } = dumped({
        status: 400,
        data: exception(
          'uriMappingError',
          'Method does not exist',
          'OO',
          '003',
        ),
      });
      const { isError, payload } = await read({ connection }, `${POOL}CM0ZZ`);
      assert.equal(isError, true);
      assert.equal(payload.code, 'ADT_CLASS_POOL_INCLUDE');
      assert.ok(
        payload.message.includes('(Method does not exist)'),
        payload.message,
      );
      assert.ok(payload.message.includes(NAME));
      assert.equal(sent.length, 2);
    });

    it('a class whose outline SAP refuses: not read, never a part of it as the whole', async () => {
      const { connection } = dumped(PUB, { outline: true });
      const { isError, payload } = await read({ connection }, `${POOL}CM001`);
      assert.equal(isError, true);
      assert.ok(
        payload.message.includes(`the outline of ${NAME} was not read`),
        payload.message,
      );
    });

    it('the metadata: refused as before, no mapping asked', async () => {
      const { connection, asked } = dumped(PUB);
      const { isError, payload } = await read({ connection }, `${POOL}CM001`, {
        part: 'metadata',
      });
      assert.equal(isError, true);
      assert.equal(payload.code, 'ADT_CLASS_POOL_INCLUDE');
      assert.equal(asked.length, 0);
    });
  });
}
