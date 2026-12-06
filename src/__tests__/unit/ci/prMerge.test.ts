/**
 * scripts/ci/pr-merge.sh, run for real by bash against a scripted `gh`: a
 * test double first on PATH that answers from a state file and records
 * every call, and a `sleep` that returns at once, so every wait is bounded
 * and nothing reaches the network.
 *
 * Runs on Linux and macOS; skipped on Windows, where the double (a script
 * with a shebang on PATH) does not run under bash as it does elsewhere.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';

const SCRIPT = join(repositoryRoot(__dirname), 'scripts', 'ci', 'pr-merge.sh');

/** What the double answers. `heads` are the successive headRefOid answers; the last repeats. */
interface PrState {
  state: string;
  isDraft: boolean;
  isCrossRepository: boolean;
  baseRefName: string;
  mergeable: string[];
  heads: string[];
  behind: number;
  autoMerge: boolean;
  runId: string;
  /** The PR's file list as GitHub's pulls/<n>/files answers it; the double applies the script's own --jq with jq. */
  files?: { status: string; filename: string }[];
  /** Calls (by the start of their arguments) that fail: gh exits 1, answering nothing. */
  failing?: string[];
}

const GH = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(process.env.GH_STATE, 'utf8'));
fs.appendFileSync(process.env.GH_LOG, JSON.stringify(args) + '\\n');
if ((state.failing || []).some((start) => args.join(' ').startsWith(start))) {
  process.stderr.write('gh: HTTP 502\\n');
  process.exit(1);
}
const save = () => fs.writeFileSync(process.env.GH_STATE, JSON.stringify(state));
const next = (key) => {
  const list = state[key];
  const value = list.length > 1 ? list.shift() : list[0];
  save();
  return value;
};
const say = (text) => process.stdout.write(String(text) + '\\n');
const json = args[args.indexOf('--json') + 1];
const jq = args[args.indexOf('--jq') + 1] || '';
if (args[0] === 'repo' && args[1] === 'view') {
  say(json === 'nameWithOwner' ? 'owner/repo' : 'main');
} else if (args[0] === 'pr' && args[1] === 'view') {
  if (jq.includes('!= null')) say(state.autoMerge);
  else if (json === 'headRefOid') say(next('heads'));
  else if (json === 'mergeable') say(next('mergeable'));
  else say(state[json]);
} else if (args[0] === 'api' && args[1].includes('/pulls/')) {
  const out = require('node:child_process').spawnSync('jq', ['-r', jq], {
    input: JSON.stringify(state.files || []),
    encoding: 'utf8',
  });
  if (out.status !== 0) { process.stderr.write(out.stderr); process.exit(1); }
  process.stdout.write(out.stdout);
} else if (args[0] === 'api') {
  say(state.behind);
} else if (args[0] === 'pr' && args[1] === 'update-branch') {
  // GitHub moves the head; the answers in heads play that out.
} else if (args[0] === 'pr' && args[1] === 'merge') {
  if (args.includes('--disable-auto')) state.autoMerge = false;
  else state.autoMerge = true;
  save();
} else if (args[0] === 'run' && args[1] === 'list') {
  say(state.runId);
} else if (args[0] === 'run' && args[1] === 'view') {
  say('https://example.invalid/run/' + args[2]);
} else {
  process.stderr.write('unexpected gh ' + args.join(' ') + '\\n');
  process.exit(9);
}
`;

const dir = mkdtempSync(join(tmpdir(), 'pr-merge-'));
after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'gh'), GH);
chmodSync(join(dir, 'gh'), 0o755);
writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n');
chmodSync(join(dir, 'sleep'), 0o755);

const ready = (over: Partial<PrState> = {}): PrState => ({
  state: 'OPEN',
  isDraft: false,
  isCrossRepository: false,
  baseRefName: 'main',
  mergeable: ['MERGEABLE'],
  heads: ['h1'],
  behind: 0,
  autoMerge: false,
  runId: '77',
  ...over,
});

let runs = 0;
function prMerge(state: PrState) {
  runs++;
  const stateFile = join(dir, `state-${runs}.json`);
  const log = join(dir, `log-${runs}.jsonl`);
  writeFileSync(stateFile, JSON.stringify(state));
  writeFileSync(log, '');
  const result = spawnSync('bash', [SCRIPT, '7'], {
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      PATH: [dir, dirname(process.execPath), '/usr/bin', '/bin'].join(':'),
      GH_STATE: stateFile,
      GH_LOG: log,
    },
  });
  const calls = readFileSync(log, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => (JSON.parse(line) as string[]).join(' '));
  return {
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
    calls,
  };
}

const mutating = (calls: string[]) =>
  calls.filter(
    (call) =>
      call.startsWith('pr merge') || call.startsWith('pr update-branch'),
  );

describe('pr:merge against a scripted gh', {
  skip: process.platform === 'win32',
}, () => {
  const refusals: [string, Partial<PrState>, RegExp][] = [
    ['not open', { state: 'CLOSED' }, /is CLOSED, not open/],
    ['a draft', { isDraft: true }, /is a draft/],
    [
      'from a fork',
      { isCrossRepository: true },
      /comes from another repository/,
    ],
    [
      'into another base',
      { baseRefName: 'feature' },
      /merges into feature, not main/,
    ],
    [
      'not mergeable',
      { mergeable: ['CONFLICTING'] },
      /is not mergeable \(CONFLICTING\)/,
    ],
    [
      'never mergeable within the wait',
      { mergeable: ['UNKNOWN'] },
      /is not mergeable \(UNKNOWN\)/,
    ],
  ];
  for (const [label, over, words] of refusals) {
    it(`refuses a PR ${label}, changing nothing`, () => {
      const { status, stderr, calls } = prMerge(ready(over));
      assert.equal(status, 1);
      assert.match(stderr, words);
      assert.deepStrictEqual(mutating(calls), []);
    });
  }

  const file = (status: string, filename: string) => ({ status, filename });
  const planPath = 'docs/superpowers/2026-12-05-x-plan.md';
  const changeDocumentCases: [
    string,
    { status: string; filename: string }[],
  ][] = [
    ['an added plan', [file('modified', 'src/a.ts'), file('added', planPath)]],
    ['a plan copied into docs/superpowers', [file('copied', planPath)]],
    [
      'a spec renamed into docs/superpowers',
      [file('renamed', 'docs/superpowers/2026-12-05-x-spec.md')],
    ],
  ];
  for (const [label, files] of changeDocumentCases) {
    it(`refuses a PR with ${label}, changing nothing`, () => {
      const { status, stderr, calls } = prMerge(ready({ files }));
      assert.equal(status, 1);
      assert.match(stderr, /adds change documents: docs\/superpowers\//);
      assert.match(stderr, /nothing was changed/);
      assert.equal(stderr.split('adds change documents').length - 1, 1);
      assert.equal(stderr.split('nothing was changed').length - 1, 1);
      assert.equal(stderr.split('adds change documents').length - 1, 1);
      assert.deepStrictEqual(mutating(calls), []);
    });
  }

  it('reads every page of the PR file list', () => {
    const { calls } = prMerge(ready());
    const listing = calls.filter((call) =>
      call.startsWith('api repos/owner/repo/pulls/7/files'),
    );
    assert.equal(listing.length, 1);
    assert.ok(listing[0]?.includes('--paginate'));
  });

  it('reads every page of the PR file list', () => {
    const { calls } = prMerge(ready());
    const listing = calls.filter((call) =>
      call.startsWith('api repos/owner/repo/pulls/7/files'),
    );
    assert.equal(listing.length, 1);
    assert.ok(listing[0]?.includes('--paginate'));
  });

  it('passes a research note, a removed plan and a modified plan', () => {
    const { status, calls } = prMerge(
      ready({
        files: [
          file('added', 'docs/superpowers/2026-12-05-x-research.md'),
          file('removed', planPath),
          file('modified', 'docs/superpowers/2026-12-05-y-plan.md'),
        ],
      }),
    );
    assert.equal(status, 0);
    assert.deepStrictEqual(mutating(calls), [
      'pr merge 7 --auto --merge --match-head-commit h1',
    ]);
  });

  it('a failed file list stops the script, changing nothing', () => {
    const { status, stderr, calls } = prMerge(
      ready({ failing: ['api repos/owner/repo/pulls/7/files'] }),
    );
    assert.equal(status, 1);
    assert.match(stderr, /gh could not read the files of PR #7/);
    assert.deepStrictEqual(mutating(calls), []);
  });

  it('enables auto-merge with a merge commit for the head it read, and prints the run', () => {
    const { status, stdout, calls } = prMerge(ready());
    assert.equal(status, 0, stdout);
    assert.deepStrictEqual(mutating(calls), [
      'pr merge 7 --auto --merge --match-head-commit h1',
    ]);
    assert.match(stdout, /https:\/\/example\.invalid\/run\/77/);
  });

  it('waits for mergeability GitHub has not computed yet', () => {
    const { status, calls } = prMerge(
      ready({ mergeable: ['UNKNOWN', 'UNKNOWN', 'MERGEABLE'] }),
    );
    assert.equal(status, 0);
    assert.equal(
      calls.filter(
        (call) => call === 'pr view 7 --json mergeable --jq .mergeable',
      ).length,
      3,
    );
  });

  it('a branch behind its base: updates it, waits for the new head, then enables for that head', () => {
    const { status, calls } = prMerge(
      ready({ behind: 2, heads: ['old', 'old', 'old', 'new'] }),
    );
    assert.equal(status, 0);
    assert.deepStrictEqual(mutating(calls), [
      'pr update-branch 7',
      'pr merge 7 --auto --merge --match-head-commit new',
    ]);
  });

  it('disables an existing auto-merge before the branch moves', () => {
    const { status, calls } = prMerge(
      ready({ autoMerge: true, behind: 1, heads: ['old', 'new'] }),
    );
    assert.equal(status, 0);
    assert.deepStrictEqual(mutating(calls), [
      'pr merge 7 --disable-auto',
      'pr update-branch 7',
      'pr merge 7 --auto --merge --match-head-commit new',
    ]);
  });

  it('refuses when the head changes during the wait, enabling nothing', () => {
    const { status, stderr, calls } = prMerge(ready({ heads: ['h1', 'h2'] }));
    assert.equal(status, 1);
    assert.match(stderr, /changed while pr:merge ran \(h1, now h2\)/);
    assert.deepStrictEqual(mutating(calls), []);
  });

  it('refuses when GitHub never reports the updated head', () => {
    const { status, stderr, calls } = prMerge(
      ready({ behind: 1, heads: ['old'] }),
    );
    assert.equal(status, 1);
    assert.match(stderr, /has not reported the updated head/);
    assert.deepStrictEqual(mutating(calls), ['pr update-branch 7']);
  });

  for (const [label, failing] of [
    ['the state lookup', 'pr view 7 --json state'],
    ['the draft lookup', 'pr view 7 --json isDraft'],
    ['the auto-merge lookup', 'pr view 7 --json autoMergeRequest'],
  ] as const) {
    it(`a failed ${label} stops the script, changing nothing`, () => {
      const { status, stderr, calls } = prMerge(ready({ failing: [failing] }));
      assert.equal(status, 1);
      assert.match(stderr, /gh could not read/);
      assert.deepStrictEqual(mutating(calls), []);
    });
  }

  it('a failed disable stops the script before auto-merge is enabled again', () => {
    const { status, stderr, calls } = prMerge(
      ready({ autoMerge: true, failing: ['pr merge 7 --disable-auto'] }),
    );
    assert.equal(status, 1);
    assert.match(stderr, /could not disable the auto-merge/);
    assert.deepStrictEqual(mutating(calls), ['pr merge 7 --disable-auto']);
  });

  it('a failed update-branch stops the script before auto-merge is enabled', () => {
    const { status, stderr, calls } = prMerge(
      ready({
        behind: 1,
        heads: ['old', 'new'],
        failing: ['pr update-branch'],
      }),
    );
    assert.equal(status, 1);
    assert.match(stderr, /could not update the branch/);
    assert.deepStrictEqual(mutating(calls), ['pr update-branch 7']);
  });

  it('refuses a missing or non-numeric argument before calling gh', () => {
    for (const arg of [[], ['x7']]) {
      const result = spawnSync('bash', [SCRIPT, ...arg], {
        encoding: 'utf8',
        env: { PATH: [dir, '/usr/bin', '/bin'].join(':') },
      });
      assert.equal(result.status, 2);
      assert.match(result.stderr, /usage: npm run pr:merge -- <PR number>/);
    }
  });
});
