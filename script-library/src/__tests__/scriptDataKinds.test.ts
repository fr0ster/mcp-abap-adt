/**
 * The kinds of data the shipped scripts take and store (owner, 2026-12-21):
 * a script needs data of a kind, wherever it comes from — a run in this
 * session, a resource of an earlier run, a URI the user gives. An arg that
 * takes another library script's result — its description names that
 * script (`development.js's development_uri`, `the corpus script`) or a URI
 * field another script answers (`index_uri`) — declares the kind it takes
 * (`"dataKind"` in `@input`); a script that answers such a field declares
 * the kind it stores (`@stores <kind>`). Every kind taken is stored by a
 * shipped script, and both sets carry the same kinds.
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

/** One arg as `@input` declares it: where it stands, its words and the kind it takes. */
interface Arg {
  readonly at: string;
  readonly description: string;
  readonly kind?: string;
}

/** Every schema with a description under `json`, nested ones too: an arg, a member of one. */
function argsUnder(json: unknown, at: string): Arg[] {
  if (typeof json !== 'object' || json === null) return [];
  if (Array.isArray(json)) {
    return json.flatMap((each, index) => argsUnder(each, `${at}[${index}]`));
  }
  const entries = Object.entries(json);
  const description = entries.find(([key]) => key === 'description')?.[1];
  const kind = entries.find(([key]) => key === 'dataKind')?.[1];
  const own: Arg[] =
    typeof description === 'string'
      ? [
          {
            at,
            description,
            ...(typeof kind === 'string' ? { kind } : {}),
          },
        ]
      : [];
  return [
    ...own,
    ...entries.flatMap(([key, value]) =>
      key === 'description' ? [] : argsUnder(value, `${at}.${key}`),
    ),
  ];
}

/** The args of a script: its input's own description left out. */
function argsOf(header: LibraryHeader): Arg[] {
  const { description: _own, ...rest } = header.script.inputSource;
  return argsUnder(rest, '@input');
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
  const summary = header.script.output?.properties?.find(
    (property) => property.name === 'summary',
  );
  return (summary?.schema.properties ?? [])
    .map((property) => property.name)
    .filter((name) => name.endsWith('_uri'));
}

/** The URI fields of `scripts` that `arg`'s words name. */
function namedFields(arg: Arg, scripts: readonly Parsed[]): string[] {
  const fields = new Set(scripts.flatMap((each) => uriFields(each.header)));
  return [...fields].filter((field) => holdsWord(arg.description, field));
}

/** Whether `arg` of `script` takes another script's result: names it, or a URI field another answers. */
function takesResult(
  script: Parsed,
  arg: Arg,
  scripts: readonly Parsed[],
): boolean {
  return scripts.some((other) => {
    if (other.path === script.path) return false;
    const name = other.header.script.name;
    return (
      arg.description.includes(`${name}.js`) ||
      arg.description.includes(`the ${name} script`) ||
      uriFields(other.header).some((field) => holdsWord(arg.description, field))
    );
  });
}

/** Each script of `set` with the kinds it stores and the kind each of its args takes. */
function kindsOf(set: 'core' | 'compact') {
  return Object.fromEntries(
    PARSED.filter((script) => script.set === set).map((script) => [
      script.path,
      {
        stores: [...script.header.stores].sort(),
        takes: argsOf(script.header).flatMap((arg) =>
          arg.kind === undefined ? [] : [`${arg.at}: ${arg.kind}`],
        ),
      },
    ]),
  );
}

describe('the kinds of data the shipped scripts take and store', () => {
  for (const set of ['core', 'compact'] as const) {
    const scripts = PARSED.filter((script) => script.set === set);
    describe(set, () => {
      for (const script of scripts) {
        it(`${script.path}: an arg that takes another script's result declares its kind`, () => {
          for (const arg of argsOf(script.header)) {
            if (takesResult(script, arg, scripts)) {
              assert.ok(
                arg.kind !== undefined,
                `${script.path} ${arg.at}: ${arg.description}`,
              );
            }
          }
        });
      }

      it('every kind an arg takes is stored by a shipped script of the set', () => {
        for (const script of scripts) {
          for (const arg of argsOf(script.header)) {
            if (arg.kind === undefined) continue;
            const kind = arg.kind;
            assert.ok(
              scripts.some((each) =>
                each.header.stores.some(
                  (stored) => stored === kind || kind.startsWith(`${stored}.`),
                ),
              ),
              `${script.path} ${arg.at}: ${kind}`,
            );
          }
        }
      });

      it('a script stores a kind exactly where it answers a URI field an arg of that kind names', () => {
        const fieldsOf = new Map<string, Set<string>>();
        for (const script of scripts) {
          for (const arg of argsOf(script.header)) {
            if (arg.kind === undefined) continue;
            const fields = fieldsOf.get(arg.kind) ?? new Set<string>();
            for (const field of namedFields(arg, scripts)) fields.add(field);
            fieldsOf.set(arg.kind, fields);
          }
        }
        for (const script of scripts) {
          const answered = uriFields(script.header);
          const expected = [...fieldsOf]
            .filter(([, fields]) => answered.some((field) => fields.has(field)))
            .map(([kind]) => kind)
            .sort();
          assert.deepEqual(
            [...script.header.stores].sort(),
            expected,
            script.path,
          );
        }
      });
    });
  }

  it('is the same in both sets', () => {
    assert.deepEqual(kindsOf('compact'), kindsOf('core'));
  });

  it('declares the kinds of the analysis scripts', () => {
    const core = kindsOf('core');
    const stores = (path: string) => core[path]?.stores;
    const takes = (path: string) => core[path]?.takes;
    assert.deepEqual(stores('analysis/development'), ['development']);
    assert.deepEqual(stores('analysis/corpus'), ['corpus-index']);
    assert.deepEqual(stores('analysis/examine-change'), ['corpus-index']);
    for (const path of [
      'analysis/explain-development',
      'analysis/write-specification',
    ]) {
      assert.deepEqual(stores(path), ['corpus-index', 'development'], path);
    }
    assert.deepEqual(takes('analysis/corpus'), [
      '@input.properties.development: development',
    ]);
    for (const path of ['analysis/code-facts', 'analysis/excerpt']) {
      assert.deepEqual(
        takes(path),
        ['@input.properties.index: corpus-index'],
        path,
      );
    }
    for (const path of [
      'analysis/call-graph',
      'analysis/dependency-graph',
      'analysis/impact',
    ]) {
      assert.deepEqual(
        takes(path),
        [
          '@input.properties.index: corpus-index',
          '@input.properties.development: development',
        ],
        path,
      );
    }
    for (const path of Object.keys(core)) {
      if (path.startsWith('workaround/')) {
        assert.deepEqual(core[path], { stores: [], takes: [] }, path);
      }
    }
  });
});
