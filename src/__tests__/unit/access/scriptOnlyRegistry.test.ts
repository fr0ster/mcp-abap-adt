/**
 * The registry carries the script view (script-only spec §5.6, §6): with no
 * script-only list and no ceiling it carries none, so the server builds one
 * map as today; with one, the model's groups and the script's differ by
 * what the list makes script-only, the implicit groups are filtered per
 * view, and a model ceiling cuts the model view alone.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { parseScriptOnlyEntry } from '../../../lib/access/deniedActions';
import { SCRIPT_MODEL_CEILING } from '../../../lib/access/toolAccess';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import { fullToolSet, registryOf } from '../../../lib/toolSet';

const NAME = 'test';
const scriptOnly = (...entries: string[]) =>
  entries.map((entry) => parseScriptOnlyEntry(entry, NAME));
const served = { dataTools: false };

const namesOf = (groups: readonly IHandlerGroup[]): string[] =>
  groups
    .flatMap((group) => group.getHandlers())
    .map((entry) => entry.toolDefinition.name);

describe('the registry and the script view', () => {
  it('no script view without a list', () => {
    const registry = registryOf(fullToolSet, 'stdio', served, [], {});
    assert.equal(registry.getScriptHandlerGroups(), undefined);
    assert.equal(registry.filterImplicitScriptGroups, undefined);
  });

  it('the views differ by the script-only tools', () => {
    const registry = registryOf(fullToolSet, 'stdio', served, [], {
      scriptOnlyActions: scriptOnly('GetClass'),
    });
    const model = new Set(namesOf(registry.getHandlerGroups()));
    const scriptGroups = registry.getScriptHandlerGroups();
    assert.notEqual(scriptGroups, undefined);
    const script = new Set(namesOf(scriptGroups ?? []));
    assert.equal(model.has('GetClass'), false);
    assert.equal(script.has('GetClass'), true);
    const difference = [
      ...[...model].filter((name) => !script.has(name)),
      ...[...script].filter((name) => !model.has(name)),
    ];
    assert.deepEqual(difference, ['GetClass']);
  });

  it('implicit groups per view', () => {
    const registry = registryOf(fullToolSet, 'stdio', served, [], {
      scriptOnlyActions: scriptOnly('ReadResource'),
    });
    const implicit = [new ResourceHandlersGroup(noConnectionContext())];
    const forScripts = registry.filterImplicitScriptGroups;
    const forModel = registry.filterImplicitGroups;
    assert.notEqual(forScripts, undefined);
    assert.notEqual(forModel, undefined);
    assert.equal(
      namesOf(forScripts?.(implicit) ?? []).includes('ReadResource'),
      true,
    );
    assert.equal(
      namesOf(forModel?.(implicit) ?? []).includes('ReadResource'),
      false,
    );
  });

  it('the ceiling reaches the registry', () => {
    const registry = registryOf(
      compactToolSet,
      'stdio',
      served,
      [],
      {},
      { modelCeiling: SCRIPT_MODEL_CEILING },
    );
    const set = namesOf(
      compactToolSet.groups(noConnectionContext(), 'stdio', served),
    );
    const model = namesOf(registry.getHandlerGroups());
    assert.notEqual(model.length, 0);
    assert.deepEqual(
      model,
      set.filter((name) => SCRIPT_MODEL_CEILING.has(name)),
    );
    assert.deepEqual(namesOf(registry.getScriptHandlerGroups() ?? []), set);
  });
});
