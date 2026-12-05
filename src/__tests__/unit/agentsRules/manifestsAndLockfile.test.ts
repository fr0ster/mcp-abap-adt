/**
 * The manifests and the lockfile (AGENTS.md, "Enforced by CI"): a dependency
 * comes from the npm registry as a semver range, never from a local link.
 *
 * - every `package.json` of the repository declares its dependencies (all
 *   four kinds and `overrides`) only as semver ranges — no `file:`, `link:`,
 *   `workspace:`, git, URL, tarball, alias or tag specifier; a dependency on a
 *   package of this repository is a semver range too;
 * - `package-lock.json` holds `"link": true` only for a path of this
 *   repository's own packages, and every other package is `resolved` from
 *   `https://registry.npmjs.org/`.
 *
 * A lock entry without `resolved` (a bundled one, `inBundle`) is refused,
 * deliberately: nothing here is installed from inside another package.
 * A non-string specifier or a dependency block that is not an object is a
 * finding too.
 *
 * Plain code over parsed JSON: no regular expression runs over a specifier.
 * Each fixture under `__fixtures__/manifests/` breaks exactly one rule.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';

const REPO = repositoryRoot(__dirname);
const FIXTURES = path.join(
  REPO,
  'src/__tests__/unit/agentsRules/__fixtures__/manifests',
);
const REGISTRY = 'https://registry.npmjs.org/';
const KINDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;
const SKIPPED = new Set([
  'node_modules',
  '.git',
  '.worktrees',
  '.test-build',
  'dist',
  '__fixtures__',
]);

const isDigit = (c: string) => c >= '0' && c <= '9';
const isWord = (c: string) =>
  isDigit(c) || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '-';

/** One dotted part of a version: digits, or `x` / `X` / `*`. */
function partOk(part: string): boolean {
  if (part === 'x' || part === 'X' || part === '*') return true;
  return part.length > 0 && [...part].every(isDigit);
}

/** `1`, `1.2`, `1.2.x`, `1.2.3-alpha.1+build`, after any `v` / `=`. */
function versionOk(text: string): boolean {
  let rest = text.startsWith('v') ? text.slice(1) : text;
  const plus = rest.indexOf('+');
  if (plus >= 0) {
    const build = rest.slice(plus + 1);
    if (build.length === 0 || ![...build].every((c) => isWord(c) || c === '.'))
      return false;
    rest = rest.slice(0, plus);
  }
  const dash = rest.indexOf('-');
  if (dash >= 0) {
    const pre = rest.slice(dash + 1);
    if (pre.length === 0 || ![...pre].every((c) => isWord(c) || c === '.'))
      return false;
    rest = rest.slice(0, dash);
  }
  const parts = rest.split('.');
  return parts.length >= 1 && parts.length <= 3 && parts.every(partOk);
}

/** One comparator: an operator, then a version; or none (any version). */
function comparatorOk(text: string): boolean {
  if (text === '' || text === '*') return true;
  for (const op of ['>=', '<=', '^', '~', '>', '<', '=']) {
    if (text.startsWith(op)) return versionOk(text.slice(op.length));
  }
  return versionOk(text);
}

/** A semver range: comparator sets joined by `||`, a hyphen range allowed. */
function isSemverRange(spec: string): boolean {
  return spec.split('||').every((set) => {
    const words = set.split(' ').filter((w) => w !== '');
    if (words.length === 3 && words[1] === '-') {
      return versionOk(words[0] ?? '') && versionOk(words[2] ?? '');
    }
    return words.every(comparatorOk);
  });
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function isObject(value: Json | undefined): value is { [k: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every specifier string under `overrides`, nested objects included. */
function overrideSpecs(value: Json, name: string): [string, string][] {
  if (typeof value === 'string') return [[name, value]];
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    overrideSpecs(inner, `${name}>${key}`),
  );
}

/** What a manifest declares that is not a semver range. */
function manifestFindings(text: string): string[] {
  const manifest: Json = JSON.parse(text);
  if (!isObject(manifest)) return ['manifest is not an object'];
  const specs: [string, string][] = [];
  const findings: string[] = [];
  for (const kind of KINDS) {
    const block = manifest[kind];
    if (block === undefined) continue;
    if (!isObject(block)) {
      findings.push(`${kind}: ${JSON.stringify(block)}`);
      continue;
    }
    for (const [name, spec] of Object.entries(block)) {
      if (typeof spec === 'string') specs.push([`${kind}.${name}`, spec]);
      else findings.push(`${kind}.${name}: ${JSON.stringify(spec)}`);
    }
  }
  const overrides = manifest.overrides;
  if (overrides !== undefined)
    specs.push(...overrideSpecs(overrides, 'overrides'));
  return [
    ...findings,
    ...specs
      .filter(([, spec]) => !isSemverRange(spec))
      .map(([where, spec]) => `${where}: ${JSON.stringify(spec)}`),
  ];
}

/** What a lockfile holds that is a link out of the repository or not the registry. */
function lockFindings(text: string, own: ReadonlySet<string>): string[] {
  const lock: Json = JSON.parse(text);
  if (!isObject(lock) || !isObject(lock.packages)) return ['no packages'];
  const out: string[] = [];
  // The package a link points at is judged by the link, once.
  const targets = new Set(
    Object.values(lock.packages).flatMap((e) =>
      isObject(e) && e.link === true && typeof e.resolved === 'string'
        ? [e.resolved]
        : [],
    ),
  );
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (key === '' || targets.has(key) || !isObject(entry)) continue;
    if (entry.link === true) {
      const target = entry.resolved;
      if (typeof target !== 'string' || !own.has(target))
        out.push(`${key}: link to ${JSON.stringify(target)}`);
      continue;
    }
    if (!key.includes('node_modules/')) {
      if (!own.has(key)) out.push(`${key}: package outside node_modules`);
      continue;
    }
    const resolved = entry.resolved;
    if (typeof resolved !== 'string' || !resolved.startsWith(REGISTRY))
      out.push(`${key}: resolved ${JSON.stringify(resolved)}`);
  }
  return out;
}

/** Every `package.json` of the repository, skipping installs and fixtures. */
function manifests(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name))
        out.push(...manifests(path.join(dir, entry.name)));
    } else if (entry.name === 'package.json') {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

/**
 * This repository's own packages: the directories at the root holding a
 * manifest. Only top-level directories count, so a nested package fails closed.
 */
function ownPackages(): Set<string> {
  return new Set(
    fs
      .readdirSync(REPO, { withFileTypes: true })
      .filter(
        (e) =>
          e.isDirectory() &&
          !SKIPPED.has(e.name) &&
          fs.existsSync(path.join(REPO, e.name, 'package.json')),
      )
      .map((e) => e.name),
  );
}

const fixture = (name: string, file: string) =>
  fs.readFileSync(path.join(FIXTURES, name, file), 'utf8');

describe('manifests declare semver ranges only', () => {
  const files = manifests(REPO);

  it('sees the manifests, so the check is not vacuous', () => {
    assert.ok(files.length >= 15);
    assert.ok(files.includes(path.join(REPO, 'package.json')));
  });

  it('every manifest of the repository', () => {
    const offending = files.flatMap((file) =>
      manifestFindings(fs.readFileSync(file, 'utf8')).map(
        (finding) => `${path.relative(REPO, file)} ${finding}`,
      ),
    );
    assert.deepStrictEqual(offending, []);
  });

  it('accepts every form of a semver range (clean fixture)', () => {
    assert.deepStrictEqual(
      manifestFindings(fixture('clean-ranges', 'manifest.json')),
      [],
    );
  });

  const refused: [string, string][] = [
    ['file-path', 'file:../dep'],
    ['link-path', 'link:../dep'],
    ['workspace-spec', 'workspace:*'],
    ['git-spec', 'git+https://github.com/x/dep.git#main'],
    ['url-spec', 'https://example.com/dep.tgz'],
    ['tarball-spec', './dep-1.0.0.tgz'],
    ['alias-spec', 'npm:other@^1.0.0'],
    ['dist-tag', 'latest'],
  ];
  for (const [name, spec] of refused) {
    it(`refuses ${name} and nothing else`, () => {
      assert.deepStrictEqual(manifestFindings(fixture(name, 'manifest.json')), [
        `dependencies.dep: ${JSON.stringify(spec)}`,
      ]);
    });
  }

  const kinds: [string, string][] = [
    ['devDependencies', 'dev-dependency'],
    ['peerDependencies', 'peer-dependency'],
    ['optionalDependencies', 'optional-dependency'],
  ];
  for (const [kind, name] of kinds) {
    it(`refuses a bad entry in ${kind}`, () => {
      assert.deepStrictEqual(manifestFindings(fixture(name, 'manifest.json')), [
        `${kind}.dep: "file:../dep"`,
      ]);
    });
  }

  it('refuses a non-string specifier', () => {
    assert.deepStrictEqual(
      manifestFindings(fixture('non-string-spec', 'manifest.json')),
      ['dependencies.a: 1', 'dependencies.b: null', 'dependencies.c: {}'],
    );
  });

  it('refuses a dependency block that is not an object', () => {
    assert.deepStrictEqual(
      manifestFindings(fixture('non-object-block', 'manifest.json')),
      ['devDependencies: ["a"]'],
    );
  });

  it('refuses a link under overrides', () => {
    assert.deepStrictEqual(
      manifestFindings(fixture('overrides-link', 'manifest.json')),
      ['overrides>x>y: "file:../y"'],
    );
  });
});

describe('the lockfile links only this repository and resolves from the registry', () => {
  const own = ownPackages();

  it('sees the own packages and the lockfile', () => {
    assert.ok(own.has('server') && own.has('compact'));
    assert.ok(
      Object.keys(
        JSON.parse(
          fs.readFileSync(path.join(REPO, 'package-lock.json'), 'utf8'),
        ).packages,
      ).length > 100,
    );
  });

  it('the repository lockfile', () => {
    assert.deepStrictEqual(
      lockFindings(
        fs.readFileSync(path.join(REPO, 'package-lock.json'), 'utf8'),
        own,
      ),
      [],
    );
  });

  it('allows a link to an own package (clean fixture)', () => {
    assert.deepStrictEqual(
      lockFindings(
        fixture('lock-link-own', 'package-lock.json'),
        new Set(['own-pkg']),
      ),
      [],
    );
  });

  const refused: [string, string][] = [
    ['lock-link-foreign', 'node_modules/dep: link to "../outside/dep"'],
    [
      'lock-resolved-git',
      'node_modules/a: resolved "git+ssh://git@github.com/x/a.git#abc"',
    ],
    [
      'lock-resolved-other-host',
      'node_modules/a: resolved "https://example.com/a-1.0.0.tgz"',
    ],
    ['lock-resolved-file', 'node_modules/a: resolved "file:../a"'],
    ['lock-resolved-missing', 'node_modules/a: resolved undefined'],
    [
      'lock-path-outside-node-modules',
      'vendor/a: package outside node_modules',
    ],
  ];
  for (const [name, finding] of refused) {
    it(`refuses ${name} and nothing else`, () => {
      assert.deepStrictEqual(
        lockFindings(fixture(name, 'package-lock.json'), new Set(['own-pkg'])),
        [finding],
      );
    });
  }
});
