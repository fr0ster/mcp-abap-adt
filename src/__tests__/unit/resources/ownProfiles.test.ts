/**
 * An own tool profile kept as a resource: its document read
 * (`parseOwnProfile`), the stored ones judged (`storedOwn`), and a write of
 * a faulty one — or of a faulty guide — refused with every fault and the
 * format in one line, nothing stored: from the model, from a script and
 * from the exporter.
 *
 * Runs in `npm test`: in-memory stores and one temporary directory, a fake
 * runner child; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compactToolSets } from '../../../../compact/src/launcher';
import {
  makeGuidePieces,
  promptNamesOf,
} from '../../../../guides/src/makePieces';
import { USE_CASE_PROFILES } from '../../../../guides/src/profileNames';
import { toolFamily } from '../../../../scripts/lib/toolFamilies';
import { launcherProfileRules } from '../../../../server-runtime/src/profiles';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { closeInstance } from '../../../lib/instanceClose';
import type { IResourceStore } from '../../../lib/resources/index';
import { GUIDE_FORMAT_WORDS } from '../../../lib/resources/ownGuides';
import {
  faultyProfileWords,
  PROFILE_FORMAT_WORDS,
  parseOwnProfile,
  storedOwn,
} from '../../../lib/resources/ownProfiles';
import {
  SHIPPED_PROFILE_NAMES,
  SHIPPED_PROMPT_NAMES,
} from '../../../lib/shippedNames';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  coreToolSets,
  defaultProfileRules,
  familyOf,
  fullToolSet,
  type ProfileRules,
  profileRulesOf,
  registryOf,
  type ToolSet,
} from '../../../lib/toolSet';
import { OWN_GUIDE, ownProfile, ownPrompt } from '../../helpers/ownDocuments';
import { recordingConnection } from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand, until } from '../scriptRuns/runHarness';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-own-profiles-'));
});
afterEach(async () => {
  resetProcessLatchForTests();
  await rm(root, { recursive: true, force: true });
});

const RULES = profileRulesOf(coreToolSets, { configured: ['team'] });

/** A document with a fault of every kind a document can have at once. */
const ALL_WRONG = `name: tiny
purpose: "two\\nlines"
tools: both
deny-actions: [GetClass]
allow-actions: [GetClass, Get Class, GetClas, 7]
`;
const ALL_FAULTS = [
  '"deny-actions" is no key of a profile',
  'purpose is not one line of text',
  'tools is neither: core or compact',
  'Invalid allow-actions entry "Get Class"',
  'Invalid allow-actions: item 4 (7) is not a string (an entry)',
  'allow-actions names nothing among the core tools: "GetClas"',
  'the name "tiny" is taken by a shipped profile',
];

describe('parseOwnProfile', () => {
  it('reads the four keys', () => {
    assert.deepEqual(
      parseOwnProfile(
        'name: my-reads\npurpose: >\n  Reads\n  alone\ntools: compact\nallow-actions:\n  - HandlerRead.CLASS\n  - RunScript\n',
      ),
      {
        name: 'my-reads',
        purpose: 'Reads alone',
        tools: 'compact',
        allow: ['HandlerRead.CLASS', 'RunScript'],
      },
    );
    assert.deepEqual(parseOwnProfile(ownProfile()), {
      name: 'my-reads',
      tools: 'core',
      allow: ['GetClass'],
    });
  });

  const REST = 'tools: core\nallow-actions: [GetClass]';
  for (const [what, text, fault] of [
    ['no mapping', 'just text', 'the document is not a mapping of keys'],
    [
      'no YAML',
      'name: [',
      'the document is not valid YAML, repeats a key or uses an alias (line 1, column 8)',
    ],
    [
      'two documents',
      `name: a\n${REST}\n---\nname: b`,
      'the document holds more than one document',
    ],
    ['no name', REST, 'name is missing'],
    [
      'a name that is no text',
      `name: 7\n${REST}`,
      'name is not text: put it in quotes',
    ],
    [
      'a name in white space',
      `name: ' a'\n${REST}`,
      'a profile name is not empty and has no white space around it',
    ],
    [
      'a purpose that is no text',
      `name: a\npurpose: [b]\n${REST}`,
      'purpose is not one line of text',
    ],
    ...['.inf', '-.INF', '.nan', '1', 'true'].map(
      (value) =>
        [
          `the purpose ${value}`,
          `name: a\npurpose: ${value}\n${REST}`,
          'purpose is not one line of text',
        ] as const,
    ),
    [
      'the name .nan',
      `name: .nan\n${REST}`,
      'name is not text: put it in quotes',
    ],
    [
      'the tools .inf',
      'name: a\ntools: .inf\nallow-actions: [GetClass]',
      'tools is neither: core or compact',
    ],
    ['null written out', 'null', 'the document is not a mapping of keys'],
    [
      'no tools',
      'name: a\nallow-actions: [GetClass]',
      'tools is missing: core or compact',
    ],
    [
      'other tools',
      'name: a\ntools: all\nallow-actions: [GetClass]',
      'tools is neither: core or compact',
    ],
    [
      'an unknown key',
      `name: a\n${REST}\ndeny-actions: [GetTable]`,
      '"deny-actions" is no key of a profile',
    ],
    [
      'no allow-actions',
      'name: a\ntools: core',
      'allow-actions is missing or empty: a profile lists what it serves',
    ],
    [
      'an empty allow-actions',
      'name: a\ntools: core\nallow-actions: []',
      'allow-actions is missing or empty: a profile lists what it serves',
    ],
  ] as const) {
    it(`${what}: that fault alone`, () => {
      assert.deepEqual(parseOwnProfile(text), { faults: [fault] });
    });
  }

  it('a byte order mark before the document is no part of it', () => {
    assert.deepEqual(
      parseOwnProfile(`\uFEFFname: a\n${REST}`),
      parseOwnProfile(`name: a\n${REST}`),
    );
  });

  it('an empty document lacks every key it needs', () => {
    assert.deepEqual(parseOwnProfile(''), {
      faults: [
        'name is missing',
        'tools is missing: core or compact',
        'allow-actions is missing or empty: a profile lists what it serves',
      ],
    });
  });
});

describe('storedOwn', () => {
  /** A store that holds `texts` as they are, listed in this order; each under the key it belongs to, or none. */
  function storeOf(
    texts: ReadonlyArray<readonly [string, SessionKey | undefined]>,
  ): IResourceStore {
    const held = texts.map(([text, owner], at) => ({
      owner,
      record: {
        uri: `own:${at + 1}`,
        kind: 'profile' as const,
        scope: 'any',
        mime_type: 'application/yaml',
        bytes: text.length,
        text,
      },
    }));
    const reached = (key: SessionKey | undefined) =>
      held
        .filter(({ owner }) => owner === undefined || owner === key)
        .map(({ record }) => record);
    return {
      write: async () => assert.fail('nothing is written'),
      read: async (key, uri) => reached(key).find((each) => each.uri === uri),
      list: async (key) => reached(key),
      discard: async () => false,
      endSession: async () => {},
    };
  }
  const keys = new LiveSessionKeys();
  const alice = keys.begin();
  const bob = keys.begin();
  const names = (found: Awaited<ReturnType<typeof storedOwn>>) =>
    found.profiles.map(({ place, profile }) => [place, profile.name]);

  it("offers this family's profiles with their places; another family's is neither offered nor a fault", async () => {
    const store = storeOf([
      [ownProfile({ name: 'a' }), undefined],
      [
        ownProfile({ name: 'a', tools: 'compact', allow: ['HandlerGe'] }),
        undefined,
      ],
    ]);
    assert.deepEqual(await storedOwn(store, undefined, RULES), {
      profiles: [
        {
          place: 'own:1',
          profile: { name: 'a', tools: 'core', allow: ['GetClass'] },
        },
      ],
      faulty: [],
    });
  });

  it('names every fault of every faulty one, each with its place, and offers the rest', async () => {
    const store = storeOf([
      [ALL_WRONG, undefined],
      ['tools: core', undefined],
      [ownProfile({ name: 'team' }), undefined],
      [ownProfile({ name: 'good' }), undefined],
    ]);
    const found = await storedOwn(store, undefined, RULES);
    assert.deepEqual(names(found), [['own:4', 'good']]);
    const [first = '', second, third, ...more] = found.faulty.map((each) =>
      faultyProfileWords(each),
    );
    assert.deepEqual(more, []);
    assert.ok(first.startsWith('Tool profile "tiny" (own:1): '), first);
    for (const fault of ALL_FAULTS) assert.ok(first.includes(fault), fault);
    assert.equal(
      second,
      'Tool profile (own:2): name is missing; allow-actions is missing or empty: a profile lists what it serves',
    );
    assert.equal(
      third,
      'Tool profile "team" (own:3): the name "team" is taken by a profile of the config file',
    );
  });

  it('two of one name in the same place: the later one is at fault, naming the first', async () => {
    const found = await storedOwn(
      storeOf([
        [ownProfile({ name: 'a' }), undefined],
        [ownProfile({ name: 'a' }), undefined],
      ]),
      undefined,
      RULES,
    );
    assert.deepEqual(names(found), [['own:1', 'a']]);
    assert.deepEqual(found.faulty, [
      {
        place: 'own:2',
        name: 'a',
        faults: ['the name "a" is taken by the stored profile own:1'],
      },
    ]);
  });

  it("a session's own wins over a later one of every caller; another session's is not seen", async () => {
    const store = storeOf([
      [ownProfile({ name: 'a' }), undefined],
      [ownProfile({ name: 'a' }), alice],
      [ownProfile({ name: 'a' }), bob],
      [ownProfile({ name: 'b' }), undefined],
    ]);
    const mine = await storedOwn(store, alice, RULES);
    assert.deepEqual(names(mine), [
      ['own:2', 'a'],
      ['own:4', 'b'],
    ]);
    assert.deepEqual(mine.faulty, []);
    assert.deepEqual(names(await storedOwn(store, bob, RULES)), [
      ['own:3', 'a'],
      ['own:4', 'b'],
    ]);
    assert.deepEqual(names(await storedOwn(store, undefined, RULES)), [
      ['own:1', 'a'],
      ['own:4', 'b'],
    ]);
  });

  it('a store that cannot be read rejects', async () => {
    const store = storeOf([]);
    store.list = async () => {
      throw new Error('unreadable');
    };
    await assert.rejects(storedOwn(store, undefined, RULES), /unreadable/);
  });
});

describe('the names shipped prompts and profiles have', () => {
  it('are those the guides make of both families', () => {
    const regenerate =
      'src/lib/shippedNames.ts differs from its sources: run `npm run pieces:generate` and commit the result';
    const made = [toolFamily('core'), toolFamily('compact')].map(
      makeGuidePieces,
    );
    assert.deepEqual(SHIPPED_PROMPT_NAMES, promptNamesOf(made), regenerate);
    assert.deepEqual(SHIPPED_PROFILE_NAMES, USE_CASE_PROFILES, regenerate);
    for (const name of [
      'support-analyze-dump',
      'tiny-write-guide',
      'workaround-logs',
      'analysis-corpus',
    ]) {
      assert.ok(SHIPPED_PROMPT_NAMES.includes(name), name);
    }
  });

  it('are taken alike by the rules of a launcher and by those of a host that gives none', () => {
    for (const tools of [coreToolSets, compactToolSets]) {
      const launcher = launcherProfileRules(tools, undefined);
      const embedder = defaultProfileRules(launcher.family);
      assert.deepEqual([...embedder.taken], [...launcher.taken]);
      assert.deepEqual(embedder.prompts.shipped, launcher.prompts.shipped);
      for (const name of [...SHIPPED_PROMPT_NAMES, 'create', 'mine']) {
        assert.equal(
          embedder.prompts.takenBy(name),
          launcher.prompts.takenBy(name),
        );
        assert.equal(
          embedder.prompts.takenBy(name),
          name === 'mine' ? undefined : 'a prompt of the server',
        );
      }
    }
  });
});

describe('the rules a host gives none of', () => {
  it('judge by the family alone, compact without its packages', () => {
    const compact = defaultProfileRules('compact');
    assert.equal(compact.family, 'compact');
    assert.deepEqual(
      [...compact.taken],
      ['tiny', 'full', 'analysis', 'development', 'support'].map((name) => [
        name,
        'a shipped profile',
      ]),
    );
    const entry = (tool: string, value?: string) => ({
      text: value === undefined ? tool : `${tool}.${value}`,
      tool,
      toolIsPrefix: false as const,
      value,
      valueIsPrefix: false as const,
    });
    const list = [
      entry('HandlerRead', 'CLASS'),
      entry('HandlerWrite'),
      entry('HandlerGetData'),
      entry('RunScript'),
      entry('HandlerScript', 'run'),
      // Compact's switch is HandlerHelp's use_profile (spec §7): the old
      // name names nothing there.
      entry('UseProfile'),
      entry('HandlerHelp', 'use_profile'),
      entry('HandlerHelp', 'find_tool'),
      entry('HandlerRead', 'KLASS'),
      entry('GetClass'),
    ];
    assert.deepEqual(compact.unmatched(list), [
      'RunScript',
      'UseProfile',
      'HandlerRead.KLASS',
      'GetClass',
    ]);
  });
});

describe('a write of a faulty document is refused, nothing stored', () => {
  async function served(
    store: IResourceStore,
    toolSet: ToolSet = fullToolSet,
    rules: { readonly profileRules?: ProfileRules } = { profileRules: RULES },
  ) {
    const server = new TestMcpServer({
      connection: recordingConnection(),
      systemType: 'onprem',
      scriptRunPrincipal: 'ALICE',
      handlersRegistry: registryOf(toolSet, 'stdio', { dataTools: false }),
      scriptRuns: {
        owner: Object.assign(stand().owner, { resources: store }),
        tools: 'full',
        scope: 'all',
      },
      ...rules,
      liveSessionKeys: new LiveSessionKeys({ stores: [store] }),
    });
    const client = await clientOf(server);
    // Compact's resources are HandlerResource's (2026-12-27).
    const compact = familyOf(toolSet) === 'compact';
    return {
      write: (args: Record<string, unknown>) =>
        compact
          ? client.call('HandlerResource', { action: 'write', ...args })
          : client.call('WriteResource', args),
      discard: (uri: unknown) =>
        compact
          ? client.call('HandlerResource', { action: 'discard', uri })
          : client.call('DiscardResource', { uri }),
      close: async () => {
        await client.close();
        await closeInstance(server);
      },
    };
  }

  it('a profile: every fault in one answer, with the format; in either scope', async () => {
    const store = standaloneResourceStore({ directory: root });
    const s = await served(store);
    try {
      for (const scope of ['session', 'global']) {
        const { isError, payload } = await s.write({
          kind: 'profile',
          text: ALL_WRONG,
          scope,
        });
        assert.equal(isError, true);
        assert.equal(payload.error, 'resource_content_invalid');
        const words = String(payload.message);
        assert.ok(words.startsWith('the profile was not stored: '), words);
        for (const fault of ALL_FAULTS) assert.ok(words.includes(fault), words);
        assert.ok(words.endsWith(PROFILE_FORMAT_WORDS), words);
      }
      assert.deepEqual(await store.list(undefined), []);
    } finally {
      await s.close();
    }
  });

  it("a profile of the other family's tools", async () => {
    const s = await served(standaloneResourceStore());
    try {
      const { payload } = await s.write({
        kind: 'profile',
        text: ownProfile({ tools: 'compact', allow: ['HandlerRead'] }),
      });
      assert.equal(
        payload.message,
        `the profile was not stored: tools is compact, and this server serves the core tools: a server of the compact tools takes it. ${PROFILE_FORMAT_WORDS}`,
      );
    } finally {
      await s.close();
    }
  });

  it('a name stored in reach is taken, in whatever scope, until it is discarded; other names are free', async () => {
    const s = await served(standaloneResourceStore({ directory: root }));
    try {
      for (const [first, second] of [
        ['session', 'global'],
        ['global', 'session'],
      ]) {
        const kept = await s.write({
          kind: 'profile',
          text: ownProfile(),
          scope: first,
        });
        assert.equal(kept.isError, false, JSON.stringify(kept.payload));
        const again = await s.write({
          kind: 'profile',
          text: ownProfile(),
          scope: second,
        });
        assert.equal(again.payload.error, 'resource_content_invalid');
        assert.ok(
          String(again.payload.message).includes(
            `the name "my-reads" is taken by the stored profile ${kept.payload.uri}`,
          ),
        );
        const other = await s.write({
          kind: 'profile',
          text: ownProfile({ name: `other-${first}` }),
          scope: second,
        });
        assert.equal(other.isError, false, JSON.stringify(other.payload));
        await s.discard(kept.payload.uri);
      }
    } finally {
      await s.close();
    }
  });

  it('a guide: every fault, with the format; a good one is stored, as is a prompt without a frontmatter', async () => {
    const store = standaloneResourceStore({ directory: root });
    const s = await served(store);
    try {
      const { payload } = await s.write({
        kind: 'guide',
        text: '---\nname: My guide\n---\n',
      });
      assert.equal(payload.error, 'resource_content_invalid');
      assert.equal(
        payload.message,
        `the guide was not stored: name holds a character other than a to z, 0 to 9 and the hyphen; description is missing. ${GUIDE_FORMAT_WORDS}`,
      );
      assert.deepEqual(await store.list(undefined), []);
      for (const [kind, text] of [
        ['guide', OWN_GUIDE],
        ['guide', `\uFEFF${OWN_GUIDE}`],
        ['profile', `\uFEFF${ownProfile()}`],
        ['prompt', 'name: [\n---\n'],
      ]) {
        const kept = await s.write({ kind, text });
        assert.equal(kept.isError, false, JSON.stringify(kept.payload));
        const uri = String(kept.payload.uri);
        assert.equal((await store.read(undefined, uri))?.text, text);
      }
    } finally {
      await s.close();
    }
  });

  it('where the host gives no rules the names shipped prompts and profiles have are taken, on each family', async () => {
    for (const toolSet of [coreToolSets.rw, compactToolSets.rw]) {
      const store = standaloneResourceStore({
        directory: join(root, toolSet.kind),
      });
      const s = await served(store, toolSet, {});
      try {
        const refusalOf = async (kind: string, text: string) => {
          const { isError, payload } = await s.write({ kind, text });
          assert.equal(isError, true, text);
          return String(payload.message);
        };
        // Those of the other family too: its launcher reads the same store.
        for (const name of ['support-analyze-dump', 'tiny-write-script']) {
          assert.ok(
            (await refusalOf('prompt', ownPrompt([`name: ${name}`]))).includes(
              `the name "${name}" is taken by a prompt of the server`,
            ),
          );
        }
        for (const name of ['support', 'tiny', 'full']) {
          assert.ok(
            (await refusalOf('profile', ownProfile({ name }))).includes(
              `the name "${name}" is taken by a shipped profile`,
            ),
          );
        }
        assert.deepEqual(await store.list(undefined), []);
      } finally {
        await s.close();
      }
    }
  });

  it("the exporter's write and a script's own are refused the same, by the exporter's rules", async () => {
    const run = stand();
    const store = standaloneResourceStore({ directory: root });
    Object.assign(run.owner, { resources: store });
    const entries = new HandlerExporter({
      systemType: 'onprem',
      profileRules: RULES,
      scriptRuns: {
        owner: run.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () =>
          sapConnection('run', 'RUN_USER', run.events),
      },
    }).getHandlerEntries();
    const call = async (name: string, args: ToolArgs) => {
      const entry = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(entry !== undefined, `${name} is handed out`);
      return entry.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        args,
      );
    };
    const faulty = {
      kind: 'profile',
      text: ownProfile({ name: 'team', allow: ['GetClas'] }),
    };
    const faults = [
      'allow-actions names nothing among the core tools: "GetClas"',
      'the name "team" is taken by a profile of the config file',
    ];
    await assert.rejects(
      call('WriteResource', faulty),
      (error) =>
        error instanceof Error &&
        faults.every((fault) => error.message.includes(fault)),
    );
    const before = run.runner.children.length;
    const answer = call('RunScript', { script: 'return 1', wait: false });
    await until(() => run.runner.children.length === before + 1);
    const child = run.runner.children[before];
    assert.ok(child !== undefined);
    child.ready();
    await answer;
    child.call(1, 'WriteResource', faulty);
    const answered = () =>
      child.sent.find((each) => each.type === 'answer' && each.id === 1);
    await until(() => answered() !== undefined);
    const words = JSON.stringify(answered());
    assert.ok(words.includes('resource_content_invalid'), words);
    assert.ok(words.includes('GetClas'), words);
    assert.ok(words.includes('is taken by a profile of the config file'));
    assert.deepEqual(await store.list(undefined), []);
    child.done(1);
  });
});
