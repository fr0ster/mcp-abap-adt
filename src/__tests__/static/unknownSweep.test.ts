/**
 * The type gate (`helpers/unknownSweep.ts`): every expression typed `any` —
 * kept, read, inspected or handed into a narrower slot — is an error, unless
 * it is handed on whole into a slot declared `unknown` or `any`, or inside a
 * listed boundary. No lint rule or compiler option sees such an expression
 * (measured: `JSON.parse(text).field` in a production file leaves
 * `npm run lint:check` and `npm run test:check` green); the keyword `any`
 * written is Biome's `noExplicitAny`.
 */
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { REPO } from '../unit/sources/helpers/failureScan';
import {
  eachProject,
  fixtureProgram,
  gateSites,
  PARSE_SITES,
  PROGRAM_INPUT_SITES,
  SINK_SITES,
  SINK_SLOTS,
  sweepProduction,
  THROWN_READERS,
} from '../unit/sources/helpers/unknownSweep';

const FIXTURES = path.join(
  REPO,
  'src/__tests__/unit/sources/__fixtures__/typeGate',
);

/** The line of each site of a fixture, in order. */
function linesOf(fixture: string): number[] {
  const file = path.join(FIXTURES, `${fixture}.ts`);
  return gateSites(fixtureProgram([file]), new Set([file]))
    .map((site) => Number(site.where.split(':').pop()))
    .sort((a, b) => a - b);
}

describe('the type gate: an expression typed any is an error', () => {
  it('kept, read, inspected or handed into a narrower slot is an error; handed on whole into an unknown or any slot it passes', () => {
    assert.deepEqual(linesOf('anyErrors'), [8, 9, 14, 14, 19, 24, 30, 35, 59]);
  });
});

describe('the sweep reads only programs the compiler accepts', () => {
  const base = 'src/__tests__/unit/sources/__fixtures__/sweepProjects';
  const project = (name: string) => ({
    tsconfig: `${base}/${name}/tsconfig.json`,
    dir: `${base}/${name}/src`,
  });

  it('a project with a diagnostic before emit fails the sweep, naming the project and its first diagnostics', () => {
    assert.throws(
      () => eachProject([project('unresolved')], () => []),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes(`${base}/unresolved/tsconfig.json`) &&
        error.message.includes("Cannot find module '@sibling/unbuilt'"),
    );
    assert.deepEqual(
      eachProject([project('resolved')], (program) => [
        program.getRootFileNames().length,
      ]),
      [1],
    );
  });
});

describe('production', () => {
  // One sweep for both cases, run inside the first that asks (a failing
  // sweep fails a case): every project's program is built and checked once.
  let swept: ReturnType<typeof sweepProduction> | undefined;
  const sweep = () => {
    swept ??= sweepProduction();
    return swept;
  };

  it('has no expression typed any outside a listed boundary', () => {
    assert.deepEqual(
      sweep().sites.map((site) => `${site.where} ${site.text}`),
      [],
    );
  });

  it('names no listed boundary that is gone', () => {
    assert.deepEqual(
      [
        ...[
          ...THROWN_READERS,
          ...PARSE_SITES,
          ...PROGRAM_INPUT_SITES,
          ...SINK_SITES,
        ].filter((entry) => !sweep().keys.has(entry)),
        ...[...SINK_SLOTS.values()].filter(
          (reader) =>
            ![...sweep().keys].some((key) => key.startsWith(`${reader}(`)),
        ),
      ],
      [],
    );
  });
});
