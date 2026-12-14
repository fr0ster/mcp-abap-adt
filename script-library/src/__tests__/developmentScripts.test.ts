/**
 * The development group's scripts, run in real QuickJS against a fake of
 * the tools they call: `read-class-enhancement` creates its helper class,
 * writes, activates and runs it, takes the lines it writes, and deletes it
 * at the end — also when a step failed.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analyticsCorpus';
import { runScript } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'development' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `development/${set}/${name}.js is shipped`);
  return script.code;
}

/** A field of a call's args, as text. */
function field(args: JsonValue, name: string): string | undefined {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return undefined;
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

const ok = (data: JsonObject): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});
const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

/** The tool of each step, by set. */
const STEP = {
  core: {
    create: 'CreateClass',
    update: 'UpdateClass',
    activate: 'ActivateClass',
    run: 'RuntimeRunClass',
    delete: 'DeleteClass',
  },
  compact: {
    create: 'HandlerCreate',
    update: 'HandlerUpdate',
    activate: 'HandlerActivate',
    run: 'HandlerProfileRun',
    delete: 'HandlerDelete',
  },
} as const;

/** The helper class's tools: each step answers, or fails where told to. */
class ClassRunServer extends FixtureServer {
  readonly sources: string[] = [];
  constructor(
    private readonly set: SetName,
    private readonly failAt: 'activate' | 'delete' | undefined,
    private readonly output: string,
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const step = STEP[this.set];
    if (name === step.create) return ok({ success: true });
    if (name === 'HandlerLock') {
      return field(args, 'action') === 'lock'
        ? ok({ success: true, lock_handle: 'LOCK-1' })
        : ok({ success: true });
    }
    if (name === step.update) {
      this.sources.push(field(args, 'source_code') ?? '');
      if (this.set === 'compact' && field(args, 'lock_handle') !== 'LOCK-1') {
        return refused('no lock handle');
      }
      return ok({ success: true });
    }
    if (name === step.activate) {
      return this.failAt === 'activate'
        ? refused('syntax error')
        : ok({ success: true });
    }
    if (name === step.run) {
      return ok({
        success: true,
        class_name: field(args, 'class_name') ?? '',
        output: this.output,
      });
    }
    if (name === step.delete) {
      return this.failAt === 'delete'
        ? refused('locked by another user')
        : ok({ success: true });
    }
    return refused(`${name}: not a tool of the fake`);
  }
}

const OUTPUT = [
  'RCE:BEGIN',
  'RCE:LENHANCEMENT 1 zenh_x.',
  'RCE:L  me->x = 1.',
  'RCE:L',
  'RCE:LENDENHANCEMENT.',
  'RCE:END',
].join('\n');

for (const set of SETS) {
  describe(`development/${set}/read-class-enhancement.js`, () => {
    it('creates the helper class, writes its READ REPORT of the include, activates and runs it, answers the lines, and deletes it', async () => {
      const server = new ClassRunServer(set, undefined, OUTPUT);
      const answer = await runScript(
        codeOf(set, 'read-class-enhancement'),
        { enhancement: 'zenh_x' },
        server,
      );
      assert.ok(
        answer !== null && typeof answer === 'object' && !Array.isArray(answer),
      );
      const className = String(answer.class_name);
      assert.ok(
        className.startsWith('ZCL_TMP_RCE_') && className.length === 20,
        className,
      );
      assert.deepEqual(
        { ...answer, class_name: undefined },
        {
          enhancement: 'ZENH_X',
          include: `${'ZENH_X'.padEnd(30, '=')}E`,
          lines: [
            'ENHANCEMENT 1 zenh_x.',
            '  me->x = 1.',
            '',
            'ENDENHANCEMENT.',
          ],
          class_name: undefined,
          deleted: true,
        },
      );
      assert.ok(
        server.sources[0]?.includes(
          `READ REPORT '${'ZENH_X'.padEnd(30, '=')}E' INTO lines.`,
        ),
      );
      const step = STEP[set];
      const order = server.calls
        .map((call) => call.name)
        .filter((name) => name !== 'HandlerLock');
      assert.deepEqual(order, [
        step.create,
        step.update,
        step.activate,
        step.run,
        step.delete,
      ]);
      const deleted = server.calls.find((call) => call.name === step.delete);
      assert.equal(field(deleted?.args ?? null, 'class_name'), className);
      if (set === 'compact') {
        const locks = server.calls
          .filter((call) => call.name === 'HandlerLock')
          .map((call) => field(call.args, 'action'));
        assert.deepEqual(locks, ['lock', 'unlock']);
        // Unlocked before the activation.
        const names = server.calls.map((call) => call.name);
        assert.ok(
          names.lastIndexOf('HandlerLock') < names.indexOf(step.activate),
        );
      }
    });

    it('a failed step still deletes the class, and says so in its error', async () => {
      const server = new ClassRunServer(set, 'activate', OUTPUT);
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          server,
        ),
        (error: unknown) => {
          const message = String(
            (error as { message?: unknown })?.message ?? error,
          );
          assert.ok(message.includes('syntax error'), message);
          assert.ok(message.includes('was deleted'), message);
          return true;
        },
      );
      assert.ok(server.calls.some((call) => call.name === STEP[set].delete));
      assert.equal(
        server.calls.some((call) => call.name === STEP[set].run),
        false,
      );
    });

    it('a delete that fails is an error naming the class left behind', async () => {
      const server = new ClassRunServer(set, 'delete', OUTPUT);
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          server,
        ),
        /the helper class ZCL_TMP_RCE_[0-9A-F]{8} could not be deleted: .*locked by another user/,
      );
    });

    it('an include READ REPORT does not find is an error; a name that is not plain is refused before any call', async () => {
      const missing = new ClassRunServer(set, undefined, 'RCE:MISSING 4');
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: 'ZENH_X' },
          missing,
        ),
        /READ REPORT found no such include \(sy-subrc 4\).*was deleted/,
      );
      const bad = new ClassRunServer(set, undefined, OUTPUT);
      await assert.rejects(
        runScript(
          codeOf(set, 'read-class-enhancement'),
          { enhancement: "ZX' INTO x." },
          bad,
        ),
        /enhancement must be the name/,
      );
      assert.deepEqual(bad.calls, []);
    });
  });
}
