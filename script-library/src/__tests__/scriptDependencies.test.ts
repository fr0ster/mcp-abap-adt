/**
 * Which shipped script waits for which (owner, 2026-12-21: scripts that can
 * run side by side run side by side, the ones that take another's result
 * wait for it). An arg that takes another library script's result names
 * that script in its description — `development.js's development_uri`,
 * `the corpus script`, or a URI field another script answers
 * (`index_uri`) — and the script declares it with `@after <group>/<name>`.
 * A URI field several scripts answer counts for the one that makes it, not
 * for those that pass it on from a script they run (`@runs`).
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type LibraryHeader, parseHeader } from '../index';
import { SHIPPED_SCRIPTS } from '../shipped';

interface Parsed {
  readonly path: string;
  readonly set: 'core' | 'compact';
  readonly header: LibraryHeader;
}

const PARSED: readonly Parsed[] = SHIPPED_SCRIPTS.map((script) => {
  const header = parseHeader(script.code);
  assert.ok(!('problems' in header), `${script.group}/${script.name}`);
  return {
    path: `${script.group}/${script.name}`,
    set: script.set,
    header,
  };
});

/** Every description under the properties of `schema`, nested ones too. */
function argDescriptions(schema: unknown): string[] {
  if (typeof schema !== 'object' || schema === null) return [];
  if (Array.isArray(schema)) return schema.flatMap(argDescriptions);
  return Object.entries(schema).flatMap(([key, value]) =>
    key === 'description' && typeof value === 'string'
      ? [value]
      : argDescriptions(value),
  );
}

/** The descriptions of a script's args: its input's own description left out. */
function argTexts(header: LibraryHeader): string[] {
  const { description: _own, ...rest } = header.script.inputSource;
  return argDescriptions(rest);
}

/** Whether `text` holds `word` with no name character on either side. */
function holdsWord(text: string, word: string): boolean {
  const named = (character: string | undefined) =>
    character !== undefined &&
    ((character >= 'a' && character <= 'z') ||
      (character >= 'A' && character <= 'Z') ||
      (character >= '0' && character <= '9') ||
      character === '_');
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (!named(text[at - 1]) && !named(text[at + word.length])) return true;
  }
  return false;
}

/** The URI fields a script answers. */
function uriFields(header: LibraryHeader): string[] {
  return (header.script.output?.properties ?? [])
    .map((property) => property.name)
    .filter((name) => name.endsWith('_uri'));
}

/** The scripts `path` runs, and theirs, in `scripts`. */
function runClosure(path: string, scripts: readonly Parsed[]): Set<string> {
  const seen = new Set<string>();
  const open = [path];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const script = scripts.find((each) => each.path === next);
    for (const run of script?.header.runs ?? []) {
      if (!seen.has(run)) {
        seen.add(run);
        open.push(run);
      }
    }
  }
  return seen;
}

/** The scripts whose results the args of `script` take, as their descriptions name them. */
function referred(script: Parsed, scripts: readonly Parsed[]): string[] {
  const texts = argTexts(script.header);
  const found = new Set<string>();
  for (const other of scripts) {
    if (other.path === script.path) continue;
    const name = other.header.script.name;
    const byName = texts.some(
      (text) =>
        text.includes(`${name}.js`) || text.includes(`the ${name} script`),
    );
    // A URI field it answers and makes itself, not one a script it runs makes.
    const ran = runClosure(other.path, scripts);
    const makes = uriFields(other.header).filter(
      (field) =>
        !scripts.some(
          (each) =>
            ran.has(each.path) && uriFields(each.header).includes(field),
        ),
    );
    const byField = makes.some((field) =>
      texts.some((text) => holdsWord(text, field)),
    );
    if (byName || byField) found.add(other.path);
  }
  return [...found].sort();
}

describe('the shipped scripts’ @after', () => {
  for (const set of ['core', 'compact'] as const) {
    const scripts = PARSED.filter((script) => script.set === set);
    describe(set, () => {
      for (const script of scripts) {
        it(`${script.path} waits for exactly the scripts whose results its args take`, () => {
          assert.deepEqual(
            [...script.header.after].sort(),
            referred(script, scripts),
          );
        });
      }

      it('names only shipped scripts of the set, never the script itself', () => {
        for (const script of scripts) {
          for (const path of script.header.after) {
            assert.notEqual(path, script.path, script.path);
            assert.ok(
              scripts.some((each) => each.path === path),
              `${script.path}: @after ${path}`,
            );
          }
        }
      });
    });
  }

  it('is the same in both sets', () => {
    const of = (set: 'core' | 'compact') =>
      Object.fromEntries(
        PARSED.filter((script) => script.set === set).map((script) => [
          script.path,
          script.header.after,
        ]),
      );
    assert.deepEqual(of('compact'), of('core'));
  });

  it('declares the waits of the analysis chain', () => {
    const core = (path: string) =>
      PARSED.find((script) => script.set === 'core' && script.path === path)
        ?.header.after;
    assert.deepEqual(core('analysis/corpus'), ['analysis/development']);
    assert.deepEqual(core('analysis/code-facts'), ['analysis/corpus']);
    assert.deepEqual(core('analysis/excerpt'), ['analysis/corpus']);
    for (const path of [
      'analysis/call-graph',
      'analysis/dependency-graph',
      'analysis/impact',
    ]) {
      assert.deepEqual(
        [...(core(path) ?? [])].sort(),
        ['analysis/corpus', 'analysis/development'],
        path,
      );
    }
    for (const path of [
      'analysis/development',
      'analysis/classes',
      'analysis/explain-development',
      'analysis/examine-change',
      'analysis/write-specification',
    ]) {
      assert.deepEqual(core(path), [], path);
    }
  });
});
