/**
 * The granular reads (spec 2026-12-17, Task 1): the served entries, their
 * schemas parsed and their answers checked against their output schemas,
 * over the recorded worlds with the shipped analyzer — a class, a program
 * with events and forms in its main source and in an include, a function
 * module. Each unit read answers one unit; an unknown name is `not_found`
 * (the call's error answer); a range is read in the include's numbering,
 * one outside the unit is `range_outside`; a method's side is the tool's. A
 * list answers names and lines only — no ref, no address, no interface
 * text — in a few hundred bytes.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type * as z from 'zod';
import type { HandlerEntry, ToolArgs } from '../../../lib/handlers/interfaces';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type { CodeAnalyzer } from '../../../lib/sourceParts/types';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedDefinition } from '../../../lib/variantToolSet';
import { corpusBody } from '../../helpers/adtCorpus';
import { servedEntries } from '../../helpers/servedEntries';
import {
  CLASS_DEFINITIONS,
  CLASS_IMPLEMENTATIONS,
  CLASS_MAIN,
  fixture,
  INCLUDE,
  MODULE,
  PartsConnection,
  PROGRAM,
  world,
} from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from '../structuredAnswers/checkAnswer';

function entry(tool: string): HandlerEntry {
  const found = servedEntries('onprem').get(tool);
  assert.ok(found !== undefined, `${tool} is served`);
  return found;
}

async function call(
  tool: string,
  args: ToolArgs,
  connection: PartsConnection = world(),
) {
  const served = entry(tool);
  // A unit read's JSON answer (detail full); a list takes no detail.
  const answer = await served.call(
    { connection },
    tool.startsWith('List') ? args : { detail: 'full', ...args },
  );
  const schema: z.ZodObject | undefined = servedDefinition(
    served.toolDefinition,
    'onprem',
  )?.outputSchema;
  assert.ok(schema !== undefined, `${tool} publishes an output schema`);
  await checkedAnswer(schema, answer);
  const text = answer.content?.[0]?.text ?? 'null';
  return {
    isError: answer.isError === true,
    text,
    payload: text.startsWith('{') ? JSON.parse(text) : { message: text },
    requests: connection.lines(),
  };
}

/** The lines `first`..`last` of a fixture, LF-joined. */
function lines(name: string, first: number, last: number): string {
  return fixture(name)
    .split('\n')
    .slice(first - 1, last)
    .join('\n');
}

/** The one part a unit read answered. */
function onePart(payload: { parts?: Record<string, unknown>[] }) {
  assert.equal(payload.parts?.length, 1, JSON.stringify(payload));
  const [part] = payload.parts ?? [];
  assert.ok(part !== undefined);
  return part;
}

const CLASS = { class_name: 'zmcp_d1_276d_cl' };
const PROG = { program_name: 'zprog' };
const FM = { function_module_name: 'z_fg_run', function_group_name: 'zfg' };

describe('granular reads: a class', () => {
  it('ListClassMethods: by class — the class itself, then each local class with its includes — each method once with its spans', async () => {
    const answer = await call('ListClassMethods', CLASS);
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.payload, {
      object_type: 'CLAS/OC',
      object_name: 'ZMCP_D1_276D_CL',
      version: 'active',
      classes: [
        {
          class: 'ZMCP_D1_276D_CL',
          include: CLASS_MAIN,
          methods: [
            { name: 'PUB', definition: [3, 3], implementation: [10, 13] },
            { name: 'PRIV', definition: [6, 6], implementation: [14, 15] },
          ],
        },
        {
          class: 'LCL_HELPER',
          include: CLASS_DEFINITIONS,
          implementation_include: CLASS_IMPLEMENTATIONS,
          methods: [
            { name: 'HELP', definition: [5, 5], implementation: [3, 5] },
          ],
        },
      ],
    });
    assert.ok(answer.text.length < 600, `${answer.text.length} bytes`);
    // The outline alone: no source read.
    assert.equal(answer.requests.length, 1, answer.requests.join('\n'));
  });

  it('a local class method by local_class: its implementation and its declaration, each in its include', async () => {
    const body = await call('GetMethodBody', {
      ...CLASS,
      method_name: 'help',
      local_class: 'lcl_helper',
    });
    assert.equal(body.isError, false, body.text);
    const part = onePart(body.payload);
    assert.equal(part.include, CLASS_IMPLEMENTATIONS);
    assert.equal(part.text, lines('zcl_implementations.abap.txt', 3, 5));
    const signature = await call('GetMethodSignature', {
      ...CLASS,
      method_name: 'HELP',
      local_class: 'LCL_HELPER',
    });
    const declared = onePart(signature.payload);
    assert.equal(declared.include, CLASS_DEFINITIONS);
    assert.equal(declared.text, lines('zcl_definitions.abap.txt', 5, 5));
    // Without local_class, the class's own methods alone.
    const own = await call('GetMethodBody', { ...CLASS, method_name: 'HELP' });
    assert.equal(own.isError, true);
    assert.equal(own.payload.code, 'not_found');
  });

  it("an interface method's signature is read from the interface that declares it", async () => {
    const asked: { object: unknown; targets: unknown }[] = [];
    const analyzer: CodeAnalyzer = {
      outline: async () => ({ kind: 'sap', error: refusedRead() }),
      resolve: async () => ({ kind: 'sap', error: refusedRead() }),
      interfaces: async () => ({ kind: 'sap', error: refusedRead() }),
      part: async (object, targets) => {
        asked.push({ object, targets });
        return {
          kind: 'ok',
          value: [
            {
              kind: 'refusal',
              refusal: {
                code: 'not_found',
                message: 'no such method',
                target: targets[0] ?? { ref: '' },
              },
            },
          ],
        };
      },
    };
    const served = entry('GetMethodSignature');
    const connection = world();
    await served.call(
      { connection, codeAnalyzer: () => analyzer },
      { ...CLASS, method_name: 'zif_demo~run' },
    );
    assert.deepEqual(asked, [
      {
        object: { type: 'INTF/OI', name: 'ZIF_DEMO' },
        targets: [
          { address: { type: 'INTF/IO', name: 'RUN', side: 'definition' } },
        ],
      },
    ]);
  });

  it('GetClassDefinition: CLASS … DEFINITION to ENDCLASS', async () => {
    const answer = await call('GetClassDefinition', CLASS);
    assert.equal(answer.isError, false, answer.text);
    const part = onePart(answer.payload);
    assert.equal(part.text, lines('zcl_main.abap.txt', 1, 7));
    assert.deepEqual([part.first_line, part.last_line], [1, 7]);
    assert.equal(
      part.source_hash,
      sourceHash(fixture('zcl_main.abap.txt')),
      'the hash of the include, for a partial update',
    );
  });

  it('GetMethodSignature: the declaration, on the definition side whatever is asked', async () => {
    const answer = await call('GetMethodSignature', {
      ...CLASS,
      method_name: 'pub',
    });
    assert.equal(answer.isError, false, answer.text);
    const part = onePart(answer.payload);
    assert.equal(part.text, lines('zcl_main.abap.txt', 3, 3));
    assert.deepEqual(part.address, {
      include: CLASS_MAIN,
      type: 'CLAS/OM',
      name: 'PUB',
      scope: ['ZMCP_D1_276D_CL'],
      side: 'definition',
    });
  });

  it('GetMethodBody: METHOD … ENDMETHOD, and a range of it counted from METHOD, as a dump counts it', async () => {
    const whole = await call('GetMethodBody', { ...CLASS, method_name: 'PUB' });
    assert.equal(whole.isError, false, whole.text);
    const part = onePart(whole.payload);
    assert.equal(part.text, lines('zcl_main.abap.txt', 10, 13));
    assert.equal((part.address as { side?: string }).side, 'implementation');
    const ranged = await call('GetMethodBody', {
      ...CLASS,
      method_name: 'PUB',
      start_line: 2,
      end_line: 3,
    });
    const cut = onePart(ranged.payload);
    assert.equal(cut.text, lines('zcl_main.abap.txt', 11, 12));
    assert.deepEqual([cut.first_line, cut.last_line], [11, 12]);
    assert.equal(cut.line_count, 4);
    assert.deepEqual([cut.start_line, cut.end_line], [2, 3]);
  });

  it('GetMethodBody at terse: the head says both numberings, the lines carry the include’s', async () => {
    const answer = await call('GetMethodBody', {
      ...CLASS,
      method_name: 'PUB',
      start_line: 2,
      end_line: 3,
      detail: 'terse',
    });
    const [head, first] = answer.text.split('\n');
    assert.ok(head?.includes(' 11-12 (lines 2-3 of its 4) source_hash '), head);
    assert.ok(first?.startsWith('11: '), first);
  });

  it('a range outside the method: range_outside naming its lines', async () => {
    const answer = await call('GetMethodBody', {
      ...CLASS,
      method_name: 'PUB',
      start_line: 2,
      end_line: 5,
    });
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.code, 'range_outside');
    assert.ok(
      String(answer.payload.message).includes(
        'it has 4 lines, counted from its first, line 10 of its include',
      ),
      String(answer.payload.message),
    );
  });

  for (const tool of ['GetMethodBody', 'GetMethodSignature']) {
    it(`${tool}: an unknown method is not_found, the call's error`, async () => {
      const answer = await call(tool, { ...CLASS, method_name: 'NONE' });
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.code, 'not_found');
    });
  }
});

describe('granular reads: a program with events and forms in an include', () => {
  it('ListProgramEvents: names by include, their lines, the repeated one with its occurrence', async () => {
    const answer = await call('ListProgramEvents', PROG);
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.payload.includes, [
      {
        include: PROGRAM,
        events: [
          { name: 'START-OF-SELECTION', first_line: 19, last_line: 20 },
          {
            name: 'END-OF-SELECTION',
            occurrence: 1,
            first_line: 21,
            last_line: 22,
          },
          {
            name: 'END-OF-SELECTION',
            occurrence: 2,
            first_line: 28,
            last_line: 29,
          },
          {
            name: 'AT ... VALUE ... P_A',
            first_line: 30,
            last_line: 31,
            header: 'AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A',
          },
        ],
      },
      {
        include: INCLUDE,
        events: [{ name: 'GET PERNR', first_line: 3, last_line: 4 }],
      },
    ]);
    assert.equal(answer.text.includes('"ref"'), false);
    assert.equal(answer.text.includes('"address"'), false);
    assert.ok(answer.text.length < 700, `${answer.text.length} bytes`);
  });

  it('ListProgramForms: names by include and their lines, no interface text', async () => {
    const answer = await call('ListProgramForms', PROG);
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.payload.includes, [
      {
        include: PROGRAM,
        forms: [{ name: 'CALC', first_line: 23, last_line: 27 }],
      },
      {
        include: INCLUDE,
        forms: [{ name: 'INC_FORM', first_line: 1, last_line: 2 }],
      },
    ]);
    assert.equal(answer.text.includes('USING'), false, 'no interface text');
    assert.ok(answer.text.length < 400, `${answer.text.length} bytes`);
  });

  it('GetEventBody: the second END-OF-SELECTION by occurrence; one in an include by name', async () => {
    const second = await call('GetEventBody', {
      ...PROG,
      event_name: 'END-OF-SELECTION',
      occurrence: 2,
    });
    assert.equal(second.isError, false, second.text);
    assert.equal(onePart(second.payload).text, lines('zprog.abap.txt', 28, 29));
    const included = await call('GetEventBody', {
      ...PROG,
      event_name: 'GET PERNR',
    });
    const part = onePart(included.payload);
    assert.equal(part.include, INCLUDE);
    assert.equal(part.text, lines('zprog_i01.abap.txt', 3, 4));
  });

  it('GetEventBody: a repeated name without its occurrence is ambiguous; an unknown one not_found', async () => {
    const repeated = await call('GetEventBody', {
      ...PROG,
      event_name: 'END-OF-SELECTION',
    });
    assert.equal(repeated.isError, true);
    assert.equal(repeated.payload.code, 'ambiguous');
    const unknown = await call('GetEventBody', {
      ...PROG,
      event_name: 'TOP-OF-PAGE',
    });
    assert.equal(unknown.isError, true);
    assert.equal(unknown.payload.code, 'not_found');
  });

  it('GetEventBody: a range from the list lines', async () => {
    const answer = await call('GetEventBody', {
      ...PROG,
      event_name: 'END-OF-SELECTION',
      occurrence: 1,
      start_line: 22,
      end_line: 22,
    });
    const part = onePart(answer.payload);
    assert.equal(part.text, "  WRITE 'one'.");
    assert.deepEqual([part.first_line, part.last_line], [22, 22]);
  });

  it('GetFormBody: a form in the main source, one in an include, a range, an unknown one', async () => {
    const calc = await call('GetFormBody', { ...PROG, form_name: 'calc' });
    assert.equal(onePart(calc.payload).text, lines('zprog.abap.txt', 23, 27));
    const included = await call('GetFormBody', {
      ...PROG,
      form_name: 'INC_FORM',
    });
    assert.equal(
      onePart(included.payload).text,
      lines('zprog_i01.abap.txt', 1, 2),
    );
    const ranged = await call('GetFormBody', {
      ...PROG,
      form_name: 'CALC',
      start_line: 24,
      end_line: 25,
    });
    assert.equal(onePart(ranged.payload).text, lines('zprog.abap.txt', 24, 25));
    const unknown = await call('GetFormBody', { ...PROG, form_name: 'NONE' });
    assert.equal(unknown.isError, true);
    assert.equal(unknown.payload.code, 'not_found');
  });

  it('GetProgramMain: the main source as SAP holds it, its includes not expanded; a range of it', async () => {
    const whole = await call('GetProgramMain', PROG);
    assert.equal(whole.isError, false, whole.text);
    const source = fixture('zprog.abap.txt');
    assert.equal(whole.payload.include, PROGRAM);
    assert.equal(whole.payload.source_hash, sourceHash(source));
    assert.equal(whole.payload.first_line, 1);
    assert.equal(whole.payload.text.startsWith('REPORT zprog.'), true);
    assert.equal(whole.payload.text.includes('FORM inc_form.'), false);
    assert.deepEqual(whole.requests, [
      'GET /sap/bc/adt/programs/programs/zprog/source/main?version=active',
    ]);
    const ranged = await call('GetProgramMain', {
      ...PROG,
      start_line: 2,
      end_line: 4,
    });
    assert.equal(ranged.payload.text, lines('zprog.abap.txt', 2, 4));
    assert.deepEqual(
      [ranged.payload.first_line, ranged.payload.last_line],
      [2, 4],
    );
  });
});

describe('granular reads: a function module', () => {
  it('GetFunctionModuleSignature: the FUNCTION statement and its interface comment', async () => {
    const answer = await call('GetFunctionModuleSignature', FM);
    assert.equal(answer.isError, false, answer.text);
    const part = onePart(answer.payload);
    assert.equal(part.include, MODULE);
    assert.equal(part.text, lines('z_fg_run.abap.txt', 1, 3));
    assert.deepEqual([part.first_line, part.last_line], [1, 3]);
  });

  it('GetFunctionModuleSignature: as SAP serves it, the parameters inside the FUNCTION statement, to its period', async () => {
    // The recorded wire answer of a function module's source read.
    const recorded = corpusBody(
      'read-function-module-source-text--01-read-source',
    );
    const answer = await call(
      'GetFunctionModuleSignature',
      FM,
      world({ texts: { [MODULE]: recorded } }),
    );
    assert.equal(answer.isError, false, answer.text);
    const part = onePart(answer.payload);
    // SAP's CRLF line ends; a part answers LF.
    const statement = recorded
      .split('\r\n')
      .join('\n')
      .split('\n')
      .slice(0, 5)
      .join('\n');
    assert.ok(statement.endsWith('TYPE string.'), statement);
    assert.equal(part.text, statement);
    assert.deepEqual([part.first_line, part.last_line], [1, 5]);
  });

  it('GetFunctionModuleSignature: a period in a string or a comment ends nothing', async () => {
    const source = [
      'FUNCTION z_fg_run',
      '  IMPORTING',
      "    VALUE(iv) TYPE c DEFAULT '.' \" the input.",
      '* a comment line. with a period',
      '    VALUE(iw) TYPE i.',
      '  WRITE iv.',
      'ENDFUNCTION.',
    ].join('\n');
    const answer = await call(
      'GetFunctionModuleSignature',
      FM,
      world({ texts: { [MODULE]: source } }),
    );
    const part = onePart(answer.payload);
    assert.deepEqual([part.first_line, part.last_line], [1, 5]);
  });

  it('GetFunctionModuleBody: FUNCTION to ENDFUNCTION, and a range', async () => {
    const whole = await call('GetFunctionModuleBody', FM);
    assert.equal(onePart(whole.payload).text, lines('z_fg_run.abap.txt', 1, 4));
    const ranged = await call('GetFunctionModuleBody', {
      ...FM,
      start_line: 4,
      end_line: 4,
    });
    assert.equal(onePart(ranged.payload).text, 'ENDFUNCTION.');
  });

  it("an unknown function module: SAP's not-found, the call's error", async () => {
    const absent = new PartsConnection(() => ({
      status: 404,
      data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">not found</message></exc:exception>',
    }));
    declareSystemKind(absent, 'onprem');
    const answer = await call(
      'GetFunctionModuleBody',
      { ...FM, function_module_name: 'Z_FG_NONE' },
      absent,
    );
    assert.equal(answer.isError, true);
  });
});

describe('granular reads: detail terse, the default', () => {
  /** A call at the default detail: its text and structured content. */
  async function terse(tool: string, args: ToolArgs) {
    const served = entry(tool);
    const answer = await served.call({ connection: world() }, args);
    const text = answer.content?.[0]?.text ?? '';
    return { answer, text };
  }

  /** The lines `first`..`last` of a fixture, each after its number. */
  const numbered = (name: string, first: number, last: number): string =>
    lines(name, first, last)
      .split('\n')
      .map((line, at) => `${first + at}: ${line}`)
      .join('\n');

  it('a method body: its head line — unit, include, lines, source_hash — then its numbered lines; nothing else', async () => {
    const { answer, text } = await terse('GetMethodBody', {
      ...CLASS,
      method_name: 'PUB',
    });
    assert.equal(answer.isError, false, text);
    const hash = sourceHash(fixture('zcl_main.abap.txt'));
    assert.equal(
      text,
      `# CLAS/OM PUB ${CLASS_MAIN} 10-13 source_hash ${hash}\n${numbered('zcl_main.abap.txt', 10, 13)}`,
    );
    assert.deepEqual(answer.structuredContent, {
      answer: { kind: 'answer', detail: 'terse', data: { text } },
    });
    // The overhead beside the source, against the JSON answer (detail full).
    const full = await call('GetMethodBody', { ...CLASS, method_name: 'PUB' });
    const source = lines('zcl_main.abap.txt', 10, 13);
    const terseOverhead = Buffer.byteLength(text) - Buffer.byteLength(source);
    const fullOverhead =
      Buffer.byteLength(full.text) - Buffer.byteLength(source);
    assert.ok(terseOverhead <= 180, `terse overhead ${terseOverhead} B`);
    assert.ok(
      terseOverhead * 3 <= fullOverhead,
      `terse ${terseOverhead} B, full ${fullOverhead} B`,
    );
  });

  it('a range: its lines of the unit, so the next range can be asked', async () => {
    const { text } = await terse('GetFormBody', {
      ...PROG,
      form_name: 'CALC',
      start_line: 24,
      end_line: 25,
    });
    const [head, ...shown] = text.split('\n');
    assert.ok(head?.includes(`${PROGRAM} 24-25 of 5 source_hash `), head);
    // Numbered as the include counts, not from the range or the unit.
    assert.equal(shown.length, 2, text);
    assert.ok(shown[0]?.startsWith('24: '), text);
    assert.ok(shown[1]?.startsWith('25: '), text);
  });

  it('an event by occurrence names it; the main program its include', async () => {
    const event = await terse('GetEventBody', {
      ...PROG,
      event_name: 'END-OF-SELECTION',
      occurrence: 2,
    });
    assert.ok(
      event.text.startsWith(
        `# PROG/PE END-OF-SELECTION occurrence 2 ${PROGRAM} 28-29 source_hash `,
      ),
      event.text,
    );
    const main = await terse('GetProgramMain', { ...PROG, end_line: 2 });
    assert.ok(
      main.text.startsWith(`# PROG/P ZPROG ${PROGRAM} 1-2 of `),
      main.text,
    );
    assert.ok(main.text.split('\n')[2]?.startsWith('2: '), main.text);
    // The whole main source is bare: it may be written back as it is.
    const whole = await terse('GetProgramMain', PROG);
    const full = await call('GetProgramMain', PROG);
    const { text: source } = JSON.parse(full.text);
    assert.equal(whole.text.slice(whole.text.indexOf('\n') + 1), source);
  });

  it("GetSourcePart: a part per head line, a target's refusal on its own line", async () => {
    const { answer, text } = await terse('GetSourcePart', {
      object_type: 'PROG/P',
      object_name: 'zprog',
      targets: [
        { address: { type: 'PROG/PU', name: 'CALC' } },
        { address: { type: 'PROG/PU', name: 'NOWHERE' } },
      ],
    });
    assert.equal(answer.isError, false);
    const heads = text.split('\n').filter((line) => line.startsWith('# '));
    assert.equal(heads.length, 2, text);
    assert.ok(heads[0]?.startsWith('# PROG/PU CALC '), text);
    assert.ok(heads[1]?.startsWith('# target 1 refused not_found:'), text);
  });
});

/** A refused read, as a member answers it: never reached by the interface case. */
function refusedRead() {
  return { message: 'not read here', origin: 'connection' as const };
}

describe('granular reads: a redirected read names its object', () => {
  it("an interface method's declaration at terse: the head names INTF/OI and the interface", async () => {
    const include = '/sap/bc/adt/oo/interfaces/zif_demo/source/main';
    const text = 'INTERFACE zif_demo PUBLIC.\n  METHODS run.\nENDINTERFACE.';
    const analyzer: CodeAnalyzer = {
      outline: async () => ({ kind: 'sap', error: refusedRead() }),
      resolve: async () => ({ kind: 'sap', error: refusedRead() }),
      interfaces: async () => ({ kind: 'sap', error: refusedRead() }),
      part: async () => ({
        kind: 'ok',
        value: [
          {
            kind: 'ok',
            value: {
              address: {
                include,
                type: 'INTF/IO',
                name: 'RUN',
                scope: ['ZIF_DEMO'],
                side: 'definition',
              },
              include,
              text,
              firstLine: 2,
              lastLine: 2,
              shares: 'none',
            },
          },
        ],
      }),
    };
    const answer = await entry('GetMethodSignature').call(
      { connection: world(), codeAnalyzer: () => analyzer },
      { ...CLASS, method_name: 'ZIF_DEMO~RUN' },
    );
    const [head] = (answer.content?.[0]?.text ?? '').split('\n');
    assert.ok(
      head?.startsWith(`# INTF/IO RUN in INTF/OI ZIF_DEMO ${include} 2-2 `),
      head,
    );
  });
});
