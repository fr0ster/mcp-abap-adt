/**
 * `GetSourcePart` (spec §5.4, §5.8): the served entry, its schema parsed, over
 * a recording connection with the shipped analyzer — the requests are design
 * §4.5's `part` row, and the answer per element its lines as SAP holds them.
 * lib's refusals before any request: `targets_empty`,
 * `range_needs_one_target`, a stated legacy system, a non-ABAP kind (the
 * schema). A range inside the second of two handlers; `range_outside`; one
 * target's refusal beside the others' answers; the embedder's analyzer
 * through `HandlerExporter`, the shipped one not built.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry, ToolArgs } from '../../../lib/handlers/interfaces';
import type { CodeAnalyzer } from '../../../lib/sourceParts/types';
import { GetSourcePartSchema } from '../../../lib/structuredAnswers';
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
const SOURCE = (include: string) => `GET ${include}?version=active`;
const NAV = (envelope: number, link: string) =>
  `[${envelope}] POST /sap/bc/adt/navigation/target?uri=${link}`;

function entry(variant: 'onprem' | 'cloud' = 'onprem'): HandlerEntry {
  const found = servedEntries(variant).get('GetSourcePart');
  assert.ok(found !== undefined, 'GetSourcePart is served');
  return found;
}

async function call(
  connection: PartsConnection | ReturnType<typeof recordingConnection>,
  args: ToolArgs,
  systemType?: string,
) {
  const answer = await entry().call(
    { connection, ...(systemType === undefined ? {} : { systemType }) },
    args,
  );
  await checkedAnswer(GetSourcePartSchema, answer);
  const text = answer.content?.[0]?.text ?? 'null';
  // A refusal of the call's own arguments answers its words.
  const payload = text.startsWith('{')
    ? JSON.parse(text)
    : JSON.parse(JSON.stringify({ message: text }));
  return { isError: answer.isError, payload };
}

/** The lines `first`..`last` of a fixture, joined as it joins them. */
function lines(name: string, first: number, last: number): string {
  return fixture(name)
    .split('\n')
    .slice(first - 1, last)
    .join('\n');
}

const PROG = { object_type: 'PROG/P', object_name: 'zprog' };

describe('GetSourcePart: refused before any request', () => {
  for (const [name, args, code] of [
    ['no target', { ...PROG, targets: [] }, 'targets_empty'],
    [
      'a range with two targets',
      {
        ...PROG,
        targets: [
          { address: { type: 'PROG/PU', name: 'CALC' } },
          { address: { type: 'PROG/PM', name: 'USER_COMMAND' } },
        ],
        start_line: 1,
      },
      'range_needs_one_target',
    ],
  ] as const) {
    it(`${name}: ${code}, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await call(connection, args);
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.code, code);
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('a stated legacy system: not_served_on_legacy, nothing sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    const answer = await call(
      connection,
      { ...PROG, targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }] },
      'legacy',
    );
    assert.equal(answer.payload.code, 'not_served_on_legacy');
    assert.deepStrictEqual(connection.requests, []);
  });

  for (const type of ['DDLS/DF', 'DCLS/DL', 'DDLX/EX', 'BDEF/BDO']) {
    it(`a non-ABAP kind (${type}) is refused by the schema, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      await assert.rejects(
        entry().call(
          { connection },
          {
            object_type: type,
            object_name: 'X',
            targets: [{ address: { type: 'X', name: 'Y' } }],
          },
        ),
        /Invalid arguments for tool GetSourcePart/,
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  for (const [name, target] of [
    [
      'both an address and a ref',
      { address: { type: 'PROG/PU', name: 'CALC' }, ref: 'r' },
    ],
    [
      'an address with another member',
      { address: { type: 'PROG/PU', name: 'CALC' }, x: 1 },
    ],
    ['a ref with another member', { ref: 'r', x: 1 }],
  ] as const) {
    it(`a target with ${name} is refused by the schema, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      await assert.rejects(
        entry().call({ connection }, { ...PROG, targets: [target] }),
        /Invalid arguments for tool GetSourcePart/,
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('a function module without its group: refused, nothing sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    const answer = await call(connection, {
      object_type: 'FUGR/FF',
      object_name: 'Z_FG_RUN',
      targets: [{ address: { type: 'FUGR/FF', name: 'Z_FG_RUN' } }],
    });
    assert.equal(answer.isError, true);
    assert.deepStrictEqual(connection.requests, []);
  });
});

describe('GetSourcePart: the parts', () => {
  it('a form, a local class definition and a handler by occurrence: one envelope, each include read once, the lines as SAP holds them', async () => {
    const connection = world();
    const answer = await call(connection, {
      ...PROG,
      targets: [
        { address: { type: 'PROG/PU', name: 'CALC' } },
        { address: { type: 'PROG/PL', name: 'LCL', side: 'definition' } },
        {
          address: { type: 'PROG/PE', name: 'END-OF-SELECTION', occurrence: 2 },
        },
        { address: { type: 'PROG/PE', name: 'GET PERNR' } },
      ],
    });
    assert.equal(answer.isError, false);
    assert.deepStrictEqual(connection.lines(), [
      OUTLINE,
      SOURCE(PROGRAM),
      NAV(1, `${PROGRAM}#type=PROG%2FPU;name=CALC`),
      NAV(1, `${PROGRAM}#type=PROG%2FPL;name=LCL`),
      SOURCE(INCLUDE),
    ]);
    const parts = answer.payload.parts;
    assert.deepStrictEqual(
      parts.map(
        (each: Record<string, unknown>) =>
          `${each.include} ${each.first_line}-${each.last_line} ${each.line_count} ${each.shares}`,
      ),
      [
        `${PROGRAM} 23-27 5 none`,
        `${PROGRAM} 5-10 6 none`,
        `${PROGRAM} 28-29 2 none`,
        `${INCLUDE} 3-4 2 none`,
      ],
    );
    assert.equal(parts[0].text, lines('zprog.abap.txt', 23, 27));
    assert.equal(parts[3].text, lines('zprog_i01.abap.txt', 3, 4));
    assert.equal(parts[0].etag, 'etag-zprog.abap.txt');
    assert.equal(parts[0].address.include, PROGRAM);
    assert.equal(answer.payload.object_name, 'ZPROG');
  });

  it('a line range inside the second of two handlers: its lines, counted from the element', async () => {
    const connection = world();
    const answer = await call(connection, {
      ...PROG,
      targets: [
        {
          address: { type: 'PROG/PE', name: 'END-OF-SELECTION', occurrence: 2 },
        },
      ],
      start_line: 2,
      end_line: 2,
    });
    const [part] = answer.payload.parts;
    assert.equal(part.text, lines('zprog.abap.txt', 29, 29));
    assert.deepStrictEqual(
      [part.first_line, part.last_line, part.line_count],
      [29, 29, 2],
    );
    assert.deepStrictEqual([part.start_line, part.end_line], [2, 2]);
  });

  it('a range outside the element: range_outside with its line count', async () => {
    const answer = await call(world(), {
      ...PROG,
      targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
      start_line: 4,
      end_line: 9,
    });
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.code, 'range_outside');
    assert.equal(answer.payload.line_count, 5);
  });

  it("one target's refusal beside the others' answers: SAP refusing its navigation, a short form with no match", async () => {
    const connection = world({ navigation: ['USER_COMMAND'] });
    const answer = await call(connection, {
      ...PROG,
      targets: [
        { address: { type: 'PROG/PM', name: 'USER_COMMAND' } },
        { address: { type: 'PROG/PU', name: 'NOWHERE' } },
        { address: { type: 'PROG/PU', name: 'CALC' } },
      ],
    });
    assert.equal(answer.isError, false);
    const [refused, missing, form] = answer.payload.parts;
    assert.equal(refused.kind, 'sap');
    assert.equal(refused.status, 400);
    assert.equal(missing.kind, 'refusal');
    assert.equal(missing.code, 'not_found');
    assert.equal(form.kind, 'part');
  });

  it('a local interface method: not_readable informational by its type, no request', async () => {
    const connection = world();
    const answer = await call(connection, {
      ...PROG,
      targets: [
        {
          address: {
            include: PROGRAM,
            type: 'PROG/PNM',
            name: 'DO',
            scope: ['LIF'],
            side: 'definition',
          },
        },
      ],
    });
    assert.equal(answer.payload.parts[0].code, 'not_readable');
    assert.equal(answer.payload.parts[0].reason, 'informational');
    assert.deepStrictEqual(connection.lines(), []);
  });

  it("SAP refusing the outline: the call's answer", async () => {
    const answer = await call(world({ outline: true }), {
      ...PROG,
      targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
    });
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.status, 404);
  });
});

describe("GetSourcePart: the embedder's analyzer", () => {
  it("HandlerExporter codeAnalyzer: the embedder's part is called, nothing sent by the shipped one", async () => {
    const asked: unknown[] = [];
    const embedders: CodeAnalyzer = {
      outline: async () => {
        throw new Error('not called');
      },
      resolve: async () => ({ kind: 'ok', value: [] }),
      interfaces: async () => ({
        kind: 'ok',
        value: { entries: [], elements: [] },
      }),
      part: async (object, targets) => {
        asked.push([object, targets]);
        return { kind: 'ok', value: [] };
      },
    };
    const exported = new HandlerExporter({
      systemType: 'onprem',
      codeAnalyzer: () => embedders,
    })
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === 'GetSourcePart');
    assert.ok(exported !== undefined);
    const connection = recordingConnection();
    const answer = await exported.call(
      { connection },
      { ...PROG, targets: [{ ref: 'r' }] },
    );
    assert.equal(answer.isError, false);
    assert.deepStrictEqual(asked, [
      [{ type: 'PROG/P', name: 'ZPROG' }, [{ ref: 'r' }]],
    ]);
    assert.deepStrictEqual(connection.requests, []);
  });
});
