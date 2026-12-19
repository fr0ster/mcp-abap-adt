/** How each group of use cases makes its profile, and the recorded grants for each tool set. */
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
  fullReadOnlyToolSet,
  fullToolSet,
  setProviderView,
  type ToolSet,
  toolProfileOf,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import { parseAllowedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  guidesProvider,
  PROMPT_ROWS,
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
  USE_CASE_GROUPS,
  USE_CASES,
  type UseCase,
  type UseCaseGroup,
  WORKAROUNDS,
} from '../index';
import type { Link } from '../pages';
import { READ_CLASS, READ_INTERFACE, RUN_CLASS } from '../pageTools';
import { grantsOf, profileOf } from '../profiles';
import { linksOf } from '../provider';
import { SCRIPT_CALL } from '../select';
import { SHIPPED_PROFILES } from './fixtures/shippedProfiles';
import { hasProperty, servedTool, setText, stepLine } from './sourcePages';
import { compactReadOnlySet, compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['compact', compactSet],
];

/** The guide tools: the server registers them beside the set where guide providers are. */
const GUIDE_TOOLS = ['ReadGuide', 'FindGuide', 'FindTool'];

/** The profile each group's pages make. */
const PROFILE_OF: Readonly<Record<UseCaseGroup, string>> = {
  analytics: 'analysis',
  development: 'development',
  support: 'support',
};

/** The shipped use case `<group>/<name>`. */
function useCase(id: string): UseCase {
  const page = USE_CASES.find((each) => `${each.group}/${each.name}` === id);
  assert.ok(page, id);
  return page;
}

/** What the use case `id` alone grants. */
function pageGrants(
  view: ProviderView,
  id: string,
  scripts: typeof library | undefined = library,
): readonly string[] {
  const page = useCase(id);
  const grants = grantsOf(view, page.group, [page], scripts);
  assert.ok(grants, id);
  return grants.allow;
}

/** Tool identifiers in the prose itself, including inside code examples. */
function identifiers(text: string): readonly string[] {
  const words: string[] = [];
  let word = '';
  for (const char of text) {
    if (
      (char >= 'A' && char <= 'Z') ||
      (char >= 'a' && char <= 'z') ||
      (char >= '0' && char <= '9') ||
      char === '_'
    ) {
      word += char;
    } else if (word !== '') {
      words.push(word);
      word = '';
    }
  }
  if (word !== '') words.push(word);
  return words;
}

const DIRECT_SETS = [
  {
    set: fullToolSet,
    run: 'RunScript',
    results: ['GetBackgroundRun', 'ListBackgroundRuns', 'DiscardBackgroundRun'],
  },
  {
    set: compactSet,
    run: 'HandlerScriptRun',
    results: [
      'HandlerBackgroundRunGet',
      'HandlerBackgroundRunList',
      'HandlerBackgroundRunDiscard',
    ],
  },
];

describe('use-case routes under their shipped profiles', () => {
  it('every use-case and workaround step has a link or is marked as output or facts', () => {
    for (const page of [...USE_CASES, ...WORKAROUNDS]) {
      for (const step of page.steps) {
        if (step.output === true || step.facts === true) continue;
        assert.ok(
          (step.needs?.length ?? 0) + (step.see?.length ?? 0) > 0,
          `${page.name}: ${JSON.stringify(step.text)}`,
        );
      }
    }
  });

  it('each visible step uses tools and compact values the profile grants', async () => {
    const catalogs = await Promise.all(
      DIRECT_SETS.map(async ({ set }) => viewOf(set, { backgroundRuns: true })),
    );
    const names = new Set([
      ...GUIDE_TOOLS,
      ...catalogs.flatMap((view) => [...view.modelTools.keys()]),
    ]);
    for (const [index, { set, run }] of DIRECT_SETS.entries()) {
      const view = catalogs[index];
      assert.ok(view);
      for (const scripts of [library, undefined]) {
        const links = linksOf(view, scripts);
        const profiles = shippedProfiles(view, scripts);
        for (const page of USE_CASES) {
          const id = `${page.group}/${page.name}`;
          if (page.profile === false) continue;
          const profile = profiles.get(PROFILE_OF[page.group]);
          assert.ok(profile, id);
          const restricted = await viewOf(set, {
            backgroundRuns: true,
            profile: toolProfileOf(id, profile, () => id),
          });
          const granted = (name: string, value?: string): boolean =>
            profile.allow.includes(name) ||
            (value !== undefined && profile.allow.includes(`${name}.${value}`));
          const visited = new Set<string>();
          const restrictedLinks = linksOf(restricted, scripts);
          const walk = (
            route: typeof page | (typeof WORKAROUNDS)[number],
          ): void => {
            if (visited.has(route.name)) return;
            visited.add(route.name);
            const throughAnalyticsWorkaround =
              page.group === 'analytics' && route !== page;
            const routeLinks = throughAnalyticsWorkaround
              ? restrictedLinks
              : links;
            for (const step of route.steps) {
              // A narrowed launch can expose fallbacks that the full set hides.
              const rendered = stepLine(routeLinks, { ...step, unless: [] });
              if (rendered === undefined) continue;
              const label = `${view.setKind} ${id} via ${route.name}: ${rendered}`;
              // The model runs such a step; the script calls what it names.
              if (step.inScript === true) {
                assert.ok(granted(run), label);
                continue;
              }
              const check = (link: Link): void => {
                if ('tool' in link) {
                  const scriptCall =
                    throughAnalyticsWorkaround &&
                    rendered.startsWith(SCRIPT_CALL);
                  const named = servedTool(view, link.tool, 'model');
                  if (named === undefined || !rendered.includes(named)) return;
                  // Workaround steps can render as calls within the launch's
                  // script view, which keeps its own access restrictions.
                  if (
                    scriptCall &&
                    servedTool(restricted, link.tool, 'script') !== undefined
                  ) {
                    assert.ok(granted(run), label);
                    return;
                  }
                  const compact = view.setKind === 'compact';
                  const name = compact ? link.tool.compact : link.tool.core;
                  assert.ok(name);
                  if (!GUIDE_TOOLS.includes(name)) {
                    assert.ok(
                      servedTool(restricted, link.tool, 'model'),
                      label,
                    );
                  }
                  assert.ok(
                    granted(name, compact ? link.tool.compactValue : undefined),
                    label,
                  );
                } else if ('workaround' in link) {
                  if (!routeLinks.workaround(link.workaround)) return;
                  const target = WORKAROUNDS.find(
                    ({ name }) => name === link.workaround,
                  );
                  assert.ok(target, label);
                  walk(target);
                } else if ('script' in link || 'scriptsGuide' in link) {
                  if (
                    rendered.includes('`mcp-abap://library/') ||
                    rendered.includes('`mcp-abap://guide/scripts`')
                  ) {
                    assert.ok(granted(run), label);
                  }
                }
              };
              for (const link of [...(step.needs ?? []), ...(step.see ?? [])])
                check(link);
              for (const name of identifiers(
                setText(step.text, view.setKind),
              )) {
                if (names.has(name)) {
                  assert.ok(
                    profile.allow.some(
                      (grant) => grant === name || grant.startsWith(`${name}.`),
                    ),
                    `${label}: ${name}`,
                  );
                }
              }
            }
          };
          walk(page);
        }
      }
    }
  });

  it('grants the named tool routes that close the profile gaps on core and compact', async () => {
    const gaps = {
      'development/create-rap': {
        core: ['UpdateClass'],
        compact: ['HandlerLock.CLASS', 'HandlerUpdate.CLASS'],
      },
      'analytics/understand-development': {
        core: [
          'GetClass',
          'GetInterface',
          'GetDdl',
          'GetBehaviorDefinition',
          'ListClassMethods',
          'GetMethodBody',
          'GetServiceBinding',
          'GetServiceDefinition',
          'GetEnhancements',
          'GetEnhancementImpl',
          'GetEnhancementSpot',
        ],
        compact: [
          'HandlerGet.CLASS',
          'HandlerGet.INTERFACE',
          'HandlerGet.DDL',
          'HandlerGet.BEHAVIOR_DEFINITION',
          'HandlerGetPartial.CLASS',
          'HandlerGet.SERVICE_BINDING',
          'HandlerGet.SERVICE_DEFINITION',
          'HandlerVersionHistory.list',
          'HandlerVersionHistory.source',
          'HandlerGet.FUNCTION_GROUP',
          'HandlerGet.ENHANCEMENT_IMPLEMENTATION',
          'HandlerGet.ENHANCEMENT_SPOT',
        ],
      },
      'analytics/change-impact': {
        core: [
          'GetTransport',
          'ReadTransportObjects',
          'SearchObject',
          'GetPackageContents',
          'GetObjectVersions',
          'GetObjectVersionSource',
          'GetEnhancements',
          'GetEnhancementImpl',
          'GetEnhancementSpot',
        ],
        // Transport metadata and objects share a grant.
        compact: [
          'HandlerGet.TRANSPORT',
          'HandlerSystem.search_object',
          'HandlerGet.PACKAGE',
          'HandlerVersionHistory.list',
          'HandlerVersionHistory.source',
          'HandlerGet.PROGRAM',
          'HandlerGet.INCLUDE',
          'HandlerGet.CLASS',
          'HandlerGet.FUNCTION_GROUP',
          'HandlerGet.ENHANCEMENT_IMPLEMENTATION',
          'HandlerGet.ENHANCEMENT_SPOT',
        ],
      },
      'development/run-code': {
        core: ['RuntimeGetDumpById'],
        compact: ['HandlerDumpView'],
      },
      'support/trace-profile': {
        core: ['RuntimeGetProfilerTraceData'],
        compact: ['HandlerProfileView'],
      },
      'analytics/data-and-customizing': {
        core: [
          'GetDdicFields',
          'GetDomain',
          'GetDdl',
          'GetSqlQuery',
          'GetTableContents',
        ],
        compact: [
          'HandlerGet.TABLE',
          'HandlerGet.DOMAIN',
          'HandlerGet.DDL',
          'HandlerGetData',
        ],
      },
      'analytics/authorization-analysis': {
        core: [
          'SearchSource',
          'SearchObject',
          'GetWhereUsed',
          'GetDdl',
          'GetObjectVersionSource',
          // The unit lists: real unit names before a read by name (bench 2026-12-17).
          'ListProgramForms',
          'ListProgramEvents',
          'ListClassMethods',
          'GetIncludesList',
        ],
        compact: [
          'HandlerSystem.search_source',
          'HandlerSystem.search_object',
          'HandlerSystem.where_used',
          'HandlerGet.DDL',
          'HandlerRepository.include_tree',
          'HandlerVersionHistory.list',
          'HandlerVersionHistory.source',
        ],
      },
      'analytics/quality-and-readiness': {
        core: [
          'RunATC',
          'GetATCRunStatus',
          'GetATCFindings',
          'ListATCResults',
          'GetATCResult',
          'GetSourcePart',
        ],
        compact: [
          'HandlerSystem.atc_run',
          'HandlerSystem.atc_status',
          'HandlerSystem.atc_findings',
          'HandlerSystem.atc_results',
          'HandlerSystem.atc_result',
          'HandlerGetPartial.PROGRAM',
        ],
      },
      'development/prepare-transport': {
        core: [
          'ListTransports',
          'GetTransport',
          'ReadTransportObjects',
          'CreateTransport',
          'CreateTransportTask',
          'AddTransportObject',
          'MoveTransportObjects',
          'RunScript',
        ],
        compact: [
          'HandlerSystem.transports',
          'HandlerGet.TRANSPORT',
          'HandlerTransport.create_request',
          'HandlerTransport.create_task',
          'HandlerTransport.add_object',
          'HandlerTransport.move_objects',
          'HandlerScriptRun',
        ],
      },
    };
    for (const { set } of DIRECT_SETS) {
      const view = await viewOf(set);
      const profiles = shippedProfiles(view, library);
      const family = view.setKind === 'compact' ? 'compact' : 'core';
      for (const [name, routes] of Object.entries(gaps)) {
        const profile = profiles.get(PROFILE_OF[useCase(name).group]);
        assert.ok(profile, `${family}: ${name}`);
        for (const grant of routes[family]) {
          assert.ok(
            profile.allow.includes(grant),
            `${family} ${name}: ${grant}`,
          );
        }
      }
    }
  });

  // A compact grant stops at the object type, which the part reads grant
  // too: the lists themselves are pinned in the page the model reads.
  it('authorization-analysis names the unit lists on core and compact', async () => {
    const lists = {
      core: [
        '`ListProgramForms`',
        '`ListProgramEvents`',
        '`ListClassMethods`',
        '`GetIncludesList`',
      ],
      compact: [
        '`HandlerGetPartial` `PROGRAM` list `FORMS`',
        '`HandlerGetPartial` `PROGRAM` list `EVENTS`',
        '`HandlerGetPartial` `CLASS` list `METHODS`',
        '`HandlerRepository` `include_tree`',
      ],
    };
    for (const { set } of DIRECT_SETS) {
      const view = await viewOf(set);
      const family = view.setKind === 'compact' ? 'compact' : 'core';
      const text =
        guidesProvider().read(
          'mcp-abap://guide/usecase/analytics/authorization-analysis',
          view,
        )?.text ?? '';
      for (const list of lists[family])
        assert.ok(text.includes(list), `${family}: ${list}`);
    }
  });

  it('every profile that can start a background run exposes its result tools', async () => {
    for (const { set, results } of DIRECT_SETS) {
      const view = setProviderView(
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
      );
      // The known run-only page and no-store views below also check the result without relying on this predicate.
      const startsRun = (grant: string): boolean => {
        const [name] = grant.split('.');
        const tool = name === undefined ? undefined : view.modelTools.get(name);
        return (
          tool !== undefined && hasProperty(tool.inputSchema, 'background')
        );
      };
      for (const [name, profile] of shippedProfiles(view, library)) {
        const expected = profile.allow.some(startsRun) ? results : [];
        assert.deepEqual(
          results.filter((tool) => profile.allow.includes(tool)),
          expected,
          name,
        );
      }
      const codeOnly = grantsOf(view, 'development', [
        {
          name: 'class-run',
          group: 'development',
          title: 'Run a class',
          summary: 'Run a class.',
          requires: [],
          steps: [{ text: 'Run the class.', needs: [RUN_CLASS] }],
        },
      ]);
      assert.ok(codeOnly);
      assert.deepEqual(
        results.filter((tool) => codeOnly.allow.includes(tool)),
        results,
      );
      for (const [name, profile] of shippedProfiles(
        await viewOf(set),
        library,
      )) {
        assert.deepEqual(
          results.filter((tool) => profile.allow.includes(tool)),
          [],
          name,
        );
      }
    }
  });

  it('development can create and check the object types it covers', async () => {
    const name = 'development';
    for (const { set } of DIRECT_SETS) {
      const view = await viewOf(set);
      const profile = shippedProfiles(view).get(name);
      assert.ok(profile);
      const compact = view.setKind === 'compact';
      for (const [coreType, compactType] of [
        ['Class', 'CLASS'],
        ['Interface', 'INTERFACE'],
        ['Program', 'PROGRAM'],
        ['FunctionModule', 'FUNCTION_MODULE'],
        ['Table', 'TABLE'],
        ['Structure', 'STRUCTURE'],
        ['DataElement', 'DATA_ELEMENT'],
        ['Domain', 'DOMAIN'],
        ['Ddl', 'DDL'],
        ['BehaviorDefinition', 'BEHAVIOR_DEFINITION'],
      ]) {
        const create = compact
          ? `HandlerCreate.${compactType}`
          : `Create${coreType}`;
        const check = compact
          ? `HandlerCheckRun.${compactType}`
          : `Check${coreType}`;
        assert.ok(profile.allow.includes(create), create);
        assert.ok(profile.allow.includes(check), check);
      }
      for (const grant of compact
        ? [
            'HandlerCreate.INCLUDE',
            'HandlerCheckRun.FUNCTION_GROUP',
            'HandlerUpdate.UNIT_TEST',
          ]
        : ['CreateInclude', 'CheckFunctionGroup', 'CreateUnitTest']) {
        assert.ok(profile.allow.includes(grant), grant);
      }
      for (const grant of [
        'HandlerCreate',
        'HandlerCheckRun',
        'HandlerUpdate',
        'HandlerLock',
      ]) {
        assert.equal(profile.allow.includes(grant), false, grant);
      }
    }
  });
});

/** Whether `view`'s set serves `grant` (`Tool` or `Tool.value`), the guide tools as the server adds them. */
function servedGrant(view: ProviderView, grant: string): boolean {
  const dot = grant.indexOf('.');
  const name = dot === -1 ? grant : grant.slice(0, dot);
  if (GUIDE_TOOLS.includes(name)) return true;
  const tool = view.modelTools.get(name) ?? view.scriptTools.get(name);
  if (tool === undefined) return false;
  return dot === -1 || offersValue(tool, grant.slice(dot + 1));
}

describe('the shipped tool profiles', () => {
  it('ships one profile per group of use cases, none of a page or a workaround', async () => {
    assert.deepEqual(
      [...SHIPPED_PROFILE_NAMES],
      ['analysis', 'development', 'support'],
    );
    assert.deepEqual(
      USE_CASE_GROUPS.map((group) => PROFILE_OF[group]),
      [...SHIPPED_PROFILE_NAMES],
    );
    for (const [, set] of SETS) {
      assert.deepEqual(
        [...shippedProfiles(await viewOf(set), library).keys()],
        [...SHIPPED_PROFILE_NAMES],
      );
    }
    for (const page of USE_CASES) {
      const name = `${page.group}/${page.name}`;
      assert.equal(profilePageUri(name), undefined, name);
      assert.equal(profilePurpose(name), undefined, name);
    }
    const profiles = shippedProfiles(await viewOf(fullToolSet), library);
    for (const page of WORKAROUNDS) {
      const name = `workaround/${page.name}`;
      assert.equal(profiles.has(name), false, name);
      assert.equal(profilePageUri(name), undefined, name);
      assert.deepEqual(profilePromptNames(name), [], name);
    }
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
        }
      });

      it('every profile grants the guide and resource reads', async () => {
        const view = await viewOf(set);
        for (const [name, profile] of shippedProfiles(view, library)) {
          for (const tool of ['ReadGuide', 'ListResources', 'ReadResource']) {
            assert.ok(profile.allow.includes(tool), `${name}: ${tool}`);
          }
        }
      });
    });
  }

  it('a hint in a step does not grant tools from its group', async () => {
    const core = await viewOf(fullToolSet);
    assert.equal(
      pageGrants(core, 'support/diagnose-incident').includes(
        'DebugStartListener',
      ),
      false,
    );
    const compact = await viewOf(compactSet);
    assert.equal(
      pageGrants(compact, 'support/trace-profile').includes('HandlerDumpView'),
      false,
    );
  });

  it('a tool link in a step grants the tool or its compact value', async () => {
    const id = 'analytics/understand-development';
    const explain = pageGrants(await viewOf(fullToolSet), id);
    assert.ok(explain.includes('GetProgram'));
    assert.ok(explain.includes('GetInclude'));
    assert.equal(explain.includes('GetFunctionGroup'), false);
    const compact = pageGrants(await viewOf(compactSet), id);
    assert.ok(compact.includes('HandlerGet.PROGRAM'));
    assert.ok(compact.includes('HandlerGet.INCLUDE'));
    assert.equal(compact.includes('HandlerGet'), false);
  });

  it('a workaround link in a step grants its step tools', async () => {
    const id = 'development/run-code';
    const run = pageGrants(await viewOf(fullToolSet), id);
    for (const tool of ['CreateClass', 'UpdateClass', 'RunScript']) {
      assert.ok(run.includes(tool), tool);
    }
    assert.equal(run.includes('GetClassVersions'), false);
    // The helper class is deleted by the script that runs it.
    assert.equal(run.includes('DeleteClass'), false);
    const compact = pageGrants(await viewOf(compactSet), id);
    for (const tool of [
      'HandlerCreate.CLASS',
      'HandlerLock.CLASS',
      'HandlerUpdate.CLASS',
    ]) {
      assert.ok(compact.includes(tool), tool);
    }
    assert.equal(compact.includes('HandlerCreate'), false);
    assert.equal(compact.includes('HandlerDelete.CLASS'), false);
  });

  it('a script step grants the run tools, without a library too, and none of the tools it names', async () => {
    for (const [set, runTools, named] of [
      [
        fullToolSet,
        ['RunScript', 'GetScriptRun', 'StopScript'],
        ['GetClass', 'GetInterface', 'CreateClass'],
      ],
      [
        compactSet,
        ['HandlerScriptRun', 'HandlerScriptGet', 'HandlerScriptStop'],
        [
          'HandlerGet',
          'HandlerGet.CLASS',
          'HandlerGet.INTERFACE',
          'HandlerCreate',
          'HandlerCreate.CLASS',
        ],
      ],
    ] as const) {
      const view = await viewOf(set);
      const page = (inScript: boolean): UseCase => ({
        group: 'development',
        name: 'in-a-script',
        title: 'Read in a script',
        summary: 'Read classes in one script.',
        requires: [],
        steps: [
          {
            text: 'In one script.',
            needs: [READ_CLASS],
            see: [READ_INTERFACE, { workaround: 'helper-class' }],
            ...(inScript ? { inScript: true } : {}),
          },
        ],
      });
      const scripted = grantsOf(view, 'development', [page(true)]);
      assert.ok(scripted);
      for (const tool of runTools) {
        assert.ok(scripted.allow.includes(tool), tool);
      }
      for (const tool of named) {
        assert.equal(scripted.allow.includes(tool), false, tool);
      }
      const direct = grantsOf(view, 'development', [page(false)]);
      assert.ok(direct);
      assert.ok(named.some((tool) => direct.allow.includes(tool)));
      const trace = grantsOf(view, 'support', [
        useCase('support/trace-profile'),
      ]);
      assert.ok(trace);
      for (const tool of runTools) {
        assert.equal(trace.allow.includes(tool), false, tool);
      }
    }
  });

  it('a page about using the server grants nothing', async () => {
    const view = await viewOf(fullToolSet);
    const page: UseCase = {
      group: 'support',
      name: 'about-the-server',
      title: 'About the server',
      summary: 'Use the server.',
      requires: [],
      steps: [{ text: 'Read a class.', needs: [READ_CLASS] }],
    };
    assert.ok(grantsOf(view, 'support', [page])?.allow.includes('GetClass'));
    assert.equal(
      grantsOf(view, 'support', [{ ...page, profile: false }]),
      undefined,
    );
  });

  it('analysis grants read-only model tools and the script runner alone', async () => {
    for (const [set, runTools] of [
      [fullToolSet, ['RunScript', 'GetScriptRun', 'StopScript']],
      [
        compactSet,
        ['HandlerScriptRun', 'HandlerScriptGet', 'HandlerScriptStop'],
      ],
    ] as const) {
      const view = await viewOf(set);
      const analysis = shippedProfiles(view, library).get('analysis');
      assert.ok(analysis);
      for (const run of runTools) assert.ok(analysis.allow.includes(run), run);
      const others = new Set<string>([...runTools, ...GUIDE_TOOLS]);
      assert.deepEqual(
        analysis.allow.filter((grant) => {
          const [tool = ''] = grant.split('.');
          const served = view.modelTools.get(tool);
          return !others.has(tool) && (!served || !isReadTool(served));
        }),
        [],
      );
    }
  });

  it('analysis drops writes from direct steps and from a linked workaround', async () => {
    const view = await viewOf(fullToolSet);
    const page: UseCase = {
      group: 'analytics',
      name: 'workaround-read',
      title: 'Read with a fallback',
      summary: 'A read with a linked workaround.',
      requires: [{ tool: { core: 'GetClass' } }],
      steps: [
        {
          text: 'Read a program, with a workaround.',
          see: [
            { tool: { core: 'GetProgram' } },
            { tool: { core: 'CreateProgram' } },
            { workaround: 'helper-class' },
          ],
        },
      ],
    };
    const profile = grantsOf(view, 'analytics', [page]);
    assert.ok(profile !== undefined);
    // The same page in another group keeps both writes, the step's own and
    // the workaround's: the group decides.
    const writing = grantsOf(view, 'development', [page])?.allow ?? [];
    for (const tool of ['CreateProgram', 'CreateClass']) {
      assert.ok(writing.includes(tool), tool);
    }
    assert.ok(profile.allow.includes('GetProgram'));
    assert.ok(profile.allow.includes('GetDdicFields'));
    assert.ok(profile.allow.includes('RunScript'));
    for (const tool of ['CreateProgram', 'CreateClass', 'GetClass']) {
      assert.equal(profile.allow.includes(tool), false, tool);
    }
  });

  it('grants tools for an unless fallback and skips unmet needs', async () => {
    const view = await viewOf(fullToolSet, { denied: ['GetClass'] });
    const page: UseCase = {
      group: 'development',
      name: 'hidden-steps',
      title: 'Steps with guards',
      summary: 'Read a program with conditional steps.',
      requires: [],
      steps: [
        {
          text: 'Read the program.',
          needs: [{ tool: { core: 'GetProgram' } }],
        },
        {
          text: 'Read its include if the program cannot be read.',
          unless: [{ tool: { core: 'GetProgram' } }],
          see: [{ tool: { core: 'GetInclude' } }],
        },
        {
          text: 'Read the class and its methods in one script.',
          needs: [{ tool: { core: 'GetClass' } }],
          see: [{ tool: { core: 'ListClassMethods' } }],
          inScript: true,
        },
      ],
    };
    const profile = grantsOf(view, 'development', [page]);
    assert.ok(profile !== undefined);
    assert.ok(profile.allow.includes('GetProgram'));
    assert.ok(profile.allow.includes('GetInclude'));
    for (const tool of ['ListClassMethods', 'RunScript']) {
      assert.equal(profile.allow.includes(tool), false, tool);
    }
  });

  it('a page of the set ro names no helper class: creating one is rw', async () => {
    for (const ro of [fullReadOnlyToolSet, compactReadOnlySet]) {
      const provider = guidesProvider({ library });
      const view = await viewOf(ro);
      for (const { uri } of provider.list(view)) {
        const text = provider.read(uri, view)?.text ?? '';
        // Not ABAP's own local helper classes, which a read names.
        assert.equal(text.includes('a helper class'), false, uri);
        assert.equal(text.includes('the helper class'), false, uri);
        assert.equal(text.includes('helper-class'), false, uri);
      }
    }
  });

  it('the set ro derives all three with no tool of rw alone; development still runs code', async () => {
    for (const [writing, reading, runs, write] of [
      [
        fullToolSet,
        fullReadOnlyToolSet,
        ['RuntimeRunClass', 'RuntimeRunProgram'],
        'CreateClass',
      ],
      [
        compactSet,
        compactReadOnlySet,
        ['HandlerProfileRun.CLASS', 'HandlerProfileRun.PROGRAM'],
        'HandlerCreate.CLASS',
      ],
    ] as const) {
      const ro = await viewOf(reading, { backgroundRuns: true });
      const profiles = shippedProfiles(ro, library);
      assert.deepEqual([...profiles.keys()], [...SHIPPED_PROFILE_NAMES]);
      for (const [name, profile] of profiles) {
        for (const grant of profile.allow) {
          const [tool = ''] = grant.split('.');
          assert.ok(
            GUIDE_TOOLS.includes(tool) || ro.modelTools.has(tool),
            `${writing.kind} ${name}: ${grant}`,
          );
        }
      }
      const development = profiles.get('development');
      assert.ok(development);
      for (const tool of runs) {
        assert.ok(development.allow.includes(tool), tool);
      }
      assert.equal(development.allow.includes(write), false);
      const rw = shippedProfiles(await viewOf(writing), library);
      assert.ok(rw.get('development')?.allow.includes(write));
    }
  });

  it('every profile keeps the set’s session and store tools on Streamable HTTP', async () => {
    for (const set of [fullToolSet, fullReadOnlyToolSet]) {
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

  it('each profile grants exactly the recorded tools for its set', async () => {
    for (const [kind, set, transport] of [
      ['core', fullToolSet, 'stdio'],
      ['compact', compactSet, 'stdio'],
    ] as const) {
      const derived = shippedProfiles(
        await viewOf(set, { transport, backgroundRuns: true }),
        library,
      );
      assert.deepEqual(
        Object.fromEntries(
          [...derived].map(([name, profile]) => [
            name,
            { allow: [...profile.allow] },
          ]),
        ),
        SHIPPED_PROFILES[kind],
        kind,
      );
    }
  });

  it('script-generation’s prompt stays outside the profiles', () => {
    assert.ok(
      PROMPT_ROWS.some((row) => row.page === 'script-generation'),
      'the prompt exists',
    );
    assert.equal(
      profilePromptNames('support').some((name) =>
        name.includes('script-generation'),
      ),
      false,
    );
  });

  it('a page whose tools the set serves none of has no profile there', async () => {
    const view = await viewOf(fullToolSet, { allowed: ['ReadResource'] });
    assert.equal(shippedProfiles(view, library).size, 0);
  });

  it("a launcher's set view derives what a server's view of the whole set derives", async () => {
    for (const [kind, set] of SETS) {
      const view = await viewOf(set, { backgroundRuns: true });
      const server = shippedProfiles(view, library);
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
      assert.deepEqual([...launcher.keys()], [...server.keys()], kind);
      for (const [name, profile] of launcher) {
        const theirs = server.get(name);
        assert.ok(theirs !== undefined, name);
        assert.deepEqual(
          profile.allow.filter((grant) => servedGrant(view, grant)),
          [...theirs.allow],
          `${kind} ${name}`,
        );
      }
    }
  });

  it("a profile's prompts are its pages', both subgroups", () => {
    assert.deepEqual(
      [...profilePromptNames('development')],
      [
        'development-change-activate',
        'development-create-rap',
        'development-run-code',
        'development-prepare-transport',
      ],
    );
    const analysis = profilePromptNames('analysis');
    for (const name of [
      'analytics-understand-development',
      'analytics-understand-development-script',
      'analytics-change-impact-script',
    ]) {
      assert.ok(analysis.includes(name), name);
    }
    assert.deepEqual([...profilePromptNames('mine')], []);
  });
});

describe('a profile and the pages the server serves', () => {
  const provider = guidesProvider({ library });
  const PAGE = 'mcp-abap://guide/';
  /** The text of each served page of `group` and of each workaround they link. */
  const servedTexts = (view: ProviderView, group: UseCaseGroup) => {
    const texts = new Map<string, string>();
    const take = (uri: string): void => {
      if (texts.has(uri)) return;
      const text = provider.read(uri, view)?.text;
      if (text === undefined) return;
      texts.set(uri, text);
      for (const { name } of WORKAROUNDS) {
        const linked = `${PAGE}workaround/${name}`;
        if (text.includes(`\`${linked}\``)) take(linked);
      }
    };
    for (const page of USE_CASES) {
      if (page.group === group && page.profile !== false) {
        take(`${PAGE}usecase/${group}/${page.name}`);
      }
    }
    return texts;
  };
  /** What a profile holds beside its pages' tools: the guides, the store, the runs. */
  const BESIDE = new Set([
    ...GUIDE_TOOLS,
    ...DIRECT_SETS.flatMap(({ results }) => results),
    'ListResources',
    'ReadResource',
    'WriteResource',
    'WriteScript',
    'DiscardResource',
    'RunScript',
    'GetScriptRun',
    'StopScript',
    'HandlerScriptRun',
    'HandlerScriptGet',
    'HandlerScriptStop',
  ]);

  for (const [kind, set] of [
    ...SETS,
    ['core, ro', fullReadOnlyToolSet],
    ['compact, ro', compactReadOnlySet],
  ] as const) {
    it(`${kind}: every SAP tool a profile grants stands on a page the server serves`, async () => {
      const view = await viewOf(set, { backgroundRuns: true });
      for (const group of USE_CASE_GROUPS) {
        const profile = shippedProfiles(view, library).get(PROFILE_OF[group]);
        assert.ok(profile, group);
        const named = new Set(
          [...servedTexts(view, group).values()].flatMap(identifiers),
        );
        assert.deepEqual(
          profile.allow.filter((grant) => {
            const [tool = ''] = grant.split('.');
            return !BESIDE.has(tool) && !named.has(tool);
          }),
          [],
          group,
        );
      }
    });

    it(`${kind}: every served page gives its group’s profile all it grants`, async () => {
      const view = await viewOf(set, { backgroundRuns: true });
      for (const group of USE_CASE_GROUPS) {
        const served = [...servedTexts(view, group).keys()];
        const profile = shippedProfiles(view, library).get(PROFILE_OF[group]);
        assert.ok(profile, group);
        for (const page of USE_CASES) {
          const id = `${page.group}/${page.name}`;
          if (!served.includes(`${PAGE}usecase/${id}`)) continue;
          for (const grant of pageGrants(view, id)) {
            const [tool = ''] = grant.split('.');
            assert.ok(
              profile.allow.includes(grant) || profile.allow.includes(tool),
              `${id}: ${grant}`,
            );
          }
        }
      }
    });
  }

  it('under ro development takes nothing from change-activate, which is not served there', async () => {
    for (const [ro, rw, only] of [
      [fullReadOnlyToolSet, fullToolSet, 'RunUnitTest'],
      [compactReadOnlySet, compactSet, 'HandlerUnitTestRun'],
    ] as const) {
      const of = async (set: ToolSet) => {
        const view = await viewOf(set);
        return {
          served:
            provider.read(
              `${PAGE}usecase/development/change-activate`,
              view,
            ) !== undefined,
          allow: shippedProfiles(view, library).get('development')?.allow ?? [],
          tool: view.modelTools.has(only),
        };
      };
      const under = await of(ro);
      assert.equal(under.served, false);
      assert.equal(under.tool, true, 'the set serves it');
      assert.equal(under.allow.includes(only), false, only);
      const writing = await of(rw);
      assert.equal(writing.served, true);
      assert.ok(writing.allow.includes(only), only);
    }
  });
});

describe('the index page of each group', () => {
  const PAGE = 'mcp-abap://guide/usecase/';
  const provider = guidesProvider({ library });
  /** The pages the index of `group` lists in `view`. */
  const listed = (view: ProviderView, group: UseCaseGroup): string[] => {
    const text = provider.read(`${PAGE}${group}`, view)?.text;
    assert.ok(text !== undefined, group);
    return text
      .split('\n')
      .filter((line) => line.startsWith('- `'))
      .map(
        (line) => line.slice(`- \`${PAGE}${group}/`.length).split('`')[0] ?? '',
      );
  };

  it('is where its profile starts, and lists each page of the group once, with its summary', async () => {
    for (const [, set] of SETS) {
      const view = await viewOf(set);
      for (const group of USE_CASE_GROUPS) {
        const uri = profilePageUri(PROFILE_OF[group]);
        assert.equal(uri, `${PAGE}${group}`);
        const pages = USE_CASES.filter((page) => page.group === group);
        assert.deepEqual(
          listed(view, group),
          pages.map((page) => page.name),
        );
        const text = provider.read(`${PAGE}${group}`, view)?.text ?? '';
        for (const page of pages) {
          assert.ok(text.includes(`${page.title}: ${page.summary}`), page.name);
        }
        assert.ok(text.includes(profilePurpose(PROFILE_OF[group]) ?? '—'));
      }
    }
  });

  it('lists only the pages the server serves', async () => {
    for (const set of [fullReadOnlyToolSet, compactReadOnlySet]) {
      assert.deepEqual(listed(await viewOf(set), 'development'), [
        'run-code',
        'prepare-transport',
      ]);
    }
  });

  it('is not served where none of its pages is', async () => {
    const view = await viewOf(fullToolSet, { allowed: ['ReadResource'] });
    for (const group of USE_CASE_GROUPS) {
      assert.equal(provider.read(`${PAGE}${group}`, view), undefined, group);
    }
  });

  it('is found among the index pages, not among the use cases', async () => {
    const pages = provider.guidePages?.(await viewOf(fullToolSet)) ?? [];
    for (const group of USE_CASE_GROUPS) {
      const page = pages.find((each) => each.uri === `${PAGE}${group}`);
      assert.equal(page?.kind, 'scripts', group);
    }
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
      if (!line.startsWith('| `')) continue;
      const cells = line.split('|').map((cell) => cell.trim());
      const name = cells[1]?.slice(1, -1);
      if (name === undefined || !SHIPPED_PROFILE_NAMES.includes(name)) continue;
      rows.set(name, cells.slice(3, 6));
    }
    assert.deepEqual([...rows.keys()], [...SHIPPED_PROFILE_NAMES]);
    const derived = await Promise.all(
      SETS.map(async ([, set]) => shippedProfiles(await viewOf(set), library)),
    );
    const shippedOn = [
      ...derived,
      shippedProfiles(await viewOf(fullReadOnlyToolSet), library),
    ];
    for (const name of SHIPPED_PROFILE_NAMES) {
      assert.deepEqual(
        rows.get(name),
        shippedOn.map((profiles) => (profiles.has(name) ? 'yes' : '—')),
        name,
      );
    }
  });
});
