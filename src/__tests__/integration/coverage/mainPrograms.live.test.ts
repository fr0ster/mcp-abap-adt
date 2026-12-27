/**
 * An include's main programs, live, on both systems: `GetMainPrograms` and
 * compact `HandlerRead` `INCLUDE` `part: 'main_programs'` read the main
 * programs of a delivered include the configuration names
 * (`include_main_programs`, case `delivered_include`), read only — nothing
 * is created. Both tables list `mainPrograms` on `PROG/I` (interfaces-adt
 * 34.2.0; measured on ABAP cloud, 2026-11-29).
 *
 * What it asserts is what the system answered: at least one main program,
 * each with a type and a name, and the compact part answering the same list.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { liveCall, liveSuite } from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import { member, succeeded } from './ownObjects';

/**
 * The main programs of a terse answer (the default): `type\tname` rows
 * under the `# include` line and the header.
 */
function mainProgramsOf(text: string): string[][] {
  const lines = text.split('\n');
  const header = lines.indexOf('type\tname');
  return header < 0
    ? []
    : lines
        .slice(header + 1)
        .filter((line) => line !== '')
        .map((line) => line.split('\t'));
}

liveSuite(['onprem', 'cloud'], "An include's main programs", () => {
  it('GetMainPrograms and HandlerRead part main_programs answer the same main programs', async () => {
    const name = member(
      getTestCase('include_main_programs', 'delivered_include')?.params,
      'include_name',
    );
    if (typeof name !== 'string' || name === '') {
      skipRunningTest(
        'include_main_programs.test_cases[name=delivered_include].params.include_name is not set',
      );
      return;
    }
    const listed = await liveCall('GetMainPrograms', { include_name: name });
    const programs = mainProgramsOf(succeeded('GetMainPrograms', listed).text);
    assert.ok(programs.length > 0, listed.text);
    for (const [type, program] of programs) {
      assert.ok(type, listed.text);
      assert.ok(program, listed.text);
    }

    const compact = await liveCall('HandlerRead', {
      object_type: 'INCLUDE',
      part: 'main_programs',
      object_name: name,
    });
    assertEquals(
      mainProgramsOf(succeeded('HandlerRead main_programs', compact).text),
      programs,
    );
  });
});
