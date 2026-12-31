/**
 * `activate-inactive-parts` (development), run in real QuickJS against a
 * fake of the calls it makes, core and compact: the parts of the one object
 * are picked out of SAP's list, sent in one activation, and what stays
 * inactive is said first. The rows are of the shape the list answers
 * (measured on premise, `activationWorklist.live.test.ts`).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import { answered, refused, runOf, SETS, StepServer } from './atcFakeServer';

const row = (type: string, name: string, parentName?: string): JsonObject => ({
  type,
  name,
  ...(parentName === undefined ? {} : { parentName }),
});
const said = (type: string, name: string, parent?: string): JsonObject => ({
  type,
  name,
  ...(parent === undefined ? {} : { parent }),
});

const POOL = `${'ZTHING'.padEnd(30, '=')}CP`;
/** A method as SAP's list names it: its class, filled to 30 characters, and its name. */
const METHOD_ROW = `${'ZTHING'.padEnd(30)}READ`;
/** A class and a program of one name, each with its text elements, and others' objects. */
const LISTED = [
  row('CLAS/OC', 'ZTHING'),
  row('CLAS/OM/public', METHOD_ROW, 'ZTHING'),
  row('CLAS/OCN/macros', 'ZTHING', 'ZTHING'),
  row('PROG/PX', POOL, 'ZTHING'),
  row('PROG/P', 'ZTHING'),
  row('PROG/PX', 'ZTHING', 'ZTHING'),
  row('CLAS/OM/public', 'ZTHING', 'ZOTHER'),
  row('FUGR/FF', 'ZTHING_READ', 'ZGROUP'),
  row('PROG/PX', 'SAPLZGROUP', 'ZGROUP'),
];
const CLASS_PARTS = [
  said('CLAS/OC', 'ZTHING'),
  said('CLAS/OM/public', 'READ', 'ZTHING'),
  said('CLAS/OCN/macros', 'ZTHING', 'ZTHING'),
  said('PROG/PX', POOL, 'ZTHING'),
];

/** The parts an activation was sent, in one shape. */
function sentParts(server: StepServer): JsonObject[] {
  const calls = server.steps.filter((each) => each.step === 'ActivateObjects');
  assert.equal(calls.length, 1, 'one activation');
  const objects = calls[0]?.args.objects;
  assert.ok(Array.isArray(objects));
  return objects.map((each) => {
    assert.ok(
      each !== null && typeof each === 'object' && !Array.isArray(each),
    );
    const type = each.type ?? each.object_adt_type ?? '';
    const name = each.name ?? each.object_name ?? '';
    const parent = each.parentName ?? each.parent_name;
    return { type, name, ...(parent === undefined ? {} : { parent }) };
  });
}

for (const set of SETS) {
  describe(`development/${set}/activate-inactive-parts.js`, () => {
    const run = (args: JsonObject, server: StepServer) =>
      runOf('development', 'activate-inactive-parts', set, args, server);
    const listing =
      (activation: () => JsonObject, after: JsonObject[] = []) =>
      (step: string) => {
        if (step === 'ActivateObjects') {
          done = true;
          return answered(activation());
        }
        return step === 'GetInactiveObjects'
          ? answered({ objects: done ? after : LISTED })
          : undefined;
      };
    let done = false;

    it('a class: its parts and its text elements in one activation, no namesake of it', async () => {
      done = false;
      const server = new StepServer(listing(() => ({ activated: true })));
      const answer = await run({ type: 'clas', name: 'zthing' }, server);
      assert.deepEqual(sentParts(server), CLASS_PARTS);
      assert.deepEqual(answer, { activated: CLASS_PARTS, routes: ['adt'] });
    });

    it('a program: itself and its own text elements', async () => {
      done = false;
      const server = new StepServer(listing(() => ({ activated: true })));
      await run({ type: 'PROG/P', name: 'ZTHING' }, server);
      assert.deepEqual(sentParts(server), [
        said('PROG/P', 'ZTHING'),
        said('PROG/PX', 'ZTHING', 'ZTHING'),
      ]);
    });

    it('a function group: its modules and its text elements; one module by its full type', async () => {
      done = false;
      const group = new StepServer(listing(() => ({ activated: true })));
      await run({ type: 'FUGR', name: 'ZGROUP' }, group);
      assert.deepEqual(sentParts(group), [
        said('FUGR/FF', 'ZTHING_READ', 'ZGROUP'),
        said('PROG/PX', 'SAPLZGROUP', 'ZGROUP'),
      ]);
      done = false;
      const module = new StepServer(listing(() => ({ activated: true })));
      await run({ type: 'FUGR/FF', name: 'ZTHING_READ' }, module);
      assert.deepEqual(sentParts(module), [
        said('FUGR/FF', 'ZTHING_READ', 'ZGROUP'),
      ]);
    });

    it('what the activation leaves inactive is said first', async () => {
      const [, method] = CLASS_PARTS;
      assert.ok(method !== undefined);
      const server = new StepServer((step) =>
        step === 'GetInactiveObjects'
          ? answered({ objects: LISTED })
          : answered({ activated: true, still_inactive: [method] }),
      );
      const answer = await run({ type: 'CLAS', name: 'ZTHING' }, server);
      assert.equal(Object.keys(answer)[0], 'still_inactive');
      assert.deepEqual(answer.still_inactive, [method]);
      assert.deepEqual(
        answer.activated,
        CLASS_PARTS.filter((part) => part !== method),
      );
    });

    it("SAP's refusal is the answer, with its messages; an error that is none fails the run", async () => {
      const messages = [{ type: 'E', text: 'Type "ZNONE" is unknown' }];
      const server = new StepServer((step) =>
        step === 'GetInactiveObjects'
          ? answered({ objects: LISTED })
          : refused({
              message: 'Activation refused',
              origin: 'refusal',
              messages,
              still_inactive: CLASS_PARTS,
            }),
      );
      const answer = await run({ type: 'CLAS', name: 'ZTHING' }, server);
      assert.deepEqual(answer, {
        still_inactive: CLASS_PARTS,
        activated: [],
        refused: 'Activation refused',
        messages,
        routes: ['adt'],
      });
      const broken = new StepServer((step) =>
        step === 'GetInactiveObjects'
          ? answered({ objects: LISTED })
          : undefined,
      );
      await assert.rejects(run({ type: 'CLAS', name: 'ZTHING' }, broken));
    });

    it('nothing of the object in the list: nothing is sent, and the answer says so', async () => {
      const server = new StepServer(() => answered({ objects: LISTED }));
      const answer = await run({ type: 'CLAS', name: 'ZNOT_THERE' }, server);
      assert.deepEqual(server.names(), ['GetInactiveObjects']);
      assert.deepEqual(answer.activated, []);
      assert.equal(typeof answer.note, 'string');
    });
  });
}

describe('development/compact/activate-inactive-parts.js: an activation SAP runs on its own', () => {
  it('waits for the run by its id, then reads its results and the list again', async () => {
    let statuses = 0;
    let lists = 0;
    const [, method] = LISTED;
    assert.ok(method !== undefined);
    const server = new StepServer((step) => {
      if (step === 'GetInactiveObjects') {
        lists += 1;
        return answered({ objects: lists === 1 ? LISTED : [method] });
      }
      if (step === 'ActivateObjects') return answered({ run_id: 'RUN1' });
      if (step === 'HandlerWrite activation_status') {
        statuses += 1;
        return answered({ status: statuses === 1 ? 'running' : 'finished' });
      }
      return step === 'HandlerWrite activation_results'
        ? answered({ activated: true, messages: [] })
        : undefined;
    });
    const answer = await runOf(
      'development',
      'activate-inactive-parts',
      'compact',
      { type: 'CLAS', name: 'ZTHING' },
      server,
    );
    assert.equal(statuses, 2);
    assert.deepEqual(answer.still_inactive, [
      said('CLAS/OM/public', 'READ', 'ZTHING'),
    ]);
  });

  it("a run that activated nothing is refused in the words of SAP's errors", async () => {
    const messages = [
      { type: 'W', text: 'Activation was cancelled.' },
      { type: 'E', text: 'Type "ZNONE" is unknown.' },
    ];
    const server = new StepServer((step) => {
      if (step === 'GetInactiveObjects') return answered({ objects: LISTED });
      if (step === 'ActivateObjects') return answered({ run_id: 'RUN1' });
      return step === 'HandlerWrite activation_status'
        ? answered({ status: 'finished' })
        : answered({ activated: false, messages });
    });
    const answer = await runOf(
      'development',
      'activate-inactive-parts',
      'compact',
      { type: 'CLAS', name: 'ZTHING' },
      server,
    );
    assert.deepEqual(answer, {
      still_inactive: CLASS_PARTS,
      activated: [],
      refused: 'Type "ZNONE" is unknown.',
      messages,
      routes: ['adt'],
    });
  });
});
