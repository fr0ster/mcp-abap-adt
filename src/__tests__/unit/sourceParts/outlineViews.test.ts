/**
 * `GetObjectOutline`'s views (spec §5.3, §5.8 "Outline", "Interfaces in
 * `parts`"), the served entry over a recording connection with the shipped
 * analyzer: `kinds`; `parts` with each kept element's interface, the trace
 * the outline, the includes in one batch and then the positions; the
 * filters; `filter_without_parts` and a stated legacy system before any
 * request; `PROG/I` accepted on both variants. Without `view` the answer is
 * today's (`getObjectOutline.test.ts`, the terse goldens), through none of
 * this.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { GetObjectOutlineSchema } from '../../../lib/structuredAnswers';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import {
  fixture,
  INCLUDE,
  type PartsConnection,
  PROGRAM,
  world,
} from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from '../structuredAnswers/checkAnswer';

const OUTLINE =
  'GET /sap/bc/adt/programs/programs/zprog/objectstructure?version=active';
const NAV = (link: string, envelope = 1) =>
  `[${envelope}] POST /sap/bc/adt/navigation/target?uri=${link}`;

async function outline(
  connection: PartsConnection | ReturnType<typeof recordingConnection>,
  args: ToolArgs,
  options: { variant?: 'onprem' | 'cloud'; systemType?: string } = {},
) {
  const entry = servedEntries(options.variant ?? 'onprem').get(
    'GetObjectOutline',
  );
  assert.ok(entry !== undefined);
  const answer = await entry.call(
    {
      connection,
      ...(options.systemType === undefined
        ? {}
        : { systemType: options.systemType }),
    },
    args,
  );
  await checkedAnswer(GetObjectOutlineSchema, answer);
  return {
    isError: answer.isError,
    payload: JSON.parse(answer.content?.[0]?.text ?? 'null'),
  };
}

const PROG = { object_type: 'PROG/P', object_name: 'zprog' };

describe('GetObjectOutline: refused before any request', () => {
  for (const [name, args] of [
    ['a filter without a view', { ...PROG, element_types: ['PROG/PU'] }],
    ['a filter with view kinds', { ...PROG, view: 'kinds', parent: 'LCL' }],
  ] as const) {
    it(`${name}: filter_without_parts naming the filters, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await outline(connection, args);
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.code, 'filter_without_parts');
      assert.ok(Array.isArray(answer.payload.filters));
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  for (const args of [
    { ...PROG, view: 'parts' },
    { ...PROG, view: 'kinds' },
    { ...PROG, element_name: 'CALC' },
  ]) {
    it(`a stated legacy system with ${Object.keys(args).at(-1)}: not_served_on_legacy, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await outline(connection, args, { systemType: 'legacy' });
      assert.equal(answer.payload.code, 'not_served_on_legacy');
      assert.deepStrictEqual(connection.requests, []);
    });
  }
});

describe('GetObjectOutline: PROG/I', () => {
  for (const variant of ['onprem', 'cloud'] as const) {
    it(`accepted on ${variant}: one GET of the include's objectstructure`, async () => {
      const connection = recordingConnection([
        { status: 200, data: fixture('program-outline.xml') },
      ]);
      declareSystemKind(connection, variant);
      const answer = await outline(
        connection,
        { object_type: 'PROG/I', object_name: 'zprog_i01', detail: 'medium' },
        { variant },
      );
      assert.equal(answer.isError, false);
      assert.deepStrictEqual(
        connection.requests.map((each) => each.url),
        [
          '/sap/bc/adt/programs/includes/zprog_i01/objectstructure?version=active',
        ],
      );
    });
  }
});

describe('GetObjectOutline: view kinds', () => {
  it('each type with its count, each include with its count, the outline request alone', async () => {
    const connection = world();
    const answer = await outline(connection, { ...PROG, view: 'kinds' });
    assert.equal(answer.isError, false);
    assert.equal(answer.payload.view, 'kinds');
    const kinds = Object.fromEntries(
      answer.payload.kinds.map((each: { type: string; count: number }) => [
        each.type,
        each.count,
      ]),
    );
    assert.equal(kinds['PROG/PE'], 5);
    assert.equal(kinds['PROG/PU'], 2);
    assert.ok(
      answer.payload.includes.some(
        (each: { include: string }) => each.include === INCLUDE,
      ),
    );
    assert.equal(JSON.stringify(answer.payload).includes('"CALC"'), false);
    assert.deepStrictEqual(connection.lines(), [OUTLINE]);
  });
});

describe('GetObjectOutline: view parts', () => {
  it("every element, each kept one's interface, the trace the outline, the includes together, then the positions", async () => {
    const connection = world();
    const answer = await outline(connection, { ...PROG, view: 'parts' });
    assert.equal(answer.isError, false);
    assert.deepStrictEqual(connection.lines(), [
      OUTLINE,
      `[1] GET ${PROGRAM}?version=active`,
      `[1] GET ${INCLUDE}?version=active`,
      // A form, a module and a local interface's definition are located by
      // their statement in the include read above (adt-code-analyzer 0.3.0):
      // only the local class and its method are navigated.
      NAV(`${PROGRAM}#type=PROG%2FPL;name=LCL`, 2),
      NAV(`${PROGRAM}#type=PROG%2FPLM;name=LCL${'%20'.repeat(27)}GO`, 2),
    ]);
    const byName = (name: string) =>
      answer.payload.elements.filter(
        (each: { name: string }) => each.name === name,
      );
    const entryOf = (id: number) =>
      answer.payload.interfaces.find((each: { id: number }) => each.id === id);
    const [calc] = byName('CALC');
    assert.deepStrictEqual(entryOf(calc.interface), {
      id: calc.interface,
      kind: 'statement',
      include: PROGRAM,
      first_line: 23,
      last_line: 25,
      text: 'FORM calc USING iv TYPE i " input\n* comment\n          CHANGING cv TYPE string.',
    });
    assert.ok(typeof calc.ref === 'string');
    assert.equal(calc.address.type, 'PROG/PU');
    // A local method: its canonical address and ref, and its class's
    // definition entry, the same one the class names.
    const [go] = byName('GO');
    const lcl = byName('LCL');
    assert.equal(go.address.include, PROGRAM);
    assert.ok(typeof go.ref === 'string');
    assert.ok(
      lcl.every(
        (each: { interface: number }) => each.interface === go.interface,
      ),
    );
    const definition = entryOf(go.interface);
    assert.equal(definition.kind, 'definition');
    assert.equal(
      definition.text,
      fixture('zprog.abap.txt').split('\n').slice(4, 10).join('\n'),
    );
    // A local interface method: no address, its interface's definition.
    const [method] = byName('DO');
    assert.equal('address' in method, false);
    assert.equal(method.readable, false);
    assert.equal(method.interface, byName('LIF')[0].interface);
    // Events and the local class's event: no interface.
    for (const each of [...byName('END-OF-SELECTION'), ...byName('CLICKED')]) {
      assert.equal('interface' in each, false, each.name);
    }
    // Two handlers of one event: two parts, occurrence 1 and 2.
    assert.deepStrictEqual(
      byName('END-OF-SELECTION').map(
        (each: { address: { occurrence: number } }) => each.address.occurrence,
      ),
      [1, 2],
    );
    // The abbreviated handler name (adt-code-analyzer 0.2.0): a readable part,
    // with a ref and no informational.
    const [abbreviated] = byName('AT ... VALUE ... P_A');
    assert.ok(typeof abbreviated.ref === 'string');
    assert.equal('informational' in abbreviated, false);
  });

  it('SAP sending CRLF: every interface text answered with LF line ends, its lines unchanged', async () => {
    const crlf = (text: string) => text.split('\n').join('\r\n');
    const connection = world({
      texts: {
        [PROGRAM]: crlf(fixture('zprog.abap.txt')),
        [INCLUDE]: crlf(fixture('zprog_i01.abap.txt')),
      },
    });
    const answer = await outline(connection, { ...PROG, view: 'parts' });
    assert.equal(answer.isError, false);
    const entries: Array<{ kind: string; text: string; first_line: number }> =
      answer.payload.interfaces;
    assert.ok(entries.some((each) => each.kind === 'statement'));
    assert.ok(entries.some((each) => each.kind === 'definition'));
    for (const each of entries) {
      assert.equal(each.text.includes('\r'), false, JSON.stringify(each));
    }
    const definition = entries.find(
      (each) => each.kind === 'definition' && each.first_line === 5,
    );
    assert.equal(
      definition?.text,
      fixture('zprog.abap.txt').split('\n').slice(4, 10).join('\n'),
    );
    const calc = entries.find((each) => each.first_line === 23);
    assert.equal(
      calc?.text,
      'FORM calc USING iv TYPE i " input\n* comment\n          CHANGING cv TYPE string.',
    );
  });

  it('the measured report outline: its abbreviated handlers are parts with a ref', async () => {
    const connection = world({
      programOutline: fixture('report-events-outline.xml'),
    });
    const answer = await outline(connection, {
      ...PROG,
      view: 'parts',
      element_types: ['PROG/PE'],
    });
    assert.equal(answer.isError, false);
    const byName = (name: string) =>
      answer.payload.elements.filter(
        (each: { name: string }) => each.name === name,
      );
    for (const name of [
      'AT ... VALUE ... P_A',
      'AT ... RADIOBUTTON... G1',
      'TOP-OF-PAGE DURING LINE-SELECT',
    ]) {
      const found = byName(name);
      assert.equal(found.length, 1, name);
      assert.ok(typeof found[0].ref === 'string', name);
      assert.equal('informational' in found[0], false, name);
    }
    const [command] = byName('AT USER-COMMAND');
    assert.equal(
      command.address.include,
      '/sap/bc/adt/programs/includes/zprobe_evt_abbr_i3/source/main',
    );
  });

  it("a filter keeping one local method: its class's definition entry, the class not listed", async () => {
    const connection = world();
    const answer = await outline(connection, {
      ...PROG,
      view: 'parts',
      element_types: ['PROG/PLM'],
    });
    assert.deepStrictEqual(
      answer.payload.elements.map((each: { name: string }) => each.name),
      ['GO'],
    );
    assert.equal(answer.payload.interfaces.length, 1);
    assert.equal(answer.payload.interfaces[0].kind, 'definition');
    assert.equal(answer.payload.interfaces[0].first_line, 5);
    assert.equal(
      connection.lines().filter((each) => each.includes('POST')).length,
      2,
    );
  });

  it('a filter keeping only events: the outline request alone', async () => {
    const connection = world();
    const answer = await outline(connection, {
      ...PROG,
      view: 'parts',
      element_types: ['PROG/PE'],
    });
    assert.equal(answer.isError, false);
    assert.equal(answer.payload.interfaces.length, 0);
    assert.deepStrictEqual(connection.lines(), [OUTLINE]);
  });

  it('element_name with a mask and parent: plain matching, case ignored', async () => {
    const connection = world();
    const masked = await outline(connection, {
      ...PROG,
      view: 'parts',
      element_name: 'inc_*',
    });
    assert.deepStrictEqual(
      masked.payload.elements.map((each: { name: string }) => each.name),
      ['INC_FORM'],
    );
    const children = await outline(world(), {
      ...PROG,
      view: 'parts',
      parent: 'lcl',
    });
    assert.deepStrictEqual(
      children.payload.elements.map((each: { name: string }) => each.name),
      ['GO', 'CLICKED'],
    );
  });

  it('one refused element answers its refusal, the others their interfaces', async () => {
    // A form whose include holds no `FORM calc` statement is navigated
    // (adt-code-analyzer 0.3.0's fallback), and SAP refuses that navigation.
    const connection = world({
      navigation: ['CALC'],
      texts: {
        [PROGRAM]: fixture('zprog.abap.txt')
          .split('FORM calc USING')
          .join('FORM calc_moved USING'),
      },
    });
    const answer = await outline(connection, {
      ...PROG,
      view: 'parts',
      element_types: ['PROG/PU', 'PROG/PM'],
    });
    assert.deepStrictEqual(
      connection.lines().filter((each) => each.includes('POST')),
      [NAV(`${PROGRAM}#type=PROG%2FPU;name=CALC`, 2)],
    );
    const calc = answer.payload.elements.find(
      (each: { name: string }) => each.name === 'CALC',
    );
    const entry = answer.payload.interfaces.find(
      (each: { id: number }) => each.id === calc.interface,
    );
    assert.equal(entry.kind, 'sap');
    const module = answer.payload.elements.find(
      (each: { name: string }) => each.name === 'USER_COMMAND',
    );
    assert.equal(
      answer.payload.interfaces.find(
        (each: { id: number }) => each.id === module.interface,
      ).kind,
      'statement',
    );
  });

  it("SAP refusing the outline: the call's answer", async () => {
    const answer = await outline(world({ outline: true }), {
      ...PROG,
      view: 'parts',
    });
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.status, 404);
  });
});
