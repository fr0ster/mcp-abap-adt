/**
 * scripts/ci/publish-gate.ts: scripts/publish-all.sh publishes nothing unless
 * the working tree is clean, HEAD is origin/main after a fetch, HEAD carries
 * v<version>, and the Release workflow run of that tag on HEAD concluded
 * success. A dry run checks the clean tree only and says what it skipped.
 * `decide` runs on given facts; `gather` against a scripted git and gh —
 * nothing reaches a real program.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  decide,
  gather,
  type PublishFacts,
  type Run,
} from '../../../../scripts/ci/publish-gate';
import { repositoryRoot } from '../../helpers/repoRoot';

const HEAD = 'abc123';
const VERSION = '26.6.0';
const TAG = `v${VERSION}`;

const verified = (over: Partial<PublishFacts> = {}): PublishFacts => ({
  dryRun: false,
  changes: [],
  fetched: true,
  head: HEAD,
  originMain: HEAD,
  version: VERSION,
  tagsAtHead: ['v26.5.9', TAG],
  releaseRun: { status: 'completed', conclusion: 'success' },
  ...over,
});

const refusal = (facts: PublishFacts): string => {
  const verdict = decide(facts);
  assert.equal(verdict.ok, false);
  return verdict.ok ? '' : verdict.message;
};

describe('decide: a publish only from a verified release', () => {
  it('passes the tagged origin/main whose Release run succeeded', () => {
    assert.deepStrictEqual(decide(verified()), {
      ok: true,
      notes: [
        `HEAD is origin/main, tagged ${TAG}, and its Release workflow run succeeded.`,
      ],
    });
  });

  it('refuses a working tree that is not clean, a dry run too', () => {
    for (const dryRun of [false, true])
      assert.match(
        refusal(verified({ dryRun, changes: ['?? stray.txt'] })),
        /^The working tree is not clean \(1 change\(s\)/,
      );
    assert.match(
      refusal(verified({ changes: undefined })),
      /git status did not answer/,
    );
  });

  it('refuses when the fetch failed or HEAD is not origin/main', () => {
    assert.match(
      refusal(verified({ fetched: false })),
      /git fetch origin failed/,
    );
    assert.match(
      refusal(verified({ originMain: 'def456' })),
      /^HEAD \(abc123\) is not origin\/main \(def456\)/,
    );
    assert.match(
      refusal(verified({ head: undefined })),
      /did not answer HEAD or origin\/main/,
    );
  });

  it('refuses a HEAD without the tag of the version', () => {
    for (const tagsAtHead of [[], ['v26.5.9'], [`${TAG}-rc`]])
      assert.match(
        refusal(verified({ tagsAtHead })),
        new RegExp(`^HEAD carries no tag ${TAG}`),
        tagsAtHead.join(),
      );
    assert.match(
      refusal(verified({ tagsAtHead: undefined })),
      /--points-at HEAD did not answer/,
    );
  });

  it('refuses without a successful, finished Release run of the tag', () => {
    assert.match(
      refusal(verified({ releaseRun: null })),
      new RegExp(`^No Release workflow run of ${TAG} on HEAD`),
    );
    assert.match(
      refusal(verified({ releaseRun: undefined })),
      /gh did not answer/,
    );
    assert.match(
      refusal(
        verified({ releaseRun: { status: 'in_progress', conclusion: '' } }),
      ),
      /has not finished \(in_progress\)/,
    );
    for (const conclusion of ['failure', 'cancelled', 'skipped', ''])
      assert.match(
        refusal(verified({ releaseRun: { status: 'completed', conclusion } })),
        /not success: the release is not verified/,
        conclusion,
      );
  });

  it('a dry run skips the main, tag and Release checks and says so', () => {
    const verdict = decide(
      verified({
        dryRun: true,
        fetched: false,
        head: undefined,
        originMain: undefined,
        tagsAtHead: undefined,
        releaseRun: undefined,
      }),
    );
    assert.deepStrictEqual(verdict, {
      ok: true,
      notes: [
        `Dry run: NOT checked — HEAD is origin/main, HEAD carries ${TAG}, the Release workflow of ${TAG} succeeded. A real publish refuses without them.`,
      ],
    });
  });
});

/** A scripted git and gh: each answer by its command line; the calls recorded. */
function scripted(answers: Record<string, string | undefined>) {
  const calls: string[] = [];
  const run: Run = (program, args) => {
    const line = [program, ...args].join(' ');
    calls.push(line);
    return answers[line];
  };
  return { run, calls };
}

const GH_RUNS =
  'gh run list --workflow release.yml --branch v26.6.0 --event push --limit 20 --json databaseId,event,headBranch,headSha,status,conclusion,createdAt';

const releaseRun = (over: Record<string, unknown> = {}) => ({
  databaseId: 1,
  event: 'push',
  headBranch: TAG,
  headSha: HEAD,
  status: 'completed',
  conclusion: 'success',
  ...over,
});

const world = (runs: unknown) => ({
  'git status --porcelain': '',
  'git fetch --quiet origin': '',
  'git rev-parse HEAD': `${HEAD}\n`,
  'git rev-parse origin/main': `${HEAD}\n`,
  'git tag --points-at HEAD': `v26.5.9\n${TAG}\n`,
  [GH_RUNS]: JSON.stringify(runs),
});

describe('gather: what git and gh answer', () => {
  it('reads every fact of a verified release', () => {
    const { run, calls } = scripted(world([releaseRun()]));
    assert.deepStrictEqual(gather(run, VERSION, false), verified());
    assert.deepStrictEqual(calls, [
      'git status --porcelain',
      'git fetch --quiet origin',
      'git rev-parse HEAD',
      'git rev-parse origin/main',
      'git tag --points-at HEAD',
      GH_RUNS,
    ]);
  });

  it('the newest run of the tag on HEAD decides; other tags, commits and events are not read', () => {
    const cases: [unknown[], PublishFacts['releaseRun']][] = [
      [
        [releaseRun({ conclusion: 'failure' }), releaseRun()],
        {
          status: 'completed',
          conclusion: 'failure',
        },
      ],
      [
        [
          releaseRun({ headSha: 'other' }),
          releaseRun({ conclusion: 'failure' }),
        ],
        {
          status: 'completed',
          conclusion: 'failure',
        },
      ],
      [[releaseRun({ headBranch: 'v26.5.9' })], null],
      [[releaseRun({ headSha: 'other' })], null],
      [[releaseRun({ event: 'workflow_dispatch' })], null],
      [[], null],
    ];
    for (const [runs, expected] of cases) {
      const { run } = scripted(world(runs));
      assert.deepStrictEqual(
        gather(run, VERSION, false).releaseRun,
        expected,
        JSON.stringify(runs),
      );
    }
  });

  it('an answer of gh that is not a list of runs is no answer', () => {
    for (const answer of ['not json', '{"runs":[]}', undefined]) {
      const { run } = scripted({ ...world([]), [GH_RUNS]: answer });
      assert.equal(gather(run, VERSION, false).releaseRun, undefined);
    }
  });

  it('a failed fetch stops the gathering: nothing is compared', () => {
    const { run, calls } = scripted({
      ...world([releaseRun()]),
      'git fetch --quiet origin': undefined,
    });
    const facts = gather(run, VERSION, false);
    assert.equal(facts.fetched, false);
    assert.deepStrictEqual(calls, [
      'git status --porcelain',
      'git fetch --quiet origin',
    ]);
    assert.match(refusal(facts), /git fetch origin failed/);
  });

  it('a dry run reads the working tree only', () => {
    const { run, calls } = scripted(world([]));
    gather(run, VERSION, true);
    assert.deepStrictEqual(calls, ['git status --porcelain']);
  });
});

describe('publish-all.sh runs the gate before any publish', () => {
  const script = readFileSync(
    join(repositoryRoot(__dirname), 'scripts', 'publish-all.sh'),
    'utf8',
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));

  it('refuses and exits non-zero when the gate refuses, before the first npm publish', () => {
    const gate = script.indexOf(
      `if ! node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON -e "import('./scripts/ci/publish-gate.ts').then((gate) => gate.main(process.argv.slice(1)))" -- $DRY; then`,
    );
    assert.ok(gate >= 0);
    assert.deepStrictEqual(script.slice(gate + 1, gate + 4), [
      'echo "Publish refused: not a verified release (see above)." >&2',
      'exit 1',
      'fi',
    ]);
    const publish = script.findIndex((line) => line.startsWith('npm publish'));
    assert.ok(publish > gate);
  });
});
