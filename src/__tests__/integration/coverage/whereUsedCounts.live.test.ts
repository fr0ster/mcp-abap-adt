/**
 * GetWhereUsed's distinct-object counts (#462), live, on premise: objects of
 * the run with counts known before the call, never counted from SAP's own
 * answer — an independent count would be a second copy of the code under
 * test and could share its error.
 *
 * The run creates, in `$TMP`, a function group with one function module,
 * a class calling the module from three of its methods (one object, three
 * usage rows: SAP lists each method usage untyped, its class only as the
 * `parentUri` node, and the tool resolves each to the class), and two
 * programs calling it once each (two objects). The where-used of the module
 * then answers `objects` 3, `by_type` `CLAS/OC` {1 object, 3 rows} and
 * `PROG/P` {2 objects, 2 rows}, nothing unidentified and nothing untyped;
 * the terse text carries the same numbers as its count heads.
 *
 * Every object's name is read free first and recorded for cleanup before
 * its create; `after` deletes them (the callers before the module, the
 * group last) and reads each absent. ABAP Cloud has no programs to create,
 * so the suite runs on premise only.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { TOOL_DEFINITION as GetWhereUsed } from '../../../handlers/system/readonly/handleGetWhereUsed';
import { assertCountsAddUp, countedTotals } from '../../helpers/objectCounts';
import {
  assertTerseText,
  checkedAnswer,
} from '../../unit/structuredAnswers/checkAnswer';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  type LiveRead,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { terseOf } from '../helpers/terseAnswer';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const GROUP = `ZMCP_WU${SUFFIX}`;
const MODULE = `Z_MCP_WU_${SUFFIX}`;
const CLASS = `ZCL_MCP_WU_${SUFFIX}`;
const PROGRAMS = [`ZMCP_WU_${SUFFIX}_A`, `ZMCP_WU_${SUFFIX}_B`] as const;
const PACKAGE = '$TMP';

/** The answer, or the case fails naming the step and what was answered. */
function succeeded(step: string, answer: LiveAnswer): LiveAnswer {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return answer;
}

/**
 * The function module is in no group: a repository search for its name
 * answers no hit (its read answers no `404` while it is absent, measured on
 * premise — `outline.live.test.ts`).
 */
async function expectNoModule(): Promise<void> {
  const answer = succeeded(
    `SearchObject ${MODULE}`,
    await livePrepare('SearchObject', {
      object_name: MODULE,
      object_type: 'FUNC',
    }),
  );
  if (answer.text.includes(MODULE)) {
    throw new Error(`the function module ${MODULE} exists: ${answer.text}`);
  }
}

/** Creates an object after its name was read free, recorded for cleanup first. */
async function create(
  free: LiveRead,
  remove: { tool: string; args: Record<string, unknown> },
  createTool: string,
  createArgs: Record<string, unknown>,
): Promise<void> {
  await expectNameFree(free);
  recordCreated(remove.tool, remove.args);
  succeeded(createTool, await livePrepare(createTool, createArgs));
}

/** A statement calling the module. */
const CALL = `    CALL FUNCTION '${MODULE}'.`;

/** The class: three methods, each calling the module once. */
const CLASS_SOURCE = [
  `CLASS ${CLASS.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  '    METHODS first_call.',
  '    METHODS second_call.',
  '    METHODS third_call.',
  'ENDCLASS.',
  `CLASS ${CLASS.toLowerCase()} IMPLEMENTATION.`,
  '  METHOD first_call.',
  CALL,
  '  ENDMETHOD.',
  '  METHOD second_call.',
  CALL,
  '  ENDMETHOD.',
  '  METHOD third_call.',
  CALL,
  '  ENDMETHOD.',
  'ENDCLASS.',
].join('\n');

/** A program calling the module once. */
function programSource(name: string): string {
  return [`REPORT ${name.toLowerCase()}.`, 'START-OF-SELECTION.', CALL].join(
    '\n',
  );
}

liveSuite(
  ['onprem'],
  'GetWhereUsed counts the distinct objects of objects with known counts',
  () => {
    after(async () => {
      await deleteRecorded();
      for (const name of PROGRAMS) {
        await expectAbsent({
          tool: 'GetProgram',
          args: { program_name: name },
        });
      }
      await expectAbsent({ tool: 'GetClass', args: { class_name: CLASS } });
      await expectNoModule();
      await expectAbsent({
        tool: 'GetFunctionGroup',
        args: { function_group_name: GROUP },
      });
    });

    it('a module called from three methods of one class and from two programs: 3 objects, CLAS/OC {1, 3}, PROG/P {2, 2}', async () => {
      await expectNoModule();
      await create(
        { tool: 'GetFunctionGroup', args: { function_group_name: GROUP } },
        { tool: 'DeleteFunctionGroup', args: { function_group_name: GROUP } },
        'CreateFunctionGroup',
        {
          function_group_name: GROUP,
          package_name: PACKAGE,
          description: 'MCP where-used counts live case',
        },
      );
      recordCreated('DeleteFunctionModule', {
        function_module_name: MODULE,
        function_group_name: GROUP,
      });
      succeeded(
        'CreateFunctionModule',
        await livePrepare('CreateFunctionModule', {
          function_group_name: GROUP,
          function_module_name: MODULE,
          description: 'MCP where-used counts live case',
        }),
      );
      succeeded(
        'UpdateFunctionModule',
        await livePrepare('UpdateFunctionModule', {
          function_group_name: GROUP,
          function_module_name: MODULE,
          source_code: `FUNCTION ${MODULE.toLowerCase()}.\nENDFUNCTION.`,
          activate: true,
        }),
      );

      await create(
        { tool: 'GetClass', args: { class_name: CLASS } },
        { tool: 'DeleteClass', args: { class_name: CLASS } },
        'CreateClass',
        {
          class_name: CLASS,
          package_name: PACKAGE,
          description: 'MCP where-used counts live case',
        },
      );
      succeeded(
        'UpdateClass',
        await livePrepare('UpdateClass', {
          class_name: CLASS,
          source_code: CLASS_SOURCE,
          activate: true,
        }),
      );

      for (const name of PROGRAMS) {
        await create(
          { tool: 'GetProgram', args: { program_name: name } },
          { tool: 'DeleteProgram', args: { program_name: name } },
          'CreateProgram',
          {
            program_name: name,
            package_name: PACKAGE,
            description: 'MCP where-used counts live case',
          },
        );
        succeeded(
          'UpdateProgram',
          await livePrepare('UpdateProgram', {
            program_name: name,
            source_code: programSource(name),
            activate: true,
          }),
        );
      }

      const answered = await liveCall('GetWhereUsed', {
        object_type: 'FUGR/FF',
        object_name: `${GROUP}|${MODULE}`,
        detail: 'terse',
        background: false,
      });
      const used = succeeded('GetWhereUsed FUGR/FF', answered);
      // At terse the structured answer is the terse text.
      assertTerseText(used);
      const typedAnswer = await liveCall('GetWhereUsed', {
        object_type: 'FUGR/FF',
        object_name: `${GROUP}|${MODULE}`,
        detail: 'medium',
        background: false,
      });
      const typed = succeeded('GetWhereUsed FUGR/FF medium', typedAnswer);

      // The structured totals (medium): the numbers known before the call.
      const { answer } = await checkedAnswer(GetWhereUsed.outputSchema, typed);
      assert.ok(
        answer.kind === 'answer' && answer.detail !== 'terse',
        used.text,
      );
      const query = answer.data.queries[0];
      assert.ok(query, used.text);
      const totals = countedTotals(query.totals);
      assert.deepStrictEqual(
        {
          objects: totals.objects,
          unidentified: totals.unidentified,
          by_type: totals.by_type,
          untyped: totals.untyped,
        },
        {
          objects: 3,
          unidentified: 0,
          by_type: {
            'CLAS/OC': { objects: 1, usage_rows: 3, unidentified: 0 },
            'PROG/P': { objects: 2, usage_rows: 2, unidentified: 0 },
          },
          untyped: undefined,
        },
        used.text,
      );
      assertCountsAddUp(totals);

      // The terse text: the same numbers, as its count heads.
      assert.deepStrictEqual(
        terseOf(used.text).heads.filter(([key]) =>
          ['objects', 'unidentified', 'by_type', 'untyped'].includes(key),
        ),
        [
          ['objects', '3'],
          ['unidentified', '0'],
          ['by_type', 'CLAS/OC objects 1 usage_rows 3 unidentified 0'],
          ['by_type', 'PROG/P objects 2 usage_rows 2 unidentified 0'],
        ],
        used.text,
      );
    });
  },
  { structuredStdio: true },
);
