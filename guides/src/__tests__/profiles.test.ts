/** Profiles v2 derivation and the recorded grants for each tool set. */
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
  profilePageUri,
  profilePromptNames,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
  USE_CASES,
  WORKAROUNDS,
} from '../index';
import type { Link } from '../pages';
import { RUN_CLASS } from '../pageTools';
import { profileOf, profileWrites } from '../profiles';
import { linksOf } from '../provider';
import { SCRIPT_CALL } from '../select';
import { SHIPPED_PROFILES } from './fixtures/shippedProfiles';
import {
  hasProperty,
  renderPage,
  servedTool,
  setText,
  stepLine,
} from './sourcePages';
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
          const profile = profiles.get(id);
          if (page.profile === false) {
            assert.equal(profile, undefined, id);
            continue;
          }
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
              const check = (link: Link): void => {
                if ('tool' in link) {
                  const scriptCall =
                    throughAnalyticsWorkaround &&
                    (step.inScript === true ||
                      rendered.startsWith(SCRIPT_CALL));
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
              if (step.inScript === true) assert.ok(granted(run), label);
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
        const profile = profiles.get(name);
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
      const codeOnly = profileOf(view, {
        name: 'class-run',
        group: 'development',
        title: 'Run a class',
        summary: 'Run a class.',
        requires: [],
        steps: [{ text: 'Run the class.', needs: [RUN_CLASS] }],
      });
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

  it('change-activate can create and check the object types it covers', async () => {
    const name = 'development/change-activate';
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
  it('ships profiles for the use-case pages only', async () => {
    assert.deepEqual(
      [...SHIPPED_PROFILE_NAMES],
      [
        'analytics/understand-development',
        'analytics/change-impact',
        'analytics/data-and-customizing',
        'analytics/authorization-analysis',
        'analytics/quality-and-readiness',
        'development/change-activate',
        'development/create-rap',
        'development/run-code',
        'development/prepare-transport',
        'support/debug',
        'support/diagnose-incident',
        'support/trace-profile',
      ],
    );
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
    const core = shippedProfiles(await viewOf(fullToolSet), library);
    const dump = core.get('support/diagnose-incident');
    assert.ok(dump !== undefined);
    assert.equal(dump.allow.includes('DebugStartListener'), false);
    const compact = shippedProfiles(await viewOf(compactSet), library);
    const trace = compact.get('support/trace-profile');
    assert.ok(trace !== undefined);
    assert.equal(trace.allow.includes('HandlerDumpView'), false);
  });

  it('a tool link in a step grants the tool or its compact value', async () => {
    const core = shippedProfiles(await viewOf(fullToolSet), library);
    const explain = core.get('analytics/understand-development');
    assert.ok(explain !== undefined);
    assert.ok(explain.allow.includes('GetProgram'));
    assert.ok(explain.allow.includes('GetInclude'));
    assert.equal(explain.allow.includes('GetFunctionGroup'), false);
    const compact = shippedProfiles(await viewOf(compactSet), library);
    const compactExplain = compact.get('analytics/understand-development');
    assert.ok(compactExplain !== undefined);
    assert.ok(compactExplain.allow.includes('HandlerGet.PROGRAM'));
    assert.ok(compactExplain.allow.includes('HandlerGet.INCLUDE'));
    assert.equal(compactExplain.allow.includes('HandlerGet'), false);
  });

  it('a workaround link in a step grants its step tools', async () => {
    const core = shippedProfiles(await viewOf(fullToolSet), library);
    const run = core.get('development/run-code');
    assert.ok(run !== undefined);
    for (const tool of [
      'CreateClass',
      'UpdateClass',
      'DeleteClass',
      'RunScript',
    ]) {
      assert.ok(run.allow.includes(tool), tool);
    }
    assert.equal(run.allow.includes('GetClassVersions'), false);
    const compact = shippedProfiles(await viewOf(compactSet), library);
    const compactRun = compact.get('development/run-code');
    assert.ok(compactRun !== undefined);
    for (const tool of [
      'HandlerCreate.CLASS',
      'HandlerLock.CLASS',
      'HandlerUpdate.CLASS',
    ]) {
      assert.ok(compactRun.allow.includes(tool), tool);
    }
    assert.equal(compactRun.allow.includes('HandlerCreate'), false);
  });

  it('an inScript step grants the script-run tools without a library', async () => {
    for (const [set, tools] of [
      [fullToolSet, ['RunScript', 'GetScriptRun', 'StopScript']],
      [
        compactSet,
        ['HandlerScriptRun', 'HandlerScriptGet', 'HandlerScriptStop'],
      ],
    ] as const) {
      const profiles = shippedProfiles(await viewOf(set));
      const change = profiles.get('development/change-activate');
      assert.ok(change !== undefined);
      const trace = profiles.get('support/trace-profile');
      assert.ok(trace !== undefined);
      for (const tool of tools) {
        assert.ok(change.allow.includes(tool), tool);
        assert.equal(trace.allow.includes(tool), false, tool);
      }
    }
  });

  it('analytics profiles grant read-only model tools and the script runner where a step needs it', async () => {
    for (const [set, run] of [
      [fullToolSet, 'RunScript'],
      [compactSet, 'HandlerScriptRun'],
    ] as const) {
      const view = await viewOf(set);
      const profiles = shippedProfiles(view, library);
      const analytics = [...profiles].filter(([name]) =>
        name.startsWith('analytics/'),
      );
      assert.equal(analytics.length, 5);
      const writes: string[] = [];
      for (const [name, profile] of analytics) {
        assert.equal(
          profile.allow.includes(run),
          name !== 'analytics/authorization-analysis' &&
            name !== 'analytics/quality-and-readiness',
          `${name}: ${run}`,
        );
        for (const grant of profile.allow) {
          const [tool] = grant.split('.');
          if (tool === undefined || tool === run || GUIDE_TOOLS.includes(tool))
            continue;
          const served = view.modelTools.get(tool);
          if (served === undefined || !isReadTool(served))
            writes.push(`${name}: ${grant}`);
        }
      }
      assert.deepEqual(writes, []);
    }
  });

  it('analytics drops writes from direct steps and from a linked workaround', async () => {
    const view = await viewOf(fullToolSet);
    const profile = profileOf(view, {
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
            { workaround: 'run-sequence' },
          ],
        },
      ],
    });
    assert.ok(profile !== undefined);
    assert.ok(profile.allow.includes('GetProgram'));
    assert.ok(profile.allow.includes('GetDdicFields'));
    assert.ok(profile.allow.includes('RunScript'));
    for (const tool of ['CreateProgram', 'CreateClass', 'GetClass']) {
      assert.equal(profile.allow.includes(tool), false, tool);
    }
  });

  it('grants tools for an unless fallback and skips unmet needs', async () => {
    const view = await viewOf(fullToolSet, { denied: ['GetClass'] });
    const profile = profileOf(view, {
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
    });
    assert.ok(profile !== undefined);
    assert.ok(profile.allow.includes('GetProgram'));
    assert.ok(profile.allow.includes('GetInclude'));
    for (const tool of ['ListClassMethods', 'RunScript']) {
      assert.equal(profile.allow.includes(tool), false, tool);
    }
  });

  it('the tasks that change development objects are the two of the set rw', () => {
    assert.deepEqual(SHIPPED_PROFILE_NAMES.filter(profileWrites), [
      'development/change-activate',
      'development/create-rap',
    ]);
    assert.equal(profileWrites('nothing'), false);
  });

  it('`writes` marks exactly the pages rw serves and ro does not', async () => {
    for (const [rw, ro] of [
      [fullToolSet, fullReadOnlyToolSet],
      [compactSet, compactReadOnlySet],
    ] as const) {
      for (const systemType of ['onprem', 'cloud'] as const) {
        const pages = async (set: ToolSet) => {
          const links = linksOf(await viewOf(set, { systemType }), library);
          return new Set(
            USE_CASES.filter(
              (page) => renderPage(links, page) !== undefined,
            ).map((page) => `${page.group}/${page.name}`),
          );
        };
        const onRo = await pages(ro);
        assert.deepEqual(
          [...(await pages(rw))].filter((name) => !onRo.has(name)),
          SHIPPED_PROFILE_NAMES.filter(profileWrites),
          `${rw.kind} ${systemType}`,
        );
      }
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

  it('the set ro derives every other task, the debugger’s included, with no tool of rw alone', async () => {
    for (const [writing, reading] of [
      [fullToolSet, fullReadOnlyToolSet],
      [compactSet, compactReadOnlySet],
    ] as const) {
      const ro = await viewOf(reading, { backgroundRuns: true });
      const profiles = shippedProfiles(ro, library);
      for (const name of SHIPPED_PROFILE_NAMES) {
        if (profileWrites(name)) continue;
        const profile = profiles.get(name);
        assert.ok(profile !== undefined, name);
        for (const grant of profile.allow) {
          const [tool = ''] = grant.split('.');
          assert.ok(
            GUIDE_TOOLS.includes(tool) || ro.modelTools.has(tool),
            `${writing.kind} ${name}: ${grant}`,
          );
        }
      }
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

  it('script-generation stays a guide and prompt outside the task profiles', async () => {
    assert.equal(profilePageUri('support/script-generation'), undefined);
    assert.deepEqual(profilePromptNames('support/script-generation'), []);
    for (const [kind, set] of SETS) {
      assert.equal(
        shippedProfiles(await viewOf(set), library).has(
          'support/script-generation',
        ),
        false,
        kind,
      );
    }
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

  it("a profile's prompts are its page's, both subgroups", () => {
    assert.deepEqual(
      [...profilePromptNames('analytics/understand-development')],
      [
        'analytics-understand-development',
        'analytics-understand-development-script',
      ],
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
    const derived = await Promise.all(
      SETS.map(async ([, set]) => shippedProfiles(await viewOf(set), library)),
    );
    const shippedOn = [
      ...derived,
      // The set ro, core and compact alike.
      new Set(SHIPPED_PROFILE_NAMES.filter((name) => !profileWrites(name))),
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
