/**
 * SAP's list of inactive objects around an activation (fr0ster/mcp-abap-adt#500):
 *
 * - a class's include, section or method is activated by the reference SAP
 *   lists for it, found by its type, name and parent; one the list does not
 *   hold is refused with nothing sent;
 * - parts of one class alone go to the synchronous `/activation`, core and
 *   compact alike, whatever the system serves; everything else keeps its
 *   endpoint;
 * - after every activation the list is read once, and the answer names what
 *   of the activated objects it still holds, for parts of a class all it
 *   holds for the class — never a uri. A read that
 *   failed is said, never taken for an empty list;
 * - the server activates nothing more by itself.
 *
 * Replayed over a connection answering by request: real adt-clients code,
 * no SAP. The references are written as the list was measured on premise
 * (2026-12-30).
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleActivateClass } from '../../../handlers/class/low/handleActivateClass';
import { handleActivateObjects } from '../../../handlers/common/high/handleActivateObjects';
import { handleActivateObjectOnce } from '../../../handlers/common/low/handleActivateObject';
import { handleUpdateProgram } from '../../../handlers/program/high/handleUpdateProgram';
import { answer } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  NOT_IN_WORKLIST,
  RUN_NOT_ENDED_WORDS,
} from '../../../lib/strategies/activationParts';
import {
  NOT_NAMED_WORDS,
  noteActivation,
  OWN_ENTRY_WORDS,
} from '../../../lib/strategies/activationWorklist';
import { succeeded } from '../../../lib/strategies/stepResponse';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { RUNS_SERVED } from '../../helpers/capabilities';
import { setSystemContext } from '../../helpers/processSystemContext';
import { LOCK_SUCCESS_XML } from '../../helpers/recordingConnection';

const RUN_ID = 'RUN0001';
const ACTIVATED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>';
const REFUSED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties activationExecuted="false"/><msg objDescr="Program ZPROG_X" type="E" line="1" href="/sap/bc/adt/programs/programs/zprog_x/source/main#start=2,0" forceSupported="true"><shortText><txt>Field "LV_X" is unknown.</txt></shortText></msg></chkl:messages>';
const SILENT = corpusBody('activation-group-alone-s4-2025--04-activation');

const LIST = '/sap/bc/adt/activation/inactiveobjects';
const CLASS_URI = '/sap/bc/adt/oo/classes/zcl_x';
const PROGRAM_URI = '/sap/bc/adt/programs/programs/zprog_x';

interface Row {
  readonly type: string;
  readonly name: string;
  readonly uri: string;
  readonly parentUri?: string;
}

/** The list SAP answers, its first entry the one of a request alone. */
function listOf(...rows: Row[]): string {
  const entry = ({ type, name, uri, parentUri }: Row) =>
    `<ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${uri}" adtcore:type="${type}" adtcore:name="${name}"${parentUri === undefined ? '' : ` adtcore:parentUri="${parentUri}"`}/></ioc:object><ioc:transport/></ioc:entry>`;
  return `<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects" xmlns:adtcore="http://www.sap.com/adt/core"><ioc:entry><ioc:object/><ioc:transport ioc:linked="false"/></ioc:entry>${rows.map(entry).join('')}</ioc:inactiveObjects>`;
}

const CLASS_ROW: Row = { type: 'CLAS/OC', name: 'ZCL_X', uri: CLASS_URI };
const MACROS_ROW: Row = {
  type: 'CLAS/OCN/macros',
  name: 'ZCL_X',
  uri: `${CLASS_URI}/includes/macros`,
  parentUri: CLASS_URI,
};
/** SAP names a method by its class filled with blanks to 30, and its own name. */
const METHOD_NAME = `${'ZCL_X'.padEnd(30)}GET_VALUE`;
const METHOD_ROW: Row = {
  type: 'CLAS/OM/public',
  name: METHOD_NAME,
  uri: `${CLASS_URI}/source/main#type=CLAS%2FOM;name=GET_VALUE`,
  parentUri: CLASS_URI,
};
const METHOD = {
  type: 'CLAS/OM/public',
  name: 'GET_VALUE',
  parentName: 'ZCL_X',
};
const PROGRAM_ROW: Row = { type: 'PROG/P', name: 'ZPROG_X', uri: PROGRAM_URI };
const PROGRAM_TEXTS_ROW: Row = {
  type: 'PROG/PX',
  name: 'ZPROG_X',
  uri: '/sap/bc/adt/textelements/programs/zprog_x',
  parentUri: PROGRAM_URI,
};
const OTHER_ROW: Row = {
  type: 'DOMA/DD',
  name: 'ZOTHER',
  uri: '/sap/bc/adt/ddic/domains/zother',
};

type ListAnswer = string | { readonly refused: number } | 'throws';

/** A system answering each read of the list in turn, the last one from then on. */
function system(lists: readonly ListAnswer[], activation = ACTIVATED) {
  const requests: IAbapRequestOptions[] = [];
  let reads = 0;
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
      requests.push(options);
      const { url } = options;
      const reply = (
        status: number,
        data = '',
        headers: Record<string, string> = {},
      ): IAdtWireResponse<T, D> =>
        // A recorded body is text; `T` is the caller's view of it.
        ({ data: data as T, status, statusText: 'OK', headers });
      if (url.startsWith('/sap/bc/adt/activation/runs?')) {
        return reply(202, '', {
          location: `/sap/bc/adt/activation/runs/${RUN_ID}`,
        });
      }
      if (url.startsWith(`/sap/bc/adt/activation/runs/${RUN_ID}`)) {
        return reply(
          200,
          '<?xml version="1.0" encoding="utf-8"?><runs:run xmlns:runs="http://www.sap.com/adt/activation/runs" runs:status="finished"/>',
        );
      }
      if (url.startsWith(`/sap/bc/adt/activation/results/${RUN_ID}`)) {
        return reply(200, activation);
      }
      if (url.startsWith(LIST)) {
        const list = lists[Math.min(reads, lists.length - 1)] ?? 'throws';
        reads += 1;
        if (list === 'throws') throw new Error('socket hang up');
        if (typeof list === 'string') return reply(200, list);
        throw Object.assign(new Error('refused'), {
          response: reply(list.refused),
        });
      }
      if (url.startsWith('/sap/bc/adt/activation?')) {
        return reply(200, activation);
      }
      if (url.includes('_action=LOCK')) return reply(200, LOCK_SUCCESS_XML);
      return reply(200);
    },
  };
  return { connection, requests };
}

type Stand = ReturnType<typeof system>;

/** The context of a call; `runs`: the system serves activation runs. */
function contextOf(stand: Stand, runs = true): HandlerContext {
  declareSystemKind(stand.connection, 'onprem');
  return {
    connection: stand.connection,
    logger: undefined,
    ...(runs ? { capabilities: RUNS_SERVED } : {}),
  };
}

function payloadOf(result: object): Record<string, unknown> {
  const content = 'content' in result ? result.content : undefined;
  const first = Array.isArray(content) ? content[0] : undefined;
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '{}';
  return JSON.parse(text);
}

const isError = (result: object): boolean =>
  'isError' in result && result.isError === true;

const reads = ({ requests }: Stand): number =>
  requests.filter((r) => r.url.startsWith(LIST)).length;

/** The activation requests, either endpoint's. */
const posts = ({ requests }: Stand): IAbapRequestOptions[] =>
  requests.filter(
    (r) =>
      r.method === 'POST' &&
      (r.url.startsWith('/sap/bc/adt/activation?') ||
        r.url.startsWith('/sap/bc/adt/activation/runs?')),
  );

/** The endpoint each activation request went to. */
const endpoints = (stand: Stand): string[] =>
  posts(stand).map(({ url }) =>
    url.startsWith('/sap/bc/adt/activation/runs?')
      ? '/activation/runs'
      : '/activation',
  );

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

describe("ActivateObjects of a class's parts", () => {
  const parts = [
    { type: 'clas/om/PUBLIC', name: 'get_value', parentName: 'zcl_x' },
    { type: 'CLAS/OCN/macros', name: 'ZCL_X', parentName: 'ZCL_X' },
  ];

  for (const runs of [true, false]) {
    it(`sends the references SAP lists for them to /activation${runs ? ', runs served too' : ''}`, async () => {
      const stand = system([
        listOf(CLASS_ROW, MACROS_ROW, METHOD_ROW, OTHER_ROW),
        listOf(OTHER_ROW),
      ]);
      const result = await handleActivateObjects(contextOf(stand, runs), {
        objects: parts,
      });
      const [post, more] = posts(stand);
      assert.equal(more, undefined, 'one activation');
      assert.deepEqual(endpoints(stand), ['/activation']);
      const body = String(post?.data);
      assert.ok(body.includes(`adtcore:uri="${METHOD_ROW.uri}"`), body);
      assert.ok(body.includes(`adtcore:name="${METHOD_NAME}"`), body);
      assert.ok(body.includes(`adtcore:uri="${MACROS_ROW.uri}"`), body);
      assert.ok(body.includes('adtcore:type="CLAS/OCN/macros"'), body);
      assert.ok(!body.includes('parentUri'), body);
      assert.ok(!body.includes('CLAS/OC"'), 'the class itself is not named');
      assert.equal(stand.requests[0]?.url.startsWith(LIST), true);
      assert.equal(reads(stand), 2, 'one before, one after');
      const payload = payloadOf(result);
      assert.equal(payload.activated, true);
      assert.equal('still_inactive' in payload, false);
    });
  }

  it('takes a method by the name SAP lists it by, and an object beside it by its own', async () => {
    const stand = system([listOf(CLASS_ROW, METHOD_ROW), listOf()]);
    await handleActivateObjects(contextOf(stand), {
      objects: [
        { type: 'CLAS/OM/public', name: METHOD_NAME, parentName: 'ZCL_X' },
        { type: 'PROG/P', name: 'ZPROG_X' },
      ],
    });
    const body = String(posts(stand)[0]?.data);
    assert.ok(body.includes(METHOD_ROW.uri), body);
    assert.ok(body.includes(PROGRAM_URI), body);
  });

  it('refuses a part the list does not hold, showing what it holds for the class', async () => {
    const stand = system([listOf(CLASS_ROW, MACROS_ROW, OTHER_ROW)]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: parts,
    });
    assert.equal(isError(result), true);
    const payload = payloadOf(result);
    assert.equal(payload.error, NOT_IN_WORKLIST);
    assert.ok(String(payload.message).includes('CLAS/OM/public GET_VALUE'));
    assert.deepEqual(payload.listed, [
      { type: 'CLAS/OC', name: 'ZCL_X' },
      { type: 'CLAS/OCN/macros', name: 'ZCL_X', parent: 'ZCL_X' },
    ]);
    assert.equal(posts(stand).length, 0, 'nothing is activated');
  });

  it('shows all the list holds for the class, and nothing of its namesakes', async () => {
    const pool = `${'ZCL_X'.padEnd(30, '=')}CP`;
    const program = '/sap/bc/adt/programs/programs/zcl_x';
    const texts = '/sap/bc/adt/textelements';
    const row = (
      type: string,
      name: string,
      uri: string,
      parentUri = '',
    ): Row =>
      parentUri === '' ? { type, name, uri } : { type, name, uri, parentUri };
    const stand = system([
      listOf(
        CLASS_ROW,
        MACROS_ROW,
        row('PROG/PX', pool, `${texts}/classes/zcl_x`, CLASS_URI),
        // A program of the same name, and its text elements.
        row('PROG/P', 'ZCL_X', program),
        row('PROG/PX', 'ZCL_X', `${texts}/programs/zcl_x`, program),
        OTHER_ROW,
      ),
    ]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: [METHOD],
    });
    assert.deepEqual(payloadOf(result).listed, [
      { type: 'CLAS/OC', name: 'ZCL_X' },
      { type: 'CLAS/OCN/macros', name: 'ZCL_X', parent: 'ZCL_X' },
      { type: 'PROG/PX', name: pool, parent: 'ZCL_X' },
    ]);
  });

  for (const [what, list] of [
    ['SAP refuses', { refused: 500 }],
    ['no answer reaches', 'throws'],
    ['is no list', '<html/>'],
  ] as const) {
    it(`activates nothing when the list ${what}`, async () => {
      const stand = system([list]);
      const result = await handleActivateObjects(contextOf(stand), {
        objects: parts,
      });
      assert.equal(isError(result), true);
      assert.notEqual(payloadOf(result).error, NOT_IN_WORKLIST);
      assert.equal(posts(stand).length, 0);
    });
  }

  it('needs the class named', async () => {
    const stand = system([listOf(METHOD_ROW)]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: [{ type: 'CLAS/OM/public', name: 'GET_VALUE' }],
    });
    assert.equal(isError(result), true);
    assert.ok(JSON.stringify(result).includes('objects[].parentName'));
    assert.equal(stand.requests.length, 0);
  });

  it("takes a class's text elements as the list names them", async () => {
    const stand = system([listOf()]);
    await handleActivateObjects(contextOf(stand), {
      objects: [
        {
          type: 'PROG/PX',
          name: `${'ZCL_X'.padEnd(30, '=')}CP`,
          parentName: 'ZCL_X',
        },
      ],
    });
    const body = String(posts(stand)[0]?.data);
    assert.ok(body.includes('/sap/bc/adt/textelements/classes/zcl_x'), body);
  });

  it('HandlerWrite answers a run id and says the list was not read after it', async () => {
    const stand = system([listOf(CLASS_ROW, METHOD_ROW)]);
    const result = await handleActivateObjectOnce(contextOf(stand), {
      objects: [METHOD, { type: 'PROG/P', name: 'ZPROG_X' }],
    });
    assert.deepEqual(payloadOf(result), {
      run_id: RUN_ID,
      note: RUN_NOT_ENDED_WORDS,
    });
    assert.equal(reads(stand), 1, 'the one before');
  });
});

describe('the endpoint of an activation of class parts', () => {
  const MACROS = {
    type: 'CLAS/OCN/macros',
    name: 'ZCL_X',
    parentName: 'zcl_x',
  };
  const TEXTS = { type: 'CLAS/OCX', name: 'ZCL_X' };
  const LISTED_TEXTS = {
    type: 'PROG/PX',
    name: `${'ZCL_X'.padEnd(30, '=')}CP`,
    parentName: 'ZCL_X',
  };
  const Y_MACROS_ROW: Row = {
    type: 'CLAS/OCN/macros',
    name: 'ZCL_Y',
    uri: '/sap/bc/adt/oo/classes/zcl_y/includes/macros',
    parentUri: '/sap/bc/adt/oo/classes/zcl_y',
  };
  const Y_MACROS = { ...MACROS, name: 'ZCL_Y', parentName: 'ZCL_Y' };
  const LISTED = listOf(CLASS_ROW, MACROS_ROW, METHOD_ROW, Y_MACROS_ROW);
  const servers = {
    core: handleActivateObjects,
    compact: handleActivateObjectOnce,
  };

  for (const [server, activate] of Object.entries(servers)) {
    for (const [what, objects] of Object.entries({
      'one part': [METHOD],
      'several parts': [METHOD, MACROS],
      'a part and the text elements': [METHOD, TEXTS],
      'a part and the text elements as listed': [LISTED_TEXTS, MACROS],
      'the text elements alone': [TEXTS],
    })) {
      it(`${server}: ${what} of one class: /activation, its verdict answered`, async () => {
        // The text elements alone have no list read before them.
        const alone = objects.length === 1 && objects[0] === TEXTS;
        const stand = system([...(alone ? [] : [LISTED]), listOf(OTHER_ROW)]);
        const result = await activate(contextOf(stand), { objects });
        assert.deepEqual(endpoints(stand), ['/activation']);
        const payload = payloadOf(result);
        assert.equal(payload.activated, true);
        assert.equal('run_id' in payload, false);
        assert.equal('note' in payload, false);
      });
    }

    for (const [what, objects] of Object.entries({
      'parts of two classes': [METHOD, Y_MACROS],
      'a part and the text elements of another class': [
        METHOD,
        { type: 'CLAS/OCX', name: 'ZCL_Y' },
      ],
      'a part and its class': [METHOD, { type: 'CLAS/OC', name: 'ZCL_X' }],
      'a part and a program': [METHOD, { type: 'PROG/P', name: 'ZPROG_X' }],
      'two objects': [
        { type: 'CLAS/OC', name: 'ZCL_X' },
        { type: 'PROG/P', name: 'ZPROG_X' },
      ],
    })) {
      it(`${server}: ${what}: /activation/runs`, async () => {
        const stand = system([LISTED, listOf(OTHER_ROW)]);
        await activate(contextOf(stand), { objects });
        assert.deepEqual(endpoints(stand), ['/activation/runs']);
      });
    }
  }

  it('compact names the parts still inactive', async () => {
    const stand = system([listOf(METHOD_ROW, MACROS_ROW)]);
    const result = await handleActivateObjectOnce(contextOf(stand), {
      objects: [METHOD],
    });
    assert.deepEqual(payloadOf(result).still_inactive, [
      { type: 'CLAS/OM/public', name: 'GET_VALUE', parent: 'ZCL_X' },
      { type: 'CLAS/OCN/macros', name: 'ZCL_X', parent: 'ZCL_X' },
    ]);
    assert.equal(reads(stand), 2, 'one before, one after');
  });

  const TEXTS_ROW: Row = {
    type: 'PROG/PX',
    name: LISTED_TEXTS.name,
    uri: '/sap/bc/adt/textelements/classes/zcl_x',
    parentUri: CLASS_URI,
  };
  const ENTRY = {
    class: { type: 'CLAS/OC', name: 'ZCL_X' },
    macros: { type: 'CLAS/OCN/macros', name: 'ZCL_X', parent: 'ZCL_X' },
    texts: { type: 'PROG/PX', name: LISTED_TEXTS.name, parent: 'ZCL_X' },
    y: { type: 'CLAS/OCN/macros', name: 'ZCL_Y', parent: 'ZCL_Y' },
  };
  for (const [server, activate] of Object.entries(servers)) {
    for (const [what, object] of [
      ['a part', METHOD],
      ['the text elements', TEXTS],
    ] as const) {
      it(`${server}: ${what} activated: all the class still has inactive, no failure`, async () => {
        const left = listOf(CLASS_ROW, MACROS_ROW, Y_MACROS_ROW, OTHER_ROW);
        // Only a part no name addresses has the list read before it.
        const stand = system(object === METHOD ? [LISTED, left] : [left]);
        const result = await activate(contextOf(stand), { objects: [object] });
        assert.equal(isError(result), false);
        const payload = payloadOf(result);
        assert.equal(payload.activated, true);
        assert.deepEqual(payload.still_inactive, [ENTRY.class, ENTRY.macros]);
        assert.equal(payload.note, `${OWN_ENTRY_WORDS} ${NOT_NAMED_WORDS}`);
        assert.equal(reads(stand), object === METHOD ? 2 : 1);
      });
    }
  }

  it('core: a finished run of parts of two classes says it of each', async () => {
    const stand = system([
      LISTED,
      listOf(CLASS_ROW, TEXTS_ROW, Y_MACROS_ROW, PROGRAM_ROW),
    ]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: [METHOD, Y_MACROS],
    });
    assert.deepEqual(endpoints(stand), ['/activation/runs']);
    const payload = payloadOf(result);
    assert.equal(payload.activated, true);
    assert.deepEqual(payload.still_inactive, [
      ENTRY.class,
      ENTRY.texts,
      ENTRY.y,
    ]);
  });

  it('a silent checklist is judged by the named parts, not by the rest of the class', async () => {
    const rest = system([LISTED, listOf(CLASS_ROW, MACROS_ROW)], SILENT);
    const done = await handleActivateObjectOnce(contextOf(rest), {
      objects: [METHOD],
    });
    assert.equal(isError(done), false);
    assert.deepEqual(payloadOf(done).still_inactive, [
      ENTRY.class,
      ENTRY.macros,
    ]);
    const left = system([LISTED, LISTED], SILENT);
    const failed = await handleActivateObjectOnce(contextOf(left), {
      objects: [METHOD],
    });
    assert.equal(isError(failed), true);
  });

  it('a class activated by its name is said as before, without the words on parts', async () => {
    const stand = system([listOf(CLASS_ROW, MACROS_ROW)]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: [{ type: 'CLAS/OC', name: 'ZCL_X' }],
    });
    const payload = payloadOf(result);
    assert.deepEqual(payload.still_inactive, [ENTRY.class, ENTRY.macros]);
    assert.equal(payload.note, OWN_ENTRY_WORDS);
  });

  it('compact says a list it could not read after it', async () => {
    const stand = system([listOf(METHOD_ROW), { refused: 500 }]);
    const result = await handleActivateObjectOnce(contextOf(stand), {
      objects: [METHOD],
    });
    const payload = payloadOf(result);
    assert.equal(payload.activated, true);
    assert.ok('worklist_unread' in payload);
  });

  it("compact answers SAP's error in a part as a failure", async () => {
    const stand = system([listOf(METHOD_ROW)], REFUSED);
    const result = await handleActivateObjectOnce(contextOf(stand), {
      objects: [METHOD],
    });
    assert.equal(isError(result), true);
    assert.ok(JSON.stringify(result).includes('LV_X'));
  });
});

describe('what an activation leaves inactive', () => {
  const program = [{ name: 'ZPROG_X', type: 'PROG/P' }];

  it('is named by type, name and parent, the objects of others left out', async () => {
    const stand = system([listOf(OTHER_ROW, PROGRAM_ROW, PROGRAM_TEXTS_ROW)]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: program,
    });
    assert.equal(isError(result), false);
    const payload = payloadOf(result);
    assert.deepEqual(payload.still_inactive, [
      { type: 'PROG/P', name: 'ZPROG_X' },
      { type: 'PROG/PX', name: 'ZPROG_X', parent: 'ZPROG_X' },
    ]);
    assert.equal(payload.note, OWN_ENTRY_WORDS);
    assert.equal(reads(stand), 1);
    assert.equal(posts(stand).length, 1, 'nothing more is activated');
  });

  it("names a function group's main program where SAP lists it", async () => {
    const group = '/sap/bc/adt/functions/groups/zg';
    const stand = system([
      listOf({
        type: 'FUGR/I',
        name: 'SAPLZG',
        uri: `${group}/source/main`,
        parentUri: group,
      }),
    ]);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: [{ name: 'SAPLZG', type: 'FUGR/I', parentName: 'ZG' }],
    });
    const payload = payloadOf(result);
    assert.deepEqual(payload.still_inactive, [
      { type: 'FUGR/I', name: 'SAPLZG', parent: 'ZG' },
    ]);
    assert.equal('note' in payload, false);
  });

  it('is absent when the list holds none of it', async () => {
    const stand = system([listOf(OTHER_ROW)]);
    const payload = payloadOf(
      await handleActivateObjects(contextOf(stand), { objects: program }),
    );
    assert.equal(payload.activated, true);
    assert.equal('still_inactive' in payload, false);
    assert.equal('worklist_unread' in payload, false);
    assert.equal(reads(stand), 1);
  });

  it("stands beside a write's answer", async () => {
    const stand = system([listOf(PROGRAM_ROW, PROGRAM_TEXTS_ROW)]);
    const result = await handleUpdateProgram(contextOf(stand), {
      program_name: 'ZPROG_X',
      source_code: 'REPORT zprog_x.',
      activate: true,
    });
    assert.equal(isError(result), false);
    const payload = payloadOf(result);
    assert.equal(payload.result, 'SUCCESS');
    assert.equal(Array.isArray(payload.still_inactive), true);
  });

  it("stands beside SAP's refusal of the activation", async () => {
    const stand = system([listOf(PROGRAM_ROW)], REFUSED);
    const result = await handleActivateObjects(contextOf(stand), {
      objects: program,
    });
    assert.equal(isError(result), true);
    const payload = payloadOf(result);
    assert.ok(String(payload.message).includes('LV_X'));
    assert.deepEqual(payload.still_inactive, [
      { type: 'PROG/P', name: 'ZPROG_X' },
    ]);
  });

  it("is what a pre-audit's own list leaves, and nothing is posted again", async () => {
    const preaudit = listOf(CLASS_ROW, METHOD_ROW);
    const stand = system([preaudit], preaudit);
    const result = await handleActivateClass(contextOf(stand), {
      class_name: 'ZCL_X',
    });
    assert.equal(isError(result), true);
    assert.deepEqual(payloadOf(result).still_inactive, [
      { type: 'CLAS/OC', name: 'ZCL_X' },
      { type: 'CLAS/OM/public', name: 'GET_VALUE', parent: 'ZCL_X' },
    ]);
    assert.equal(posts(stand).length, 1);
  });

  for (const runs of [true, false]) {
    it(`is read once after a silent checklist, which the list decides (${runs ? 'a run' : '/activation'})`, async () => {
      const stand = system([listOf(PROGRAM_ROW)], SILENT);
      const result = await handleActivateObjects(contextOf(stand, runs), {
        objects: [...program, { name: 'ZOTHER', type: 'DOMA/DD' }],
      });
      assert.equal(isError(result), true);
      assert.equal(reads(stand), 1);
    });
  }

  for (const [what, list] of [
    ['SAP refuses', { refused: 500 }],
    ['no answer reaches', 'throws'],
    ['is no list', '<html/>'],
  ] as const) {
    it(`is said unread when the list ${what}, the activation's answer standing`, async () => {
      const stand = system([list]);
      const result = await handleActivateObjects(contextOf(stand), {
        objects: program,
      });
      assert.equal(isError(result), false);
      const payload = payloadOf(result);
      assert.equal(payload.activated, true);
      assert.equal('still_inactive' in payload, false);
      assert.equal(typeof payload.worklist_unread, 'object');
    });
  }

  it('is read once after the last of several activations', async () => {
    let read = 0;
    const list = async () => {
      read += 1;
      return succeeded<IAdtWireResponse>({
        data: listOf(PROGRAM_ROW, OTHER_ROW),
        status: 200,
        statusText: 'OK',
        headers: {},
      });
    };
    const result = await answer(
      { tool: 'Two', detail: 'terse' },
      async () => {
        noteActivation([PROGRAM_URI], list);
        noteActivation([OTHER_ROW.uri], list);
        return succeeded('SUCCESS');
      },
      (value) => value,
    );
    assert.equal(read, 1);
    assert.deepEqual(payloadOf(result).still_inactive, [
      { type: 'PROG/P', name: 'ZPROG_X' },
      { type: 'DOMA/DD', name: 'ZOTHER' },
    ]);
  });
});
