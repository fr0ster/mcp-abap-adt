/**
 * #500, live on premise: what an activation leaves inactive, and the parts of
 * a class activated by their type, name and parent.
 *
 * - A class: two chosen methods activated, the third and the macros not; a
 *   part that is not in SAP's list refused, naming what SAP lists for the
 *   class; those rows sent back activate the rest. Compact answers the same
 *   for the same names, its verdict in the answer; so does a method beside the
 *   class's text elements.
 * - A part with an error: SAP's message, the part still inactive.
 * - A function group named alone leaves its parts inactive; with them, none.
 * - A program activated alone leaves its text elements inactive; named
 *   together, source and text elements are activated.
 *
 * Own objects in `$TMP`, deleted at the end. The calls go through
 * `livePrepare`, which records no coverage: `ActivateObjects` is in
 * `coverage-debt.json`, and this test pays none of it.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import {
  member,
  ownPackage,
  payloadOf,
  succeeded,
} from '../../coverage/ownObjects';
import {
  deleteRecorded,
  expectNameFree,
  type LiveAnswer,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../../helpers/live';

const RUN = randomBytes(2).toString('hex').toUpperCase();
const CLASS = `ZCL_MCP_AW${RUN}`;
const GROUP = `ZMCP_W${RUN}`;
const MODULE = `Z_MCP_WF_${RUN}`;
const TOP = `L${GROUP}TOP`;
const PROGRAM = `ZMCP_WP${RUN}`;
const DESCRIPTION = 'MCP what an activation leaves';
/** A type that exists nowhere: SAP names it in its error. */
const NO_TYPE = `zz_no_type_${RUN.toLowerCase()}`;

const prepared = async (tool: string, args: Record<string, unknown>) =>
  succeeded(tool, await livePrepare(tool, args));

type Row = { type: string; name: string; parent?: string };

/** The rows of `field`, each as `type name <parent`, sorted. */
function rows(answer: LiveAnswer, field: string): Row[] {
  const listed = member(payloadOf(answer), field);
  return (Array.isArray(listed) ? listed : []) as Row[];
}
const shown = (listed: Row[]) =>
  listed.map((row) => [row.type, row.name, row.parent ?? '-'].join(' ')).sort();

/** The rows as the objects of the next activation. */
const again = (listed: Row[]) =>
  listed.map(({ type, name, parent }) => ({
    type,
    name,
    ...(parent !== undefined ? { parentName: parent } : {}),
  }));

/** The activation of `objects`, and what it left inactive. */
async function activates(objects: object[]) {
  const answer = await prepared('ActivateObjects', { objects });
  return {
    left: shown(rows(answer, 'still_inactive')),
    listed: rows(answer, 'still_inactive'),
    note: typeof member(payloadOf(answer), 'note') === 'string',
    unread: member(payloadOf(answer), 'worklist_unread'),
    text: answer.text,
  };
}

const classSource = (first: string, second: string) =>
  [
    `CLASS ${CLASS.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    METHODS first.',
    '    METHODS second.',
    '    METHODS third.',
    'ENDCLASS.',
    `CLASS ${CLASS.toLowerCase()} IMPLEMENTATION.`,
    '  METHOD first.',
    `    DATA lv_first TYPE ${first}.`,
    '  ENDMETHOD.',
    '  METHOD second.',
    `    DATA lv_second TYPE ${second}.`,
    '  ENDMETHOD.',
    '  METHOD third.',
    `    DATA lv_third TYPE ${second}.`,
    '  ENDMETHOD.',
    'ENDCLASS.',
    '',
  ].join('\n');

const changeClass = (first: string, second: string) =>
  prepared('UpdateClass', {
    class_name: CLASS,
    source_code: classSource(first, second),
    activate: false,
  });

const FIRST = { type: 'CLAS/OM/public', name: 'FIRST', parentName: CLASS };
const SECOND = { type: 'CLAS/OM/public', name: 'SECOND', parentName: CLASS };

liveSuite(['onprem'], 'What an activation leaves inactive (#500)', () => {
  after(deleteRecorded);

  it('a class: its chosen parts, one that is not listed, then the rest', async () => {
    await expectNameFree({ tool: 'GetClass', args: { class_name: CLASS } });
    await prepared('CreateClass', {
      class_name: CLASS,
      package_name: ownPackage(),
      description: DESCRIPTION,
    });
    recordCreated('DeleteClass', { class_name: CLASS });
    await changeClass('i', 'i');
    const whole = await activates([{ type: 'CLAS/OC', name: CLASS }]);
    assert.deepStrictEqual(whole.left, [], whole.text);

    await changeClass('string', 'string');
    // Where only methods would stay inactive SAP activates them too: the
    // macros, changed as well, keep the third method inactive.
    await prepared('UpdateLocalMacros', {
      class_name: CLASS,
      macros_code: 'DEFINE mcp_nothing.\nEND-OF-DEFINITION.\n',
    });
    // The answer speaks of the two parts alone: nothing of them is left.
    const parts = await activates([FIRST, SECOND]);
    assert.deepStrictEqual(parts.left, [], parts.text);

    // The first method is active now: SAP lists it no more.
    const refused = await livePrepare('ActivateObjects', { objects: [FIRST] });
    assert.equal(refused.isError, true, refused.text);
    assert.equal(member(payloadOf(refused), 'error'), 'not_in_worklist');
    assert.deepStrictEqual(
      shown(rows(refused, 'listed')),
      [
        `CLAS/OC ${CLASS} -`,
        `CLAS/OCN/macros ${CLASS} ${CLASS}`,
        `CLAS/OM/public THIRD ${CLASS}`,
      ],
      refused.text,
    );

    const rest = await activates(again(rows(refused, 'listed')));
    assert.deepStrictEqual(rest.left, [], rest.text);
    assert.equal(rest.note, false);
  });

  it('a part with an error: SAP says it, and the part stays inactive', async () => {
    await changeClass(NO_TYPE, 'string');
    const refused = await livePrepare('ActivateObjects', { objects: [FIRST] });
    assert.equal(refused.isError, true, refused.text);
    assert.ok(refused.text.toLowerCase().includes(NO_TYPE), refused.text);
    assert.deepStrictEqual(
      shown(rows(refused, 'still_inactive')),
      [`CLAS/OM/public FIRST ${CLASS}`],
      refused.text,
    );
    await changeClass('i', 'string');
  });

  it('compact: chosen parts, an error in one, and a method beside the text elements', async () => {
    /** Compact's activation of `parts`. */
    const compact = (parts: (typeof FIRST)[]) =>
      livePrepare('HandlerWrite', {
        action: 'activate',
        objects: parts.map(({ type, name, parentName }) => ({
          object_adt_type: type,
          object_name: name,
          parent_name: parentName,
        })),
      });
    await changeClass('d', 'd');
    await prepared('UpdateLocalMacros', {
      class_name: CLASS,
      macros_code: 'DEFINE mcp_other.\nEND-OF-DEFINITION.\n',
    });
    const parts = succeeded('two methods', await compact([FIRST, SECOND]));
    assert.equal(member(payloadOf(parts), 'activated'), true, parts.text);
    assert.equal(member(payloadOf(parts), 'run_id'), undefined, parts.text);
    assert.deepStrictEqual(rows(parts, 'still_inactive'), [], parts.text);

    await changeClass(NO_TYPE, 'd');
    const refused = await compact([FIRST]);
    assert.equal(refused.isError, true, refused.text);
    assert.ok(refused.text.toLowerCase().includes(NO_TYPE), refused.text);
    assert.deepStrictEqual(
      shown(rows(refused, 'still_inactive')),
      [`CLAS/OM/public FIRST ${CLASS}`],
      refused.text,
    );

    await changeClass('i', 'd');
    await prepared('UpdateTextElements', {
      object_kind: 'class',
      object_name: CLASS,
      symbols: [{ key: '001', text: 'First', max_length: 10 }],
      activate: false,
    });
    const texts = {
      type: 'PROG/PX',
      name: `${CLASS.padEnd(30, '=')}CP`,
      parentName: CLASS,
    };
    const both = await activates([FIRST, texts]);
    assert.deepStrictEqual(both.left, [], both.text);
    // The macros and the third method were not named: still in SAP's list.
    const again = await livePrepare('ActivateObjects', { objects: [FIRST] });
    assert.deepStrictEqual(
      shown(rows(again, 'listed')),
      [
        `CLAS/OC ${CLASS} -`,
        `CLAS/OCN/macros ${CLASS} ${CLASS}`,
        `CLAS/OM/public THIRD ${CLASS}`,
      ],
      again.text,
    );
  });

  it('a function group: alone it leaves its parts, whole nothing', async () => {
    await expectNameFree({
      tool: 'GetFunctionGroup',
      args: { function_group_name: GROUP },
    });
    await prepared('CreateFunctionGroup', {
      function_group_name: GROUP,
      package_name: ownPackage(),
      description: DESCRIPTION,
    });
    recordCreated('DeleteFunctionGroup', { function_group_name: GROUP });
    await prepared('CreateFunctionModule', {
      function_group_name: GROUP,
      function_module_name: MODULE,
      description: DESCRIPTION,
    });
    recordCreated('DeleteFunctionModule', {
      function_group_name: GROUP,
      function_module_name: MODULE,
    });
    await prepared('UpdateFunctionInclude', {
      function_group_name: GROUP,
      include_name: TOP,
      source_code: `FUNCTION-POOL ${GROUP.toLowerCase()}.\nDATA gv_top TYPE i.\n`,
      activate: false,
    });
    // Its main program is active already: SAP activates nothing and says no
    // word about the parts, which the answer names.
    const alone = await livePrepare('ActivateObjects', {
      objects: [{ type: 'FUGR/F', name: GROUP }],
    });
    assert.equal(alone.isError, true, alone.text);
    const left = rows(alone, 'still_inactive');
    assert.deepStrictEqual(
      shown(left),
      [
        `FUGR/F ${GROUP} -`,
        `FUGR/FF ${MODULE} ${GROUP}`,
        `FUGR/I ${TOP} ${GROUP}`,
      ],
      alone.text,
    );
    assert.equal(typeof member(payloadOf(alone), 'note'), 'string');

    const whole = await activates(again(left));
    assert.deepStrictEqual(whole.left, [], whole.text);
  });

  it('a program: alone it leaves its text elements, which are activated after it', async () => {
    await expectNameFree({
      tool: 'GetProgram',
      args: { program_name: PROGRAM },
    });
    await prepared('CreateProgram', {
      program_name: PROGRAM,
      package_name: ownPackage(),
      description: DESCRIPTION,
    });
    recordCreated('DeleteProgram', { program_name: PROGRAM });
    await prepared('UpdateProgram', {
      program_name: PROGRAM,
      source_code: `REPORT ${PROGRAM.toLowerCase()}.\nWRITE / text-001.\n`,
      activate: false,
    });
    await prepared('UpdateTextElements', {
      object_kind: 'program',
      object_name: PROGRAM,
      symbols: [{ key: '001', text: 'First', max_length: 10 }],
      activate: false,
    });
    const alone = await activates([{ type: 'PROG/P', name: PROGRAM }]);
    const TEXTS = `PROG/PX ${PROGRAM} ${PROGRAM}`;
    assert.deepStrictEqual(alone.left, [`PROG/P ${PROGRAM} -`, TEXTS]);
    assert.equal(alone.note, true);
    const texts = await activates([
      { type: 'PROG/PX', name: PROGRAM, parentName: PROGRAM },
    ]);
    assert.deepStrictEqual(texts.left, [], texts.text);

    // Source and text elements inactive together, activated in one call.
    await prepared('UpdateProgram', {
      program_name: PROGRAM,
      source_code: `REPORT ${PROGRAM.toLowerCase()}.\nWRITE: / text-001, 'x'.\n`,
      activate: false,
    });
    await prepared('UpdateTextElements', {
      object_kind: 'program',
      object_name: PROGRAM,
      symbols: [{ key: '001', text: 'Second', max_length: 10 }],
      activate: false,
    });
    const both = await activates([
      { type: 'PROG/P', name: PROGRAM },
      { type: 'PROG/PX', name: PROGRAM },
    ]);
    assert.deepStrictEqual(both.left, [], both.text);
  });
});
