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
  fullToolSet,
  setProviderView,
  type ToolSet,
  tinyHttpToolSet,
  tinyToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { repositoryRoot } from '../../../src/__tests__/helpers/repoRoot';
import { parseAllowedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  profilePageUri,
  profilePromptNames,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
  USE_CASES,
  WORKAROUNDS,
} from '../index';
import { profileOf } from '../profiles';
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

describe('the shipped tool profiles', () => {
  it('ships profiles for the use-case pages only', async () => {
    assert.deepEqual(
      [...SHIPPED_PROFILE_NAMES],
      USE_CASES.map((page) => `${page.group}/${page.name}`),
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

  it('an analytics profile grants no write but the script run', async () => {
    for (const [set, run] of [
      [fullToolSet, 'RunScript'],
      [compactSet, 'HandlerScriptRun'],
    ] as const) {
      const view = await viewOf(set);
      const profiles = shippedProfiles(view, library);
      const analytics = [...profiles].filter(([name]) =>
        name.startsWith('analytics/'),
      );
      assert.equal(analytics.length, 2);
      const writes: string[] = [];
      for (const [name, profile] of analytics) {
        assert.ok(profile.allow.includes(run), `${name}: ${run}`);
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

  it('every use-case profile grants the whole tiny model list', async () => {
    for (const [set, transport] of [
      [tinyToolSet, 'stdio'],
      [tinyHttpToolSet, 'http'],
    ] as const) {
      const view = await viewOf(set, { transport });
      const profiles = shippedProfiles(view, library);
      assert.equal(profiles.size, USE_CASES.length);
      const whole = new Set([...GUIDE_TOOLS, ...view.modelTools.keys()]);
      for (const [name, profile] of profiles) {
        assert.deepEqual(new Set(profile.allow), whole, name);
      }
    }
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

  it('each profile grants exactly the recorded tools for its set', async () => {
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
            { allow: [...profile.allow] },
          ]),
        ),
        SHIPPED_PROFILES[kind],
        kind,
      );
    }
  });

  it('support/script-generation: the guide, session, store and run tools alone (owner, 2026-12-16)', async () => {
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
      'RunScripts',
      'GetScriptRun',
      'StopScript',
      'HandlerScriptRun',
      'HandlerScriptRuns',
      'HandlerScriptGet',
      'HandlerScriptStop',
    ]);
    for (const [kind, set] of SETS) {
      const profile = shippedProfiles(await viewOf(set), library).get(
        'support/script-generation',
      );
      assert.ok(profile !== undefined, kind);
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
