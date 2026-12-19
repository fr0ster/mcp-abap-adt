/**
 * The profile `tiny` over a set (`tinyProfileOptions`), and a ceiling of an
 * embedder's own: `registryOf` and `restrictedStart` serve the set under the
 * options given, and whole without any.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import {
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf,
  restrictedStart,
  type ServedTransport,
  type ToolAccessOptions,
  type ToolSet,
  tinyProfileOptions,
} from '../../../lib/toolSet';

const served = { dataTools: false };

const namesOf = (groups: readonly IHandlerGroup[]): string[] =>
  groups
    .flatMap((group) => group.getHandlers())
    .map((entry) => entry.toolDefinition.name)
    .sort();

/** The model's tools of `set` on `transport` under `options`, by both ways in. */
function modelOf(
  set: ToolSet,
  transport: ServedTransport,
  options: ToolAccessOptions | undefined,
): string[] {
  const names = namesOf(
    registryOf(
      set,
      transport,
      served,
      [],
      undefined,
      options,
    ).getHandlerGroups(),
  );
  assert.deepEqual(
    namesOf(
      restrictedStart(
        set,
        transport,
        served,
        undefined,
        false,
        options,
      ).registry.getHandlerGroups(),
    ),
    names,
  );
  return names;
}

/** The script-run tools a core set's groups carry (resources come beside them). */
const RUN_TOOLS = ['GetScriptRun', 'RunScript', 'RunScripts', 'StopScript'];

describe('a set under a model ceiling', () => {
  it('tiny serves its tools alone, a deny of RunScripts included', () => {
    for (const set of [fullToolSet, fullReadOnlyToolSet]) {
      const tiny = tinyProfileOptions('stdio');
      assert.deepEqual(modelOf(set, 'stdio', tiny), RUN_TOOLS);
      assert.deepEqual(
        namesOf(
          registryOf(
            set,
            'stdio',
            served,
            [parseDeniedEntry('RunScripts', 'deny')],
            undefined,
            tiny,
          ).getHandlerGroups(),
        ),
        RUN_TOOLS,
      );
    }
  });

  it('tiny on http: its tools and the long session', () => {
    assert.deepEqual(
      modelOf(fullToolSet, 'http', tinyProfileOptions('http')),
      [...RUN_TOOLS, 'SessionClose', 'SessionOpen'].sort(),
    );
  });

  it('the script view is the whole set under the lists', () => {
    const scripts = registryOf(
      fullToolSet,
      'stdio',
      served,
      [],
      undefined,
      tinyProfileOptions('stdio'),
    ).getScriptHandlerGroups();
    assert.ok(scripts !== undefined);
    assert.ok(namesOf(scripts).includes('GetClass'));
  });

  it('the start line counts the ceiling’s tools the set serves: 9 on stdio, 11 on http', () => {
    for (const [transport, count] of [
      ['stdio', 9],
      ['http', 11],
    ] as const) {
      assert.equal(
        restrictedStart(
          fullToolSet,
          transport,
          served,
          undefined,
          true,
          tinyProfileOptions(transport),
        ).startLine,
        `[MCP] Access restrictions: model ceiling ${count}`,
      );
    }
  });

  it('an embedder’s own ceiling is served as given', () => {
    assert.deepEqual(
      modelOf(fullToolSet, 'stdio', { modelCeiling: new Set(['GetClass']) }),
      ['GetClass'],
    );
  });

  it('with no ceiling a set is served whole', () => {
    for (const options of [undefined, {}, { modelCeiling: undefined }]) {
      assert.ok(modelOf(fullToolSet, 'stdio', options).includes('GetClass'));
    }
  });
});
