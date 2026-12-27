/**
 * Compact parity (spec §5.7, §5.8): `HandlerRead`'s outline views and
 * targets (parts `outline` and `elements`), and its `size`, answer exactly what the full tools
 * answer on the same recording, and send the same requests — a view as
 * `GetObjectOutline` (the parts view's interfaces included), targets as
 * `GetSourcePart`, `size` as the type's source read with part "size". On a
 * stated legacy system each is refused before any request; `size` on a type
 * with no source to size is refused, nothing sent. A part HandlerRead does
 * not have (`node_structure`, `source_part`) is refused, nothing sent.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { type PartsConnection, world } from '../../helpers/sourcePartsWorld';

async function run(
  tool: string,
  args: ToolArgs,
  connection: PartsConnection | ReturnType<typeof recordingConnection>,
  systemType?: string,
) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const answer = await entry.call(
    { connection, ...(systemType === undefined ? {} : { systemType }) },
    args,
  );
  return {
    isError: answer.isError,
    text: answer.content?.map((part) => part.text).join('\n') ?? '',
  };
}

/** The full tool and the compact one on one world each: their answers and traces. */
async function both(
  full: [string, ToolArgs],
  compact: ToolArgs,
  compactTool = 'HandlerRead',
) {
  const fullWorld = world();
  const compactWorld = world();
  const fullAnswer = await run(full[0], full[1], fullWorld);
  const compactAnswer = await run(compactTool, compact, compactWorld);
  return {
    full: { ...fullAnswer, trace: fullWorld.lines() },
    compact: { ...compactAnswer, trace: compactWorld.lines() },
  };
}

describe('compact HandlerRead: parity with the full tools', () => {
  for (const view of ['kinds', 'parts'] as const) {
    it(`HandlerRead view ${view} answers as GetObjectOutline`, async () => {
      const ran = await both(
        [
          'GetObjectOutline',
          { object_type: 'PROG/P', object_name: 'zprog', view },
        ],
        {
          object_type: 'PROGRAM',
          object_name: 'zprog',
          part: 'outline',
          outline_view: view,
        },
        'HandlerRead',
      );
      assert.equal(ran.full.isError, false);
      assert.deepStrictEqual(ran.compact, ran.full);
    });
  }

  it('HandlerRead with a filter: the same narrowed parts view', async () => {
    const ran = await both(
      [
        'GetObjectOutline',
        {
          object_type: 'PROG/P',
          object_name: 'zprog',
          view: 'parts',
          element_types: ['PROG/PLM'],
        },
      ],
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        outline_view: 'parts',
        element_types: ['PROG/PLM'],
        part: 'outline',
      },
      'HandlerRead',
    );
    assert.deepStrictEqual(ran.compact, ran.full);
  });

  it('HandlerRead with source_of: the parts view with the same sources, by the same requests', async () => {
    const source_of = ['PROG/PU', 'PROG/PLM'];
    const ran = await both(
      [
        'GetObjectOutline',
        {
          object_type: 'PROG/P',
          object_name: 'zprog',
          view: 'parts',
          source_of,
        },
      ],
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        outline_view: 'parts',
        source_of,
        part: 'outline',
      },
      'HandlerRead',
    );
    assert.equal(ran.full.isError, false);
    assert.ok(ran.full.text.includes('"parts":[{"kind":"part"'));
    assert.deepStrictEqual(ran.compact, ran.full);
  });

  for (const [name, given] of [
    ['no view', {}],
    ['view index', { view: 'index' }],
    ['targets', { targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }] }],
    ['read', { read: 'FORM_BODY', name: 'CALC' }],
  ] as const) {
    it(`HandlerRead with source_of and ${name}: refused, nothing sent`, async () => {
      const connection = world();
      await assert.rejects(
        run(
          'HandlerRead',
          {
            object_type: 'PROGRAM',
            object_name: 'zprog',
            source_of: ['PROG/PU'],
            ...given,
            part: 'outline',
          },
          connection,
        ),
      );
      assert.deepStrictEqual(connection.lines(), []);
    });
  }

  it('HandlerRead with targets answers as GetSourcePart', async () => {
    const targets = [
      { address: { type: 'PROG/PU', name: 'CALC' } },
      { address: { type: 'PROG/PE', name: 'END-OF-SELECTION', occurrence: 2 } },
    ];
    const ran = await both(
      [
        'GetSourcePart',
        { object_type: 'PROG/P', object_name: 'zprog', targets },
      ],
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'elements',
        targets,
      },
      'HandlerRead',
    );
    assert.equal(ran.full.isError, false);
    assert.deepStrictEqual(ran.compact, ran.full);
  });

  for (const part of ['node_structure', 'source_part'] as const) {
    it(`HandlerRead takes no part ${part}: refused, nothing sent`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      await assert.rejects(
        run(
          'HandlerRead',
          {
            part,
            object_type: 'PROGRAM',
            object_adt_type: 'PROG/P',
            object_name: 'zprog',
          },
          connection,
        ),
        /part/,
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  /** A class include, read as HandlerRead names it: CLASS with its include. */
  const LOCAL_INCLUDES: ReadonlyMap<string, string> = new Map([
    ['LOCAL_TYPES', 'implementations'],
    ['LOCAL_DEFINITIONS', 'definitions'],
    ['LOCAL_MACROS', 'macros'],
    ['LOCAL_TEST_CLASS', 'testclasses'],
  ]);
  /** HandlerRead's arguments for `type` named by the core tool's `name`. */
  const readArgsOf = (type: string, name: Readonly<Record<string, string>>) => {
    const include = LOCAL_INCLUDES.get(type);
    return {
      object_type: include === undefined ? type : 'CLASS',
      object_name: Object.values(name)[0],
      ...(include === undefined ? {} : { include }),
    };
  };

  for (const [type, tool, name] of [
    ['CLASS', 'GetClass', { class_name: 'ZCL_SP' }],
    ['LOCAL_TYPES', 'GetLocalTypes', { class_name: 'ZCL_SP' }],
    ['LOCAL_DEFINITIONS', 'GetLocalDefinitions', { class_name: 'ZCL_SP' }],
    ['LOCAL_MACROS', 'GetLocalMacros', { class_name: 'ZCL_SP' }],
    ['LOCAL_TEST_CLASS', 'GetLocalTestClass', { class_name: 'ZCL_SP' }],
    ['INTERFACE', 'GetInterface', { interface_name: 'ZIF_SP' }],
    ['INCLUDE', 'GetInclude', { include_name: 'ZSP_INCL' }],
    ['DDL', 'GetDdl', { ddl_name: 'ZSP_DDL' }],
    [
      'BEHAVIOR_DEFINITION',
      'GetBehaviorDefinition',
      { behavior_definition_name: 'ZSP_BDEF' },
    ],
    [
      'BEHAVIOR_IMPLEMENTATION',
      'GetBehaviorImplementation',
      { behavior_implementation_name: 'ZBP_SP' },
    ],
    [
      'SERVICE_DEFINITION',
      'GetServiceDefinition',
      { service_definition_name: 'ZSP_SRVD' },
    ],
    [
      'METADATA_EXTENSION',
      'GetMetadataExtension',
      { metadata_extension_name: 'ZSP_DDLX' },
    ],
    ['TABLE', 'GetTable', { table_name: 'ZSP_TAB' }],
    ['STRUCTURE', 'GetStructure', { structure_name: 'ZSP_STRU' }],
  ] as const) {
    it(`part size of ${type} answers as ${tool} with part "size"`, async () => {
      const full = recordingConnection([{ status: 200, data: 'A.\n' }]);
      declareSystemKind(full, 'onprem');
      const compact = recordingConnection([{ status: 200, data: 'A.\n' }]);
      declareSystemKind(compact, 'onprem');
      const fullAnswer = await run(tool, { ...name, part: 'size' }, full);
      const compactAnswer = await run(
        'HandlerRead',
        { ...readArgsOf(type, name), part: 'size' },
        compact,
      );
      assert.equal(JSON.parse(fullAnswer.text).part, 'size');
      assert.deepStrictEqual(compactAnswer, fullAnswer);
      assert.deepStrictEqual(compact.requests, full.requests);
    });
  }

  it('part source with a line range answers as the source read with that range', async () => {
    const ran = await both(
      ['GetProgram', { program_name: 'zprog', start_line: 2, end_line: 3 }],
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        start_line: 2,
        end_line: 3,
        background: false,
      },
    );
    assert.equal(ran.full.isError, false);
    const answered = JSON.parse(ran.compact.text);
    assert.equal(answered.start_line, 2);
    assert.equal(answered.end_line, 3);
    assert.equal(String(answered.source).split('\n').length, 2);
    assert.deepStrictEqual(ran.compact, ran.full);
  });

  it('part size answers as the source read with part "size"', async () => {
    const ran = await both(
      ['GetProgram', { program_name: 'zprog', part: 'size' }],
      { part: 'size', object_type: 'PROGRAM', object_name: 'zprog' },
    );
    assert.equal(ran.full.isError, false);
    assert.deepStrictEqual(ran.compact, ran.full);
  });
});

describe('compact HandlerRead', () => {
  const identity = {
    object_type: 'PROGRAM',
    object_name: 'zprog',
    part: 'outline',
  };

  it('summarizes the structure by default without a page size', async () => {
    const connection = world();
    const answer = await run('HandlerRead', identity, connection);
    const outline = JSON.parse(answer.text);
    assert.equal(answer.isError, false);
    assert.equal(outline.view, 'kinds');
    assert.ok(
      outline.kinds.some((kind: { type: string }) => kind.type === 'PROG/PU'),
    );
    assert.equal(outline.elements, undefined);
    assert.equal(outline.interfaces, undefined);
  });

  it('defaults to a bounded outline without reading interfaces', async () => {
    const connection = world();
    const answer = await run(
      'HandlerRead',
      { ...identity, limit: 1 },
      connection,
    );
    const index = JSON.parse(answer.text);
    assert.equal(answer.isError, false);
    assert.equal(index.view, 'index');
    assert.equal(index.elements.length, 1);
    assert.equal(index.next_offset, 1);
    assert.ok(index.total > 1);
    assert.equal(index.interfaces, undefined);
    assert.ok(
      connection.lines().every((line) => !line.includes('/source/main')),
    );

    const next = await run(
      'HandlerRead',
      {
        ...identity,
        offset: index.next_offset,
        limit: 1,
        part: 'outline',
      },
      world(),
    );
    assert.notDeepEqual(JSON.parse(next.text).elements, index.elements);
  });

  it('filters the default outline and accepts its short address as a target', async () => {
    const answer = await run(
      'HandlerRead',
      {
        ...identity,
        element_name: 'CALC',
        part: 'outline',
      },
      world(),
    );
    const index = JSON.parse(answer.text);
    assert.equal(index.total, 1);
    const element = index.elements[0];
    assert.equal(element.name, 'CALC');
    // Named alone in the outline: no ref, read by its type and name.
    assert.equal(element.ref, undefined);
    const targets = [{ address: { type: element.type, name: element.name } }];
    const full = world();
    const compact = world();
    const fullResult = await run(
      'GetSourcePart',
      {
        object_type: 'PROG/P',
        object_name: 'zprog',
        targets,
      },
      full,
    );
    const compactResult = await run(
      'HandlerRead',
      { ...identity, targets, part: 'elements' },
      compact,
    );
    assert.equal(fullResult.isError, false);
    // terse (default): the part under its head line.
    assert.ok(fullResult.text.startsWith('# PROG/PU '), fullResult.text);
    assert.deepStrictEqual(compactResult, fullResult);
    assert.deepStrictEqual(compact.lines(), full.lines());
  });

  it('keeps the explicit parts view identical to the Core outline', async () => {
    const full = world();
    const compact = world();
    const fullResult = await run(
      'GetObjectOutline',
      {
        object_type: 'PROG/P',
        object_name: 'zprog',
        view: 'parts',
        element_name: 'CALC',
      },
      full,
    );
    const compactResult = await run(
      'HandlerRead',
      {
        ...identity,
        outline_view: 'parts',
        element_name: 'CALC',
        part: 'outline',
      },
      compact,
    );
    assert.equal(fullResult.isError, false);
    assert.deepStrictEqual(compactResult, fullResult);
    assert.deepStrictEqual(compact.lines(), full.lines());
  });

  it('rejects mixed outline and target arguments before sending a request', async () => {
    const connection = world();
    await assert.rejects(
      run(
        'HandlerRead',
        {
          ...identity,
          outline_view: 'parts',
          targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
          part: 'elements',
        },
        connection,
      ),
      /outline_view is not an argument of part elements of a PROGRAM/,
    );
    assert.deepStrictEqual(connection.lines(), []);
  });
});

describe('compact HandlerRead: refused before any request', () => {
  for (const [tool, label, args] of [
    [
      'HandlerRead',
      'part size',
      { part: 'size', object_type: 'PROGRAM', object_name: 'zprog' },
    ],
    [
      'HandlerRead',
      'targets',
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
        part: 'elements',
      },
    ],
    [
      'HandlerRead',
      'view parts',
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        outline_view: 'parts',
        part: 'outline',
      },
    ],
  ] as const) {
    it(`a stated legacy system, ${tool} ${label}: not_served_on_legacy`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await run(tool, args, connection, 'legacy');
      assert.equal(answer.isError, true);
      assert.equal(JSON.parse(answer.text).code, 'not_served_on_legacy');
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('part size on a type with no source to size: refused, nothing sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await assert.rejects(
      run(
        'HandlerRead',
        { part: 'size', object_type: 'DOMAIN', object_name: 'ZD' },
        connection,
      ),
      /part=size is not available for object_type=DOMAIN/,
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('HandlerRead on a type not read in parts: refused, nothing sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await assert.rejects(
      run(
        'HandlerRead',
        {
          object_type: 'DDL',
          object_name: 'ZV',
          targets: [{ address: { type: 'X', name: 'Y' } }],
          part: 'elements',
        },
        connection,
      ),
      /object_type/,
    );
    assert.deepStrictEqual(connection.requests, []);
  });
});
