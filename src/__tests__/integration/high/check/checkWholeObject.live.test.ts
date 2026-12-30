/**
 * #498, live on premise: a syntax check without `version`, and with
 * `inactive`, of an object made of several — a program with an include, a
 * function group.
 *
 * - Everything active: no error. Before the fix SAP checked an empty text
 *   and answered "The REPORT/PROGRAM statement is missing, or the program
 *   type is INCLUDE."
 * - An error in a part the caller has inactive is reported: the program's
 *   own source, the group's main program, and its TOP include beside an
 *   active main program. `active` misses the error of a main program.
 * - The answer names no version, `active` included; where none was sent it
 *   says that SAP chose it.
 *
 * Each through core (`CheckProgram`, `CheckFunctionGroup`) and compact
 * (`HandlerTest` syntax). Own objects in `$TMP`, deleted at the end.
 *
 * The checks go through `livePrepare`, which records no coverage: the four
 * keys are in `coverage-debt.json`, and a `liveCall` of a key without its
 * ledger row is refused by the coverage guard. This test pays none of it.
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
const PROGRAM = `ZMCP_CP${RUN}`;
const INCLUDE = `ZMCP_CI${RUN}`;
const GROUP = `ZMCP_C${RUN}`;
const MODULE = `Z_MCP_CF_${RUN}`;
const TOP = `L${GROUP}TOP`;
const MAIN = `SAPL${GROUP}`;
const DESCRIPTION = 'MCP check of a whole object';
/** A type that exists nowhere: SAP names it in its error. */
const NO_TYPE = `zz_no_type_${RUN.toLowerCase()}`;

/** What a check answered: whether it ran, the version it names, its errors. */
function checked(step: string, answer: LiveAnswer) {
  const payload = payloadOf(succeeded(step, answer));
  const messages = member(payload, 'messages');
  return {
    ran: member(payload, 'ran'),
    version: member(payload, 'version'),
    chosenBy: member(payload, 'version_chosen_by'),
    errors: (Array.isArray(messages) ? messages : [])
      .filter((message) => member(message, 'type') === 'E')
      .map((message) => String(member(message, 'text'))),
  };
}

const RAN = { ran: true, version: undefined };
/** No error of a check that named no version, and of one of `active`. */
const CLEAN = { ...RAN, chosenBy: 'SAP', errors: [] };
const CLEAN_ACTIVE = { ...RAN, chosenBy: undefined, errors: [] };

/** The check reports one error, SAP's, naming the type that is missing. */
function reportsTheType(step: string, answer: LiveAnswer): void {
  const { errors, ...rest } = checked(step, answer);
  assert.deepStrictEqual(rest, { ...RAN, chosenBy: 'SAP' });
  assert.equal(errors.length, 1, `${step}: ${JSON.stringify(errors)}`);
  assert.ok(errors[0]?.toLowerCase().includes(NO_TYPE), errors[0]);
}

const programSource = (type: string) =>
  `REPORT ${PROGRAM.toLowerCase()}.\nINCLUDE ${INCLUDE.toLowerCase()}.\nDATA gv_main TYPE ${type}.\n`;
const topSource = (type: string) =>
  `FUNCTION-POOL ${GROUP.toLowerCase()}.\nDATA gv_top TYPE ${type}.\n`;

const prepared = async (tool: string, args: Record<string, unknown>) =>
  succeeded(tool, await livePrepare(tool, args));

/** The caller's worklist names nothing of `name`: every part of it is active. */
async function nothingInactive(
  name: string,
  activation: LiveAnswer,
): Promise<void> {
  const listed = await prepared('GetInactiveObjects', { detail: 'raw' });
  const ours = listed.text
    .split('<ioc:entry')
    .filter((entry) => entry.toUpperCase().includes(name));
  assert.deepStrictEqual(ours, [], `activated: ${activation.text}`);
}

liveSuite(['onprem'], 'A syntax check of what the caller sees (#498)', () => {
  after(deleteRecorded);

  it('a program: clean when active, the error of its inactive source', async () => {
    const package_name = ownPackage();
    await expectNameFree({
      tool: 'GetProgram',
      args: { program_name: PROGRAM },
    });
    await expectNameFree({
      tool: 'GetInclude',
      args: { include_name: INCLUDE },
    });
    await prepared('CreateInclude', {
      include_name: INCLUDE,
      package_name,
      description: DESCRIPTION,
    });
    recordCreated('DeleteInclude', { include_name: INCLUDE });
    await prepared('CreateProgram', {
      program_name: PROGRAM,
      package_name,
      description: DESCRIPTION,
    });
    recordCreated('DeleteProgram', { program_name: PROGRAM });
    await prepared('UpdateInclude', {
      include_name: INCLUDE,
      source_code: 'FORM mcp_inc.\n  DATA lv_inc TYPE i.\nENDFORM.\n',
      activate: false,
    });
    await prepared('UpdateProgram', {
      program_name: PROGRAM,
      source_code: programSource('i'),
      activate: false,
    });
    const activation = await prepared('ActivateObjects', {
      objects: [
        { name: PROGRAM, type: 'PROG/P' },
        { name: INCLUDE, type: 'PROG/I' },
      ],
    });
    await nothingInactive(PROGRAM, activation);
    await nothingInactive(INCLUDE, activation);

    const sound = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
      version: 'inactive',
    });
    assert.deepStrictEqual(checked('inactive', sound), CLEAN);
    const soundDefault = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
    });
    assert.deepStrictEqual(checked('default', soundDefault), CLEAN);
    const soundActive = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
      version: 'active',
    });
    assert.deepStrictEqual(checked('active', soundActive), CLEAN_ACTIVE);
    const soundCompact = await livePrepare('HandlerTest', {
      action: 'syntax',
      object_type: 'PROGRAM',
      object_name: PROGRAM,
      version: 'inactive',
    });
    assert.deepStrictEqual(checked('HandlerTest', soundCompact), CLEAN);

    await prepared('UpdateProgram', {
      program_name: PROGRAM,
      source_code: programSource(NO_TYPE),
      activate: false,
    });
    const broken = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
      version: 'inactive',
    });
    reportsTheType('inactive', broken);
    const missed = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
      version: 'active',
    });
    assert.deepStrictEqual(checked('active', missed), CLEAN_ACTIVE);
    const brokenDefault = await livePrepare('CheckProgram', {
      program_name: PROGRAM,
    });
    reportsTheType('default', brokenDefault);
    const brokenCompact = await livePrepare('HandlerTest', {
      action: 'syntax',
      object_type: 'PROGRAM',
      object_name: PROGRAM,
    });
    reportsTheType('HandlerTest', brokenCompact);
  });

  it('a function group: clean when active, the error of its inactive TOP', async () => {
    const package_name = ownPackage();
    await expectNameFree({
      tool: 'GetFunctionGroup',
      args: { function_group_name: GROUP },
    });
    await prepared('CreateFunctionGroup', {
      function_group_name: GROUP,
      package_name,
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
      source_code: topSource('i'),
      activate: false,
    });
    const activation = await prepared('ActivateObjects', {
      objects: [
        { name: GROUP, type: 'FUGR/F' },
        { name: MAIN, type: 'FUGR/I', parentName: GROUP },
        { name: TOP, type: 'FUGR/I', parentName: GROUP },
        { name: MODULE, type: 'FUGR/FF', parentName: GROUP },
      ],
    });
    await nothingInactive(GROUP, activation);

    const sound = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
      version: 'inactive',
    });
    assert.deepStrictEqual(checked('inactive', sound), CLEAN);
    const soundDefault = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
    });
    assert.deepStrictEqual(checked('default', soundDefault), CLEAN);
    const soundActive = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
      version: 'active',
    });
    assert.deepStrictEqual(checked('active', soundActive), CLEAN_ACTIVE);
    const soundCompact = await livePrepare('HandlerTest', {
      action: 'syntax',
      object_type: 'FUNCTION_GROUP',
      object_name: GROUP,
      version: 'inactive',
    });
    assert.deepStrictEqual(checked('HandlerTest', soundCompact), CLEAN);

    const main = await prepared('GetFunctionInclude', {
      function_group_name: GROUP,
      include_name: MAIN,
    });
    const mainSource = member(payloadOf(main), 'source');
    assert.equal(typeof mainSource, 'string', main.text);
    await prepared('UpdateFunctionInclude', {
      function_group_name: GROUP,
      include_name: MAIN,
      source_code: `${mainSource}\nDATA gv_main TYPE ${NO_TYPE}.\n`,
      activate: false,
    });
    const brokenMain = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
    });
    reportsTheType('main program, default', brokenMain);
    await prepared('UpdateFunctionInclude', {
      function_group_name: GROUP,
      include_name: MAIN,
      source_code: `${mainSource}`,
      activate: false,
    });

    await prepared('UpdateFunctionInclude', {
      function_group_name: GROUP,
      include_name: TOP,
      source_code: topSource(NO_TYPE),
      activate: false,
    });
    const broken = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
      version: 'inactive',
    });
    reportsTheType('inactive', broken);
    const brokenDefault = await livePrepare('CheckFunctionGroup', {
      function_group_name: GROUP,
    });
    reportsTheType('default', brokenDefault);
    const brokenCompact = await livePrepare('HandlerTest', {
      action: 'syntax',
      object_type: 'FUNCTION_GROUP',
      object_name: GROUP,
    });
    reportsTheType('HandlerTest', brokenCompact);
  });
});
