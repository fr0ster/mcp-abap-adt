/**
 * The publish gate (scripts/publish-all.sh runs it before any `npm publish`):
 * the packages are published only from a verified release —
 *
 * - the working tree is clean (nothing uncommitted, nothing untracked: npm
 *   would pack it);
 * - after `git fetch origin`, HEAD is origin/main;
 * - HEAD carries the tag `v<version of the root package.json>`;
 * - the Release workflow (release.yml) run of that tag, on HEAD, concluded
 *   success — the run whose `provenance` job found the tag to be a checked
 *   merge on main (scripts/ci/release-gate.ts).
 *
 * It guards against an accidental publication — from a branch, a dirty
 * checkout, an untagged commit or a release that failed its gate — not
 * against a deliberate `npm publish` by hand, which nothing in this
 * repository can stop.
 *
 * `--dry-run` (npm run release:dry, a rehearsal that publishes nothing, run
 * on the change's branch before the merge) checks the clean tree only and
 * says which checks it skipped.
 *
 * Run by Node itself (type stripping: Node 22.18 or later), from the
 * repository root:
 *
 *   node -e "import('./scripts/ci/publish-gate.ts').then((gate) => gate.main(process.argv.slice(1)))" -- [--dry-run]
 *
 * Type-checked by `npm run test:check`; src/__tests__/unit/ci/publishGate.test.ts
 * runs `decide` on given facts and `gather` against a scripted git and gh.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** The Release workflow run of the tag, as `gh run list` answers it. */
export interface ReleaseRun {
  status: string;
  conclusion: string;
}

/** What the gate knows; `undefined` where git or gh gave no answer. */
export interface PublishFacts {
  dryRun: boolean;
  /** `git status --porcelain` lines: empty when clean. */
  changes: string[] | undefined;
  /** Whether `git fetch origin` succeeded. */
  fetched: boolean;
  head: string | undefined;
  originMain: string | undefined;
  version: string;
  /** `git tag --points-at HEAD`. */
  tagsAtHead: string[] | undefined;
  /** The newest Release run of the tag on HEAD; null when there is none. */
  releaseRun: ReleaseRun | null | undefined;
}

export type PublishVerdict =
  | { ok: true; notes: string[] }
  | { ok: false; message: string };

export const tagOf = (version: string): string => `v${version}`;

export function decide(facts: PublishFacts): PublishVerdict {
  const tag = tagOf(facts.version);
  if (facts.changes === undefined)
    return { ok: false, message: 'git status did not answer.' };
  if (facts.changes.length > 0)
    return {
      ok: false,
      message: `The working tree is not clean (${facts.changes.length} change(s), untracked files included): publish only from a clean checkout of the tagged commit.`,
    };
  if (facts.dryRun)
    return {
      ok: true,
      notes: [
        `Dry run: NOT checked — HEAD is origin/main, HEAD carries ${tag}, the Release workflow of ${tag} succeeded. A real publish refuses without them.`,
      ],
    };
  if (!facts.fetched)
    return {
      ok: false,
      message:
        'git fetch origin failed: origin/main cannot be compared with HEAD.',
    };
  if (facts.head === undefined || facts.originMain === undefined)
    return { ok: false, message: 'git did not answer HEAD or origin/main.' };
  if (facts.head !== facts.originMain)
    return {
      ok: false,
      message: `HEAD (${facts.head}) is not origin/main (${facts.originMain}): check out the merged, tagged commit of main.`,
    };
  if (facts.tagsAtHead === undefined)
    return { ok: false, message: 'git tag --points-at HEAD did not answer.' };
  if (!facts.tagsAtHead.includes(tag))
    return {
      ok: false,
      message: `HEAD carries no tag ${tag} (the version of package.json): tag the merge commit and push the tag, then wait for the Release workflow.`,
    };
  if (facts.releaseRun === undefined)
    return {
      ok: false,
      message: `gh did not answer the Release workflow runs of ${tag}.`,
    };
  if (facts.releaseRun === null)
    return {
      ok: false,
      message: `No Release workflow run of ${tag} on HEAD: push the tag (git push origin ${tag}) and wait for it.`,
    };
  if (facts.releaseRun.status !== 'completed')
    return {
      ok: false,
      message: `The Release workflow run of ${tag} has not finished (${facts.releaseRun.status}): wait for it.`,
    };
  if (facts.releaseRun.conclusion !== 'success')
    return {
      ok: false,
      message: `The Release workflow run of ${tag} concluded ${facts.releaseRun.conclusion || 'without a conclusion'}, not success: the release is not verified. See docs/deployment/GITHUB_ACTIONS.md, Troubleshooting, "Release failed".`,
    };
  return {
    ok: true,
    notes: [
      `HEAD is origin/main, tagged ${tag}, and its Release workflow run succeeded.`,
    ],
  };
}

/** Runs a program, its stdout as text; undefined when it fails. */
export type Run = (program: string, args: string[]) => string | undefined;

const lines = (output: string): string[] =>
  output.split('\n').filter((line) => line.trim() !== '');

/** One run of `gh run list --json …`, read by shape: network data. */
function releaseRunOf(
  answer: string,
  tag: string,
  head: string,
): ReleaseRun | null | undefined {
  let parsed: unknown;
  try {
    const value: unknown = JSON.parse(answer);
    parsed = value;
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const field = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null
      ? Object.getOwnPropertyDescriptor(value, key)?.value
      : undefined;
  // gh lists the newest first: the first run of the tag on HEAD decides.
  for (const run of parsed) {
    if (field(run, 'event') !== 'push') continue;
    if (field(run, 'headBranch') !== tag) continue;
    if (field(run, 'headSha') !== head) continue;
    const status = field(run, 'status');
    const conclusion = field(run, 'conclusion');
    return {
      status: typeof status === 'string' ? status : '',
      conclusion: typeof conclusion === 'string' ? conclusion : '',
    };
  }
  return null;
}

export function gather(
  run: Run,
  version: string,
  dryRun: boolean,
): PublishFacts {
  const tag = tagOf(version);
  const status = run('git', ['status', '--porcelain']);
  const facts: PublishFacts = {
    dryRun,
    changes: status === undefined ? undefined : lines(status),
    fetched: false,
    head: undefined,
    originMain: undefined,
    version,
    tagsAtHead: undefined,
    releaseRun: undefined,
  };
  if (dryRun || facts.changes === undefined || facts.changes.length > 0)
    return facts;
  facts.fetched = run('git', ['fetch', '--quiet', 'origin']) !== undefined;
  if (!facts.fetched) return facts;
  facts.head = run('git', ['rev-parse', 'HEAD'])?.trim();
  facts.originMain = run('git', ['rev-parse', 'origin/main'])?.trim();
  const tags = run('git', ['tag', '--points-at', 'HEAD']);
  facts.tagsAtHead =
    tags === undefined ? undefined : lines(tags).map((t) => t.trim());
  if (facts.head === undefined) return facts;
  const runs = run('gh', [
    'run',
    'list',
    '--workflow',
    'release.yml',
    '--branch',
    tag,
    '--event',
    'push',
    '--limit',
    '20',
    '--json',
    'databaseId,event,headBranch,headSha,status,conclusion,createdAt',
  ]);
  facts.releaseRun =
    runs === undefined ? undefined : releaseRunOf(runs, tag, facts.head);
  return facts;
}

const execRun: Run = (program, args) => {
  try {
    return execFileSync(program, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  } catch {
    return undefined;
  }
};

/** The script's entry: prints the verdict, sets the exit code. */
export function main(args: string[]): void {
  const dryRun = args.includes('--dry-run');
  const manifest: unknown = JSON.parse(readFileSync('package.json', 'utf8'));
  const version =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest
      ? String(manifest.version)
      : '';
  const verdict = decide(gather(execRun, version, dryRun));
  if (verdict.ok) {
    for (const note of verdict.notes) process.stderr.write(`${note}\n`);
    return;
  }
  process.stderr.write(`REFUSED: ${verdict.message}\nNothing was published.\n`);
  process.exitCode = 1;
}
