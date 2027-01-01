/**
 * Every library catalog fits one answer, and what it says of a script is
 * what a run does on this server (owner, 2026-12-21): a catalog is at most
 * `CATALOG_BUDGET` bytes under every view; a script that declares its
 * routes (`@route`) gets a Here line naming only the routes this server
 * gives, whether a run only reads or creates a temporary class, or, with
 * none given, what the server would have to give. The words written for it
 * keep the served-word rules of the tool descriptions
 * (`descriptionRules.ts`): a purpose by `purposeFaults`, a Here line by
 * `noteFaults`, every word free of negation.
 *
 * Runs in the unit suite: real server instances over the SDK's in-memory
 * transport; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ProviderView,
  providerViewOf,
  type RfcView,
} from '@mcp-abap-adt/lib/embeddable';
import { fullReadOnlyToolSet, fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import {
  negationsIn,
  noteFaults,
  purposeFaults,
} from '../../../src/__tests__/unit/descriptions/descriptionRules';
import { hereWords, visible } from '../catalog';
import {
  parseHeader,
  parseUse,
  scriptLibraryProvider,
  shippedLibrary,
} from '../index';
import { SHIPPED_USE_TEXTS } from '../shipped';
import {
  clientFor,
  compactReadOnlySet,
  compactSet,
  type Served,
  viewOf as servedViewOf,
} from './stand';

/**
 * The most bytes a catalog's text may hold. Measured in the bench's
 * Claude Code runs (2026-12-21): the largest tool answer kept inline held
 * 47,621 bytes, the smallest saved to a file instead 49.8 KB — the client
 * cuts at about 50,000 characters and shows a 2 KB preview. Two thirds of
 * the largest kept leaves room for the answer's JSON escaping, its wrapper
 * and a group's growth.
 */
const CATALOG_BUDGET = 32_000;

/** Every function module a shipped script may call over RFC. */
const ALL_MODULES = [
  'RPY_PROGRAM_READ',
  'BAPI_APPLICATIONLOG_GETDETAIL',
  'BAPI_XBP_JOB_JOBLOG_READ',
  'RFC_READ_TEXT',
  'SVRS_GET_VERSION_REPS_40',
  'SVRS_GET_VERSION_DTED_40',
  'SVRS_GET_VERSION_DOMD_40',
];

const library = scriptLibraryProvider();

/**
 * The shipped library with `read-class-enhancement` as a script no tool of
 * its own serves: its routes but the one over ADT, so RFC or the temporary
 * class. What a catalog says of such a script is asserted on it.
 */
const shippedScripts = shippedLibrary();
const rfcOrClass = scriptLibraryProvider({
  ...shippedScripts,
  scripts: shippedScripts.scripts.map((script) =>
    script.name === 'read-class-enhancement'
      ? {
          ...script,
          header: {
            ...script.header,
            routes: script.header.routes.filter(
              (route) => route.name !== 'adt',
            ),
          },
        }
      : script,
  ),
});

/**
 * The view of `served` with the workaround gate open (`--allow-workaround`,
 * the owner 2026-12-28): every case here reads the workaround scripts'
 * routes, the gate itself is tested at its own case below.
 */
const viewOf = (served: Served = {}) =>
  servedViewOf({ workaround: true, ...served });

/** `view` with its RFC part replaced: a host states an RFC destination with its allow list. */
function withRfc(view: ProviderView, rfc: RfcView | undefined): ProviderView {
  return providerViewOf({
    setKind: view.setKind,
    registered: {
      model: [...view.modelTools.values()],
      script: [...view.scriptTools.values()],
    },
    may: view.may,
    ceiling: view.ceiling,
    sessionKeys: view.sessionKeys,
    nestingDepth: view.nestingDepth,
    systemKind: view.systemKind,
    codeRuns: view.codeRuns,
    workaround: view.workaround,
    temporaryObjects: view.temporaryObjects.allowed,
    ...(rfc === undefined ? {} : { rfc }),
  });
}

/** The RFC part of an RFC destination whose allow list holds `modules`. */
function rfcOf(modules: readonly string[]): RfcView {
  return { connected: true, modules: new Set(modules) };
}

/** The text of `uri` under `view`, which must be served. */
function textOf(uri: string, view: ProviderView, from = library): string {
  const read = from.read(uri, view);
  assert.ok(read !== undefined, `${uri} is served`);
  assert.ok('text' in read);
  return read.text;
}

/** The block of script `name` in a catalog: from its heading to the next. */
function blockOf(text: string, name: string): string {
  const start = text.indexOf(`\n## ${name}\n`);
  assert.ok(start !== -1, `${name} is in the catalog`);
  const next = text.indexOf('\n## ', start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

/** The Here line of a block; `undefined` where it has none. */
function hereOf(block: string): string | undefined {
  return block
    .split('\n')
    .find((line) => line.startsWith('- Here ') || line.startsWith('- Runs '));
}

const DEVELOPMENT = 'mcp-abap://library/development';
const WORKAROUND = 'mcp-abap://library/workaround';
const ANALYSIS = 'mcp-abap://library/analysis';

/** The views every catalog is measured under: both families, ro and rw, data tools, RFC, temporary objects. */
async function everyView(): Promise<
  readonly { readonly label: string; readonly view: ProviderView }[]
> {
  const sets = [
    ['core rw', fullToolSet],
    ['core ro', fullReadOnlyToolSet],
    ['compact rw', compactSet],
    ['compact ro', compactReadOnlySet],
  ] as const;
  const views: { label: string; view: ProviderView }[] = [];
  for (const [name, set] of sets) {
    for (const dataTools of [false, true]) {
      for (const temporaryObjects of [false, true]) {
        const served: Served = {
          set,
          dataTools,
          temporaryObjects,
          library,
          nestingDepth: 2,
          rfcModules: ALL_MODULES,
        };
        const view = await viewOf(served);
        for (const [rfcName, rfc] of [
          ['no RFC', undefined],
          ['RFC with every module', rfcOf(ALL_MODULES)],
        ] as const) {
          views.push({
            label: `${name}, data tools ${dataTools}, temporary objects ${temporaryObjects}, ${rfcName}`,
            view: withRfc(view, rfc),
          });
        }
      }
    }
  }
  return views;
}

describe('the workaround scripts are served only under --allow-workaround (owner, 2026-12-28)', () => {
  for (const [name, set] of [
    ['core rw', fullToolSet],
    ['core ro', fullReadOnlyToolSet],
    ['compact rw', compactSet],
    ['compact ro', compactReadOnlySet],
  ] as const) {
    it(`${name}: none is listed, read or found without it, every other route open; all are with it`, async () => {
      const shut = withRfc(
        await servedViewOf({ set, dataTools: true, library }),
        rfcOf(ALL_MODULES),
      );
      const open = withRfc(
        await servedViewOf({
          set,
          dataTools: true,
          temporaryObjects: true,
          library,
        }),
        rfcOf(ALL_MODULES),
      );
      assert.equal(shut.workaround, false);
      assert.equal(open.workaround, true);
      const workarounds = (view: ProviderView) =>
        library
          .list(view)
          .filter((entry) => entry.uri.startsWith(`${WORKAROUND}/`));
      assert.deepEqual(workarounds(shut), []);
      assert.ok(workarounds(open).length > 0);
      assert.equal(library.read(WORKAROUND, shut), undefined);
      for (const entry of workarounds(open)) {
        assert.equal(library.read(entry.uri, shut), undefined, entry.uri);
      }
      assert.deepEqual(
        (library.scriptInterfaces?.(shut) ?? []).filter((each) =>
          each.uri.startsWith(`${WORKAROUND}/`),
        ),
        [],
      );
      // The other groups stay as they were.
      assert.ok(library.read(ANALYSIS, shut) !== undefined);
    });
  }
});

describe('a script none of whose routes runs here is not listed (owner, 2026-12-23)', () => {
  /** Whether `name` is listed under `view`. */
  const listed = (view: ProviderView, name: string, from = library): boolean =>
    from
      .list(view)
      .some(
        (entry) => entry.uri === `mcp-abap://library/workaround/${name}.js`,
      );
  for (const [family, set, readOnly] of [
    ['core', fullToolSet, fullReadOnlyToolSet],
    ['compact', compactSet, compactReadOnlySet],
  ] as const) {
    for (const [layer, chosen] of [
      ['rw', set],
      ['ro', readOnly],
    ] as const) {
      it(`${family} --set ${layer}: hidden with no route; listed with only SQL, only RFC, only the class`, async () => {
        const bare = await viewOf({ set: chosen });
        const sql = await viewOf({ set: chosen, dataTools: true });
        const rfc = withRfc(
          bare,
          rfcOf(['DDIF_FIELDINFO_GET', 'RPY_PROGRAM_READ']),
        );
        const temporary = await viewOf({ set: chosen, temporaryObjects: true });
        // read-field-catalog: SQL, RFC or the class, each on its field list.
        assert.equal(listed(bare, 'read-field-catalog'), false);
        assert.equal(listed(sql, 'read-field-catalog'), true);
        assert.equal(listed(rfc, 'read-field-catalog'), true);
        assert.equal(listed(temporary, 'read-field-catalog'), true);
        // RFC or the class, no tool of its own.
        assert.equal(listed(bare, 'read-class-enhancement', rfcOrClass), false);
        assert.equal(listed(sql, 'read-class-enhancement', rfcOrClass), false);
        assert.equal(listed(rfc, 'read-class-enhancement', rfcOrClass), true);
        assert.equal(
          listed(temporary, 'read-class-enhancement', rfcOrClass),
          true,
        );
        // As shipped, ADT serves it: listed with none of the three.
        assert.equal(listed(bare, 'read-class-enhancement'), true);
        // A script with no @route is not judged by its routes.
        const analysis = library
          .list(bare)
          .some((entry) =>
            entry.uri.startsWith('mcp-abap://library/analysis/'),
          );
        assert.equal(analysis, true);
      });
    }
  }
});

describe('every library catalog fits one answer', () => {
  it(`holds at most ${CATALOG_BUDGET} bytes under every view, every group`, async () => {
    const sizes = new Map<string, number>();
    for (const { label, view } of await everyView()) {
      for (const entry of library.list(view)) {
        if (entry.kind !== 'catalog') continue;
        const bytes = Buffer.byteLength(textOf(entry.uri, view), 'utf8');
        sizes.set(entry.uri, Math.max(sizes.get(entry.uri) ?? 0, bytes));
        assert.ok(
          bytes <= CATALOG_BUDGET,
          `${entry.uri} under ${label}: ${bytes} bytes, over ${CATALOG_BUDGET}`,
        );
      }
    }
    // Every group with scripts of its own is measured.
    assert.deepEqual([...sizes.keys()].sort(), [
      ANALYSIS,
      DEVELOPMENT,
      WORKAROUND,
    ]);
  });

  it('gives each script its purpose, args, run and where its header is read whole', async () => {
    const view = await viewOf({
      set: compactSet,
      dataTools: true,
      temporaryObjects: true,
      library,
    });
    const block = blockOf(textOf(WORKAROUND, view), 'read-class-enhancement');
    assert.ok(
      block.includes(
        '\nReads the code of class enhancements, every include of each, by enhancement or by the class they enhance.\n',
      ),
      block,
    );
    assert.ok(
      block.includes(
        '\n- Args: enhancement?: string (with enhancement), class?: string (with class); give enhancement, or class\n',
      ),
      block,
    );
    assert.ok(
      block.includes(
        "\n- Run: `HandlerScript({ action: 'run', runs: [{ script_uri: 'mcp-abap://library/workaround/read-class-enhancement.js', args: { enhancement } }] })`\n",
      ),
      block,
    );
    assert.ok(
      block.includes(
        "\n- In full: `HandlerScript({ action: 'find', query: 'read-class-enhancement' })`",
      ),
      block,
    );
    // The long words of the header and the calls stay out of the catalog.
    for (const gone of [
      '- Interface:',
      '- What it does:',
      '- Calls:',
      '- Also calls',
    ]) {
      assert.ok(!block.includes(gone), `${gone} stays out: ${block}`);
    }
  });
});

describe('what a run of a script does on this server', () => {
  it('marks a module the script declares writing: the run changes the system (w)', async () => {
    const view = withRfc(
      await viewOf({ set: fullToolSet, dataTools: true, library }),
      rfcOf(['BAPI_XBP_JOB_DELETE', 'RFC_READ_TEXT']),
    );
    const header = parseHeader(
      [
        '/**',
        ' * @script delete-jobs',
        ' * @description Deletes background jobs and returns the count.',
        ' * @input {"type": "object", "properties": {}}',
        ' * @output {"type": "object", "properties": {}}',
        ' * @calls WriteResource',
        ' * @rfc BAPI_XBP_JOB_DELETE writes',
        ' * @rfc [RFC_READ_TEXT]',
        ' * @route rfc: rfc BAPI_XBP_JOB_DELETE, rfc RFC_READ_TEXT',
        ' * @set core',
        ' * @group support',
        ' */',
      ].join('\n'),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    const here = hereWords(header.routes, view);
    assert.equal(
      here,
      'Here it changes the system over RFC with BAPI_XBP_JOB_DELETE (w); it also reads over RFC with RFC_READ_TEXT.',
    );
    assert.deepEqual(noteFaults(here ?? '', 'long'), []);
  });

  it('marks a temporary class the script declares writing: the run changes the system through it (w)', async () => {
    const view = await viewOf({
      set: fullToolSet,
      dataTools: true,
      library,
      temporaryObjects: true,
    });
    const header = parseHeader(
      [
        '/**',
        ' * @script write-thing',
        ' * @description Writes a thing and returns it.',
        ' * @input {"type": "object", "properties": {}}',
        ' * @output {"type": "object", "properties": {}}',
        ' * @calls [CreateClass]',
        ' * @calls [UpdateClass]',
        ' * @calls [ActivateClass]',
        ' * @calls [RuntimeRunClass]',
        ' * @calls [DeleteClass]',
        ' * @route read: temporary-class; when read',
        ' * @route write: temporary-class writes; when write',
        ' * @set core',
        ' * @group workaround',
        ' */',
      ].join('\n'),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    const here = hereWords(header.routes, view);
    assert.equal(
      here,
      "Here for read, it reads through a temporary class of its own, which this server's settings allow, and leaves every existing object as it is: creates it in $TMP under the prefix ZCL_TMP_, runs it, and deletes it at the end; for write, it changes the system through a temporary class (w): creates it in $TMP under the prefix ZCL_TMP_, runs it, and deletes it at the end.",
    );
    assert.deepEqual(noteFaults(here ?? '', 'long'), []);
  });

  it('names the RFC route alone where the allow list holds its module: it only reads', async () => {
    for (const set of [compactSet, fullToolSet]) {
      const view = withRfc(
        await viewOf({ set, dataTools: true, library }),
        rfcOf(['RPY_PROGRAM_READ']),
      );
      const here = hereOf(
        blockOf(textOf(WORKAROUND, view, rfcOrClass), 'read-class-enhancement'),
      );
      assert.equal(
        here,
        '- Here it reads only, over RFC with RPY_PROGRAM_READ.',
      );
    }
  });

  it('names the temporary class where the server allows temporary objects: in $TMP, deleted at the end', async () => {
    const view = await viewOf({
      set: compactReadOnlySet,
      dataTools: true,
      temporaryObjects: true,
      library,
    });
    assert.equal(
      hereOf(
        blockOf(textOf(WORKAROUND, view, rfcOrClass), 'read-class-enhancement'),
      ),
      "- Here it reads through a temporary class of its own, which this server's settings allow, and leaves every existing object as it is: creates it in $TMP under the prefix ZCL_TMP_, runs it, and deletes it at the end.",
    );
    // With the SQL read the documentation is read by SQL: the later route never runs.
    assert.equal(
      hereOf(blockOf(textOf(WORKAROUND, view), 'read-documentation')),
      '- Here it reads only, with HandlerGetData.',
    );
  });

  it('keeps the temporary class out on the set rw without the permission, though its tools are served: a script none of whose routes runs is not listed', async () => {
    const view = await viewOf({ set: compactSet, dataTools: true, library });
    assert.ok(view.scriptTools.has('HandlerWrite'));
    assert.equal(view.temporaryObjects.allowed, false);
    // Its routes are RPY_PROGRAM_READ over RFC and the temporary class: neither runs here.
    assert.equal(
      textOf(WORKAROUND, view, rfcOrClass).includes(
        '## read-class-enhancement',
      ),
      false,
    );
    const overRfc = withRfc(view, rfcOf(['RPY_PROGRAM_READ']));
    assert.equal(
      hereOf(
        blockOf(
          textOf(WORKAROUND, overRfc, rfcOrClass),
          'read-class-enhancement',
        ),
      ),
      '- Here it reads only, over RFC with RPY_PROGRAM_READ.',
    );
  });

  it('names, for a route of one case, that case first and the rest after', async () => {
    const view = withRfc(
      await viewOf({ set: compactSet, dataTools: false, library }),
      rfcOf(['RFC_READ_TEXT']),
    );
    assert.equal(
      hereOf(blockOf(textOf(WORKAROUND, view), 'read-sapscript-texts')),
      '- Here for texts named by their whole key, language included, their title, creation and change unread, it reads only, over RFC with RFC_READ_TEXT; other cases need one of these: HandlerGetData served to scripts and RFC_READ_TEXT allowed over the RFC destination; or HandlerGetData served to scripts and temporary objects (--allow-workaround); or temporary objects (--allow-workaround).',
    );
    const versions = await viewOf({
      set: fullToolSet,
      dataTools: true,
      library,
    });
    assert.equal(
      hereOf(blockOf(textOf(WORKAROUND, versions), 'read-version-history')),
      '- Here for the version directory alone, it reads only, with GetSqlQuery; other cases need one of these: temporary objects (--allow-workaround).',
    );
  });

  it('answers the same words in FindScript, beside the args in words for one script', async () => {
    const view = withRfc(
      await viewOf({ set: compactSet, dataTools: true, library }),
      rfcOf(['RPY_PROGRAM_READ']),
    );
    const found = rfcOrClass
      .scriptInterfaces?.(view)
      .find((each) => each.uri.endsWith('/read-class-enhancement.js'));
    assert.equal(
      found?.here,
      'Here it reads only, over RFC with RPY_PROGRAM_READ.',
    );
    // An untagged script claims nothing.
    const corpus = library
      .scriptInterfaces?.(view)
      .find((each) => each.uri.endsWith('/corpus.js'));
    assert.ok(corpus !== undefined && corpus.here === undefined);
  });

  it("HandlerScript find, by the script's name, answers what a run does here", async () => {
    const { client } = await clientFor({
      set: compactReadOnlySet,
      dataTools: true,
      temporaryObjects: true,
      library: rfcOrClass,
    });
    try {
      const answer = await client.call('HandlerScript', {
        action: 'find',
        query: 'read-class-enhancement',
      });
      assert.equal(answer.isError, false, JSON.stringify(answer.payload));
      const scripts = Reflect.get(Object(answer.payload), 'scripts');
      assert.ok(Array.isArray(scripts) && scripts.length === 1);
      assert.equal(
        Reflect.get(Object(scripts[0]), 'here'),
        "Here it reads through a temporary class of its own, which this server's settings allow, and leaves every existing object as it is: creates it in $TMP under the prefix ZCL_TMP_, runs it, and deletes it at the end.",
      );
    } finally {
      await client.close();
    }
  });

  it('lists read-modifications only where the SQL read is served to scripts', async () => {
    const names = (view: ProviderView) =>
      (library.scriptInterfaces?.(view) ?? []).map((each) => each.uri);
    const uri = 'mcp-abap://library/workaround/read-modifications.js';
    assert.ok(!names(await viewOf({ set: compactSet, library })).includes(uri));
    assert.ok(
      names(
        await viewOf({ set: compactSet, dataTools: true, library }),
      ).includes(uri),
    );
  });
});

describe('the words written for the catalog keep the served-word rules', () => {
  it('every shipped purpose: one sentence of at most 160 characters, a verb first, no form word, no negation', () => {
    const { scripts } = shippedLibrary();
    for (const script of scripts) {
      const purpose = script.header.purpose;
      assert.ok(
        purpose !== undefined,
        `${script.set}/${script.name} has a purpose`,
      );
      assert.deepEqual(
        purposeFaults(purpose),
        [],
        `${script.name}: ${purpose}`,
      );
      assert.deepEqual(negationsIn(purpose), [], `${script.name}: ${purpose}`);
    }
  });

  it('every Here line under every view: no form word, no negation; every route case too', async () => {
    for (const { label, view } of await everyView()) {
      for (const entry of library.list(view)) {
        if (entry.kind !== 'catalog') continue;
        for (const line of textOf(entry.uri, view).split('\n')) {
          const here = hereOf(line);
          if (here === undefined) continue;
          assert.deepEqual(noteFaults(here, 'long'), [], `${label}: ${here}`);
          assert.deepEqual(negationsIn(here), [], `${label}: ${here}`);
        }
      }
    }
  });

  it('every workaround script declares its routes; the words of the use texts carry no negation', () => {
    const { scripts } = shippedLibrary();
    for (const script of scripts) {
      if (script.group !== 'workaround') continue;
      assert.ok(
        script.header.routes.length > 0,
        `${script.name} declares routes`,
      );
    }
    for (const { group, text } of SHIPPED_USE_TEXTS) {
      const use = parseUse(text);
      const written = [
        ...(group === 'workaround' ? [use.intro] : []),
        ...use.sections
          .filter((section) => section.scripts.length === 1)
          .map((section) => section.text),
      ];
      for (const words of written) {
        assert.deepEqual(negationsIn(words), [], `${group}: ${words}`);
        assert.ok(
          !words.toLowerCase().includes('returns'),
          `${group}: ${words}`,
        );
      }
    }
  });

  it('a script that declares no route gets no Here line', async () => {
    const code = [
      '/**',
      ' * @script plain',
      ' * @description Reads a class. Stores nothing.',
      ' * @input {"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]}',
      ' * @purpose Reads a class.',
      ' * @calls HandlerRead',
      ' * @set compact',
      ' * @group gp',
      ' */',
      "await mcp.call('HandlerRead', {});",
    ].join('\n');
    const header = parseHeader(code);
    assert.ok(!('problems' in header), JSON.stringify(header));
    const own = scriptLibraryProvider({
      scripts: [{ group: 'gp', set: 'compact', name: 'plain', header, code }],
      useTexts: {},
    });
    const view = await viewOf({ set: compactSet, library: own });
    const read = own.read('mcp-abap://library/gp', view);
    assert.ok(read !== undefined && 'text' in read);
    assert.equal(hereOf(blockOf(read.text, 'plain')), undefined);
  });
});

describe('an action and its type are checked as a pair', () => {
  it('lists a script whose @calls pair is served, not one whose type its action does not take', async () => {
    const view = await viewOf({
      set: compactSet,
      dataTools: true,
      temporaryObjects: false,
      library,
      nestingDepth: 2,
      rfcModules: ALL_MODULES,
    });
    const { scripts } = shippedLibrary();
    const base = scripts.find(
      (script) => script.set === 'compact' && visible(script, view, scripts),
    );
    assert.ok(base, 'a compact script listed here');
    // HandlerRead offers `version_source` and `TABLE_TYPE`, but not the
    // pair: a table type has no source versions.
    const calling = (type: string) => ({
      ...base,
      header: {
        ...base.header,
        calls: [
          ...base.header.calls,
          { tool: 'HandlerRead', value: 'version_source', type },
        ],
      },
    });
    assert.equal(visible(calling('CLASS'), view, scripts), true);
    assert.equal(visible(calling('TABLE_TYPE'), view, scripts), false);
  });

  it('on an unrestricted server, lists a three-token @calls of a tool with no actions axis where it offers each value (T11a M1)', async () => {
    // No deny list, no script-only list: every value of every tool is served.
    const view = await viewOf({
      set: compactSet,
      dataTools: true,
      temporaryObjects: false,
      library,
      nestingDepth: 2,
      rfcModules: ALL_MODULES,
    });
    const { scripts } = shippedLibrary();
    const base = scripts.find(
      (script) => script.set === 'compact' && visible(script, view, scripts),
    );
    assert.ok(base, 'a compact script listed here');
    // HandlerFeed is narrowed by its actions alone: it has no actions axis
    // beside them, so no pair rule — a pair of its values is offered as each is.
    const calling = (value: string, type: string) => ({
      ...base,
      header: {
        ...base.header,
        calls: [...base.header.calls, { tool: 'HandlerFeed', value, type }],
      },
    });
    assert.equal(visible(calling('list', 'view'), view, scripts), true);
    assert.equal(visible(calling('list', 'nothing'), view, scripts), false);
  });
});
