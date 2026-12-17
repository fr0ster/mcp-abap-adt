/**
 * Compact `HandlerGetPartial` `read` and `list` (granular reads, Task 2):
 * each value answers exactly what its core tool answers for the same unit
 * — the same text and the same requests — the server building the address;
 * an unknown value and a combination the route does not take are refused
 * by the schema before any request.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { compactPartialOutputSchema } from '../../../lib/structuredAnswers';
import { servedEntries } from '../../helpers/servedEntries';
import { world } from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from '../structuredAnswers/checkAnswer';

async function run(tool: string, args: ToolArgs) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const connection = world();
  const answer = await entry.call({ connection }, args);
  return {
    answer,
    isError: answer.isError === true,
    text: answer.content?.map((part) => part.text).join('\n') ?? '',
    trace: connection.lines(),
  };
}

const CLASS = { object_type: 'CLASS', object_name: 'zmcp_d1_276d_cl' };
const PROGRAM = { object_type: 'PROGRAM', object_name: 'zprog' };

/** Each compact call beside the core call it must equal. */
const CASES: readonly [string, ToolArgs, string, ToolArgs][] = [
  [
    'read CLASS_DEFINITION',
    { ...CLASS, read: 'CLASS_DEFINITION' },
    'GetClassDefinition',
    { class_name: 'zmcp_d1_276d_cl' },
  ],
  [
    'read METHOD_DEFINITION',
    { ...CLASS, read: 'METHOD_DEFINITION', name: 'PUB' },
    'GetMethodSignature',
    { class_name: 'zmcp_d1_276d_cl', method_name: 'PUB' },
  ],
  [
    'read METHOD_BODY with a range',
    { ...CLASS, read: 'METHOD_BODY', name: 'PUB', start_line: 11 },
    'GetMethodBody',
    { class_name: 'zmcp_d1_276d_cl', method_name: 'PUB', start_line: 11 },
  ],
  [
    'read METHOD_BODY of a local class',
    { ...CLASS, read: 'METHOD_BODY', name: 'HELP', local_class: 'LCL_HELPER' },
    'GetMethodBody',
    {
      class_name: 'zmcp_d1_276d_cl',
      method_name: 'HELP',
      local_class: 'LCL_HELPER',
    },
  ],
  [
    'read MAIN_PROGRAM',
    { ...PROGRAM, read: 'MAIN_PROGRAM', end_line: 3 },
    'GetProgramMain',
    { program_name: 'zprog', end_line: 3 },
  ],
  [
    'read EVENT_BODY by occurrence',
    { ...PROGRAM, read: 'EVENT_BODY', name: 'END-OF-SELECTION', occurrence: 2 },
    'GetEventBody',
    { program_name: 'zprog', event_name: 'END-OF-SELECTION', occurrence: 2 },
  ],
  [
    'read EVENT_BODY in a named include',
    {
      ...PROGRAM,
      read: 'EVENT_BODY',
      name: 'GET PERNR',
      include: '/sap/bc/adt/programs/includes/zprog_i01/source/main',
    },
    'GetEventBody',
    {
      program_name: 'zprog',
      event_name: 'GET PERNR',
      include: '/sap/bc/adt/programs/includes/zprog_i01/source/main',
    },
  ],
  [
    'read FORM_BODY',
    { ...PROGRAM, read: 'FORM_BODY', name: 'INC_FORM' },
    'GetFormBody',
    { program_name: 'zprog', form_name: 'INC_FORM' },
  ],
  [
    'read FUNCTION_MODULE_SIGNATURE of a module',
    {
      object_type: 'FUNCTION_MODULE',
      object_name: 'z_fg_run',
      function_group_name: 'zfg',
      read: 'FUNCTION_MODULE_SIGNATURE',
    },
    'GetFunctionModuleSignature',
    { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
  ],
  [
    'read FUNCTION_MODULE_BODY of a module, its own name given again as name',
    {
      object_type: 'FUNCTION_MODULE',
      object_name: 'z_fg_run',
      function_group_name: 'zfg',
      read: 'FUNCTION_MODULE_BODY',
      name: 'Z_FG_RUN',
    },
    'GetFunctionModuleBody',
    { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
  ],
  [
    'read FUNCTION_MODULE_BODY of a group, the module by name',
    {
      object_type: 'FUNCTION_GROUP',
      object_name: 'zfg',
      read: 'FUNCTION_MODULE_BODY',
      name: 'z_fg_run',
    },
    'GetFunctionModuleBody',
    { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
  ],
  [
    'read FORM_BODY of an unknown form',
    { ...PROGRAM, read: 'FORM_BODY', name: 'NONE' },
    'GetFormBody',
    { program_name: 'zprog', form_name: 'NONE' },
  ],
  [
    'list METHODS',
    { ...CLASS, list: 'METHODS' },
    'ListClassMethods',
    {
      class_name: 'zmcp_d1_276d_cl',
    },
  ],
  [
    'list EVENTS',
    { ...PROGRAM, list: 'EVENTS' },
    'ListProgramEvents',
    {
      program_name: 'zprog',
    },
  ],
  [
    'list FORMS',
    { ...PROGRAM, list: 'FORMS' },
    'ListProgramForms',
    {
      program_name: 'zprog',
    },
  ],
];

describe('compact HandlerGetPartial read and list: the core tools answer', () => {
  for (const [name, compact, tool, core] of CASES) {
    it(`${name} answers as ${tool}, the same requests`, async () => {
      const full = await run(tool, core);
      const partial = await run('HandlerGetPartial', compact);
      assert.equal(partial.isError, full.isError, partial.text);
      assert.equal(partial.text, full.text);
      assert.deepEqual(partial.trace, full.trace);
      const schema = compactPartialOutputSchema(['CLAS/OC']);
      assert.ok(schema !== undefined);
      await checkedAnswer(schema, partial.answer);
      const structured = partial.answer.structuredContent?.answer;
      assert.ok(
        typeof structured === 'object' &&
          structured !== null &&
          !Array.isArray(structured),
      );
      assert.equal(structured.operation, 'read' in compact ? 'read' : 'list');
    });
  }
});

describe('compact HandlerGetPartial read and list: refused by the schema, nothing sent', () => {
  for (const [name, args] of [
    ['an unknown read', { ...CLASS, read: 'METHOD_SOURCE', name: 'PUB' }],
    ['an unknown list', { ...PROGRAM, list: 'MODULES' }],
    ['a read of another type', { ...PROGRAM, read: 'METHOD_BODY', name: 'X' }],
    ['a list of another type', { ...CLASS, list: 'FORMS' }],
    ['a method read without its name', { ...CLASS, read: 'METHOD_BODY' }],
    [
      'a class definition with a name',
      { ...CLASS, read: 'CLASS_DEFINITION', name: 'PUB' },
    ],
    [
      'read and list together',
      { ...CLASS, read: 'CLASS_DEFINITION', list: 'METHODS' },
    ],
    [
      'read beside targets',
      {
        ...CLASS,
        read: 'CLASS_DEFINITION',
        targets: [{ address: { type: 'CLAS/OM', name: 'PUB' } }],
      },
    ],
    ['list beside a view', { ...PROGRAM, list: 'EVENTS', view: 'kinds' }],
    [
      'an occurrence outside EVENT_BODY',
      { ...PROGRAM, read: 'FORM_BODY', name: 'CALC', occurrence: 1 },
    ],
    [
      'a range on a signature',
      { ...CLASS, read: 'METHOD_DEFINITION', name: 'PUB', start_line: 3 },
    ],
    ['a name without read', { ...PROGRAM, name: 'CALC' }],
    [
      'a module read naming another module',
      {
        object_type: 'FUNCTION_MODULE',
        object_name: 'z_fg_run',
        read: 'FUNCTION_MODULE_BODY',
        name: 'Z_OTHER',
      },
    ],
    [
      'a local_class outside a method read',
      { ...PROGRAM, read: 'FORM_BODY', name: 'CALC', local_class: 'X' },
    ],
    [
      'an include outside EVENT_BODY',
      { ...PROGRAM, read: 'FORM_BODY', name: 'CALC', include: 'X' },
    ],
  ] as const) {
    it(`${name}`, async () => {
      const entry = servedEntries('onprem').get('HandlerGetPartial');
      assert.ok(entry !== undefined);
      const connection = world();
      await assert.rejects(
        entry.call({ connection }, args),
        /Invalid arguments for tool HandlerGetPartial/,
      );
      assert.deepEqual(connection.lines(), []);
    });
  }
});

describe('compact HandlerGetPartial targets at terse, the default', () => {
  it('answers its terse text as its structured content, tagged targets', async () => {
    const { answer, text } = await run('HandlerGetPartial', {
      ...PROGRAM,
      targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
    });
    assert.ok(text.startsWith('# PROG/PU CALC '), text);
    assert.deepEqual(answer.structuredContent, {
      answer: {
        kind: 'answer',
        detail: 'terse',
        data: { text },
        operation: 'targets',
      },
    });
  });
});
