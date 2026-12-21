/**
 * The stand of the resource-provider suites, inside the unit suite: a fake
 * provider on the guides' prefix that records every view it is asked
 * with, and a server instance (`BaseMcpServer`) given a registry, an
 * optional owner of script runs and the providers, on an injected
 * connection. Nothing leaves the process.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import type { IBackgroundRuns } from '../../../lib/backgroundRuns/contract';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import { noopLogger } from '../../../lib/handlerLogger';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import {
  modelRunServed,
  toolSetKindOf,
} from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import type {
  InstructionProfile,
  ProviderEntry,
  ResourceProvider,
} from '../../../lib/resources/providers';
import type { ProviderView } from '../../../lib/resources/providerView';
import type { StartSelections } from '../../../lib/resources/startSelections';
import type { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { sapConnection } from '../scriptRuns/runHarness';

export const GUIDE_PREFIX = 'mcp-abap://guide/';
export const GUIDE_INDEX_URI = `${GUIDE_PREFIX}index`;
export const GUIDE_SCRIPT_URI = `${GUIDE_PREFIX}scripts/hello.js`;
export const GUIDE_INDEX_TEXT = 'the guides of this server';
export const GUIDE_SCRIPT_TEXT = 'return "hello from the guide"';

function entryOf(
  uri: string,
  kind: ProviderEntry['kind'],
  description: string,
  text: string,
  mime_type: string,
): { readonly entry: ProviderEntry; readonly text: string } {
  return {
    entry: {
      uri,
      kind,
      description,
      bytes: Buffer.byteLength(text),
      mime_type,
    },
    text,
  };
}

/** A provider of one catalog and one script under `mcp-abap://guide/`, recording each view. */
export function fakeProvider(): ResourceProvider & {
  readonly views: ProviderView[];
} {
  const views: ProviderView[] = [];
  const served = [
    entryOf(
      GUIDE_INDEX_URI,
      'catalog',
      'The guides: what to call and how',
      GUIDE_INDEX_TEXT,
      'text/markdown',
    ),
    entryOf(
      GUIDE_SCRIPT_URI,
      'script',
      'A script that greets',
      GUIDE_SCRIPT_TEXT,
      'text/javascript',
    ),
  ];
  return {
    prefix: GUIDE_PREFIX,
    views,
    list(view) {
      views.push(view);
      return served.map((each) => each.entry);
    },
    read(uri, view) {
      views.push(view);
      return served.find((each) => each.entry.uri === uri);
    },
  };
}

/** A server instance on an injected connection, serving `registry` and the providers. */
export class ProviderServer extends BaseMcpServer {
  constructor(options: {
    readonly registry: IHandlersRegistry;
    readonly owner?: ScriptRunOwner | undefined;
    /** Whether it keeps batches and read envelopes, as the hosts' instances do. */
    readonly batches?: true | undefined;
    readonly backgroundRuns?: IBackgroundRuns | undefined;
    readonly providers?: readonly ResourceProvider[] | undefined;
    readonly connection?: IAbapConnection | undefined;
    /** The script-run tools the host adds beside a registry carrying none. */
    readonly scriptRunTools?:
      | { readonly tools: 'full' | 'compact'; readonly scope: 'all' | 'reads' }
      | undefined;
    /** The family the instructions name. */
    readonly toolSetKind?: 'core' | 'compact' | undefined;
    /** How native resources are served; absent, the providers alone. */
    readonly nativeResources?: 'stdio' | 'http' | undefined;
    /** The system type the instance states; absent, `onprem`; `none`, none. */
    readonly systemType?: 'onprem' | 'cloud' | 'legacy' | 'none' | undefined;
    /** Whether the operation prompts are listed (`--tool-prompts`); absent, not, as launched. */
    readonly toolPrompts?: boolean | undefined;
    /** The tool profile the host states it serves, without a switch. */
    readonly profile?: InstructionProfile | undefined;
    /** The start's selections a host shares among its instances; absent, the instance's own. */
    readonly startSelections?: StartSelections | undefined;
    /** `--allow-temporary-objects`; absent, off. */
    readonly allowTemporaryObjects?: boolean | undefined;
  }) {
    const systemType = options.systemType ?? 'onprem';
    super({
      name: 'resource-providers',
      logger: noopLogger,
      ...(systemType === 'none'
        ? { systemTypeFromEnvironment: false }
        : { systemType }),
      ...(options.owner !== undefined ? { scriptRunOwner: options.owner } : {}),
      ...(options.batches === true
        ? {
            batch: new InstanceBatch({ keepRawParts: false }),
            envelopes: new InstanceEnvelopes({ keepRawParts: false }),
          }
        : {}),
      ...(options.backgroundRuns !== undefined
        ? { backgroundRuns: options.backgroundRuns }
        : {}),
      ...(options.providers !== undefined
        ? { resourceProviders: options.providers }
        : {}),
      ...(options.scriptRunTools !== undefined
        ? { scriptRunTools: options.scriptRunTools }
        : {}),
      // The registry's family unless the case states one, as the hosts pass it.
      toolSetKind: options.toolSetKind ?? toolSetKindOf(options.registry),
      ...(options.nativeResources !== undefined
        ? { nativeResources: options.nativeResources }
        : {}),
      toolPrompts: options.toolPrompts === true,
      ...(options.allowTemporaryObjects === true
        ? { allowTemporaryObjects: true }
        : {}),
      ...(options.startSelections !== undefined
        ? { startSelections: options.startSelections }
        : {}),
      // A run named only where the model is served one, as the hosts pass it.
      instructionScope: {
        scriptRuns:
          options.owner !== undefined && modelRunServed(options.registry),
        ...(options.profile === undefined ? {} : { profile: options.profile }),
      },
    });
    const connection =
      options.connection ?? sapConnection('starting', 'EMBEDDED_SAP');
    registerFreshConnectionFactory(connection, async () =>
      sapConnection('run', 'EMBEDDED_SAP'),
    );
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(options.registry);
  }
}
