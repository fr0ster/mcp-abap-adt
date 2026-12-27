/**
 * Compact `HandlerScript` (compact regroup, spec §7, D9): one tool by
 * `action` for the script runs and the background runs. Its actions are the
 * mapping's, each with the facts the matrix takes them from; each action
 * takes only its own fields; a script calls `run` alone; the launcher keeps
 * the script-run actions only with an owner of script runs and the
 * background-run actions only with a keeper of them; `run` answers a list,
 * one program a list of one. Runs on fakes; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  parseAllowedEntry,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import { toolAccess } from '../../../lib/access/toolAccess';
import { ACTION_FACTS } from '../../../lib/compact/actionFacts';
import {
  CompactScriptHandlersGroup,
  compactScriptEntries,
  servedScriptActions,
} from '../../../lib/compact/scriptRuns/group';
import {
  handlerScriptDefinition,
  SCRIPT_ACTIONS,
  SCRIPT_RUN_ACTIONS,
} from '../../../lib/compact/scriptRuns/handleHandlerScript';
import { readOnlyHintOf } from '../../../lib/config/readOnlyHint';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { scriptExcludedAction } from '../../../lib/scriptRuns/eligibility';
import type { ScriptRunTools } from '../../../lib/scriptRuns/port';

const [entry] = compactScriptEntries('all');
assert.ok(entry !== undefined);

/** The action enum of `schema`. */
function actionsOf(schema: z.ZodObject): readonly string[] {
  const field = schema.shape.action;
  return field instanceof z.ZodEnum ? field.options.map(String) : [];
}

describe('HandlerScript', () => {
  it('serves the actions of the mapping, each with its facts', () => {
    assert.equal(entry.toolDefinition.name, 'HandlerScript');
    assert.deepEqual(actionsOf(entry.toolDefinition.inputSchema), [
      'run',
      'stop',
      'get',
      'list',
      'run_get',
      'run_list',
      'run_discard',
    ]);
    const facts = ACTION_FACTS.get('HandlerScript');
    assert.ok(facts !== undefined);
    for (const action of SCRIPT_ACTIONS) {
      assert.ok(facts.has(action), action);
    }
  });

  it('is not hinted where it serves a write; a read-only narrowing is', () => {
    assert.equal(entry.toolDefinition.readOnlyHint, undefined);
    assert.equal(
      handlerScriptDefinition(['get', 'list', 'run_get', 'run_list'])
        .readOnlyHint,
      true,
    );
    // The read-only set's run is marked as core marks it, beside reads alone.
    assert.equal(
      handlerScriptDefinition(['run', 'get'], true).readOnlyHint,
      true,
    );
    assert.equal(
      handlerScriptDefinition(['run', 'stop'], true).readOnlyHint,
      undefined,
    );
    assert.equal(handlerScriptDefinition(['run']).readOnlyHint, undefined);
  });

  it('takes only the fields of its action, and requires what the action needs', () => {
    const schema = entry.toolDefinition.inputSchema;
    const runs = [{ script: 'return 1;' }];
    assert.ok(schema.safeParse({ action: 'run', runs }).success);
    assert.ok(schema.safeParse({ action: 'run', runs, wait: false }).success);
    assert.ok(schema.safeParse({ action: 'list' }).success);
    assert.ok(schema.safeParse({ action: 'get', handle: 'h' }).success);
    assert.ok(schema.safeParse({ action: 'run_get', run_handle: 'r' }).success);
    for (const refused of [
      { action: 'run' },
      { action: 'run', runs: [] },
      { action: 'run', runs: [{}] },
      { action: 'get' },
      { action: 'stop' },
      { action: 'run_get' },
      { action: 'run_discard' },
      { action: 'list', handle: 'h' },
      { action: 'run_list', run_handle: 'r' },
      { action: 'get', handle: 'h', runs },
      { action: 'nothing' },
    ]) {
      assert.equal(
        schema.safeParse(refused).success,
        false,
        JSON.stringify(refused),
      );
    }
  });

  it('leaves out a field only a closed action takes', () => {
    const shape = handlerScriptDefinition(['run_get', 'run_list']).inputSchema
      .shape;
    assert.deepEqual(Object.keys(shape).sort(), ['action', 'run_handle']);
  });

  it('lets a script call run alone', () => {
    assert.equal(entry.scriptRunStart, true);
    assert.equal(scriptExcludedAction('HandlerScript', 'run'), undefined);
    for (const action of ['stop', 'get', 'list', 'find']) {
      assert.equal(scriptExcludedAction('HandlerScript', action), 'script');
    }
    for (const action of ['run_get', 'run_list', 'run_discard']) {
      assert.equal(
        scriptExcludedAction('HandlerScript', action),
        'background_runs',
      );
    }
  });

  it('in the reads scope: tagged read-only, hinted only where every action is run or a read', () => {
    const hintOf = (actions: Parameters<typeof handlerScriptDefinition>[0]) =>
      readOnlyHintOf(handlerScriptDefinition(actions, true), undefined);
    assert.ok(
      handlerScriptDefinition(SCRIPT_ACTIONS, true).description.startsWith(
        '[read-only] ',
      ),
    );
    // stop and run_discard change the server's state: no hint with them.
    assert.equal(hintOf(SCRIPT_ACTIONS), false);
    assert.equal(hintOf(SCRIPT_RUN_ACTIONS), false);
    assert.equal(hintOf(['run_discard']), false);
    assert.equal(hintOf(['run', 'get', 'list']), true);
    assert.equal(hintOf(['run']), true);
  });

  it('keeps the reads scope through the access narrowing', () => {
    const group = new CompactScriptHandlersGroup(
      noConnectionContext(),
      'reads',
    );
    for (const access of [
      toolAccess([], {
        allowedActions: [parseAllowedEntry('HandlerScript.run', 'test')],
      }),
      toolAccess(
        ['stop', 'run_discard'].map((action) =>
          parseDeniedEntry(`HandlerScript.${action}`, 'test'),
        ),
      ),
    ]) {
      const [narrowed] = access
        .forModel([group])
        .flatMap((each) => each.getHandlers());
      assert.ok(narrowed !== undefined);
      const definition = narrowed.toolDefinition;
      assert.ok(definition.description.startsWith('[read-only] '));
      assert.equal(readOnlyHintOf(definition, undefined), true);
    }
  });

  it('serves the actions of the owners there are', () => {
    const both = servedScriptActions(entry, {
      scriptRuns: true,
      backgroundRuns: true,
    });
    assert.equal(both, entry);
    assert.equal(
      servedScriptActions(entry, { scriptRuns: false, backgroundRuns: false }),
      undefined,
    );
    const scripts = servedScriptActions(entry, {
      scriptRuns: true,
      backgroundRuns: false,
    });
    assert.ok(scripts !== undefined);
    assert.deepEqual(actionsOf(scripts.toolDefinition.inputSchema), [
      'run',
      'stop',
      'get',
      'list',
    ]);
    const background = servedScriptActions(entry, {
      scriptRuns: false,
      backgroundRuns: true,
    });
    assert.ok(background !== undefined);
    assert.deepEqual(actionsOf(background.toolDefinition.inputSchema), [
      'run_get',
      'run_list',
      'run_discard',
    ]);
    // An action left out is refused before the handler.
    return assert.rejects(
      background.call(noConnectionContext(), { action: 'list' }),
      /HandlerScript/,
    );
  });

  it('answers run with wait false as a list of each start, one program a list of one', async () => {
    const started: string[] = [];
    const scriptRuns: ScriptRunTools = {
      start: async (script) => {
        started.push(script);
        return {
          handle: `h${started.length}`,
          state: 'running',
          started_at: '2026-12-26T00:00:00.000Z',
          ended: () => new Promise(() => {}),
        };
      },
      get: () => Promise.reject(new Error('not asked')),
      list: () => Promise.reject(new Error('not asked')),
      stop: () => Promise.reject(new Error('not asked')),
    };
    const context: HandlerContext = { ...noConnectionContext(), scriptRuns };
    const answer = await entry.call(context, {
      action: 'run',
      runs: [{ script: 'return 1;' }],
      wait: false,
    });
    const text = answer.content?.[0];
    assert.ok(text !== undefined && text.type === 'text');
    assert.deepEqual(JSON.parse(text.text ?? 'null'), {
      runs: [
        {
          handle: 'h1',
          state: 'running',
          started_at: '2026-12-26T00:00:00.000Z',
        },
      ],
    });
    assert.deepEqual(started, ['return 1;']);
  });
});
