/**
 * Source code read in parts, live (spec §6), reads only: objects that exist
 * and are not changed — the shared objects and, on ABAP Cloud where nothing
 * can be created, delivered ones — named by the config case
 * `source_parts_read` (`tests/test-config.yaml.template`). A case whose
 * object is not named fails, naming the parameter.
 *
 * - `part: "size"` on every source read and every compact type that has one:
 *   the size of the one read, its `bytes` those of the whole read's text;
 * - `GetObjectOutline` of an include;
 * - `GetSourcePart` on each kind: every readable element of a class, a
 *   program, an include, an interface and a function group read in one
 *   call, each part's lines equal to its include's lines read back whole,
 *   and a function module whole;
 * - a program's interfaces in the parts view, each equal to its lines;
 * - an event twice: both handlers by occurrence;
 * - a function group whose local classes are defined in an include of their
 *   own: a definition read from the include SAP names, at
 *   `CLASS … DEFINITION`;
 * - on premise, a report the test creates in `$TMP`: its handler holding an
 *   `INCLUDE` read through its include, in reading order.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';

/** The configured name of `param`, or `undefined` when none is given. */
function configured(param: string): string | undefined {
  const value = getTestCase('source_parts_read', 'read_in_parts')?.params?.[
    param
  ];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The answer, or the case fails naming the step: a setup step answers plain text. */
function succeeded(step: string, answer: LiveAnswer): LiveAnswer {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return answer;
}

/** The answer's JSON payload; the case fails naming the step when SAP or the server refused. */
function payloadOf(step: string, answer: LiveAnswer): Record<string, unknown> {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return JSON.parse(answer.text);
}

/** A member of a JSON value, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The source a whole read answered: its `source`, or its text. */
function sourceOf(answer: LiveAnswer): string {
  if (answer.isError) throw new Error(answer.text);
  try {
    const source = member(JSON.parse(answer.text), 'source');
    if (typeof source === 'string') return source;
  } catch {
    // GetInclude answers its source as text.
  }
  return answer.text;
}

/** A size answer checked against the whole read of the same source. */
async function checkSize(
  step: string,
  sized: LiveAnswer,
  whole: { tool: string; args: Record<string, unknown> },
): Promise<void> {
  const size = payloadOf(step, sized);
  assert.equal(size.part, 'size');
  assert.equal('text' in size, false);
  assert.equal(typeof size.source_hash, 'string');
  const text = sourceOf(await livePrepare(whole.tool, whole.args));
  assert.equal(size.bytes, Buffer.byteLength(text, 'utf8'), step);
}

/** The tool and arguments that read an include whole, from its ADT address. */
function wholeRead(include: string): {
  tool: string;
  args: Record<string, unknown>;
} {
  // /sap/bc/adt/<area>/<kind>/<name>/…: the name at 6.
  const seg = include.split('?')[0]?.split('/') ?? [];
  const name = (at: number) => decodeURIComponent(seg[at] ?? '').toUpperCase();
  if (include.startsWith('/sap/bc/adt/oo/classes/')) {
    const local: Record<string, string> = {
      implementations: 'GetLocalTypes',
      definitions: 'GetLocalDefinitions',
      macros: 'GetLocalMacros',
      testclasses: 'GetLocalTestClass',
    };
    const tool =
      seg[7] === 'includes' ? (local[seg[8] ?? ''] ?? 'GetClass') : 'GetClass';
    return { tool, args: { class_name: name(6) } };
  }
  if (include.startsWith('/sap/bc/adt/oo/interfaces/')) {
    return { tool: 'GetInterface', args: { interface_name: name(6) } };
  }
  if (include.startsWith('/sap/bc/adt/programs/programs/')) {
    return { tool: 'GetProgram', args: { program_name: name(6) } };
  }
  if (include.startsWith('/sap/bc/adt/programs/includes/')) {
    return { tool: 'GetInclude', args: { include_name: name(6) } };
  }
  if (seg[7] === 'fmodules') {
    return {
      tool: 'GetFunctionModule',
      args: { function_group_name: name(6), function_module_name: name(8) },
    };
  }
  return {
    tool: 'GetFunctionInclude',
    args: { function_group_name: name(6), include_name: name(8) },
  };
}

/** Lines `first`..`last` of `text`, the last without its line end. */
function linesOf(text: string, first: number, last: number): string {
  const cut = text
    .split('\n')
    .slice(first - 1, last)
    .join('\n');
  return cut.endsWith('\r') ? cut.slice(0, -1) : cut;
}

/** The refs of a parts view's readable elements. */
function refsOf(view: Record<string, unknown>): string[] {
  return list(view.elements)
    .map((element) => member(element, 'ref'))
    .filter((ref): ref is string => typeof ref === 'string');
}

/** Each part of an answer equal to its include's lines read back whole; the count located. */
async function checkParts(
  step: string,
  answer: LiveAnswer,
  asked: number,
): Promise<void> {
  const parts = list(payloadOf(step, answer).parts);
  assert.equal(parts.length, asked, step);
  const refused = parts.filter((part) => member(part, 'kind') !== 'part');
  assert.deepStrictEqual(refused, [], `${step}: every part located`);
  const texts = new Map<string, string>();
  for (const part of parts) {
    const include = String(member(part, 'include'));
    let text = texts.get(include);
    if (text === undefined) {
      const read = wholeRead(include);
      text = sourceOf(await livePrepare(read.tool, read.args));
      texts.set(include, text);
    }
    assert.equal(
      member(part, 'text'),
      linesOf(
        text,
        Number(member(part, 'first_line')),
        Number(member(part, 'last_line')),
      ),
      `${step}: ${JSON.stringify(member(part, 'address'))}`,
    );
  }
  console.log(`[source parts] ${step}: ${parts.length} parts located`);
}

/** The targets of every readable element of a view. */
const targetsOf = (view: Record<string, unknown>) =>
  refsOf(view).map((ref) => ({ ref }));

liveSuite(['onprem', 'cloud'], 'Source code read in parts', () => {
  it('part "size" on each source read: the size of the one read', async () => {
    const cls = configured('shared_class_name');
    const intf = configured('interface_name');
    const prog = configured('program_name');
    const incl = configured('include_name');
    const group = configured('function_group_name');
    const module = configured('function_module_name');
    const fInclude = configured('function_include_name');
    const ddl = configured('ddl_name');
    const bdef = configured('behavior_definition_name');
    const bimpl = configured('behavior_implementation_name');
    const srvd = configured('service_definition_name');
    const ddlx = configured('metadata_extension_name');
    const table = configured('table_name');
    const structure = configured('structure_name');
    if (
      [
        cls,
        intf,
        prog,
        incl,
        group,
        module,
        fInclude,
        ddl,
        bdef,
        bimpl,
        srvd,
        ddlx,
        table,
        structure,
      ].includes(undefined)
    ) {
      throw new Error('source_parts_read: a size object is not named');
    }
    const named = (value: string | undefined): string => value ?? '';
    const c = { class_name: named(cls) };
    const answer1 = await liveCall('GetClass', {
      class_name: c.class_name,
      part: 'size',
    });
    await checkSize('GetClass size', answer1, { tool: 'GetClass', args: c });
    const answer2 = await liveCall('GetLocalTypes', {
      class_name: c.class_name,
      part: 'size',
    });
    await checkSize('GetLocalTypes size', answer2, {
      tool: 'GetLocalTypes',
      args: c,
    });
    const answer3 = await liveCall('GetLocalDefinitions', {
      class_name: c.class_name,
      part: 'size',
    });
    await checkSize('GetLocalDefinitions size', answer3, {
      tool: 'GetLocalDefinitions',
      args: c,
    });
    const answer4 = await liveCall('GetLocalMacros', {
      class_name: c.class_name,
      part: 'size',
    });
    await checkSize('GetLocalMacros size', answer4, {
      tool: 'GetLocalMacros',
      args: c,
    });
    const answer5 = await liveCall('GetLocalTestClass', {
      class_name: c.class_name,
      part: 'size',
    });
    await checkSize('GetLocalTestClass size', answer5, {
      tool: 'GetLocalTestClass',
      args: c,
    });
    const answer6 = await liveCall('GetInterface', {
      interface_name: named(intf),
      part: 'size',
    });
    await checkSize('GetInterface size', answer6, {
      tool: 'GetInterface',
      args: { interface_name: named(intf) },
    });
    const answer7 = await liveCall('GetProgram', {
      program_name: named(prog),
      part: 'size',
    });
    await checkSize('GetProgram size', answer7, {
      tool: 'GetProgram',
      args: { program_name: named(prog) },
    });
    const answer8 = await liveCall('GetInclude', {
      include_name: named(incl),
      part: 'size',
    });
    await checkSize('GetInclude size', answer8, {
      tool: 'GetInclude',
      args: { include_name: named(incl) },
    });
    const fm = {
      function_group_name: named(group),
      function_module_name: named(module),
    };
    const answer9 = await liveCall('GetFunctionModule', {
      function_group_name: fm.function_group_name,
      function_module_name: fm.function_module_name,
      part: 'size',
    });
    await checkSize('GetFunctionModule size', answer9, {
      tool: 'GetFunctionModule',
      args: fm,
    });
    const fi = {
      function_group_name: named(group),
      include_name: named(fInclude),
    };
    const answer10 = await liveCall('GetFunctionInclude', {
      function_group_name: fi.function_group_name,
      include_name: fi.include_name,
      part: 'size',
    });
    await checkSize('GetFunctionInclude size', answer10, {
      tool: 'GetFunctionInclude',
      args: fi,
    });
    const answer11 = await liveCall('GetDdl', {
      ddl_name: named(ddl),
      part: 'size',
    });
    await checkSize('GetDdl size', answer11, {
      tool: 'GetDdl',
      args: { ddl_name: named(ddl) },
    });
    const answer12 = await liveCall('GetBehaviorDefinition', {
      behavior_definition_name: named(bdef),
      part: 'size',
    });
    await checkSize('GetBehaviorDefinition size', answer12, {
      tool: 'GetBehaviorDefinition',
      args: { behavior_definition_name: named(bdef) },
    });
    const answer13 = await liveCall('GetBehaviorImplementation', {
      behavior_implementation_name: named(bimpl),
      part: 'size',
    });
    await checkSize('GetBehaviorImplementation size', answer13, {
      tool: 'GetBehaviorImplementation',
      args: { behavior_implementation_name: named(bimpl) },
    });
    const answer14 = await liveCall('GetServiceDefinition', {
      service_definition_name: named(srvd),
      part: 'size',
    });
    await checkSize('GetServiceDefinition size', answer14, {
      tool: 'GetServiceDefinition',
      args: { service_definition_name: named(srvd) },
    });
    const answer15 = await liveCall('GetMetadataExtension', {
      metadata_extension_name: named(ddlx),
      part: 'size',
    });
    await checkSize('GetMetadataExtension size', answer15, {
      tool: 'GetMetadataExtension',
      args: { metadata_extension_name: named(ddlx) },
    });
    const answer16 = await liveCall('GetTable', {
      table_name: named(table),
      part: 'size',
    });
    await checkSize('GetTable size', answer16, {
      tool: 'GetTable',
      args: { table_name: named(table) },
    });
    const answer17 = await liveCall('GetStructure', {
      structure_name: named(structure),
      part: 'size',
    });
    await checkSize('GetStructure size', answer17, {
      tool: 'GetStructure',
      args: { structure_name: named(structure) },
    });
  });

  it('the local includes read with part "source", as without it', async () => {
    const cls = configured('shared_class_name');
    if (cls === undefined) {
      throw new Error('source_parts_read: no shared_class_name');
    }
    const c = { class_name: cls };
    const answer18 = await liveCall('GetLocalTypes', {
      class_name: c.class_name,
      part: 'source',
    });
    const answer19 = await liveCall('GetLocalDefinitions', {
      class_name: c.class_name,
      part: 'source',
    });
    const answer20 = await liveCall('GetLocalMacros', {
      class_name: c.class_name,
      part: 'source',
    });
    const answer21 = await liveCall('GetLocalTestClass', {
      class_name: c.class_name,
      part: 'source',
    });
    for (const [tool, answer] of [
      ['GetLocalTypes', answer18],
      ['GetLocalDefinitions', answer19],
      ['GetLocalMacros', answer20],
      ['GetLocalTestClass', answer21],
    ] as const) {
      const without = await livePrepare(tool, c);
      assert.equal(sourceOf(answer), sourceOf(without), tool);
    }
  });

  it('compact part "size" on each type that has one: as the full read', async () => {
    const cls = configured('shared_class_name');
    const intf = configured('interface_name');
    const prog = configured('program_name');
    const incl = configured('include_name');
    const group = configured('function_group_name');
    const module = configured('function_module_name');
    const ddl = configured('ddl_name');
    const bdef = configured('behavior_definition_name');
    const bimpl = configured('behavior_implementation_name');
    const srvd = configured('service_definition_name');
    const ddlx = configured('metadata_extension_name');
    const table = configured('table_name');
    const structure = configured('structure_name');
    if (
      [
        cls,
        intf,
        prog,
        incl,
        group,
        module,
        ddl,
        bdef,
        bimpl,
        srvd,
        ddlx,
        table,
        structure,
      ].includes(undefined)
    ) {
      throw new Error('source_parts_read: a size object is not named');
    }
    const named = (value: string | undefined): string => value ?? '';
    const c = { class_name: named(cls) };
    const answer22 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      part: 'size',
      object_name: c.class_name,
    });
    const answer23 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      include: 'implementations',
      part: 'size',
      object_name: c.class_name,
    });
    const answer24 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      include: 'definitions',
      part: 'size',
      object_name: c.class_name,
    });
    const answer25 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      include: 'macros',
      part: 'size',
      object_name: c.class_name,
    });
    const answer26 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      include: 'testclasses',
      part: 'size',
      object_name: c.class_name,
    });
    const answer27 = await liveCall('HandlerRead', {
      object_type: 'INTERFACE',
      part: 'size',
      object_name: named(intf),
    });
    const answer28 = await liveCall('HandlerRead', {
      object_type: 'PROGRAM',
      part: 'size',
      object_name: named(prog),
    });
    const answer29 = await liveCall('HandlerRead', {
      object_type: 'INCLUDE',
      part: 'size',
      object_name: named(incl),
    });
    const answer30 = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_MODULE',
      part: 'size',
      parent_name: named(group),
      object_name: named(module),
    });
    const answer31 = await liveCall('HandlerRead', {
      object_type: 'DDL',
      part: 'size',
      object_name: named(ddl),
    });
    const answer32 = await liveCall('HandlerRead', {
      object_type: 'BEHAVIOR_DEFINITION',
      part: 'size',
      object_name: named(bdef),
    });
    const answer33 = await liveCall('HandlerRead', {
      object_type: 'BEHAVIOR_IMPLEMENTATION',
      part: 'size',
      object_name: named(bimpl),
    });
    const answer34 = await liveCall('HandlerRead', {
      object_type: 'SERVICE_DEFINITION',
      part: 'size',
      object_name: named(srvd),
    });
    const answer35 = await liveCall('HandlerRead', {
      object_type: 'METADATA_EXTENSION',
      part: 'size',
      object_name: named(ddlx),
    });
    const answer36 = await liveCall('HandlerRead', {
      object_type: 'TABLE',
      part: 'size',
      object_name: named(table),
    });
    const answer37 = await liveCall('HandlerRead', {
      object_type: 'STRUCTURE',
      part: 'size',
      object_name: named(structure),
    });
    const sized = [
      [answer22, { tool: 'GetClass', args: c }],
      [answer23, { tool: 'GetLocalTypes', args: c }],
      [answer24, { tool: 'GetLocalDefinitions', args: c }],
      [answer25, { tool: 'GetLocalMacros', args: c }],
      [answer26, { tool: 'GetLocalTestClass', args: c }],
      [
        answer27,
        { tool: 'GetInterface', args: { interface_name: named(intf) } },
      ],
      [answer28, { tool: 'GetProgram', args: { program_name: named(prog) } }],
      [answer29, { tool: 'GetInclude', args: { include_name: named(incl) } }],
      [
        answer30,
        {
          tool: 'GetFunctionModule',
          args: {
            function_group_name: named(group),
            function_module_name: named(module),
          },
        },
      ],
      [answer31, { tool: 'GetDdl', args: { ddl_name: named(ddl) } }],
      [
        answer32,
        {
          tool: 'GetBehaviorDefinition',
          args: { behavior_definition_name: named(bdef) },
        },
      ],
      [
        answer33,
        {
          tool: 'GetBehaviorImplementation',
          args: { behavior_implementation_name: named(bimpl) },
        },
      ],
      [
        answer34,
        {
          tool: 'GetServiceDefinition',
          args: { service_definition_name: named(srvd) },
        },
      ],
      [
        answer35,
        {
          tool: 'GetMetadataExtension',
          args: { metadata_extension_name: named(ddlx) },
        },
      ],
      [answer36, { tool: 'GetTable', args: { table_name: named(table) } }],
      [
        answer37,
        { tool: 'GetStructure', args: { structure_name: named(structure) } },
      ],
    ] as const;
    for (const [answer, whole] of sized) {
      await checkSize(`HandlerRead size ${whole.tool}`, answer, whole);
    }
  });

  it('a function group: its main program, its size and its metadata document, through GetFunctionGroup and HandlerRead', async () => {
    const group = configured('function_group_name');
    if (group === undefined) {
      throw new Error('source_parts_read: no function_group_name');
    }
    const source = await liveCall('GetFunctionGroup', {
      function_group_name: group,
      part: 'source',
    });
    const text = sourceOf(source);
    // The main program includes the group's TOP include, which holds its
    // FUNCTION-POOL statement.
    assert.ok(text.toUpperCase().includes(`L${group.toUpperCase()}TOP`), text);
    const size = await liveCall('GetFunctionGroup', {
      function_group_name: group,
      part: 'size',
    });
    await checkSize('GetFunctionGroup size', size, {
      tool: 'GetFunctionGroup',
      args: { function_group_name: group, part: 'source' },
    });
    const metadata = await liveCall('GetFunctionGroup', {
      function_group_name: group,
      part: 'metadata',
    });
    assert.equal(
      payloadOf('GetFunctionGroup metadata', metadata).part,
      'metadata',
    );
    const compactSource = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_GROUP',
      object_name: group,
      part: 'source',
    });
    assert.equal(sourceOf(compactSource), text);
    const compactSize = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_GROUP',
      object_name: group,
      part: 'size',
    });
    await checkSize('HandlerRead FUNCTION_GROUP size', compactSize, {
      tool: 'GetFunctionGroup',
      args: { function_group_name: group, part: 'source' },
    });
    const compactMetadata = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_GROUP',
      object_name: group,
      part: 'metadata',
    });
    assert.equal(
      payloadOf('HandlerRead FUNCTION_GROUP metadata', compactMetadata).part,
      'metadata',
    );
  });

  it('a class: its kinds, and every part equal to its lines', async () => {
    const name = configured('class_name');
    if (name === undefined) throw new Error('source_parts_read: no class_name');
    const answer38 = await liveCall('GetObjectOutline', {
      object_type: 'CLAS/OC',
      object_name: name,
      view: 'kinds',
    });
    const kinds = payloadOf('GetObjectOutline kinds', answer38);
    assert.ok(list(kinds.kinds).length > 0);
    const answer39 = await liveCall('GetObjectOutline', {
      object_type: 'CLAS/OC',
      object_name: name,
      view: 'parts',
    });
    const view = payloadOf('GetObjectOutline parts', answer39);
    const targets = targetsOf(view);
    const answer40 = await liveCall('GetSourcePart', {
      object_type: 'CLAS/OC',
      object_name: name,
      targets,
    });
    await checkParts(`GetSourcePart ${name}`, answer40, targets.length);
    const compact40 = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      targets,
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead CLASS', compact40),
      payloadOf('GetSourcePart CLASS', answer40),
    );

    // HandlerRead without targets: kinds by default, parts on request,
    // each the full tool's answer.
    const compactKinds = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      part: 'outline',
    });
    assert.deepStrictEqual(payloadOf('HandlerRead kinds', compactKinds), kinds);
    const compactParts = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      outline_view: 'parts',
      part: 'outline',
    });
    assert.deepStrictEqual(payloadOf('HandlerRead parts', compactParts), view);

    // The index in two pages — five elements, then the rest from next_offset:
    // every element of the parts view, once and in order, its total the
    // parts view's count.
    // The index leaves out an empty scope; the parts view answers it `[]`.
    const identityOf = (element: unknown) => {
      const scope = member(element, 'scope');
      return {
        type: member(element, 'type'),
        name: member(element, 'name'),
        scope: Array.isArray(scope) && scope.length > 0 ? scope : undefined,
      };
    };
    const total = list(view.elements).length;
    const firstAnswer = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      limit: 5,
      part: 'outline',
    });
    const first = payloadOf('HandlerRead index, first page', firstAnswer);
    assert.equal(first.view, 'index');
    assert.equal(first.total, total);
    assert.equal(first.offset, 0);
    const restAt =
      typeof first.next_offset === 'number' ? first.next_offset : total;
    assert.equal(restAt, Math.min(5, total));
    const restAnswer = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      limit: Math.max(1, total),
      offset: restAt,
      part: 'outline',
    });
    const rest = payloadOf('HandlerRead index, the rest', restAnswer);
    assert.equal(rest.total, total);
    assert.equal(rest.next_offset, undefined);
    const paged = [...list(first.elements), ...list(rest.elements)];
    assert.deepStrictEqual(
      paged.map(identityOf),
      list(view.elements).map(identityOf),
    );

    // The index gives a ref only to an element another element shares its
    // type and name with (it leaves out `readable: true`); any other readable
    // one is read by its short address, its type and name.
    const named = paged.find(
      (element) => typeof member(element, 'ref') === 'string',
    );
    assert.ok(named !== undefined, 'the index names an element by ref');
    const byRef = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      targets: [{ ref: member(named, 'ref') }],
      part: 'elements',
    });
    await checkParts(`HandlerRead ${name} by ref`, byRef, 1);
    const addressed = paged.find(
      (element) =>
        member(element, 'readable') !== false &&
        member(element, 'ref') === undefined &&
        member(element, 'informational') === undefined,
    );
    assert.ok(addressed !== undefined, 'the index names an element by address');
    const byAddress = await liveCall('HandlerRead', {
      object_type: 'CLASS',
      object_name: name,
      targets: [
        {
          address: {
            type: member(addressed, 'type'),
            name: member(addressed, 'name'),
          },
        },
      ],
      part: 'elements',
    });
    await checkParts(`HandlerRead ${name} by address`, byAddress, 1);
  });

  it('an interface: every part equal to its lines', async () => {
    const name = configured('interface_name');
    if (name === undefined) {
      throw new Error('source_parts_read: no interface_name');
    }
    const answer41 = await liveCall('GetObjectOutline', {
      object_type: 'INTF/OI',
      object_name: name,
      view: 'parts',
    });
    const view = payloadOf('GetObjectOutline parts', answer41);
    const targets = targetsOf(view);
    const answer42 = await liveCall('GetSourcePart', {
      object_type: 'INTF/OI',
      object_name: name,
      targets,
    });
    await checkParts(`GetSourcePart ${name}`, answer42, targets.length);
    const compact42 = await liveCall('HandlerRead', {
      object_type: 'INTERFACE',
      object_name: name,
      targets,
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead INTERFACE', compact42),
      payloadOf('GetSourcePart INTERFACE', answer42),
    );
  });

  it('a program: every interface equal to its lines, every part read', async () => {
    const name = configured('program_name');
    if (name === undefined)
      throw new Error('source_parts_read: no program_name');
    const answer43 = await liveCall('GetObjectOutline', {
      object_type: 'PROG/P',
      object_name: name,
      view: 'parts',
    });
    const view = payloadOf('GetObjectOutline parts', answer43);
    const texts = new Map<string, string>();
    for (const entry of list(view.interfaces)) {
      const kind = member(entry, 'kind');
      if (kind !== 'statement' && kind !== 'definition') {
        throw new Error(`a refused interface: ${JSON.stringify(entry)}`);
      }
      const include = String(member(entry, 'include'));
      let text = texts.get(include);
      if (text === undefined) {
        const read = wholeRead(include);
        text = sourceOf(await livePrepare(read.tool, read.args));
        texts.set(include, text);
      }
      const lines = linesOf(
        text,
        Number(member(entry, 'first_line')),
        Number(member(entry, 'last_line')),
      );
      const entryText = String(member(entry, 'text'));
      if (kind === 'definition') assert.equal(entryText, lines);
      // A statement runs from its keyword through its period.
      else assert.ok(lines.includes(entryText.split('\n')[0] ?? ''));
    }
    const targets = targetsOf(view);
    const answer44 = await liveCall('GetSourcePart', {
      object_type: 'PROG/P',
      object_name: name,
      targets,
    });
    await checkParts(`GetSourcePart ${name}`, answer44, targets.length);
    const compact44 = await liveCall('HandlerRead', {
      object_type: 'PROGRAM',
      object_name: name,
      targets,
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead PROGRAM', compact44),
      payloadOf('GetSourcePart PROGRAM', answer44),
    );
  });

  it('an event twice: both handlers by occurrence, each equal to its lines', async () => {
    const name = configured('events_program_name');
    const event = configured('repeated_event');
    if (name === undefined || event === undefined) {
      throw new Error(
        'source_parts_read: no events_program_name or repeated_event',
      );
    }
    const answer45 = await liveCall('GetObjectOutline', {
      object_type: 'PROG/P',
      object_name: name,
      view: 'parts',
      element_types: ['PROG/PE'],
      element_name: event,
    });
    const view = payloadOf('GetObjectOutline parts', answer45);
    assert.deepStrictEqual(
      list(view.elements).map((element) =>
        member(member(element, 'address'), 'occurrence'),
      ),
      [1, 2],
    );
    const targets = targetsOf(view);
    const answer46 = await liveCall('GetSourcePart', {
      object_type: 'PROG/P',
      object_name: name,
      targets,
    });
    await checkParts(`GetSourcePart ${name} ${event}`, answer46, 2);
  });

  it('local classes in two includes: a definition read from the include SAP names, at CLASS … DEFINITION', async () => {
    const name = configured('two_includes_function_group_name');
    if (name === undefined) {
      throw new Error('source_parts_read: no two_includes_function_group_name');
    }
    const answer47 = await liveCall('GetObjectOutline', {
      object_type: 'FUGR/F',
      object_name: name,
      view: 'parts',
      element_types: ['FUGR/PL'],
    });
    const view = payloadOf('GetObjectOutline parts', answer47);
    const definition = list(view.elements).find(
      (element) => member(member(element, 'address'), 'side') === 'definition',
    );
    assert.ok(definition !== undefined, 'a local class definition is listed');
    const answer48 = await liveCall('GetSourcePart', {
      object_type: 'FUGR/F',
      object_name: name,
      targets: [{ ref: member(definition, 'ref') }],
    });
    const answer = payloadOf('GetSourcePart definition', answer48);
    const [part] = list(answer.parts);
    assert.equal(member(part, 'kind'), 'part', JSON.stringify(part));
    const opening = String(member(part, 'text')).trimStart().toUpperCase();
    assert.ok(
      opening.startsWith(
        `CLASS ${String(member(definition, 'name')).toUpperCase()} DEFINITION`,
      ),
      opening.slice(0, 80),
    );
  });

  it('an include: its outline, and its own elements read in parts', async () => {
    const name = configured('include_name');
    if (name === undefined)
      throw new Error('source_parts_read: no include_name');
    const answer49 = await liveCall('GetObjectOutline', {
      object_type: 'PROG/I',
      object_name: name,
      detail: 'medium',
    });
    payloadOf('GetObjectOutline PROG/I', answer49);
    const answer50 = await liveCall('GetObjectOutline', {
      object_type: 'PROG/I',
      object_name: name,
      view: 'parts',
    });
    const view = payloadOf('GetObjectOutline PROG/I parts', answer50);
    // HandlerRead's outline of the include answers the same parts.
    const compact50 = await liveCall('HandlerRead', {
      object_type: 'INCLUDE',
      object_name: name,
      outline_view: 'parts',
      part: 'outline',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead INCLUDE parts', compact50),
      view,
    );
    // An include's outline answers its main program's or group's. The
    // include read in parts is the program include of its readable elements
    // (the configured one when it holds any: a TOP include holds
    // declarations alone, informational).
    const includeOf = (element: unknown): string | undefined => {
      const include = String(member(member(element, 'address'), 'include'));
      const at = include.indexOf('/programs/includes/');
      if (typeof member(element, 'ref') !== 'string' || at < 0)
        return undefined;
      return decodeURIComponent(
        include.slice(at + '/programs/includes/'.length).split('/')[0] ?? '',
      ).toUpperCase();
    };
    const readable = list(view.elements).filter(
      (element) => includeOf(element) !== undefined,
    );
    const chosen =
      readable.find((element) => includeOf(element) === name.toUpperCase()) ??
      readable[0];
    const includeName = includeOf(chosen) ?? name.toUpperCase();
    const targets = readable
      .filter((element) => includeOf(element) === includeName)
      .map((element) => ({ ref: member(element, 'ref') }));
    const answer51 = await liveCall('GetSourcePart', {
      object_type: 'PROG/I',
      object_name: includeName,
      targets,
    });
    await checkParts(`GetSourcePart ${includeName}`, answer51, targets.length);
    const compact51 = await liveCall('HandlerRead', {
      object_type: 'INCLUDE',
      object_name: includeName,
      targets,
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead INCLUDE', compact51),
      payloadOf('GetSourcePart INCLUDE', answer51),
    );
  });

  it('a function group: every part equal to its lines; a function module whole', async () => {
    const group = configured('function_group_name');
    const module = configured('function_module_name');
    if (group === undefined || module === undefined) {
      throw new Error(
        'source_parts_read: no function_group_name or function_module_name',
      );
    }
    const answer52 = await liveCall('GetObjectOutline', {
      object_type: 'FUGR/F',
      object_name: group,
      view: 'parts',
    });
    const view = payloadOf('GetObjectOutline FUGR/F parts', answer52);
    const targets = targetsOf(view);
    const answer53 = await liveCall('GetSourcePart', {
      object_type: 'FUGR/F',
      object_name: group,
      targets,
    });
    await checkParts(`GetSourcePart ${group}`, answer53, targets.length);
    const compact53 = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_GROUP',
      object_name: group,
      targets,
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead FUNCTION_GROUP', compact53),
      payloadOf('GetSourcePart FUNCTION_GROUP', answer53),
    );
    const answer54 = await liveCall('GetSourcePart', {
      object_type: 'FUGR/FF',
      object_name: module,
      function_group: group,
      targets: [{ address: { type: 'FUGR/FF', name: module } }],
    });
    await checkParts(`GetSourcePart ${module}`, answer54, 1);
    const compact54 = await liveCall('HandlerRead', {
      object_type: 'FUNCTION_MODULE',
      object_name: module,
      parent_name: group,
      targets: [{ address: { type: 'FUGR/FF', name: module } }],
      part: 'elements',
    });
    assert.deepStrictEqual(
      payloadOf('HandlerRead FUNCTION_MODULE', compact54),
      payloadOf('GetSourcePart FUNCTION_MODULE', answer54),
    );
  });
});

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const EXPAND_PROGRAM = `ZMCP_SP_${SUFFIX}_P`;
const EXPAND_INCLUDE = `ZMCP_SP_${SUFFIX}_I`;

liveSuite(['onprem'], 'Source code read in parts: an expanded handler', () => {
  after(async () => {
    await deleteRecorded();
    await expectAbsent({
      tool: 'GetProgram',
      args: { program_name: EXPAND_PROGRAM },
    });
    await expectAbsent({
      tool: 'GetInclude',
      args: { include_name: EXPAND_INCLUDE },
    });
  });

  it('a handler holding INCLUDE: expanded, the root and the include segments', async () => {
    await expectNameFree({
      tool: 'GetInclude',
      args: { include_name: EXPAND_INCLUDE },
    });
    recordCreated('DeleteInclude', { include_name: EXPAND_INCLUDE });
    succeeded(
      'CreateInclude',
      await livePrepare('CreateInclude', {
        include_name: EXPAND_INCLUDE,
        package_name: '$TMP',
        description: 'MCP source parts live case',
      }),
    );
    succeeded(
      'UpdateInclude',
      await livePrepare('UpdateInclude', {
        include_name: EXPAND_INCLUDE,
        source_code: "WRITE 'from the include'.",
        activate: true,
      }),
    );
    await expectNameFree({
      tool: 'GetProgram',
      args: { program_name: EXPAND_PROGRAM },
    });
    recordCreated('DeleteProgram', { program_name: EXPAND_PROGRAM });
    succeeded(
      'CreateProgram',
      await livePrepare('CreateProgram', {
        program_name: EXPAND_PROGRAM,
        package_name: '$TMP',
        description: 'MCP source parts live case',
      }),
    );
    succeeded(
      'UpdateProgram',
      await livePrepare('UpdateProgram', {
        program_name: EXPAND_PROGRAM,
        source_code: [
          `REPORT ${EXPAND_PROGRAM.toLowerCase()}.`,
          'START-OF-SELECTION.',
          "  WRITE 'root'.",
          `  INCLUDE ${EXPAND_INCLUDE.toLowerCase()}.`,
          "  WRITE 'after'.",
        ].join('\n'),
        activate: true,
      }),
    );
    succeeded(
      'ActivateObjects',
      await livePrepare('ActivateObjects', {
        objects: [
          { name: EXPAND_INCLUDE, type: 'PROG/I' },
          { name: EXPAND_PROGRAM, type: 'PROG/P' },
        ],
      }),
    );

    const outline = await liveCall('GetObjectOutline', {
      object_type: 'PROG/P',
      object_name: EXPAND_PROGRAM,
      view: 'parts',
      element_types: ['PROG/PE'],
    });
    const refs = refsOf(payloadOf('GetObjectOutline parts', outline));
    assert.equal(refs.length, 1, 'START-OF-SELECTION is the one handler');
    const read = await liveCall('GetSourcePart', {
      object_type: 'PROG/P',
      object_name: EXPAND_PROGRAM,
      targets: refs.map((ref) => ({ ref })),
    });
    const answered = payloadOf('GetSourcePart', read);
    const part = list(answered.parts)[0];
    assert.equal(member(part, 'kind'), 'expanded');
    assert.equal(member(part, 'header'), 'START-OF-SELECTION');
    assert.equal(member(part, 'complete'), true);
    const segments = list(member(part, 'segments'));
    assert.ok(
      segments.every((segment) => member(segment, 'kind') === 'source'),
      'every segment is a source',
    );
    const includes = segments.map((segment) =>
      String(member(segment, 'include')).toLowerCase(),
    );
    assert.ok(includes.length >= 3, 'the root, the include, the root again');
    assert.ok(
      includes.some((include) =>
        include.includes(EXPAND_INCLUDE.toLowerCase()),
      ),
      'a segment is the include',
    );
    assert.ok(
      includes[0]?.includes(EXPAND_PROGRAM.toLowerCase()),
      'the root comes first',
    );
    const text = segments.map((segment) => member(segment, 'text')).join('\n');
    assert.ok(text.includes("WRITE 'root'."));
    assert.ok(text.includes("WRITE 'from the include'."));
    assert.ok(text.includes("WRITE 'after'."));
    assert.ok(
      text.indexOf("'root'") < text.indexOf("'from the include'") &&
        text.indexOf("'from the include'") < text.indexOf("'after'"),
      'reading order',
    );
  });
});
