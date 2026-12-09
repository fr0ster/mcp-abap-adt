/**
 * A failure is read by structure through auth-errors — never by
 * `instanceof` of a chain class, never through a thrown value's `message`,
 * `stack`, `cause` or `name`, and a thrown value never goes whole into a log
 * line or a string. The scan (`helpers/failureScan.ts`) runs on the
 * TypeScript program with its type checker: what a name resolves to, never
 * what it is called.
 *
 * - `instanceof` of a chain class: every package's `src` (lib, core, http,
 *   sse).
 * - a thrown value's use: core, http and sse whole, and lib's auth, HTTP
 *   transport and embeddable server. lib's handlers and their libraries carry
 *   ADT errors, whose text is the tool's data; how they convert a
 *   refusal is the audit's, with its own list.
 *
 * The scan's own rules are load-bearing: each fixture under
 * `__fixtures__/failureScan/refused` is one way past a name-based scan and
 * must be reported; each under `clean` must not.
 *
 * Known limits — shapes the scan does not follow, left to review:
 * - `Reflect.get(v, 'message')` and other reflective reads;
 * - computed keys (`v[key]` with a non-literal `key`);
 * - an aliased sink (`const log = console.error; log(v)`);
 * - DOM-style callback parameters (`onerror = (e) => …`) and any rejection
 *   handler other than `.catch(h)` / `.then(_, h)`;
 * - a thrown value handed to a function outside the program (another
 *   package's), whose parameters are not followed.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  createProgram,
  type Finding,
  REPO,
  rel,
  scanProgram,
  tsFiles,
} from '../unit/sources/helpers/failureScan';

const PACKAGES = [
  'src',
  'server/src',
  'server-runtime/src',
  'http/src',
  'sse/src',
];
const THROWN_SCOPE = [
  'src/lib/auth',
  'src/lib/httpTransport',
  'src/embeddable',
  'server/src',
  'server-runtime/src',
  'http/src',
  'sse/src',
];

/**
 * The exact findings allowed, each with its reason. Empty: the instance
 * pool's shutdown report reads the state's own words (`failures`), else
 * `failureOf(e)?.message ?? errorClassOf(e)` — never a thrown message.
 */
const ALLOWED: ReadonlyArray<{ where: string; text: string; why: string }> = [];

/** Keyed by file, line and exact expression: any other read in that file fails. */
const isAllowed = (finding: Finding) =>
  ALLOWED.some(
    (allowed) =>
      finding.where === allowed.where && finding.text === allowed.text,
  );

describe('the sources', () => {
  const files = PACKAGES.flatMap((dir) => tsFiles(path.join(REPO, dir)));
  const inScope = (scope: readonly string[]) =>
    new Set(
      files.filter((file) =>
        scope.some((dir) => rel(file).startsWith(`${dir}/`)),
      ),
    );
  const all = new Set(files);
  const findings = scanProgram(createProgram(files), all, {
    instanceof: all,
    thrown: inScope(THROWN_SCOPE),
  });

  it('scans every package, the launcher included', () => {
    for (const dir of PACKAGES) {
      assert.equal(
        files.some((f) => rel(f).startsWith(`${dir}/`)),
        true,
        dir,
      );
    }
    assert.ok(files.map(rel).includes('server-runtime/src/stdio/launcher.ts'));
  });

  it('finds nothing but the listed exceptions', () => {
    assert.deepEqual(
      findings.filter((f) => !isAllowed(f)),
      [],
    );
  });

  it('every listed exception is still found (a stale entry fails)', () => {
    for (const allowed of ALLOWED) {
      assert.equal(
        findings.some(
          (f) => f.where === allowed.where && f.text === allowed.text,
        ),
        true,
        allowed.where,
      );
    }
  });
});

describe('the scan refuses every way past it, and only those', () => {
  const root = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'failureScan',
  );
  const refused = fs
    .readdirSync(path.join(root, 'refused'))
    .map((name) => path.join(root, 'refused', name));
  const clean = fs
    .readdirSync(path.join(root, 'clean'))
    .map((name) => path.join(root, 'clean', name));
  const fixtures = new Set([...refused, ...clean]);
  const findings = scanProgram(createProgram([...fixtures]), fixtures, {
    instanceof: fixtures,
    thrown: fixtures,
  });
  const of = (file: string) =>
    findings.filter((f) => f.where.startsWith(`${rel(file)}:`));

  it('has fixtures of both kinds', () => {
    assert.ok(refused.length >= 20, `${refused.length} refused fixtures`);
    assert.ok(clean.length >= 3, `${clean.length} clean fixtures`);
  });

  for (const file of refused) {
    const name = path.basename(file, '.ts');
    it(`refuses ${name}`, () => {
      const rule = name.startsWith('instanceof') ? 'instanceof' : 'thrown';
      assert.ok(
        of(file)
          .map((f) => f.rule)
          .includes(rule),
        `${name}: no ${rule} finding`,
      );
    });
  }

  for (const file of clean) {
    it(`accepts ${path.basename(file, '.ts')}`, () => {
      assert.deepEqual(of(file), []);
    });
  }
});
