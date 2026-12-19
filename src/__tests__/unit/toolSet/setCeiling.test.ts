/**
 * A set's own model ceiling reaches every caller (tiny design, "Code"):
 * `registryOf` and `restrictedStart` serve a ceiling-carrying set under its
 * ceiling when no option is given — so an embedder gets
 * it as the stdio and HTTP launchers do — and an explicit option wins.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import {
  fullToolSet,
  registryOf,
  restrictedStart,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../lib/toolSet';

const served = { dataTools: false };

const namesOf = (groups: readonly IHandlerGroup[]): string[] =>
  groups
    .flatMap((group) => group.getHandlers())
    .map((entry) => entry.toolDefinition.name)
    .sort();

/** The script-run tools a core set's groups carry (resources come beside them). */
const RUN_TOOLS = ['GetScriptRun', 'RunScript', 'RunScripts', 'StopScript'];

describe("a set's model ceiling, with no option given", () => {
  it('registryOf(tinyToolSet) serves the ceiling alone, a deny of RunScripts taking it out', () => {
    for (const set of [tinyToolSet, tinyReadOnlyToolSet]) {
      assert.deepEqual(
        namesOf(registryOf(set, 'stdio', served).getHandlerGroups()),
        RUN_TOOLS,
      );
      assert.deepEqual(
        namesOf(
          registryOf(set, 'stdio', served, [
            parseDeniedEntry('RunScripts', 'deny'),
          ]).getHandlerGroups(),
        ),
        RUN_TOOLS.filter((name) => name !== 'RunScripts'),
      );
    }
  });

  it('registryOf(tinyHttpToolSet) on http: the ceiling and the long session', () => {
    assert.deepEqual(
      namesOf(registryOf(tinyHttpToolSet, 'http', served).getHandlerGroups()),
      [...RUN_TOOLS, 'SessionClose', 'SessionOpen'].sort(),
    );
  });

  it('the script view is the whole set under the lists', () => {
    const scripts = registryOf(
      tinyToolSet,
      'stdio',
      served,
    ).getScriptHandlerGroups();
    assert.ok(scripts !== undefined);
    assert.ok(namesOf(scripts).includes('GetClass'));
  });

  it('restrictedStart(tinyToolSet) applies and names it', () => {
    const start = restrictedStart(tinyToolSet, 'stdio', served);
    assert.deepEqual(namesOf(start.registry.getHandlerGroups()), RUN_TOOLS);
  });

  it('the start line counts the ceiling’s tools the set serves: 9 on stdio, 11 on http', () => {
    assert.equal(
      restrictedStart(tinyToolSet, 'stdio', served, undefined, true).startLine,
      '[MCP] Access restrictions: model ceiling 9',
    );
    assert.equal(
      restrictedStart(tinyHttpToolSet, 'http', served, undefined, true)
        .startLine,
      '[MCP] Access restrictions: model ceiling 11',
    );
  });

  it('an explicit option wins over the set’s ceiling', () => {
    const ceiling = { modelCeiling: new Set(['GetClass']) };
    assert.deepEqual(
      namesOf(
        registryOf(
          tinyToolSet,
          'stdio',
          served,
          [],
          undefined,
          ceiling,
        ).getHandlerGroups(),
      ),
      ['GetClass'],
    );
    assert.deepEqual(
      namesOf(
        restrictedStart(
          tinyToolSet,
          'stdio',
          served,
          undefined,
          false,
          ceiling,
        ).registry.getHandlerGroups(),
      ),
      ['GetClass'],
    );
  });

  it('an explicit option with no ceiling keeps the set’s ceiling', () => {
    for (const explicit of [{}, { modelCeiling: undefined }]) {
      assert.deepEqual(
        namesOf(
          registryOf(
            tinyToolSet,
            'stdio',
            served,
            [],
            undefined,
            explicit,
          ).getHandlerGroups(),
        ),
        RUN_TOOLS,
      );
      assert.deepEqual(
        namesOf(
          restrictedStart(
            tinyToolSet,
            'stdio',
            served,
            undefined,
            false,
            explicit,
          ).registry.getHandlerGroups(),
        ),
        RUN_TOOLS,
      );
    }
  });

  it('a set with no ceiling is served whole', () => {
    assert.ok(
      namesOf(
        registryOf(fullToolSet, 'stdio', served).getHandlerGroups(),
      ).includes('GetClass'),
    );
  });
});
