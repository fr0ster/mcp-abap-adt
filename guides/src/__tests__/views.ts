/**
 * The views the guides suites read: each the view a real server instance
 * (`BaseMcpServer`, lib's provider stand) builds through `providerViewOf`
 * once it has registered a set lib's tool-set exports build, under an
 * access configuration (`deny`, script-only) and with an owner of script
 * runs whose runner is a fake and a resource store in memory. Nothing
 * leaves the process.
 */
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  type ToolProfile,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import {
  registryOf,
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../src/__tests__/helpers/tinySets';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import { fakeRunner } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import {
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../src/lib/access/deniedActions';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';

export const compactSet: ToolSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

export const compactReadOnlySet: ToolSet = compactReadOnlyToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  run: compactRunEntries,
});

/** Core's and compact's two sets whole, and core's two under the profile `tiny`. */
export const TOOL_SETS: Readonly<Record<string, ToolSet>> = {
  core: fullToolSet,
  'core-ro': fullReadOnlyToolSet,
  compact: compactSet,
  'compact-ro': compactReadOnlySet,
  tiny: tinyToolSet,
  'tiny-ro': tinyReadOnlyToolSet,
  'tiny-http': tinyHttpToolSet,
  'tiny-http-ro': tinyHttpReadOnlyToolSet,
};

export interface Served {
  readonly backgroundRuns?: boolean;
  readonly profile?: ToolProfile;
  readonly denied?: readonly string[];
  /** An allow list: only these, the rest denied by default. */
  readonly allowed?: readonly string[];
  /** Whether the data tools are served; absent, they are. */
  readonly dataTools?: boolean;
  readonly scriptOnly?: readonly string[];
  /** The owner's calls in flight per run; absent, its default. */
  readonly parallelCalls?: number;
  /** How deep a script may run scripts below itself; absent, the owner's default. */
  readonly nestingDepth?: number;
  readonly transport?: 'stdio' | 'http';
  /** The system type the instance states; absent, `onprem`; `none`, none. */
  readonly systemType?: 'onprem' | 'cloud' | 'legacy' | 'none';
  /** `--allow-workaround`; absent, off, as a server starts. */
  readonly temporaryObjects?: boolean;
}

/** A provider stand that hands out the view its instance built. */
class ViewServer extends ProviderServer {
  view(): ProviderView {
    return this.providerView();
  }
}

/** The view a server instance serving `set` under `served` builds. */
export async function viewOf(
  set: ToolSet,
  served: Served = {},
): Promise<ProviderView> {
  const registry = registryOf(
    set,
    served.transport ?? 'stdio',
    {
      dataTools: served.dataTools ?? true,
      workaround: served.temporaryObjects === true,
      temporaryObjects: served.temporaryObjects === true,
    },
    (served.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
    served.scriptOnly === undefined && served.allowed === undefined
      ? undefined
      : {
          ...(served.allowed === undefined
            ? {}
            : {
                allowedActions: served.allowed.map((entry) =>
                  parseAllowedEntry(entry, 'test'),
                ),
              }),
          ...(served.scriptOnly === undefined
            ? {}
            : {
                scriptOnlyActions: served.scriptOnly.map((entry) =>
                  parseScriptOnlyEntry(entry, 'test'),
                ),
              }),
        },
    served.profile === undefined ? undefined : { profile: served.profile },
  );
  // An owner with a resource store: the instance serves the four resource
  // tools and WriteScript, as a launcher's does.
  const owner = new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner: fakeRunner([]),
    resources: new MemoryResourceStore(),
    parallelCalls: served.parallelCalls,
    scriptNestingDepth: served.nestingDepth,
  });
  const server = new ViewServer({
    registry,
    owner,
    backgroundRuns:
      served.backgroundRuns === true && set.backgroundRuns
        ? new InMemoryBackgroundRuns()
        : undefined,
    systemType: served.systemType,
    allowWorkaround: served.temporaryObjects === true,
  });
  try {
    return server.view();
  } finally {
    await server.close();
  }
}
