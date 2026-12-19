/**
 * The guides against expectations written here, not derived from the
 * provider or its tables (spec §7): the literal inventory of the layers,
 * and what restricted servers serve — the read-only sets, an allow list,
 * the SQL read denied, a compact schema left with one value (`const`), a
 * step whose tool is gone removed whole, and prerequisites a page or the
 * index points to only where they are served.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullReadOnlyToolSet, fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { guidesProvider } from '../index';
import { compactReadOnlySet, compactSet, type Served, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const provider = guidesProvider({ library: scriptLibraryProvider() });
const PREFIX = 'mcp-abap://guide/';

function served(view: ProviderView): string[] {
  return provider.list(view).map((entry) => entry.uri.slice(PREFIX.length));
}

function textOf(view: ProviderView, name: string): string {
  const read = provider.read(`${PREFIX}${name}`, view);
  assert.ok(read !== undefined, `${name} is served`);
  return read.text;
}

const TOOL_HINTS = [
  'tools/class-interface',
  'tools/program-include',
  'tools/function',
  'tools/cds',
  'tools/ddic',
  'tools/rap',
  'tools/package',
  'tools/transport',
  'tools/search',
  'tools/debugger',
  'tools/runtime-trace',
  'tools/scripts-resources',
];

const USE_CASES = [
  'usecase/analytics',
  'usecase/analytics/understand-development',
  'usecase/analytics/change-impact',
  'usecase/analytics/data-and-customizing',
  'usecase/analytics/authorization-analysis',
  'usecase/analytics/quality-and-readiness',
  'usecase/development',
  'usecase/development/change-activate',
  'usecase/development/create-rap',
  'usecase/development/run-code',
  'usecase/development/prepare-transport',
  'usecase/support',
  'usecase/support/debug',
  'usecase/support/diagnose-incident',
  'usecase/support/trace-profile',
  'usecase/support/script-generation',
];

const WORKAROUNDS = [
  'workaround/helper-class',
  'workaround/run-sequence',
  'workaround/customizing',
  'workaround/logs',
  'workaround/texts',
  'workaround/field-catalog',
  'workaround/transport-keys',
  'workaround/version-history',
  'workaround/class-enhancement',
];

const CLIENT_PAGES = [
  'clients/codex',
  'clients/claude-code',
  'clients/antigravity',
];

const EVERYTHING = [
  'index',
  'scripts',
  'tool-search',
  ...CLIENT_PAGES,
  ...TOOL_HINTS,
  ...USE_CASES,
  ...WORKAROUNDS,
];

/** The analytics use cases, the reading support pages and the hints a read-only server keeps. */
const READ_ONLY_PAGES = [
  'usecase/analytics',
  'usecase/analytics/understand-development',
  'usecase/analytics/change-impact',
  'usecase/analytics/data-and-customizing',
  'usecase/analytics/authorization-analysis',
  'usecase/analytics/quality-and-readiness',
  'usecase/development',
  'usecase/development/run-code',
  'usecase/development/prepare-transport',
  'usecase/support',
  'usecase/support/debug',
  'usecase/support/diagnose-incident',
  'usecase/support/trace-profile',
  'usecase/support/script-generation',
];

/** The workaround of the set `ro`: calls run in order, no helper class. */
const RO_WORKAROUNDS = ['workaround/run-sequence'];

async function core(served: Served = {}): Promise<ProviderView> {
  return viewOf(fullToolSet, served);
}

async function compact(served: Served = {}): Promise<ProviderView> {
  return viewOf(compactSet, served);
}

describe('the inventory of spec §7', () => {
  it('a full core and a full compact server serve every layer’s entry', async () => {
    assert.deepEqual(served(await core()), EVERYTHING);
    assert.deepEqual(served(await compact()), EVERYTHING);
  });

  it('the index lists them under their layers', async () => {
    const index = textOf(await core(), 'index');
    for (const heading of [
      '## Start here',
      '## Tool hints',
      '## Use cases',
      '### analytics',
      '### development',
      '### support',
      '## Workarounds',
      '## Script library',
    ]) {
      assert.ok(index.includes(`\n${heading}`), heading);
    }
    for (const name of EVERYTHING.slice(1)) {
      assert.ok(index.includes(`- \`${PREFIX}${name}\``), name);
    }
    assert.ok(index.includes('- `mcp-abap://library/analytics`'), index);
  });

  it('all client hints are served even when a view offers only resource reads', async () => {
    for (const set of [fullToolSet, compactSet, tinyToolSet]) {
      const view = await viewOf(set, { allowed: ['ReadResource'] });
      const index = textOf(view, 'index');
      for (const name of CLIENT_PAGES) {
        assert.ok(index.includes(`\`${PREFIX}${name}\``), name);
        assert.ok(textOf(view, name).startsWith('# '), name);
      }
    }
  });
});

describe('a read-only server', () => {
  it('core-ro serves no page that changes a development object, and those that debug or run code', async () => {
    assert.deepEqual(served(await viewOf(fullReadOnlyToolSet)), [
      'index',
      'scripts',
      'tool-search',
      ...CLIENT_PAGES,
      ...TOOL_HINTS,
      ...READ_ONLY_PAGES,
      ...RO_WORKAROUNDS,
    ]);
  });

  it('compact-ro serves the same pages', async () => {
    assert.deepEqual(served(await viewOf(compactReadOnlySet)), [
      'index',
      'scripts',
      'tool-search',
      ...CLIENT_PAGES,
      ...TOOL_HINTS,
      ...READ_ONLY_PAGES,
      ...RO_WORKAROUNDS,
    ]);
  });
});

describe('an allow list', () => {
  it('keeps only the pages its tools serve', async () => {
    const view = await core({
      allowed: [
        'GetWhereUsed',
        'SearchSource',
        'RunScript',
        'ReadResource',
        'ListResources',
        'WriteResource',
      ],
    });
    assert.deepEqual(served(view), [
      'index',
      'scripts',
      'tool-search',
      ...CLIENT_PAGES,
      'tools/search',
      'tools/scripts-resources',
      'usecase/analytics',
      'usecase/analytics/understand-development',
      'usecase/analytics/change-impact',
      'usecase/analytics/authorization-analysis',
      'usecase/support',
      'usecase/support/script-generation',
    ]);
  });
});

describe('authorization analysis', () => {
  it('finds authorization objects in source and uses AUTH where-used for fields', async () => {
    const page = textOf(
      await core({ allowed: ['SearchSource', 'GetWhereUsed'] }),
      'usecase/analytics/authorization-analysis',
    );
    const steps = page.split('\n');
    const source = steps.find((line) => line.startsWith('1. '));
    const whereUsed = steps.find((line) => line.startsWith('2. '));
    assert.ok(
      source?.includes('`AUTHORITY-CHECK` and the authorization object name'),
    );
    assert.ok(source?.includes('`SearchSource`'));
    assert.ok(whereUsed?.includes('authorization field (`AUTH`)'));
    assert.ok(whereUsed?.includes('code that uses the field'));
    assert.ok(whereUsed?.includes('`GetWhereUsed`'));
  });
});

describe('the SQL read', () => {
  it('is named in the data hints only where it is served', async () => {
    assert.ok(textOf(await core(), 'tools/ddic').includes('ABAP SQL SELECT'));
    const noSql = textOf(await core({ denied: ['GetSqlQuery'] }), 'tools/ddic');
    assert.equal(noSql.includes('SQL'), false, noSql);
    assert.ok(noSql.includes("Data: the table read returns a table's"));
    const compactNoSql = textOf(
      await compact({ denied: ['HandlerGetData.sql'] }),
      'tools/ddic',
    );
    assert.equal(compactNoSql.includes('SQL'), false, compactNoSql);
    const noData = textOf(await core({ dataTools: false }), 'tools/ddic');
    assert.equal(noData.includes('Data:'), false, noData);
  });

  it('is prescribed by no workaround', async () => {
    // A workaround is served without the data tools: it names the library
    // script and what it reads, and leaves the route (the SQL read or a
    // helper class) to the script — no SQL, no table read, no data tool.
    const forbidden = [
      'sql',
      'table read',
      'gettablecontents',
      'getsqlquery',
      'handlergetdata',
    ];
    for (const view of [await core(), await compact()]) {
      for (const name of WORKAROUNDS) {
        const text = textOf(view, name).toLowerCase();
        for (const words of forbidden) {
          assert.equal(text.includes(words), false, `${name}: ${words}`);
        }
      }
    }
  });

  it('a workaround is served without the data tools; on the set ro only the one that needs no helper class', async () => {
    const noData = served(await core({ dataTools: false }));
    for (const name of WORKAROUNDS) assert.ok(noData.includes(name), name);
    const readOnly = served(await viewOf(fullReadOnlyToolSet));
    assert.deepEqual(
      WORKAROUNDS.filter((name) => readOnly.includes(name)),
      RO_WORKAROUNDS,
    );
  });
});

describe('a compact schema left with one value (`const`)', () => {
  it('keeps the search hint with where-used alone', async () => {
    const view = await compact({
      denied: [
        'HandlerSystem.search_object',
        'HandlerSystem.search_source',
        'HandlerSystem.keyword_documentation',
        'HandlerSystem.package_tree',
        'HandlerSystem.transports',
        'HandlerSystem.atc_findings',
        'HandlerSystem.atc_results',
        'HandlerSystem.atc_result',
      ],
    });
    const text = textOf(view, 'tools/search');
    assert.ok(text.includes('- action: `where_used`'), text);
    assert.ok(text.includes("`HandlerSystem({ action: 'where_used',"), text);
    assert.ok(served(view).includes('usecase/analytics/change-impact'));
  });

  it('with HandlerProfileRun CLASS denied: the report run stays, no class example', async () => {
    const view = await compact({ denied: ['HandlerProfileRun.CLASS'] });
    const hint = textOf(view, 'tools/runtime-trace');
    assert.ok(
      hint.includes(
        "- Example: `HandlerProfileRun({ target_type: 'PROGRAM', program_name: 'ZDEMO' })`",
      ),
      hint,
    );
    assert.equal(hint.includes("target_type: 'CLASS'"), false, hint);
    const run = textOf(view, 'usecase/development/run-code');
    assert.ok(run.includes('A report without selection values'), run);
    assert.equal(run.includes('if_oo_adt_classrun'), false, run);
  });
});

describe('a step whose tool is gone is removed whole', () => {
  it('no deletion advice where the class cannot be deleted', async () => {
    const open = textOf(await core(), 'workaround/helper-class');
    assert.ok(open.includes('delete the class'), open);
    const text = textOf(
      await core({ denied: ['DeleteClass'] }),
      'workaround/helper-class',
    );
    assert.equal(text.toLowerCase().includes('delete'), false, text);
    assert.ok(text.includes('The class stays on the system'), text);
  });

  it('a change names the lock on compact only', async () => {
    const coreText = textOf(
      await core(),
      'usecase/development/change-activate',
    );
    assert.equal(coreText.includes('lock'), false, coreText);
    const compactText = textOf(
      await compact(),
      'usecase/development/change-activate',
    );
    assert.ok(compactText.includes('`HandlerLock`'), compactText);
  });

  it('no compact change without the lock', async () => {
    const view = await compact({ denied: ['HandlerLock'] });
    const pages = served(view);
    assert.equal(pages.includes('usecase/development/change-activate'), false);
    assert.equal(pages.includes('workaround/helper-class'), false);
  });

  it('understand-development reads a called module’s group includes where they are listed: compact’s partial read of the group, never its metadata read (review, 2026-12-16)', async () => {
    const text = textOf(
      await compact(),
      'usecase/analytics/understand-development',
    );
    const line =
      text
        .split('\n')
        .find((each) => each.includes('calls function modules')) ?? '';
    assert.ok(line.includes('`HandlerGetPartial` `FUNCTION_GROUP`'), line);
    assert.equal(line.includes('`HandlerGet` `FUNCTION_GROUP`'), false, line);
    const coreText = textOf(
      await core(),
      'usecase/analytics/understand-development',
    );
    assert.ok(coreText.includes('`ListFunctionGroupIncludes`'), coreText);
  });

  it('the understand-development fallback where the corpus script is hidden', async () => {
    const open = textOf(
      await core(),
      'usecase/analytics/understand-development',
    );
    assert.ok(open.includes('Use the call graph'), open);
    const text = textOf(
      await core({ denied: ['GetObjectOutline'] }),
      'usecase/analytics/understand-development',
    );
    assert.equal(text.includes('index'), false, text);
    assert.equal(text.includes('corpus'), false, text);
    assert.ok(text.includes('For a report, identify its units'), text);
    assert.ok(text.includes('`GetIncludesList`'), text);
    // Units read by name, places found by a search in the object (owner,
    // 2026-12-16); the lists first to learn the names, then the unit reads
    // by name, the whole reads kept (granular reads, owner 2026-12-17).
    const lines = text.split('\n');
    const structure =
      lines.find((line) => line.includes('For a report, identify its units')) ??
      '';
    for (const name of ['`ListProgramEvents`', '`ListProgramForms`']) {
      assert.ok(structure.includes(name), structure);
    }
    const flow = lines.find((line) => line.includes('Follow the flow')) ?? '';
    assert.ok(flow.includes('by its name'), flow);
    for (const name of [
      '`GetEventBody`',
      '`GetFormBody`',
      '`ListClassMethods`',
      '`GetMethodBody`',
      '`GetSourcePart`',
      '`SearchSource`',
      '`GetProgram`',
      '`GetInclude`',
    ]) {
      assert.ok(flow.includes(name), `${name}\n${flow}`);
    }
  });
});

describe('prerequisites', () => {
  it('the index points to the scripts guide only where it is served', async () => {
    const view = await core({ denied: ['RunScript', 'RunScripts'] });
    assert.equal(served(view).includes('scripts'), false);
    const index = textOf(view, 'index');
    assert.equal(index.includes('scripts guide'), false, index);
    assert.equal(index.includes(`${PREFIX}scripts\``), false, index);
  });

  it('the debug use case attaches on compact, and is gone without attach', async () => {
    const text = textOf(await compact(), 'usecase/support/debug');
    assert.ok(text.includes('`debuggee_id`'), text);
    assert.ok(text.includes('attach'), text);
    const view = await compact({ denied: ['HandlerDebugSession.attach'] });
    assert.equal(served(view).includes('usecase/support/debug'), false);
  });

  it('profiling on core runs with profile: true and schedules nothing apart', async () => {
    const text = textOf(await core(), 'usecase/support/trace-profile');
    assert.ok(text.includes('`profile: true`'), text);
    assert.equal(text.toLowerCase().includes('schedule the'), false, text);
    const compactText = textOf(
      await compact(),
      'usecase/support/trace-profile',
    );
    assert.ok(compactText.includes(`${PREFIX}tools/runtime-trace`));
    // Compact schedules apart: its step names the order's tools (owner, 2026-12-16).
    for (const tool of [
      'HandlerProfileSchedule',
      'HandlerProfileRun',
      'HandlerProfileList',
      'HandlerProfileView',
    ]) {
      assert.ok(compactText.includes(`\`${tool}\``), compactText);
    }
    assert.equal(compactText.includes('profile: true'), false, compactText);
    assert.equal(text.includes(`${PREFIX}tools/runtime-trace`), false, text);
  });

  it('RAP: activation and publication are separate steps', async () => {
    for (const view of [await core(), await compact()]) {
      const text = textOf(view, 'usecase/development/create-rap');
      const lines = text.split('\n');
      const activate = lines.findIndex((line) =>
        line.includes(
          view.setKind === 'compact'
            ? '`HandlerActivate` `SERVICE_BINDING`'
            : '`ActivateServiceBinding`',
        ),
      );
      const publish = lines.findIndex(
        (line) =>
          line.includes('`published`') &&
          line.includes(
            view.setKind === 'compact'
              ? '`HandlerUpdate` `SERVICE_BINDING`'
              : '`UpdateServiceBinding`',
          ),
      );
      assert.ok(activate >= 0 && publish > activate, text);
    }
  });
});

describe('fix round 2', () => {
  it('compact with only the SQL read: the data hints show the SQL read, no table read and no object_name example', async () => {
    const view = await compact({
      allowed: [
        'HandlerGetData.sql',
        'HandlerScriptRun',
        'ReadResource',
        'ListResources',
      ],
    });
    for (const hint of ['tools/ddic', 'tools/cds']) {
      const text = textOf(view, hint);
      assert.ok(text.includes('ABAP SQL SELECT'), text);
      assert.equal(text.includes('Data: the table read'), false, text);
      assert.equal(text.includes('object_name'), false, text);
      assert.ok(
        text.includes("- Example: `HandlerGetData({ sql_query: '"),
        text,
      );
    }
  });

  it('with one session key, the debugger is not a one-script recipe', async () => {
    for (const view of [
      await core({ parallelCalls: 1 }),
      await compact({ parallelCalls: 1 }),
    ]) {
      const text = textOf(view, 'usecase/support/debug');
      assert.equal(text.includes('In one script'), false, text);
      assert.ok(text.includes('separate call or run'), text);
      const scripts = textOf(view, 'scripts');
      assert.equal(scripts.includes('on another session'), false, scripts);
    }
    const two = textOf(
      await core({ parallelCalls: 2 }),
      'usecase/support/debug',
    );
    assert.ok(two.includes('In one script'), two);
  });
});

describe('the index: how to find what you need', () => {
  /** The section's text: from its heading to the next `## `. */
  function sectionOf(index: string): string {
    const start = index.indexOf('## How to find what you need\n');
    assert.ok(start !== -1, index);
    const end = index.indexOf('\n## ', start + 1);
    return index.slice(start, end === -1 ? undefined : end);
  }

  it('heads the index and names the use cases, the tool search and the library', async () => {
    const index = textOf(await core(), 'index');
    assert.ok(
      index.indexOf('## How to find what you need') <
        index.indexOf('## Start here'),
      index,
    );
    const section = sectionOf(index);
    for (const piece of [
      '`mcp-abap://guide/usecase/<group>/<name>`',
      '`ListResources`',
      '`query: "impact"`',
      '`query: "debug"`',
      '`mcp-abap://guide/tool-search`',
      '`mcp-abap://library/<group>`',
    ]) {
      assert.ok(section.includes(piece), `${piece}\n${section}`);
    }
  });

  it('names only what this server serves', async () => {
    const noList = sectionOf(
      textOf(await core({ denied: ['ListResources'] }), 'index'),
    );
    assert.equal(noList.includes('ListResources'), false, noList);
    assert.equal(noList.includes('query'), false, noList);
    const noLibrary = guidesProvider().read(`${PREFIX}index`, await core());
    assert.ok(noLibrary !== undefined);
    assert.equal(
      sectionOf(noLibrary.text).includes('mcp-abap://library'),
      false,
      noLibrary.text,
    );
    const allowed = await core({
      allowed: [
        'GetWhereUsed',
        'SearchSource',
        'RunScript',
        'ReadResource',
        'ListResources',
        'WriteResource',
      ],
    });
    const section = sectionOf(textOf(allowed, 'index'));
    assert.ok(section.includes('`query: "impact"`'), section);
    assert.equal(section.includes('debug'), false, section);
    const tiny = sectionOf(
      textOf(await core({ denied: ['DescribeByList'] }), 'index'),
    );
    assert.ok(tiny.includes('tool-search'), tiny);
  });
});
