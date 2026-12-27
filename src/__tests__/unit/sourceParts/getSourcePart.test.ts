/**
 * `GetSourcePart` (spec §5.4, §5.8): the served entry, its schema parsed, over
 * a recording connection with the shipped analyzer — the requests are design
 * §4.5's `part` row, and the answer per element its lines as SAP holds them.
 * lib's refusals before any request: `targets_empty`,
 * `range_needs_one_target`, a stated legacy system, a non-ABAP kind (the
 * schema). A range inside the second of two handlers; `range_outside`; one
 * target's refusal beside the others' answers; the embedder's analyzer
 * through `HandlerExporter`, the shipped one not built. A report's event
 * handlers: `header`, and a handler crossing INCLUDE read through `expand`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type * as z from 'zod';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry, ToolArgs } from '../../../lib/handlers/interfaces';
import { failedEntry } from '../../../lib/sourceParts/answers';
import type {
  CodeAnalyzer,
  ExpandedPart,
  FullAddress,
  Located,
  LocatedPart,
  Segment,
  SourceObject,
  Target,
} from '../../../lib/sourceParts/types';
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
  // The JSON answer: these cases read the parts' fields (detail full).
  const answer = await entry().call(
    { connection, ...(systemType === undefined ? {} : { systemType }) },
    { detail: 'full', ...args },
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

  it('a function module without its group: the repository search first, nothing else when it names none', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    const answer = await call(connection, {
      object_type: 'FUGR/FF',
      object_name: 'Z_FG_RUN',
      targets: [{ address: { type: 'FUGR/FF', name: 'Z_FG_RUN' } }],
    });
    assert.equal(answer.isError, true);
    assert.equal(connection.requests.length, 1);
    assert.ok(
      connection.requests[0]?.url.startsWith(
        '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=Z_FG_RUN&objectType=FUNC',
      ),
      connection.requests[0]?.url,
    );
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
      // The form is located by its FORM statement in the program's text
      // read above (adt-code-analyzer 0.3.0); the local class is navigated.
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
    // A module whose include holds no `MODULE user_command` statement is
    // navigated (adt-code-analyzer 0.3.0's fallback), and SAP refuses it.
    const connection = world({
      navigation: ['USER_COMMAND'],
      texts: {
        [PROGRAM]: fixture('zprog.abap.txt')
          .split('MODULE user_command INPUT.')
          .join('MODULE user_command_moved INPUT.'),
      },
    });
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
    assert.deepStrictEqual(
      connection.lines().filter((each) => each.includes('POST')),
      [NAV(1, `${PROGRAM}#type=PROG%2FPM;name=USER_COMMAND`)],
    );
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

/*
 * A report's event handlers (adt-code-analyzer 0.2.0, #352, #353): the
 * analyzer injected, its answers built from the measured `report-events`
 * fixtures. A handler's part carries its `header`; a handler `part` refuses
 * `crosses_include` is read through `expand` when the call is in the active
 * version, gives no range and the analyzer has `expand`.
 */
const REPORT = '/sap/bc/adt/programs/programs/zprobe_evt_abbr/source/main';
const I1 = '/sap/bc/adt/programs/includes/zprobe_evt_abbr_i1/source/main';
const I2 = '/sap/bc/adt/programs/includes/zprobe_evt_abbr_i2/source/main';
const I3 = '/sap/bc/adt/programs/includes/zprobe_evt_abbr_i3/source/main';
const REPORT_FILE = 'report-events.abap.txt';
const REPORT_ARGS = { object_type: 'PROG/P', object_name: 'zprobe_evt_abbr' };

function handler(name: string): FullAddress {
  return {
    include: REPORT,
    type: 'PROG/PE',
    name,
    scope: [],
    side: 'implementation',
  };
}

const VALUE_REQUEST = handler('AT ... VALUE ... P_A');
const SELECTION = handler('AT SELECTION-SCREEN');
const START = handler('START-OF-SELECTION');
const END = handler('END-OF-SELECTION');

/** A handler located in the report, as `part` answers it. */
function located(
  address: FullAddress,
  first: number,
  last: number,
  header: string,
): Located<LocatedPart> {
  return {
    kind: 'ok',
    value: {
      address,
      include: REPORT,
      text: fixture(REPORT_FILE),
      etag: 'etag-report',
      firstLine: first,
      lastLine: last,
      shares: 'none',
      header,
    },
  };
}

function crossing(address: FullAddress, line: number): Located<LocatedPart> {
  return {
    kind: 'refusal',
    refusal: {
      code: 'crosses_include',
      message: 'the handler crosses an INCLUDE',
      address,
      line,
    },
  };
}

function source(
  include: string,
  file: string,
  first: number,
  last: number,
): Segment {
  return {
    kind: 'source',
    include,
    etag: `etag-${file}`,
    firstLine: first,
    lastLine: last,
    text: lines(file, first, last),
  };
}

/** `AT SELECTION-SCREEN` across `…_I1` and, inside it, `…_I2`. */
const SELECTION_EXPANDED: ExpandedPart = {
  address: SELECTION,
  header: 'AT SELECTION-SCREEN',
  segments: [
    source(REPORT, REPORT_FILE, 29, 31),
    source(I1, 'report-events-i1.abap.txt', 1, 2),
    source(I2, 'report-events-i2.abap.txt', 1, 1),
    source(I1, 'report-events-i1.abap.txt', 3, 3),
    source(REPORT, REPORT_FILE, 32, 32),
  ],
  complete: true,
};

const SAP_ERROR = {
  origin: 'refusal',
  message: 'the include is not there',
  adtType: 'ExceptionResourceNotFound',
} as const;

/** `START-OF-SELECTION` whose `…_I3` SAP refused: a `sap` gap. */
const START_WITH_GAP: ExpandedPart = {
  address: START,
  header: 'START-OF-SELECTION',
  segments: [
    source(REPORT, REPORT_FILE, 33, 35),
    {
      kind: 'gap',
      include: REPORT,
      line: 35,
      name: 'ZPROBE_EVT_ABBR_I3',
      reason: 'sap',
      error: SAP_ERROR,
    },
  ],
  complete: false,
};

/** The segments as the answer carries them. */
function segmentEntries(part: ExpandedPart) {
  return part.segments.map((segment) =>
    segment.kind === 'source'
      ? {
          kind: 'source',
          include: segment.include,
          first_line: segment.firstLine,
          last_line: segment.lastLine,
          text: segment.text,
          ...(segment.etag === undefined ? {} : { etag: segment.etag }),
        }
      : {
          kind: 'gap',
          include: segment.include,
          line: segment.line,
          name: segment.name,
          reason: segment.reason,
        },
  );
}

interface ReportAnalyzer {
  analyzer: CodeAnalyzer;
  /** The targets of each `expand` call. */
  expanded: (readonly Target[])[];
}

/** An analyzer answering `parts` for the call's targets, and `expand` as given. */
function reportAnalyzer(
  parts: readonly Located<LocatedPart>[],
  expand?: (
    targets: readonly Target[],
  ) => Promise<Located<readonly Located<ExpandedPart>[]>>,
): ReportAnalyzer {
  const expanded: (readonly Target[])[] = [];
  const analyzer: CodeAnalyzer = {
    outline: async () => {
      throw new Error('not called');
    },
    resolve: async () => {
      throw new Error('not called');
    },
    interfaces: async () => {
      throw new Error('not called');
    },
    part: async () => ({ kind: 'ok', value: parts }),
    ...(expand === undefined
      ? {}
      : {
          expand: async (_object: SourceObject, targets: readonly Target[]) => {
            expanded.push(targets);
            return expand(targets);
          },
        }),
  };
  return { analyzer, expanded };
}

/** The served tool called with `analyzer`: its text and its structured answer. */
async function callWith(
  analyzer: CodeAnalyzer,
  args: ToolArgs,
  tool = 'GetSourcePart',
) {
  const served = servedEntries('onprem').get(tool);
  assert.ok(served !== undefined, `${tool} is served`);
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  const answer = await served.call(
    { connection, codeAnalyzer: () => analyzer },
    { detail: 'full', ...args },
  );
  const structured =
    tool === 'GetSourcePart'
      ? await checkedAnswer(GetSourcePartSchema, answer)
      : undefined;
  const text = answer.content?.[0]?.text ?? 'null';
  assert.deepStrictEqual(connection.requests, []);
  return {
    isError: answer.isError,
    text,
    payload: JSON.parse(text),
    structured,
    answer,
  };
}

function structuredData(
  structured: z.output<typeof GetSourcePartSchema> | undefined,
) {
  assert.ok(structured !== undefined);
  const answer = structured.answer;
  // The typed record: the call reads at detail full.
  assert.ok(
    answer.kind === 'answer' && !('detail' in answer) && 'parts' in answer.data,
  );
  return answer.data;
}

describe('GetSourcePart: report event handlers', () => {
  it("a handler's part carries its header: the full event behind the abbreviated name", async () => {
    const { analyzer, expanded } = reportAnalyzer(
      [
        located(
          VALUE_REQUEST,
          17,
          18,
          'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
        ),
      ],
      async () => {
        throw new Error('not called');
      },
    );
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ address: { type: 'PROG/PE', name: 'AT ... VALUE ... P_A' } }],
    });
    assert.equal(answer.isError, false);
    const [part] = answer.payload.parts;
    assert.equal(part.kind, 'part');
    assert.equal(part.header, 'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A');
    assert.equal(part.text, lines(REPORT_FILE, 17, 18));
    const [structured] = structuredData(answer.structured).parts;
    assert.ok(structured?.kind === 'part');
    assert.equal(
      structured.header,
      'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
    );
    assert.deepStrictEqual(expanded, []);
  });

  it('a handler crossing INCLUDE: the expanded entry, its segments in reading order, complete', async () => {
    const { analyzer, expanded } = reportAnalyzer(
      [crossing(SELECTION, 31)],
      async () => ({
        kind: 'ok',
        value: [{ kind: 'ok', value: SELECTION_EXPANDED }],
      }),
    );
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-selection' }],
    });
    assert.equal(answer.isError, false);
    assert.deepStrictEqual(expanded, [[{ ref: 'r-selection' }]]);
    const segments = segmentEntries(SELECTION_EXPANDED);
    assert.deepStrictEqual(answer.payload.parts, [
      {
        kind: 'expanded',
        address: SELECTION,
        header: 'AT SELECTION-SCREEN',
        complete: true,
        segments,
      },
    ]);
    const data = structuredData(answer.structured);
    assert.deepStrictEqual(data.parts, [
      {
        kind: 'expanded',
        target_index: 0,
        address: SELECTION,
        header: 'AT SELECTION-SCREEN',
        complete: true,
        segments,
      },
    ]);
    assert.deepStrictEqual(data.errors, []);
  });

  for (const [name, args, withExpand] of [
    ['the inactive version', { version: 'inactive' }, true],
    ['a given start_line', { start_line: 1 }, true],
    ['a given end_line', { end_line: 2 }, true],
    ['an analyzer without expand', {}, false],
  ] as const) {
    it(`${name}: still crosses_include, expand not called`, async () => {
      const { analyzer, expanded } = reportAnalyzer(
        [crossing(SELECTION, 31)],
        withExpand
          ? async () => ({
              kind: 'ok',
              value: [{ kind: 'ok', value: SELECTION_EXPANDED }],
            })
          : undefined,
      );
      const answer = await callWith(analyzer, {
        ...REPORT_ARGS,
        ...args,
        targets: [{ ref: 'r-selection' }],
      });
      assert.equal(answer.isError, false);
      assert.equal(answer.payload.parts[0].kind, 'refusal');
      assert.equal(answer.payload.parts[0].code, 'crosses_include');
      const data = structuredData(answer.structured);
      assert.deepStrictEqual(data.parts, []);
      assert.equal(data.errors[0]?.code, 'crosses_include');
      assert.deepStrictEqual(expanded, []);
    });
  }

  it('three targets, the middle one crossing: their order and target_index kept, expand asked for the middle one alone', async () => {
    const { analyzer, expanded } = reportAnalyzer(
      [
        located(
          VALUE_REQUEST,
          17,
          18,
          'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
        ),
        crossing(SELECTION, 31),
        located(END, 36, 37, 'END-OF-SELECTION'),
      ],
      async () => ({
        kind: 'ok',
        value: [{ kind: 'ok', value: SELECTION_EXPANDED }],
      }),
    );
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-value' }, { ref: 'r-selection' }, { ref: 'r-end' }],
    });
    assert.deepStrictEqual(expanded, [[{ ref: 'r-selection' }]]);
    assert.deepStrictEqual(
      answer.payload.parts.map(
        (each: { kind: string; header: string }) =>
          `${each.kind} ${each.header}`,
      ),
      [
        'part AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
        'expanded AT SELECTION-SCREEN',
        'part END-OF-SELECTION',
      ],
    );
    assert.deepStrictEqual(
      structuredData(answer.structured).parts.map(
        (each) => `${each.target_index} ${each.kind}`,
      ),
      ['0 part', '1 expanded', '2 part'],
    );
  });

  it("expand refusing the target bad_nesting: that target's error entry", async () => {
    const { analyzer } = reportAnalyzer(
      [crossing(SELECTION, 31)],
      async () => ({
        kind: 'ok',
        value: [
          {
            kind: 'refusal',
            refusal: {
              code: 'bad_nesting',
              message: 'a block is badly nested',
              address: SELECTION,
              line: 2,
              statement: 'ENDFORM',
            },
          },
        ],
      }),
    );
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-selection' }],
    });
    assert.equal(answer.isError, false);
    assert.equal(answer.payload.parts[0].kind, 'refusal');
    assert.equal(answer.payload.parts[0].code, 'bad_nesting');
    const data = structuredData(answer.structured);
    assert.deepStrictEqual(data.parts, []);
    assert.equal(data.errors.length, 1);
    assert.equal(data.errors[0]?.code, 'bad_nesting');
    assert.equal(data.errors[0]?.target_index, 0);
  });

  it("a sap gap: complete false, SAP's answer as the gap's error in both forms", async () => {
    const { analyzer } = reportAnalyzer([crossing(START, 35)], async () => ({
      kind: 'ok',
      value: [{ kind: 'ok', value: START_WITH_GAP }],
    }));
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-start' }],
    });
    const [part] = answer.payload.parts;
    assert.equal(part.kind, 'expanded');
    assert.equal(part.complete, false);
    const gap = part.segments[1];
    assert.equal(gap.kind, 'gap');
    assert.deepStrictEqual(
      [gap.include, gap.line, gap.name, gap.reason],
      [REPORT, 35, 'ZPROBE_EVT_ABBR_I3', 'sap'],
    );
    // One rendering of a SAP failure in the text answer: a failed target's.
    assert.deepStrictEqual(
      gap.error,
      failedEntry({ kind: 'sap', error: SAP_ERROR }),
    );
    assert.equal(gap.error.kind, 'sap');
    assert.equal(gap.error.message, SAP_ERROR.message);
    const [structured] = structuredData(answer.structured).parts;
    assert.ok(structured?.kind === 'expanded');
    assert.equal(structured.complete, false);
    const structuredGap = structured.segments[1];
    assert.ok(structuredGap?.kind === 'gap' && structuredGap.reason === 'sap');
    assert.equal(structuredGap.error.code, SAP_ERROR.adtType);
    assert.equal(structuredGap.error.message, SAP_ERROR.message);
    assert.equal(structuredGap.error.target_index, 0);
  });

  it("expand refusing the whole call: each crossing target's error, the other target's part kept", async () => {
    const { analyzer, expanded } = reportAnalyzer(
      [
        located(
          VALUE_REQUEST,
          17,
          18,
          'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
        ),
        crossing(SELECTION, 31),
      ],
      async () => ({
        kind: 'refusal',
        refusal: {
          code: 'include_unknown',
          message: 'the include is not one of the object',
          include: I1,
        },
      }),
    );
    const answer = await callWith(analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-value' }, { ref: 'r-selection' }],
    });
    assert.equal(answer.isError, false);
    assert.deepStrictEqual(expanded, [[{ ref: 'r-selection' }]]);
    const [part, refused] = answer.payload.parts;
    assert.equal(part.kind, 'part');
    assert.equal(part.header, 'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A');
    assert.equal(refused.kind, 'refusal');
    assert.equal(refused.code, 'include_unknown');
    assert.equal(refused.include, I1);
    const data = structuredData(answer.structured);
    assert.deepStrictEqual(
      data.parts.map((each) => `${each.target_index} ${each.kind}`),
      ['0 part'],
    );
    assert.equal(data.errors.length, 1);
    assert.equal(data.errors[0]?.code, 'include_unknown');
    assert.equal(data.errors[0]?.target_index, 1);
  });

  it('expand throwing: answered as a thrown part', async () => {
    const thrown = new Error('the analyzer broke');
    const expanding = reportAnalyzer([crossing(SELECTION, 31)], async () => {
      throw thrown;
    });
    const parting: CodeAnalyzer = {
      ...expanding.analyzer,
      part: async () => {
        throw thrown;
      },
    };
    const byExpand = await callWith(expanding.analyzer, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-selection' }],
    });
    const byPart = await callWith(parting, {
      ...REPORT_ARGS,
      targets: [{ ref: 'r-selection' }],
    });
    assert.equal(byExpand.isError, true);
    assert.deepStrictEqual(byExpand.answer, byPart.answer);
  });

  it('compact HandlerRead with targets: the same expanded entry', async () => {
    const expanding = () =>
      reportAnalyzer([crossing(SELECTION, 31)], async () => ({
        kind: 'ok',
        value: [{ kind: 'ok', value: SELECTION_EXPANDED }],
      })).analyzer;
    const targets = [{ ref: 'r-selection' }];
    const full = await callWith(expanding(), { ...REPORT_ARGS, targets });
    const compact = await callWith(
      expanding(),
      {
        object_type: 'PROGRAM',
        object_name: 'zprobe_evt_abbr',
        part: 'elements',
        targets,
      },
      'HandlerRead',
    );
    assert.equal(compact.isError, false);
    assert.equal(compact.payload.parts[0].kind, 'expanded');
    assert.equal(compact.text, full.text);
  });
});
