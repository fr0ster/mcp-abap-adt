/**
 * The facts a compact registration's `readOnlyHint` is decided by (M6): each
 * action's `read` and `ordered`, the hint of the actions a group serves, and
 * the narrowed definition carrying it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { ABAPGIT_ACTIONS } from '../../../lib/compact/abapGit/definitions';
import { ACTION_FACTS, hintOfActions } from '../../../lib/compact/actionFacts';
import { BATCH_ACTIONS } from '../../../lib/compact/batch/handleHandlerBatch';
import {
  FEED_ACTIONS,
  TRANSPORT_ACTIONS,
} from '../../../lib/compact/compactSchemas';
import { DEBUG_ACTIONS } from '../../../lib/compact/debug/actions';
import { SESSION_ACTIONS } from '../../../lib/compact/session/handleHandlerSession';
import { readOnlyHintOf } from '../../../lib/config/readOnlyHint';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import type {
  HandlerEntry,
  IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';

/** The actions of `group` by kind: reads, ordered ones, the other writes. */
function kinds(group: string) {
  const facts = ACTION_FACTS.get(group);
  assert.ok(facts, group);
  const reads: string[] = [];
  const ordered: string[] = [];
  const writes: string[] = [];
  for (const [action, of] of facts) {
    if (of.ordered) ordered.push(action);
    else if (of.read) reads.push(action);
    else writes.push(action);
  }
  return { reads, ordered, writes };
}

describe('the facts of each action', () => {
  it('names the groups that carry actions', () => {
    assert.deepEqual([...ACTION_FACTS.keys()].sort(), [
      'HandlerAbapGit',
      'HandlerBatch',
      'HandlerDebug',
      'HandlerFeed',
      'HandlerHelp',
      'HandlerResource',
      'HandlerRun',
      'HandlerScript',
      'HandlerSearch',
      'HandlerSession',
      'HandlerTest',
      'HandlerTransport',
      'HandlerWrite',
    ]);
  });

  it('HandlerWrite: the checks and status reads are reads, the lock chain ordered', () => {
    const { reads, ordered, writes } = kinds('HandlerWrite');
    assert.deepEqual(reads.sort(), [
      'activation_results',
      'activation_status',
      'binding_types',
      'delete_check',
      'validate',
    ]);
    assert.deepEqual(ordered.sort(), ['lock', 'unlock', 'update']);
    assert.deepEqual(writes.sort(), ['activate', 'create', 'delete']);
  });

  it('HandlerTest: every action a read, none ordered', () => {
    const { reads, ordered, writes } = kinds('HandlerTest');
    assert.deepEqual(writes, []);
    assert.deepEqual(ordered, []);
    assert.ok(reads.includes('atc_status') && reads.includes('unit_result'));
  });

  it('HandlerRun: every action runs, none a read', () => {
    const { reads, writes } = kinds('HandlerRun');
    assert.deepEqual(reads, []);
    assert.deepEqual(writes, ['run', 'schedule', 'unit_run', 'atc_run']);
  });

  it('HandlerAbapGit: the reads count as reads, the changes do not; branch_info is gone', () => {
    const { reads, writes } = kinds('HandlerAbapGit');
    assert.deepEqual(writes.sort(), [
      'link',
      'pull',
      'push',
      'switch_branch',
      'unlink',
    ]);
    assert.ok(reads.includes('repos'));
    assert.equal(ACTION_FACTS.get('HandlerAbapGit')?.has('branch_info'), false);
  });

  it('HandlerScript: reads and the changes of server state; none ordered', () => {
    const { reads, ordered, writes } = kinds('HandlerScript');
    assert.deepEqual(ordered, []);
    assert.deepEqual(writes.sort(), ['run', 'run_discard', 'stop']);
    assert.deepEqual(reads.sort(), [
      'find',
      'get',
      'list',
      'run_get',
      'run_list',
    ]);
  });

  it('HandlerResource: read and list are reads, write and discard change the store; none ordered', () => {
    const { reads, ordered, writes } = kinds('HandlerResource');
    assert.deepEqual(ordered, []);
    assert.deepEqual(reads.sort(), ['list', 'read']);
    assert.deepEqual(writes.sort(), ['discard', 'write']);
  });

  it('HandlerSession, HandlerHelp, HandlerBatch and HandlerDebug: nothing but the lists and guides is a read', () => {
    assert.deepEqual(kinds('HandlerSession').reads, ['leftover_list']);
    assert.deepEqual(kinds('HandlerHelp').writes, ['use_profile']);
    assert.deepEqual(kinds('HandlerBatch').reads, []);
    assert.deepEqual(kinds('HandlerDebug').reads, []);
  });

  it('only the lock chain and the batch actions are ordered', () => {
    for (const group of ACTION_FACTS.keys()) {
      for (const action of kinds(group).ordered) {
        assert.ok(
          (group === 'HandlerWrite' &&
            ['lock', 'unlock', 'update'].includes(action)) ||
            group === 'HandlerBatch',
          `${group}.${action}`,
        );
      }
    }
  });

  it('covers every action today names', () => {
    const named: readonly (readonly [string, readonly string[]])[] = [
      ['HandlerFeed', FEED_ACTIONS],
      ['HandlerTransport', TRANSPORT_ACTIONS],
      ['HandlerAbapGit', ABAPGIT_ACTIONS],
      ['HandlerBatch', BATCH_ACTIONS],
      ['HandlerSession', SESSION_ACTIONS],
      ['HandlerDebug', DEBUG_ACTIONS],
    ];
    for (const [group, actions] of named) {
      for (const action of actions) {
        assert.ok(ACTION_FACTS.get(group)?.has(action), `${group}.${action}`);
      }
    }
  });
});

describe('the hint of the actions a group serves', () => {
  it('is set when every action is a read and none is ordered', () => {
    assert.equal(hintOfActions('HandlerAbapGit', [['repos']]), true);
    assert.equal(
      hintOfActions('HandlerTest', [['syntax', 'atc_status']]),
      true,
    );
  });

  it('is not set for one write, one ordered action, an unknown one or none', () => {
    assert.equal(hintOfActions('HandlerRun', [['run']]), false);
    assert.equal(hintOfActions('HandlerWrite', [['validate', 'lock']]), false);
    assert.equal(hintOfActions('HandlerTest', [['syntax', 'nothing']]), false);
    assert.equal(hintOfActions('HandlerSession', [[]]), false);
  });

  it('reads the actions of every system kind served', () => {
    assert.equal(hintOfActions('HandlerAbapGit', [['repos'], ['link']]), false);
  });

  it('leaves a tool with no actions of its own to its own mark', () => {
    assert.equal(hintOfActions('HandlerRead', [['x']]), undefined);
    assert.equal(hintOfActions('GetClass', [[]]), undefined);
  });
});

describe('the narrowed definition', () => {
  const narrowed = (...denied: string[]): IHandlerGroup[] =>
    withoutDenied(
      compactToolSet.groups(noConnectionContext(), 'http', {
        dataTools: true,
      }),
      denied.map((entry) => parseDeniedEntry(entry, 'test')),
    );
  const hintOf = (groups: readonly IHandlerGroup[], name: string) => {
    for (const group of groups) {
      for (const entry of group.getHandlers()) {
        if (entry.toolDefinition.name === name) {
          return readOnlyHintOf(entry.toolDefinition, undefined);
        }
      }
    }
    return undefined;
  };

  it('HandlerAbapGit with only the reads left is hinted; with a change left it is not', () => {
    assert.equal(
      hintOf(
        narrowed(
          'HandlerAbapGit.link',
          'HandlerAbapGit.unlink',
          'HandlerAbapGit.pull',
          'HandlerAbapGit.push',
          'HandlerAbapGit.switch_branch',
        ),
        'HandlerAbapGit',
      ),
      true,
    );
    assert.equal(
      hintOf(narrowed('HandlerAbapGit.push'), 'HandlerAbapGit'),
      false,
    );
  });

  it('HandlerBatch stays unhinted, HandlerFeed keeps its hint', () => {
    const groups = narrowed('HandlerBatch.answers', 'HandlerFeed.view');
    assert.equal(hintOf(groups, 'HandlerBatch'), false);
    assert.equal(hintOf(groups, 'HandlerFeed'), true);
  });

  it('a narrowed registration keeps the mark its definition already carries', () => {
    // The group whose `run` carries the run definition's own mark (a run is
    // a read only where its programs reach only reads): narrowing closes
    // nothing of that mark, whatever the table says of the actions left.
    class Marked extends BaseHandlerGroup {
      protected groupName = 'marked';
      getHandlers(): HandlerEntry[] {
        return compactToolSet
          .groups(noConnectionContext(), 'http', { dataTools: true })
          .flatMap((group) => group.getHandlers())
          .filter((entry) => entry.toolDefinition.name === 'HandlerAbapGit')
          .map((entry) => ({
            ...entry,
            toolDefinition: { ...entry.toolDefinition, readOnlyHint: true },
          }));
      }
    }
    const groups = withoutDenied(
      [new Marked(noConnectionContext())],
      [parseDeniedEntry('HandlerAbapGit.push', 'test')],
    );
    const entry = groups.flatMap((g) => g.getHandlers())[0];
    assert.ok(entry);
    assert.equal(entry.toolDefinition.readOnlyHint, true);
  });
});
