/**
 * Compact `HandlerRead` `read` and `list` (granular reads, Task 2):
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

const CLASS = {
  object_type: 'CLASS',
  object_name: 'zmcp_d1_276d_cl',
  part: 'elements',
};
const PROGRAM = {
  object_type: 'PROGRAM',
  object_name: 'zprog',
  part: 'elements',
};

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
    { ...CLASS, read: 'METHOD_DEFINITION', unit_name: 'PUB' },
    'GetMethodSignature',
    { class_name: 'zmcp_d1_276d_cl', method_name: 'PUB' },
  ],
  [
    'read METHOD_BODY with a range',
    { ...CLASS, read: 'METHOD_BODY', unit_name: 'PUB', start_line: 11 },
    'GetMethodBody',
    { class_name: 'zmcp_d1_276d_cl', method_name: 'PUB', start_line: 11 },
  ],
  [
    'read METHOD_BODY of a local class',
    {
      ...CLASS,
      read: 'METHOD_BODY',
      unit_name: 'HELP',
      local_class: 'LCL_HELPER',
    },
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
    {
      ...PROGRAM,
      read: 'EVENT_BODY',
      unit_name: 'END-OF-SELECTION',
      occurrence: 2,
    },
    'GetEventBody',
    { program_name: 'zprog', event_name: 'END-OF-SELECTION', occurrence: 2 },
  ],
  [
    'read EVENT_BODY in a named include',
    {
      ...PROGRAM,
      read: 'EVENT_BODY',
      unit_name: 'GET PERNR',
      program_include: '/sap/bc/adt/programs/includes/zprog_i01/source/main',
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
    { ...PROGRAM, read: 'FORM_BODY', unit_name: 'INC_FORM' },
    'GetFormBody',
    { program_name: 'zprog', form_name: 'INC_FORM' },
  ],
  [
    'read FUNCTION_MODULE_SIGNATURE of a module',
    {
      object_type: 'FUNCTION_MODULE',
      object_name: 'z_fg_run',
      parent_name: 'zfg',
      part: 'elements',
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
      parent_name: 'zfg',
      part: 'elements',
      read: 'FUNCTION_MODULE_BODY',
      unit_name: 'Z_FG_RUN',
    },
    'GetFunctionModuleBody',
    { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
  ],
  [
    'read FUNCTION_MODULE_BODY of a group, the module by name',
    {
      object_type: 'FUNCTION_GROUP',
      object_name: 'zfg',
      part: 'elements',
      read: 'FUNCTION_MODULE_BODY',
      unit_name: 'z_fg_run',
    },
    'GetFunctionModuleBody',
    { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
  ],
  [
    'read FORM_BODY of an unknown form',
    { ...PROGRAM, read: 'FORM_BODY', unit_name: 'NONE' },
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

describe('compact HandlerRead read and list: the core tools answer', () => {
  for (const [name, compact, tool, core] of CASES) {
    it(`${name} answers as ${tool}, the same requests`, async () => {
      const full = await run(tool, core);
      const partial = await run('HandlerRead', compact);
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

/** A call refused by HandlerRead's schema before any request, in these words. */
async function refusedWith(args: ToolArgs, words: string) {
  const entry = servedEntries('onprem').get('HandlerRead');
  assert.ok(entry !== undefined);
  const connection = world();
  await assert.rejects(entry.call({ connection }, args), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.ok(
      error.message.startsWith(
        'Input validation error: Invalid arguments for tool HandlerRead: ',
      ),
      error.message,
    );
    // One issue ends with the words: a field-led issue (§12) carries no
    // ` at <path>` tail, so a tail after it fails here.
    assert.ok(
      error.message.split('\n').some((line) => line.endsWith(words)),
      error.message,
    );
    return true;
  });
  assert.deepEqual(connection.lines(), []);
}

const PROGRAM_TARGET = [{ address: { type: 'PROG/PU', name: 'CALC' } }];

/** `args` refused by HandlerRead's schema in exactly `words`, each issue once, nothing sent. */
async function refusedExactly(args: ToolArgs, words: string) {
  const entry = servedEntries('onprem').get('HandlerRead');
  assert.ok(entry !== undefined);
  const connection = world();
  await assert.rejects(entry.call({ connection }, args), {
    message: `Input validation error: Invalid arguments for tool HandlerRead: ${words}`,
  });
  assert.deepEqual(connection.lines(), []);
}

/**
 * A field given blank, or a view not given, that the call's own rule
 * refuses is refused in that rule's words, once: never reworded as a field
 * the type requires (§12.3).
 */
describe('compact HandlerRead: a rule on a blank or absent field keeps its words', () => {
  for (const [name, args, words] of [
    [
      'source_of with no view given',
      { ...CLASS, part: 'outline', source_of: ['CLAS/OM'] },
      'source_of applies to the parts view at outline_view',
    ],
    [
      'a blank unit_name to a read that takes none',
      { ...CLASS, read: 'CLASS_DEFINITION', unit_name: ' ' },
      'unit_name is not an argument of read CLASS_DEFINITION',
    ],
  ] as const) {
    it(name, async () => {
      await refusedExactly(args, words);
    });
  }
});

describe('compact HandlerRead read and list: refused by the schema, nothing sent', () => {
  for (const [name, args, words] of [
    [
      'an unknown read',
      { ...CLASS, read: 'METHOD_SOURCE', unit_name: 'PUB' },
      ' at read',
    ],
    ['an unknown list', { ...PROGRAM, list: 'MODULES' }, ' at list'],
    [
      'a read of another type',
      { ...PROGRAM, read: 'METHOD_BODY', unit_name: 'X' },
      'read METHOD_BODY is of a CLASS at object_type',
    ],
    [
      'a list of another type',
      { ...CLASS, list: 'FORMS' },
      'list FORMS is of a PROGRAM at object_type',
    ],
    [
      'a method read without its name',
      { ...CLASS, read: 'METHOD_BODY' },
      'unit_name is required for CLASS',
    ],
    [
      'a method read with a blank name',
      { ...CLASS, read: 'METHOD_BODY', unit_name: ' ' },
      'unit_name is required for CLASS',
    ],
    [
      'a class definition with a name',
      { ...CLASS, read: 'CLASS_DEFINITION', unit_name: 'PUB' },
      'unit_name is not an argument of read CLASS_DEFINITION',
    ],
    [
      'read and list together',
      { ...CLASS, read: 'CLASS_DEFINITION', list: 'METHODS' },
      'read and list cannot be used together',
    ],
    [
      'read beside targets',
      {
        ...CLASS,
        read: 'CLASS_DEFINITION',
        targets: [{ address: { type: 'CLAS/OM', name: 'PUB' } }],
      },
      'targets is not an argument of read CLASS_DEFINITION',
    ],
    [
      'list beside targets',
      { ...PROGRAM, list: 'EVENTS', targets: PROGRAM_TARGET },
      'targets is not an argument of list EVENTS',
    ],
    [
      'list beside a view',
      { ...PROGRAM, list: 'EVENTS', view: 'kinds' },
      'view is not an argument of HandlerRead: name the object by object_name.',
    ],
    [
      'list with a line range',
      { ...PROGRAM, list: 'EVENTS', start_line: 1 },
      'start_line is not an argument of list EVENTS',
    ],
    [
      'list with a unit name',
      { ...PROGRAM, list: 'EVENTS', unit_name: 'CALC' },
      'unit_name is not an argument of list EVENTS',
    ],
    [
      'an end line alone on a signature',
      { ...CLASS, read: 'METHOD_DEFINITION', unit_name: 'PUB', end_line: 3 },
      'end_line is not an argument of read METHOD_DEFINITION',
    ],
    [
      'an occurrence outside EVENT_BODY',
      { ...PROGRAM, read: 'FORM_BODY', unit_name: 'CALC', occurrence: 1 },
      'occurrence is not an argument of read FORM_BODY',
    ],
    [
      'a range on a signature',
      { ...CLASS, read: 'METHOD_DEFINITION', unit_name: 'PUB', start_line: 3 },
      'start_line is not an argument of read METHOD_DEFINITION',
    ],
    [
      'a name without read',
      { ...PROGRAM, unit_name: 'CALC' },
      'part elements needs targets, read or list; part outline browses the outline',
    ],
    [
      'a name beside targets, without read',
      { ...PROGRAM, targets: PROGRAM_TARGET, unit_name: 'CALC' },
      'unit_name, occurrence, program_include and local_class apply to read at unit_name',
    ],
    [
      'a module read naming another module',
      {
        object_type: 'FUNCTION_MODULE',
        object_name: 'z_fg_run',
        part: 'elements',
        read: 'FUNCTION_MODULE_BODY',
        unit_name: 'Z_OTHER',
      },
      'read FUNCTION_MODULE_BODY of a FUNCTION_MODULE reads object_name; unit_name, when given, must be the same module at unit_name',
    ],
    [
      'a module read with a blank group',
      {
        object_type: 'FUNCTION_MODULE',
        object_name: 'z_fg_run',
        part: 'elements',
        read: 'FUNCTION_MODULE_BODY',
        parent_name: '',
      },
      'parent_name is required for FUNCTION_MODULE',
    ],
    [
      'a local_class outside a method read',
      { ...CLASS, read: 'CLASS_DEFINITION', local_class: 'LCL' },
      'local_class is not an argument of read CLASS_DEFINITION',
    ],
    [
      'a local_class on a program',
      { ...PROGRAM, read: 'FORM_BODY', unit_name: 'CALC', local_class: 'X' },
      'local_class is not an argument of part elements of a PROGRAM',
    ],
    [
      'an include outside EVENT_BODY',
      {
        ...PROGRAM,
        read: 'FORM_BODY',
        unit_name: 'CALC',
        program_include: 'ZINC',
      },
      'program_include is not an argument of read FORM_BODY',
    ],
    [
      'a line range over two targets',
      {
        ...PROGRAM,
        targets: [
          ...PROGRAM_TARGET,
          { address: { type: 'PROG/PU', name: 'RUN' } },
        ],
        start_line: 2,
      },
      'a line range requires exactly one target at targets',
    ],
    [
      'a blank enhancement host, by its place',
      {
        part: 'enhancements',
        objects: [
          { object_type: 'CLASS', object_name: 'ZCL_A' },
          { object_type: 'PROGRAM', object_name: '  ' },
        ],
      },
      'objects[1].object_name is required for enhancements',
    ],
    [
      'elements of a blank name',
      { ...CLASS, object_name: '  ', read: 'CLASS_DEFINITION' },
      'object_name is required for CLASS',
    ],
  ] as const) {
    it(`${name}`, async () => {
      await refusedWith(args, words);
    });
  }
});

describe('compact HandlerRead list: a unit field is refused once, by the list', () => {
  for (const field of [
    'unit_name',
    'occurrence',
    'program_include',
    'local_class',
  ] as const) {
    it(field, async () => {
      const entry = servedEntries('onprem').get('HandlerRead');
      assert.ok(entry !== undefined);
      const connection = world();
      await assert.rejects(
        entry.call(
          { connection },
          {
            ...(field === 'local_class' ? CLASS : PROGRAM),
            list: field === 'local_class' ? 'METHODS' : 'EVENTS',
            [field]: field === 'occurrence' ? 1 : 'X',
          },
        ),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.equal(
            error.message,
            `Input validation error: Invalid arguments for tool HandlerRead: ${field} is not an argument of list ${field === 'local_class' ? 'METHODS' : 'EVENTS'}`,
          );
          return true;
        },
      );
      assert.deepEqual(connection.lines(), []);
    });
  }
});

describe('compact HandlerRead outline: its view rules, refused by the schema, nothing sent', () => {
  const OUTLINE = { ...CLASS, part: 'outline' };
  for (const [name, args, words] of [
    [
      'filters in the kinds view',
      { ...OUTLINE, outline_view: 'kinds', element_name: 'PUB' },
      'filters apply to the index or parts view at outline_view',
    ],
    [
      'source_of in the index view',
      { ...OUTLINE, outline_view: 'index', source_of: ['CLAS/OM'] },
      'source_of applies to the parts view at outline_view',
    ],
    [
      'a page in the parts view',
      { ...OUTLINE, outline_view: 'parts', limit: 5 },
      'pagination applies to the index view at outline_view',
    ],
    [
      'an offset without limit',
      { ...OUTLINE, outline_view: 'index', offset: 1 },
      'limit is required for CLASS',
    ],
    [
      'an outline naming no object',
      { object_type: 'CLASS', part: 'outline' },
      'object_name is required for CLASS',
    ],
    [
      'an outline at detail medium',
      { ...OUTLINE, detail: 'medium' },
      'part outline takes detail terse or full at detail',
    ],
    [
      'elements at detail raw',
      { ...CLASS, read: 'CLASS_DEFINITION', detail: 'raw' },
      'part elements takes detail terse or full at detail',
    ],
  ] as const) {
    it(`${name}`, async () => {
      await refusedWith(args, words);
    });
  }
});

describe('compact HandlerRead history parts: refused by the schema, nothing sent', () => {
  const LINK =
    '/sap/bc/adt/oo/classes/zcl/source/main/versions/1/00001/content';
  for (const [name, args, words] of [
    [
      'a version list naming no object',
      { object_type: 'CLASS', part: 'versions' },
      'object_name is required for versions',
    ],
    [
      'a version list of a blank name',
      { object_type: 'CLASS', object_name: '  ', part: 'versions' },
      'object_name is required for versions',
    ],
    [
      'a version source without its link',
      { object_type: 'CLASS', part: 'version_source' },
      'content_uri is required for version_source',
    ],
    [
      'a version source with a blank link',
      { object_type: 'CLASS', part: 'version_source', content_uri: '' },
      'content_uri is required for version_source',
    ],
    [
      'a version diff without its old link',
      { object_type: 'CLASS', part: 'version_diff', content_uri_to: LINK },
      'content_uri_from is required for version_diff',
    ],
    [
      'a version diff without its new link',
      { object_type: 'CLASS', part: 'version_diff', content_uri_from: LINK },
      'content_uri_to is required for version_diff',
    ],
    [
      'a version source at detail full',
      {
        object_type: 'CLASS',
        part: 'version_source',
        content_uri: LINK,
        detail: 'full',
      },
      'part version_source takes detail terse at detail',
    ],
    [
      'a version diff at detail medium',
      {
        object_type: 'CLASS',
        part: 'version_diff',
        content_uri_from: LINK,
        content_uri_to: LINK,
        detail: 'medium',
      },
      'part version_diff takes detail terse at detail',
    ],
    [
      "an include's version list naming a holder",
      {
        object_type: 'INCLUDE',
        object_name: 'ZINC',
        part: 'versions',
        parent_name: 'ZPROG',
      },
      'parent_name is not an argument of part versions of an INCLUDE, which is read by object_name alone: leave parent_name out; its main program is parent_name with part enhancements only',
    ],
    [
      "an include's source naming its main program",
      {
        object_type: 'INCLUDE',
        object_name: 'ZINC',
        parent_name: 'ZPROG',
      },
      'parent_name is not an argument of part source of an INCLUDE, which is read by object_name alone: leave parent_name out; its main program is parent_name with part enhancements only',
    ],
    [
      'a message class naming a message by its class',
      {
        object_type: 'MESSAGE_CLASS',
        object_name: '812',
        parent_name: 'FR',
      },
      'parent_name is not an argument of object_type MESSAGE_CLASS, which reads the whole class named by object_name: one message is object_type MESSAGE_CLASS_MESSAGE, object_name its number, parent_name its message class',
    ],
    [
      'a class naming a holder',
      {
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        parent_name: 'ZPROG',
      },
      'parent_name names the holder of a FUNCTION_MODULE (its function group), a MESSAGE_CLASS_MESSAGE (its message class), a PROGRAM_VARIANT (its program) and, with part enhancements, an INCLUDE (its main program)',
    ],
  ] as const) {
    it(`${name}`, async () => {
      await refusedWith(args, words);
    });
  }
});

describe('compact HandlerRead targets at terse, the default', () => {
  it('answers its terse text as its structured content, tagged targets', async () => {
    const { answer, text } = await run('HandlerRead', {
      ...PROGRAM,
      targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
      part: 'elements',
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
