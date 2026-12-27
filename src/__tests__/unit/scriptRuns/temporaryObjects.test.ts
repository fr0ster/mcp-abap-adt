/**
 * Temporary objects of a script run (`--allow-temporary-objects`): the
 * server enforces the rule, not the script.
 *
 * - without the permission a run is told none is allowed, and nothing of
 *   the rule judges its calls;
 * - with it, a tool the permission added (`temporaryObject`, the set `ro`)
 *   creates a class only in the local package under the server's prefix,
 *   and changes or deletes only a class the same run created; anything else
 *   is refused, nothing sent;
 * - a class the run created and left is deleted by its cleanup — a stopped
 *   run's too —, a note; one that cannot be deleted is named among the
 *   cleanup's failures;
 * - on a tool the set serves anyway (`rw`) nothing is refused, and what the
 *   run left under the rule is deleted all the same;
 * - ABAP Cloud has no local package: the permission allows nothing there.
 *
 * Runs in the unit suite on the run harness's fake children; nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  defineTool,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import type { RunnerParentMessage } from '../../../lib/scriptRuns/run';
import {
  RunTemporaryObjects,
  TEMPORARY_PACKAGE,
  TEMPORARY_PREFIX,
  temporaryChangeWords,
  temporaryCreateWords,
  temporaryDeletedWords,
  temporaryName,
  temporaryObjectsServed,
  temporaryObjectsStartLine,
} from '../../../lib/scriptRuns/temporaryObjects';
import {
  type FakeChild,
  type Stand,
  type StandOptions,
  stand,
  until,
} from './runHarness';

/** The class tools of the core family, each recording its calls; `DeleteClass` fails when told. */
function classTools(
  calls: string[],
  marked: boolean,
  deleteFails: () => boolean = () => false,
): HandlerEntry[] {
  const tool = (name: string) => {
    const entry = defineTool(
      {
        name,
        description: name,
        inputSchema: z.object({
          class_name: z.string(),
          package_name: z.string().optional(),
          transport_request: z.string().optional(),
          source_code: z.string().optional(),
        }),
      },
      async (_context, args) => {
        calls.push(`${name} ${args.class_name}`);
        if (name === 'DeleteClass' && deleteFails()) {
          return {
            isError: true,
            content: [{ type: 'text' as const, text: 'locked elsewhere' }],
          };
        }
        return {
          isError: false,
          content: [{ type: 'text' as const, text: `${name} done` }],
        };
      },
    );
    return marked ? { ...entry, temporaryObject: true as const } : entry;
  };
  return ['CreateClass', 'UpdateClass', 'ActivateClass', 'DeleteClass'].map(
    tool,
  );
}

/** A stand whose snapshot serves the class tools, with the permission or without. */
function temporaryStand(
  options: {
    readonly allowed: boolean;
    readonly marked?: boolean;
    readonly deleteFails?: () => boolean;
  } & StandOptions,
): { s: Stand; calls: string[] } {
  const calls: string[] = [];
  const s = stand({
    ...options,
    entries: classTools(calls, options.marked ?? true, options.deleteFails),
  });
  const input = s.input.bind(s);
  s.input = (script) => {
    const made = input(script);
    if (!('snapshot' in made)) return made;
    return {
      ...made,
      snapshot: { ...made.snapshot, temporaryObjects: options.allowed },
    };
  };
  return { s, calls };
}

async function running(
  s: Stand,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start(s.input());
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

/** The answer to call `id`, once the run sent it. */
async function answerOf(child: FakeChild, id: number) {
  await until(() =>
    child.sent.some((sent) => sent.type === 'answer' && sent.id === id),
  );
  const answer = child.sent.find(
    (sent) => sent.type === 'answer' && sent.id === id,
  );
  if (answer?.type !== 'answer') throw new Error('no answer');
  return answer.result;
}

/** The start message the run sent its child. */
function startOf(
  child: FakeChild,
): Extract<RunnerParentMessage, { type: 'start' }> {
  const start = child.sent.find((sent) => sent.type === 'start');
  if (start?.type !== 'start') throw new Error('no start');
  return start;
}

const textOf = (answer: { content: { text: string }[] }) =>
  answer.content.map((entry) => entry.text).join(' ');

const NAME = `${TEMPORARY_PREFIX}RDO_0A1B2C3D`;

describe('the temporary objects of a script run', () => {
  it('without the permission the run is told none is allowed, and its calls go as the set says', async () => {
    const { s, calls } = temporaryStand({ allowed: false, marked: false });
    const { handle, child } = await running(s);
    assert.deepEqual(startOf(child).temporaryObjects, {
      allowed: false,
      package: '',
      prefix: '',
    });
    child.call(1, 'UpdateClass', { class_name: 'ZCL_OTHER' });
    assert.equal((await answerOf(child, 1)).isError, undefined);
    assert.deepEqual(calls, ['UpdateClass ZCL_OTHER']);
    child.done(0);
    await until(() => s.events.includes('finish finished'));
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.cleanup_notes, undefined);
  });

  it('with it the run is told the package and the prefix', async () => {
    const { s } = temporaryStand({ allowed: true });
    const { child } = await running(s);
    assert.deepEqual(startOf(child).temporaryObjects, {
      allowed: true,
      package: TEMPORARY_PACKAGE,
      prefix: TEMPORARY_PREFIX,
    });
    child.done(0);
  });

  it('a create outside the rule is refused, nothing sent', async () => {
    const { s, calls } = temporaryStand({ allowed: true });
    const { child } = await running(s);
    const refusedCreates = [
      { class_name: NAME, package_name: 'ZOWN' },
      { class_name: 'ZCL_OWN', package_name: TEMPORARY_PACKAGE },
      {
        class_name: NAME,
        package_name: TEMPORARY_PACKAGE,
        transport_request: 'K900001',
      },
      {
        class_name: `${NAME}_TOO_LONG_FOR_SAP`,
        package_name: TEMPORARY_PACKAGE,
      },
    ];
    for (const [index, args] of refusedCreates.entries()) {
      child.call(index + 1, 'CreateClass', args);
      const answer = await answerOf(child, index + 1);
      assert.equal(answer.isError, true);
      assert.equal(textOf(answer), temporaryCreateWords('CreateClass'));
    }
    assert.deepEqual(calls, []);
    child.done(0);
  });

  it('a change or a delete of a class the run did not create is refused, nothing sent', async () => {
    const { s, calls } = temporaryStand({ allowed: true });
    const { child } = await running(s);
    for (const [index, tool] of [
      'UpdateClass',
      'ActivateClass',
      'DeleteClass',
    ].entries()) {
      child.call(index + 1, tool, { class_name: 'ZCL_SOMEONE_ELSES' });
      const answer = await answerOf(child, index + 1);
      assert.equal(answer.isError, true);
      assert.equal(textOf(answer), temporaryChangeWords(tool));
    }
    assert.deepEqual(calls, []);
    child.done(0);
  });

  it('a create in the local package under the prefix passes, and the run may change and delete that class; nothing is left', async () => {
    const { s, calls } = temporaryStand({ allowed: true });
    const { handle, child } = await running(s);
    child.call(1, 'CreateClass', {
      class_name: NAME.toLowerCase(),
      package_name: '$tmp',
    });
    assert.equal((await answerOf(child, 1)).isError, undefined);
    child.call(2, 'UpdateClass', { class_name: NAME, source_code: 'x' });
    assert.equal((await answerOf(child, 2)).isError, undefined);
    child.call(3, 'ActivateClass', { class_name: NAME });
    assert.equal((await answerOf(child, 3)).isError, undefined);
    child.call(4, 'DeleteClass', { class_name: NAME });
    assert.equal((await answerOf(child, 4)).isError, undefined);
    // Deleted: no longer the run's.
    child.call(5, 'UpdateClass', { class_name: NAME });
    assert.equal((await answerOf(child, 5)).isError, true);
    child.done(0);
    await until(() => s.events.includes('finish finished'));
    assert.deepEqual(calls, [
      `CreateClass ${NAME.toLowerCase()}`,
      `UpdateClass ${NAME}`,
      `ActivateClass ${NAME}`,
      `DeleteClass ${NAME}`,
    ]);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.cleanup_notes, undefined);
    assert.equal(kept?.cleanup_failures, undefined);
  });

  it('a run stopped after its create leaves nothing: its cleanup deletes the class and says so', async () => {
    const { s, calls } = temporaryStand({ allowed: true });
    const { handle, child } = await running(s);
    child.call(1, 'CreateClass', {
      class_name: NAME,
      package_name: TEMPORARY_PACKAGE,
    });
    await answerOf(child, 1);
    await s.owner.stop(handle, s.runs, 'stop');
    assert.deepEqual(calls, [`CreateClass ${NAME}`, `DeleteClass ${NAME}`]);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.deepEqual(kept?.cleanup_notes, [temporaryDeletedWords(NAME)]);
    // Deleted before the run's sessions were logged off.
    assert.ok(s.events.indexOf('logoff main1') > 0);
  });

  it('a class the cleanup cannot delete is named among its failures', async () => {
    const { s } = temporaryStand({ allowed: true, deleteFails: () => true });
    const { handle, child } = await running(s);
    child.call(1, 'CreateClass', {
      class_name: NAME,
      package_name: TEMPORARY_PACKAGE,
    });
    await answerOf(child, 1);
    child.failed('the script failed');
    await until(() => s.events.includes('finish failed'));
    const kept = await s.owner.get(handle, s.runs);
    const failures = kept?.cleanup_failures ?? [];
    assert.equal(failures.length, 1);
    assert.ok(failures[0]?.includes(NAME));
    assert.ok(failures[0]?.includes('locked elsewhere'));
  });

  it('on tools the set serves anyway nothing is refused, and what the run left under the rule is deleted', async () => {
    const { s, calls } = temporaryStand({ allowed: true, marked: false });
    const { handle, child } = await running(s);
    child.call(1, 'UpdateClass', { class_name: 'ZCL_SOMEONE_ELSES' });
    assert.equal((await answerOf(child, 1)).isError, undefined);
    child.call(2, 'CreateClass', {
      class_name: 'ZCL_OWN',
      package_name: 'ZOWN',
    });
    assert.equal((await answerOf(child, 2)).isError, undefined);
    child.call(3, 'CreateClass', {
      class_name: NAME,
      package_name: TEMPORARY_PACKAGE,
    });
    assert.equal((await answerOf(child, 3)).isError, undefined);
    child.done(0);
    await until(() => s.events.includes('finish finished'));
    // Only the temporary class: ZCL_OWN is the script's, as the set says.
    assert.deepEqual(calls.slice(3), [`DeleteClass ${NAME}`]);
    const kept = await s.owner.get(handle, s.runs);
    assert.deepEqual(kept?.cleanup_notes, [temporaryDeletedWords(NAME)]);
  });
});

describe('the rule of a temporary class', () => {
  it('a name starts with the prefix and holds letters, digits and underscores, up to 30', () => {
    assert.equal(temporaryName(NAME), true);
    assert.equal(temporaryName(TEMPORARY_PREFIX), false);
    assert.equal(temporaryName('ZCL_OWN'), false);
    assert.equal(temporaryName(`${TEMPORARY_PREFIX}A-B`), false);
    assert.equal(temporaryName(`${TEMPORARY_PREFIX}${'A'.repeat(22)}`), true);
    assert.equal(temporaryName(`${TEMPORARY_PREFIX}${'A'.repeat(23)}`), false);
  });

  it('a compact call names its class with its object type; another type is refused', () => {
    const objects = new RunTemporaryObjects(() => true);
    assert.equal(
      objects.refusal('HandlerWrite', {
        action: 'create',
        object_type: 'CLASS',
        object_name: NAME,
        package_name: TEMPORARY_PACKAGE,
      }),
      undefined,
    );
    assert.equal(
      objects.refusal('HandlerWrite', {
        action: 'create',
        object_type: 'PROGRAM',
        object_name: NAME,
        package_name: TEMPORARY_PACKAGE,
      }),
      temporaryCreateWords('HandlerWrite'),
    );
    objects.answered(
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'CLASS',
        object_name: NAME,
        package_name: TEMPORARY_PACKAGE,
      },
      { content: [{ type: 'text', text: 'ok' }] },
    );
    assert.equal(
      objects.refusal('HandlerWrite', {
        action: 'lock',
        object_type: 'CLASS',
        object_name: NAME,
      }),
      undefined,
    );
    assert.deepEqual(objects.left(), [
      {
        className: NAME,
        tool: 'HandlerWrite',
        args: { action: 'delete', object_type: 'CLASS', object_name: NAME },
      },
    ]);
  });

  it('ABAP Cloud has no local package: the permission allows nothing there', () => {
    assert.equal(temporaryObjectsServed(true, 'onprem'), true);
    assert.equal(temporaryObjectsServed(true, 'cloud'), false);
    assert.equal(temporaryObjectsServed(false, 'onprem'), false);
    assert.equal(temporaryObjectsServed(undefined, undefined), false);
    assert.equal(temporaryObjectsStartLine(false, 'onprem'), undefined);
    assert.ok(
      temporaryObjectsStartLine(true, 'onprem')?.includes(
        '--allow-temporary-objects',
      ),
    );
    assert.ok(temporaryObjectsStartLine(true, 'cloud')?.includes('ABAP Cloud'));
  });
});

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --allow-temporary-objects is read`, () => {
    it('off when not given', () => {
      assert.equal(read([], {}, null).allowTemporaryObjects, false);
    });

    it('on from the CLI, the environment and YAML', () => {
      assert.equal(
        read(['--allow-temporary-objects'], {}, null).allowTemporaryObjects,
        true,
      );
      assert.equal(
        read([], { MCP_ALLOW_TEMPORARY_OBJECTS: 'true' }, null)
          .allowTemporaryObjects,
        true,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'allow-temporary-objects': true } })
          .allowTemporaryObjects,
        true,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'allow-temporary-objects': false } })
          .allowTemporaryObjects,
        false,
      );
    });
  });
}
