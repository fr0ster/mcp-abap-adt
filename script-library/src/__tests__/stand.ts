/**
 * The stand of the library suites: fixture scripts and a use text, and a
 * real server instance (`BaseMcpServer`, lib's provider stand) serving a
 * tool set of lib under an access configuration, with an owner of script
 * runs whose runner is a fake (`runHarness.ts`) and a resource store in
 * memory, the library provider registered on it. Nothing leaves the
 * process.
 */
import assert from 'node:assert/strict';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  type ConnectionContext,
  type ProviderView,
  type ResourceProvider,
  temporaryLinksServed,
  temporaryObjectsServed,
} from '@mcp-abap-adt/lib/embeddable';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullToolSet,
  registryOf,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { clientOf } from '../../../src/__tests__/unit/backgroundRuns/harness';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import {
  type FakeChild,
  type Stand,
  stand,
  until,
} from '../../../src/__tests__/unit/scriptRuns/runHarness';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../src/lib/access/deniedActions';
import {
  type LibraryScript,
  parseHeader,
  parseUse,
  scriptLibraryProvider,
  type UseText,
} from '../index';

export const compactSet: ToolSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

/** The compact family's `ro` set, with the halves a binary hands it. */
export const compactReadOnlySet: ToolSet = compactReadOnlyToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

/** A fixture script: its header, then one call per tool. */
function fixture(
  set: 'core' | 'compact',
  name: string,
  summary: string,
  calls: readonly string[],
  parallel = false,
): LibraryScript {
  const code = [
    '/**',
    ` * @script ${name}`,
    ` * @description ${summary} Returns a resource URI; stores nothing.`,
    ` * @input ${JSON.stringify({
      type: 'object',
      properties: {
        scope: { type: 'string', description: 'What the script reads' },
        ...(parallel
          ? {
              parallel: {
                type: 'number',
                description: 'How many session keys it uses',
              },
            }
          : {}),
      },
      required: parallel ? ['scope', 'parallel'] : ['scope'],
    })}`,
    ' * @output {"type": "string", "description": "A resource URI."}',
    ` * @purpose ${summary}`,
    ...calls.map((tool) => ` * @calls ${tool}`),
    ` * @set ${set}`,
    ' * @group ga',
    ' */',
    ...calls.map((tool) => `await mcp.call('${tool}', {});`),
    `return '${set} ${name}';`,
  ].join('\n');
  const header = parseHeader(code);
  assert.ok(!('problems' in header), JSON.stringify(header));
  return { group: 'ga', set, name, header, code };
}

/**
 * `ga/core/a.js` calls GetClass and declares `parallel`, `ga/core/b.js`
 * calls GetProgram and declares none, `ga/compact/a.js` calls HandlerRead.
 */
export const SCRIPTS: readonly LibraryScript[] = [
  fixture('core', 'a', 'Reads the classes.', ['GetClass'], true),
  fixture('core', 'b', 'Reads the programs.', ['GetProgram']),
  fixture('compact', 'a', 'Reads the classes, compact.', ['HandlerRead']),
];

export const A_SECTION = 'Use a to answer which classes a scope holds.';
export const B_SECTION = 'Use b to answer which programs a scope holds.';
export const COMPOSITION = 'Run a, then b, on the same scope.';

export const USE_MD = [
  'The ga group: fixtures of the library suites.',
  '',
  '## a',
  '',
  A_SECTION,
  '',
  '## b',
  '',
  B_SECTION,
  '',
  '## composition: a, b',
  '',
  COMPOSITION,
  '',
].join('\n');

export const USE_TEXTS: Readonly<Record<string, UseText>> = {
  ga: parseUse(USE_MD),
};

export const provider: ResourceProvider = scriptLibraryProvider({
  scripts: SCRIPTS,
  useTexts: USE_TEXTS,
});

export const CATALOG_URI = 'mcp-abap://library/ga';
export const A_URI = 'mcp-abap://library/ga/a.js';
export const B_URI = 'mcp-abap://library/ga/b.js';

export interface Served {
  readonly set?: ToolSet | undefined;
  readonly denied?: readonly string[];
  readonly scriptOnly?: readonly string[];
  /** The owner's calls in flight per run: the view's `sessionKeys`. */
  readonly parallelCalls?: number;
  /** The owner's nesting depth: the view's `nestingDepth`. */
  readonly nestingDepth?: number;
  /** The binary's `--enable-data-tools`: the SQL and table reads served. */
  readonly dataTools?: boolean;
  /** The system type the instance states; absent, `onprem`; `none`, none. */
  readonly systemType?: 'onprem' | 'cloud' | 'legacy' | 'none';
  /** The library registered; absent, the fixtures' (`provider`). */
  readonly library?: ResourceProvider;
  /** The owner's RFC allow list; absent, none. */
  readonly rfcModules?: readonly string[];
  /** `--allow-workaround`: the workaround scripts served, the temporary objects too (on the set `ro` for scripts); absent, off. */
  readonly temporaryObjects?: boolean;
  /**
   * The view's workaround gate open with the temporary objects off — what a
   * test of the other routes reads; a start opens both at once
   * (`temporaryObjects`). Only {@link viewOf} reads it. Absent, off.
   */
  readonly workaround?: boolean;
}

/** A provider stand that hands out the view its instance built. */
class ViewServer extends ProviderServer {
  view(): ProviderView {
    return this.providerView();
  }

  /** The instance's connection context replaced, as a host sets it per request. */
  use(context: ConnectionContext): void {
    this.setConnectionContext(context);
  }
}

/** A server instance serving the library under `served`, and its stand. */
export function serverOf(served: Served = {}): {
  readonly server: ViewServer;
  readonly stand: Stand;
} {
  const s = stand({
    ...(served.parallelCalls !== undefined
      ? { parallelCalls: served.parallelCalls }
      : {}),
    ...(served.nestingDepth !== undefined
      ? { scriptNestingDepth: served.nestingDepth }
      : {}),
    ...(served.rfcModules !== undefined
      ? { rfcModules: served.rfcModules }
      : {}),
  });
  // The owner keeps a resource store: the four resource tools are served.
  Object.assign(s.owner, { resources: new MemoryResourceStore() });
  const registry = registryOf(
    served.set ?? fullToolSet,
    'stdio',
    {
      dataTools: served.dataTools === true,
      workaround: served.temporaryObjects === true,
      // As a launcher decides them: classes on premise, links on ABAP Cloud.
      temporaryObjects: temporaryObjectsServed(
        served.temporaryObjects,
        served.systemType ?? 'onprem',
      ),
      temporaryLinks: temporaryLinksServed(
        served.temporaryObjects,
        served.systemType,
      ),
    },
    (served.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
    served.scriptOnly === undefined
      ? undefined
      : {
          scriptOnlyActions: served.scriptOnly.map((entry) =>
            parseScriptOnlyEntry(entry, 'test'),
          ),
        },
  );
  return {
    server: new ViewServer({
      registry,
      owner: s.owner,
      providers: [served.library ?? provider],
      systemType: served.systemType,
      allowWorkaround: served.temporaryObjects === true,
    }),
    stand: s,
  };
}

/** The view a server instance serving the library under `served` builds. */
export async function viewOf(served: Served = {}): Promise<ProviderView> {
  const { server } = serverOf(served);
  try {
    const view = server.view();
    return served.workaround === true
      ? Object.freeze({ ...view, workaround: true })
      : view;
  } finally {
    await server.close();
  }
}

/** A client of a server instance serving the library under `served`. */
export async function clientFor(served: Served = {}): Promise<{
  readonly client: Awaited<ReturnType<typeof clientOf>>;
  readonly stand: Stand;
}> {
  const { server, stand: s } = serverOf(served);
  return { client: await clientOf(server), stand: s };
}

/** The child at `index`, readied, its program sent. */
export async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The program a child was started with. */
export function programOf(child: FakeChild): string | undefined {
  for (const message of child.sent) {
    if (message.type === 'start') return message.script;
  }
  return undefined;
}

/** The answer of the script's call `name(args)` as call `id` of `child`. */
export async function scriptCall(
  child: FakeChild,
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<{ isError: boolean; payload: Record<string, unknown> }> {
  child.call(id, name, args);
  let text: string | undefined;
  let isError = false;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        text = message.result.content[0]?.text ?? '{}';
        isError = message.result.isError === true;
        return true;
      }
    }
    return false;
  });
  assert.ok(text !== undefined);
  const payload: Record<string, unknown> = JSON.parse(text);
  return { isError, payload };
}
