/**
 * The shipped tool profiles (named tool profiles design, 2026-12-16): one
 * per use-case and workaround page on core, compact and tiny, derived from
 * the page's links in the set's view — its tool links (on compact the
 * link's value as `Tool.value`), its tool hints' tools, its workarounds'
 * tools —, the guide and resource tools, and, where the page has a
 * scripts route, the script-run tools and its library scripts' calls as
 * script-only; on tiny the page's tools script-only. Each profile names
 * only what its set serves, in the restriction lists' grammar.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  isReadTool,
  offersValue,
  type ProviderView,
} from '@mcp-abap-adt/lib/embeddable';
import {
  fullToolSet,
  setProviderView,
  type ToolSet,
  tinyHttpToolSet,
  tinyToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import {
  parseAllowedEntry,
  parseScriptOnlyEntry,
} from '../../../src/lib/access/deniedActions';
import { SCRIPT_MODEL_CEILING } from '../../../src/lib/access/toolAccess';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { COMPACT_GROUP_TOOLS } from '../compactGroups';
import { CORE_GROUP_TOOLS } from '../coreGroups';
import {
  type Link,
  type Page,
  profilePromptNames,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
  USE_CASES,
  WORKAROUNDS,
} from '../index';
import { SHIPPED_PROFILES } from './fixtures/shippedProfiles';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['compact', compactSet],
  ['tiny', tinyToolSet],
];

/** The guide tools: the server registers them beside the set where guide providers are. */
const GUIDE_TOOLS = ['ReadGuide', 'FindGuide', 'FindTool'];

/** Whether `view`'s set serves `grant` (`Tool` or `Tool.value`), the guide tools as the server adds them. */
function servedGrant(view: ProviderView, grant: string): boolean {
  const dot = grant.indexOf('.');
  const name = dot === -1 ? grant : grant.slice(0, dot);
  if (GUIDE_TOOLS.includes(name)) return true;
  const tool = view.modelTools.get(name) ?? view.scriptTools.get(name);
  if (tool === undefined) return false;
  return dot === -1 || offersValue(tool, grant.slice(dot + 1));
}

/** Every page with its profile name. */
const PAGES: ReadonlyArray<readonly [string, Page]> = [
  ...USE_CASES.map((page) => [`${page.group}/${page.name}`, page] as const),
  ...WORKAROUNDS.map((page) => [`workaround/${page.name}`, page] as const),
];

/** Every link of `page`, its steps' on `family`, an `anyOf`'s, an `on`'s and a `caller`'s included. */
function linksOf(page: Page, family: 'core' | 'compact'): Link[] {
  const links: Link[] = [];
  const visit = (link: Link) => {
    links.push(link);
    if ('anyOf' in link) link.anyOf.forEach(visit);
    if ('on' in link && link.on === family) visit(link.link);
    if ('caller' in link) visit(link.link);
  };
  page.requires.forEach(visit);
  for (const step of page.steps) {
    if (step.only !== undefined && step.only !== family) continue;
    [
      ...(step.needs ?? []),
      ...(step.unless ?? []),
      ...(step.see ?? []),
    ].forEach(visit);
  }
  return links;
}

describe('the shipped tool profiles', () => {
  it('a profile per page, named <group>/<page>', () => {
    assert.deepEqual(
      [...SHIPPED_PROFILE_NAMES],
      PAGES.map(([name]) => name),
    );
    assert.ok(SHIPPED_PROFILE_NAMES.includes('analytics/explain-report'));
    assert.ok(SHIPPED_PROFILE_NAMES.includes('workaround/class-enhancement'));
  });

  for (const [kind, set] of SETS) {
    describe(`on ${kind}`, () => {
      it('every name a profile holds is served by the set, in the grammar of its list', async () => {
        const view = await viewOf(set);
        const profiles = shippedProfiles(view, library);
        assert.ok(profiles.size > 0);
        for (const [name, profile] of profiles) {
          for (const grant of profile.allow) {
            assert.ok(servedGrant(view, grant), `${name}: ${grant}`);
            parseAllowedEntry(grant, name);
          }
          for (const grant of profile.scriptOnly) {
            assert.ok(servedGrant(view, grant), `${name}: ${grant}`);
            parseScriptOnlyEntry(grant, name);
          }
        }
      });

      it('every profile grants the guide and resource tools, and on tiny no page tool to the model', async () => {
        const view = await viewOf(set);
        for (const [name, profile] of shippedProfiles(view, library)) {
          for (const tool of ['ReadGuide', 'ListResources', 'ReadResource']) {
            assert.ok(profile.allow.includes(tool), `${name}: ${tool}`);
          }
          if (kind === 'tiny') {
            for (const grant of profile.allow) {
              assert.ok(SCRIPT_MODEL_CEILING.has(grant), `${name}: ${grant}`);
            }
            // A page about scripts of the model's own names only tools the
            // model holds on tiny: nothing script-only (owner, 2026-12-16).
            if (name !== 'support/script-generation') {
              assert.ok(profile.scriptOnly.length > 0, name);
            }
            assert.ok(profile.allow.includes('RunScript'), name);
          }
        }
      });

      it("a page's own served tool links and hints are in its profile, with the link's value on compact; an analytics page's hints, their reads alone", async () => {
        const view = await viewOf(set);
        const profiles = shippedProfiles(view, library);
        const family = kind === 'compact' ? 'compact' : 'core';
        const pageGrants = (name: string): readonly string[] => {
          const profile = profiles.get(name);
          assert.ok(profile !== undefined, name);
          return kind === 'tiny' ? profile.scriptOnly : profile.allow;
        };
        for (const [name, page] of PAGES) {
          const readsOnly = name.startsWith('analytics/');
          // The page's own links alone: a linked page is not followed.
          for (const each of [page]) {
            for (const link of linksOf(each, family)) {
              if ('tool' in link) {
                const tool =
                  family === 'compact' ? link.tool.compact : link.tool.core;
                if (tool === undefined) continue;
                const value =
                  family === 'compact' ? link.tool.compactValue : undefined;
                const grant = value === undefined ? tool : `${tool}.${value}`;
                if (!servedGrant(view, grant)) continue;
                const grants = pageGrants(name);
                // A tool every profile, or a profile with a scripts route,
                // grants the model already stays the model's on tiny.
                const allow = profiles.get(name)?.allow ?? [];
                assert.ok(
                  grants.includes(grant) ||
                    grants.includes(tool) ||
                    allow.includes(tool),
                  `${kind} ${name}: ${grant}`,
                );
              }
              if ('hint' in link) {
                const grants = pageGrants(name);
                const expected =
                  family === 'compact'
                    ? COMPACT_GROUP_TOOLS[link.hint].flatMap((entry) =>
                        'field' in entry
                          ? entry.values.map(
                              (value) => `${entry.tool}.${value}`,
                            )
                          : [entry.tool],
                      )
                    : CORE_GROUP_TOOLS[link.hint];
                for (const grant of expected) {
                  if (!servedGrant(view, grant)) continue;
                  const dot = grant.indexOf('.');
                  const named = dot === -1 ? grant : grant.slice(0, dot);
                  const tool =
                    view.modelTools.get(named) ?? view.scriptTools.get(named);
                  if (readsOnly && tool !== undefined && !isReadTool(tool)) {
                    continue;
                  }
                  assert.ok(
                    grants.includes(grant) ||
                      (dot !== -1 && grants.includes(grant.slice(0, dot))),
                    `${kind} ${name} (${link.hint}): ${grant}`,
                  );
                }
              }
            }
          }
        }
      });

      it('the script-run tools only where the page has a scripts route (always on tiny), with its scripts’ calls', async () => {
        const view = await viewOf(set);
        const run = kind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
        const profiles = shippedProfiles(view, library);
        const explain = profiles.get('analytics/explain-report');
        assert.ok(explain !== undefined);
        assert.ok(explain.allow.includes(run));
        // The corpus script reads programs: served to a run.
        const read = kind === 'compact' ? 'HandlerGet.PROGRAM' : 'GetProgram';
        assert.ok(
          [...explain.allow, ...explain.scriptOnly].includes(read),
          JSON.stringify(explain),
        );
        if (kind !== 'tiny') {
          // No library script, no scripts guide, no scripts prompt.
          const change = profiles.get('development/change-activate');
          assert.ok(change !== undefined);
          assert.equal(change.allow.includes(run), false, change.allow.join());
          assert.deepEqual([...change.scriptOnly], []);
        }
      });
    });
  }

  it('an analytics profile grants no write but the script run', async () => {
    // The script run is a write on a full set (`[read-only]` only on -ro).
    const runs = ['RunScript', 'HandlerScriptRun'];
    for (const [kind, set] of SETS) {
      const view = await viewOf(set);
      const profiles = shippedProfiles(view, library);
      const writes: string[] = [];
      let checked = 0;
      for (const [name] of PAGES) {
        if (!name.startsWith('analytics/')) continue;
        const profile = profiles.get(name);
        if (profile === undefined) continue;
        checked += 1;
        for (const grant of [...profile.allow, ...profile.scriptOnly]) {
          const dot = grant.indexOf('.');
          const tool = dot === -1 ? grant : grant.slice(0, dot);
          const served =
            view.modelTools.get(tool) ?? view.scriptTools.get(tool);
          if (served === undefined || isReadTool(served)) continue;
          if (runs.includes(tool)) continue;
          writes.push(`${name}: ${grant}`);
        }
      }
      assert.ok(checked >= 4, kind);
      assert.deepEqual(writes, [], kind);
    }
  });

  it('a support page keeps its hints whole: the debugger drives on dump-analysis, the schedule on compact trace-profile', async () => {
    const core = shippedProfiles(await viewOf(fullToolSet), library);
    const dump = core.get('support/dump-analysis');
    assert.ok(dump !== undefined);
    for (const tool of ['DebugSetBreakpoints', 'DebugStartListener']) {
      assert.ok(dump.allow.includes(tool), tool);
    }
    const compact = shippedProfiles(await viewOf(compactSet), library);
    const trace = compact.get('support/trace-profile');
    assert.ok(trace !== undefined);
    assert.ok(
      trace.allow.includes('HandlerProfileSchedule'),
      trace.allow.join(),
    );
  });

  it('a development page keeps its hints whole, writes included (change-activate)', async () => {
    const profile = shippedProfiles(await viewOf(fullToolSet), library).get(
      'development/change-activate',
    );
    assert.ok(profile !== undefined);
    for (const tool of ['CreateProgram', 'DeleteInclude', 'CreateClass']) {
      assert.ok(profile.allow.includes(tool), tool);
    }
  });

  it('explain-report grants what its steps read: function modules, where-used, the searches', async () => {
    const expected: ReadonlyArray<readonly [ToolSet, readonly string[]]> = [
      [
        fullToolSet,
        [
          'GetFunctionModule',
          'GetFunctionInclude',
          'GetFunctionGroup',
          'ListFunctionModules',
          'ListFunctionGroupIncludes',
          'GetWhereUsed',
          'SearchSource',
          'SearchObject',
        ],
      ],
      [
        compactSet,
        [
          'HandlerGet.FUNCTION_MODULE',
          'HandlerGet.FUNCTION_GROUP',
          'HandlerGetPartial.FUNCTION_MODULE',
          'HandlerSystem.where_used',
          'HandlerSystem.search_source',
          'HandlerSystem.search_object',
        ],
      ],
    ];
    for (const [set, grants] of expected) {
      const profile = shippedProfiles(await viewOf(set), library).get(
        'analytics/explain-report',
      );
      assert.ok(profile !== undefined);
      for (const grant of grants) {
        assert.ok(profile.allow.includes(grant), grant);
      }
    }
  });

  it('compact grants HandlerGet by its values, never whole, on explain-report', async () => {
    const profile = shippedProfiles(await viewOf(compactSet), library).get(
      'analytics/explain-report',
    );
    assert.ok(profile !== undefined);
    assert.ok(
      profile.allow.includes('HandlerGet.PROGRAM'),
      profile.allow.join(),
    );
    assert.ok(
      profile.allow.includes('HandlerGet.INCLUDE'),
      profile.allow.join(),
    );
    for (const list of [profile.allow, profile.scriptOnly]) {
      assert.equal(list.includes('HandlerGet'), false, list.join());
      assert.equal(list.includes('HandlerCreate'), false, list.join());
    }
  });

  it('class-enhancement: its own script alone — the run tools, its calls script-only, nothing of the helper-class page', async () => {
    for (const [kind, set] of SETS) {
      const profile = shippedProfiles(await viewOf(set), library).get(
        'workaround/class-enhancement',
      );
      assert.ok(profile !== undefined, kind);
      const run = kind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      const create = kind === 'compact' ? 'HandlerCreate.CLASS' : 'CreateClass';
      assert.ok(profile.allow.includes(run), kind);
      assert.equal(profile.allow.includes(create), false, kind);
      assert.ok(
        profile.scriptOnly.includes(create),
        `${kind}: ${profile.scriptOnly.join()}`,
      );
    }
  });

  it('a page linking a workaround does not carry its tools (run-class-or-fm: no class hint)', async () => {
    const profile = shippedProfiles(await viewOf(fullToolSet), library).get(
      'development/run-class-or-fm',
    );
    assert.ok(profile !== undefined);
    assert.equal(profile.allow.includes('CreateClass'), false);
    assert.equal(profile.scriptOnly.includes('CreateClass'), false);
  });

  it('every profile keeps the set’s session and store tools (tiny-http ceiling, core-http sessions)', async () => {
    for (const set of [tinyHttpToolSet, fullToolSet]) {
      const view = await viewOf(set, { transport: 'http' });
      for (const [name, profile] of shippedProfiles(view, library)) {
        for (const tool of [
          'SessionOpen',
          'SessionClose',
          'WriteResource',
          'WriteScript',
          'DiscardResource',
        ]) {
          assert.ok(profile.allow.includes(tool), `${name}: ${tool}`);
        }
      }
    }
  });

  it('each profile is exactly the recorded one, per set and page (allow and script-only)', async () => {
    for (const [kind, set, transport] of [
      ['core', fullToolSet, 'stdio'],
      ['compact', compactSet, 'stdio'],
      ['tiny', tinyToolSet, 'stdio'],
      ['tiny-http', tinyHttpToolSet, 'http'],
    ] as const) {
      const derived = shippedProfiles(
        await viewOf(set, { transport }),
        library,
      );
      assert.deepEqual(
        Object.fromEntries(
          [...derived].map(([name, profile]) => [
            name,
            { allow: [...profile.allow], scriptOnly: [...profile.scriptOnly] },
          ]),
        ),
        SHIPPED_PROFILES[kind],
        kind,
      );
    }
  });

  it('support/script-generation: the guide, session, store and run tools alone, nothing script-only (owner, 2026-12-16)', async () => {
    const own = new Set([
      'FindGuide',
      'ReadGuide',
      'FindTool',
      'ListResources',
      'ReadResource',
      'WriteResource',
      'WriteScript',
      'DiscardResource',
      'SessionOpen',
      'SessionClose',
      'HandlerSession',
      'RunScript',
      'GetScriptRun',
      'StopScript',
      'HandlerScriptRun',
      'HandlerScriptGet',
      'HandlerScriptStop',
    ]);
    for (const [kind, set] of SETS) {
      const profile = shippedProfiles(await viewOf(set), library).get(
        'support/script-generation',
      );
      assert.ok(profile !== undefined, kind);
      assert.deepEqual([...profile.scriptOnly], [], kind);
      for (const grant of profile.allow)
        assert.ok(own.has(grant), `${kind}: ${grant}`);
      const run = kind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      for (const tool of [run, 'WriteScript', 'WriteResource']) {
        assert.ok(profile.allow.includes(tool), `${kind}: ${tool}`);
      }
      assert.equal(new Set(profile.allow).size, profile.allow.length, kind);
    }
  });

  it('a page whose tools the set serves none of has no profile there', async () => {
    const view = await viewOf(fullToolSet, { allowed: ['ReadResource'] });
    assert.equal(shippedProfiles(view, library).size, 0);
  });

  it("a launcher's set view derives what a server's view of the whole set derives", async () => {
    for (const [kind, set] of SETS) {
      const server = shippedProfiles(await viewOf(set), library);
      const launcher = shippedProfiles(
        setProviderView(
          set,
          'stdio',
          { dataTools: true },
          {
            resourceTools: true,
            scriptRuns: true,
            sessionKeys: 16,
            nestingDepth: 1,
            systemType: 'onprem',
          },
        ),
        library,
      );
      // The same profiles; the launcher's may grant a tool the server
      // registers only where admitted (abapGit), which serves nothing more.
      const view = await viewOf(set);
      assert.deepEqual([...launcher.keys()], [...server.keys()], kind);
      for (const [name, profile] of launcher) {
        const theirs = server.get(name);
        assert.ok(theirs !== undefined, name);
        for (const [mine, them] of [
          [profile.allow, theirs.allow],
          [profile.scriptOnly, theirs.scriptOnly],
        ] as const) {
          assert.deepEqual(
            mine.filter((grant) => servedGrant(view, grant)),
            [...them],
            `${kind} ${name}`,
          );
        }
      }
    }
  });

  it("a profile's prompts are its page's, both subgroups", () => {
    assert.deepEqual(
      [...profilePromptNames('analytics/explain-report')],
      ['analytics-explain-report', 'analytics-explain-report-script'],
    );
    assert.deepEqual(
      [...profilePromptNames('workaround/class-enhancement')],
      ['workaround-class-enhancement', 'workaround-class-enhancement-script'],
    );
    assert.deepEqual([...profilePromptNames('mine')], []);
  });
});

describe('ACCESS_RESTRICTIONS.md lists the shipped profiles', () => {
  it('a row per profile, with the sets each is shipped on', async () => {
    const doc = readFileSync(
      join(repositoryRoot(__dirname), 'docs/user-guide/ACCESS_RESTRICTIONS.md'),
      'utf8',
    );
    const rows = new Map<string, readonly string[]>();
    for (const line of doc.split('\n')) {
      if (!line.startsWith('| `') || !line.includes('/')) continue;
      const cells = line.split('|').map((cell) => cell.trim());
      const name = cells[1]?.slice(1, -1);
      if (name === undefined || !SHIPPED_PROFILE_NAMES.includes(name)) continue;
      rows.set(name, cells.slice(3, 6));
    }
    assert.deepEqual([...rows.keys()], [...SHIPPED_PROFILE_NAMES]);
    const shippedOn = await Promise.all(
      SETS.map(async ([, set]) => shippedProfiles(await viewOf(set), library)),
    );
    for (const name of SHIPPED_PROFILE_NAMES) {
      assert.deepEqual(
        rows.get(name),
        shippedOn.map((profiles) => (profiles.has(name) ? 'yes' : '—')),
        name,
      );
    }
  });
});
