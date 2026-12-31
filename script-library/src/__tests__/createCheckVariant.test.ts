/**
 * `create-check-variant` (development), run in real QuickJS against a fake
 * of the calls it makes, core and compact: without `write` it answers the
 * plan and writes nothing; an existing name is refused; what a copy leaves
 * out is listed. The answers are of the shapes the ATC reads give (measured
 * on premise, `checkVariants.live.test.ts`).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import {
  type Answers,
  answered,
  refused,
  runOf,
  SETS,
  StepServer,
} from './atcFakeServer';

const WHERE = {
  check: 'CI_ANALYZE_WHERE',
  title: 'Analysis of the WHERE condition',
  class: 'CL_CHECK_WHERE',
  parameters: [
    { name: 'NoWhereCondition', default: 'true' },
    { name: 'Tables', default: ['T100'] },
    { name: 'Ranges', default: [{ sign: 'I' }] },
  ],
};
const PATTERN = {
  check: 'CI_SEARCH_PATTERN',
  title: 'Search of patterns',
  class: 'CL_CHECK_PATTERN',
  parameters: [],
};
const NEW = {
  name: 'ZNEW_VARIANT',
  package: '$TMP',
  description: 'Checks of ours',
};
const WRITES = [
  'CreateCheckVariant',
  'UpdateCheckVariant',
  'ActivateObjects',
  'HandlerWrite lock',
];

/** A repository variant and a classic one, by name. */
const VARIANTS: Readonly<Record<string, JsonObject>> = {
  ZREPOSITORY: {
    name: 'ZREPOSITORY',
    kind: 'repository',
    parameters_unread: ['CI_SEARCH_PATTERN'],
    referenced_variant: 'ZREMOTE',
    checks: [
      {
        check: 'CI_ANALYZE_WHERE',
        parameters: [
          { name: 'NoWhereCondition', value: 'false' },
          { name: 'Tables', value: ['T100'] },
          { name: 'Ranges', value: [] },
          { name: 'Gone', value: 'x' },
        ],
      },
      { check: 'CI_SEARCH_PATTERN', parameters: [] },
    ],
  },
  ZSTANDIN: {
    name: 'ZSTANDIN',
    kind: 'classic',
    remote_variant: 'ZREMOTE',
  },
  ZCLASSIC: {
    name: 'ZCLASSIC',
    kind: 'classic',
    checks: [
      {
        class: 'CL_CHECK_WHERE',
        parameters: [{ name: 'P_WHERE', value: 'X' }],
      },
      { class: 'CL_CHECK_GONE', parameters: [] },
    ],
  },
  ZHELD: {
    name: 'ZHELD',
    kind: 'classic',
    remote_variant: 'ZREMOTE',
    checks: [
      {
        class: 'CL_CHECK_WHERE',
        parameters: [{ name: 'P_WHERE', value: 'X' }],
      },
      { class: 'CL_CHECK_GONE', parameters: [] },
    ],
  },
};

/** The system: its variants, its checks, and the writes, each answered. */
const system =
  (written: JsonObject = {}): Answers =>
  (step, args) => {
    const name = String(args.check_variant_name ?? args.object_name ?? '');
    if (step === 'ListCheckVariants') {
      return answered({
        variants: args.name === 'ZREPOSITORY' ? [{ name: 'ZREPOSITORY' }] : [],
      });
    }
    if (step === 'GetCheckVariant') {
      const variant = name === NEW.name ? written : VARIANTS[name];
      return variant === undefined ? undefined : answered(variant);
    }
    if (step === 'GetATCChecks') {
      const names = args.check_names;
      if (!Array.isArray(names)) return answered({ checks: [WHERE, PATTERN] });
      const all = [WHERE, PATTERN];
      const unknown = names.filter(
        (each) => !all.some((check) => check.check === each),
      );
      return answered({
        ...(unknown.length === 0 ? {} : { unknown }),
        checks: all.filter((check) => names.includes(check.check)),
      });
    }
    if (step === 'HandlerWrite lock') return answered({ lock_handle: 'H1' });
    if (step === 'ActivateObjects') return answered({ activated: true });
    return [...WRITES, 'HandlerWrite unlock'].includes(step)
      ? answered({ success: true })
      : undefined;
  };

for (const set of SETS) {
  describe(`development/${set}/create-check-variant.js`, () => {
    const run = (args: JsonObject, server: StepServer) =>
      runOf('development', 'create-check-variant', set, args, server);
    const wrote = (server: StepServer) =>
      server.names().filter((step) => WRITES.includes(step));
    const chosen = [
      {
        check: 'ci_analyze_where',
        parameters: [
          { name: 'NoWhereCondition', value: 'false' },
          { name: 'Tables', value: ['T100'] },
        ],
      },
    ];

    it('without write: the plan, with the values that differ from the defaults; nothing is written', async () => {
      const server = new StepServer(system());
      const answer = await run({ ...NEW, checks: chosen }, server);
      assert.equal(answer.written, false);
      assert.deepEqual(answer.checks, [
        {
          check: 'CI_ANALYZE_WHERE',
          parameters: [{ name: 'NoWhereCondition', value: 'false' }],
        },
      ]);
      assert.equal(typeof answer.note, 'string');
      assert.deepEqual(answer.routes, ['adt']);
      assert.deepEqual(wrote(server), []);
    });

    it('with write: created, given its checks, activated and read back', async () => {
      const server = new StepServer(
        system({
          version: 'active',
          checks: [{ check: 'CI_ANALYZE_WHERE', parameters: [] }],
        }),
      );
      const answer = await run(
        { ...NEW, checks: chosen, transport: 'K900001', write: true },
        server,
      );
      assert.equal(answer.written, true);
      assert.equal(answer.version, 'active');
      assert.equal(answer.missing, undefined);
      assert.deepEqual(
        server.names().slice(-(set === 'core' ? 4 : 6)),
        set === 'core'
          ? [
              'CreateCheckVariant',
              'UpdateCheckVariant',
              'ActivateObjects',
              'GetCheckVariant',
            ]
          : [
              'CreateCheckVariant',
              'HandlerWrite lock',
              'UpdateCheckVariant',
              'HandlerWrite unlock',
              'ActivateObjects',
              'GetCheckVariant',
            ],
      );
      for (const step of ['CreateCheckVariant', 'UpdateCheckVariant']) {
        const call = server.steps.find((each) => each.step === step);
        assert.equal(call?.args.transport_request, 'K900001', step);
      }
    });

    it('a name in use is refused, and nothing is written, with write too', async () => {
      const server = new StepServer(system());
      await assert.rejects(
        run(
          { ...NEW, name: 'zrepository', checks: chosen, write: true },
          server,
        ),
        /ZREPOSITORY exists/,
      );
      assert.deepEqual(server.names(), ['ListCheckVariants']);
    });

    it('a copy of a repository variant: what is left out is listed', async () => {
      const server = new StepServer(system());
      const answer = await run({ ...NEW, copy_from: 'zrepository' }, server);
      assert.equal(answer.copied_from, 'ZREPOSITORY');
      assert.deepEqual(answer.checks, [
        {
          check: 'CI_ANALYZE_WHERE',
          parameters: [{ name: 'NoWhereCondition', value: 'false' }],
        },
        { check: 'CI_SEARCH_PATTERN' },
      ]);
      const left = answer.not_taken;
      assert.ok(Array.isArray(left));
      assert.deepEqual(
        left.map((each) =>
          each !== null && typeof each === 'object' && !Array.isArray(each)
            ? [each.check, each.parameters]
            : each,
        ),
        [
          [undefined, undefined],
          ['CI_SEARCH_PATTERN', undefined],
          ['CI_ANALYZE_WHERE', ['Ranges']],
          ['CI_ANALYZE_WHERE', ['Gone']],
        ],
      );
    });

    it("a copy of a classic variant: its checks by their classes, its parameters' values named as not taken", async () => {
      const server = new StepServer(system());
      const answer = await run({ ...NEW, copy_from: 'ZCLASSIC' }, server);
      assert.deepEqual(answer.checks, [{ check: 'CI_ANALYZE_WHERE' }]);
      assert.deepEqual(answer.not_taken, [
        {
          check: 'CI_ANALYZE_WHERE',
          parameters: ['P_WHERE'],
          why: 'the values of a classic variant are not taken over: the defaults apply',
        },
        { check: 'CL_CHECK_GONE', why: 'ATC has no check of this class' },
      ]);
    });

    it('a copy of a variant kept in a remote check system too: the checks held here, and that is said', async () => {
      const server = new StepServer(system());
      const answer = await run({ ...NEW, copy_from: 'ZHELD' }, server);
      assert.deepEqual(answer.checks, [{ check: 'CI_ANALYZE_WHERE' }]);
      const left = answer.not_taken;
      assert.ok(Array.isArray(left));
      assert.deepEqual(left[0], {
        why: 'ZHELD is kept as ZREMOTE in a remote check system: only the checks held here are copied',
      });
    });

    it('what the system does not have, and a value of another form, is refused before any write', async () => {
      const cases: [JsonObject, RegExp][] = [
        [{ checks: [{ check: 'NONE' }] }, /has no check NONE/],
        [
          {
            checks: [
              {
                check: 'CI_ANALYZE_WHERE',
                parameters: [{ name: 'None', value: 'x' }],
              },
            ],
          },
          /has no parameter None/,
        ],
        [
          {
            checks: [
              {
                check: 'CI_ANALYZE_WHERE',
                parameters: [{ name: 'Tables', value: 'T100' }],
              },
            ],
          },
          /holds a list of values/,
        ],
        [
          { copy_from: 'ZSTANDIN' },
          /ZREMOTE of a remote check system, which keeps the checks: there is nothing to copy here/,
        ],
        [{ checks: chosen, copy_from: 'ZCLASSIC' }, /one of checks and/],
        [{}, /one of checks and/],
      ];
      for (const [args, words] of cases) {
        const server = new StepServer(system());
        await assert.rejects(
          run({ ...NEW, ...args, write: true }, server),
          words,
        );
        assert.deepEqual(wrote(server), []);
      }
    });

    it('a write that fails after the create names the variant left inactive; the lock is released', async () => {
      const answers = system();
      const server = new StepServer((step, args) =>
        step === 'UpdateCheckVariant'
          ? refused({ message: 'locked by another', origin: 'refusal' })
          : answers(step, args),
      );
      await assert.rejects(
        run({ ...NEW, checks: chosen, write: true }, server),
        /ZNEW_VARIANT was created and failed before its checks were set.*locked by another/,
      );
      assert.equal(server.names().includes('ActivateObjects'), false);
      assert.equal(
        server.names().includes('HandlerWrite unlock'),
        set === 'compact',
      );
    });
  });
}
