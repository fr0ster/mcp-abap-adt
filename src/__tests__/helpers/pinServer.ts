/**
 * The in-process server a pin of a server-dispatched tool calls (spec §8,
 * "Pinned"): the background dispatch, the batch, the debugger, the long
 * sessions and the leftover sessions are dispatched by the server
 * (`BaseMcpServer`, its background branch included), not by the entry.
 *
 * It serves the full and the compact tool sets — their stdio groups and
 * the groups only Streamable HTTP adds (the long session) — through the
 * server's own dispatch, on an in-memory MCP transport, against the ADT
 * stand-in: a connection built from basic settings pointing at it, the
 * variant declared (`systemType`), a batch owner, a background-run store
 * (`@mcp-abap-adt/background-runs-memory`) and a long session. A setup
 * (`leftover-session`) gives it the runtime files of a leftover session
 * before it starts. `pinServer` also gives it an owner of script runs, as
 * the launchers give theirs — the in-memory store of
 * `@mcp-abap-adt/script-runs` under the lib's `ScriptRunOwner` — whose
 * runner forks nothing: its child (`PinRunnerChild`) speaks the runner's
 * wire, is ready once launched and ends `done` once started, so the
 * script-run tools are listed and a run's requests are the server's alone.
 *
 * Build it after the pin's clock and random fakes are installed:
 * `InstanceState` captures its random source at construction.
 */

import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { compactToolSet } from '../../../compact/src/launcher';
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { readChildMessage } from '../../../script-runs/src/runner/wire';
import { launcherResourceProviders } from '../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { BaseMcpServer } from '../../embeddable/BaseMcpServer';
import type { AbapGitRestrictionSignal } from '../../lib/abapGit/admission';
import type { ApprovedEndpoint } from '../../lib/abapGit/approvedEndpoints';
import type { IAccessChecks } from '../../lib/access/accessChecks';
import type { DeniedActions } from '../../lib/access/deniedActions';
import { withoutDenied } from '../../lib/access/withoutDenied';
import type { McpResult } from '../../lib/answer';
import type {
  BackgroundRunAnswer,
  BackgroundRunStart,
  BackgroundRunStarted,
  IBackgroundRuns,
} from '../../lib/backgroundRuns/contract';
import { InstanceBatch } from '../../lib/batch/InstanceBatch';
import { InstanceEnvelopes } from '../../lib/batch/InstanceEnvelopes';
import { credentialFromDestination } from '../../lib/credentialSources';
import type { ToolArgs } from '../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../lib/handlers/registry/expositionRegistry';
import { LeftoverSessions } from '../../lib/leftoverSessions/LeftoverSessions';
import { defaultSystemContextResolver } from '../../lib/requestSystemResolution';
import type { ResourceProvider } from '../../lib/resources/providers';
import type {
  IScriptRuns,
  ScriptRunAnswer,
} from '../../lib/scriptRuns/contract';
import { ScriptRunOwner } from '../../lib/scriptRuns/owner';
import type {
  RunnerChild,
  RunnerParentMessage,
  ScriptRunner,
} from '../../lib/scriptRuns/run';
import { LongSession } from '../../lib/state/longSession';
import type { SessionKey } from '../../lib/state/sessionKeys';
import { fullToolSet, type ToolSet } from '../../lib/toolSet';
import { McpSession } from '../integration/helpers/testers/hardMode';
import type { AdtStandIn } from './adtStandIn';
import { fakeProbe, killedProcessSession } from './leftoverSession';
import type { SystemKind } from './servedTools';

export type { McpResult };

/** The destination the pin server serves: who calls, for its leftover sessions. */
export const PIN_DESTINATION = 'PIN_DEST';

/**
 * The key an injected connection's system is named by when it answers no
 * URL (RFC), as a host states it (`TestMcpServerOptions.system`).
 */
const PIN_SYSTEM = 'pin-system';

/** The SAP user the pin server logs on as. */
export const PIN_USER = 'PIN_USER';

/** This process, as the pin server's leftover-session probe sees it. */
const PIN_PID = 222;

/**
 * What must exist before the server starts: a leftover session's runtime
 * files, or the resource providers every launcher registers
 * (`launcherResourceProviders`: the guides and the script library), whose
 * guide tools — FindGuide, ReadGuide, FindTool — the server then lists;
 * `compact-launcher-providers`: the same providers on a compact server (the
 * compact set alone, of the compact family), whose guide tool is
 * `HandlerHelp`.
 */
export type PinSetup =
  | 'leftover-session'
  | 'launcher-providers'
  | 'compact-launcher-providers';

/**
 * What an in-process server is started with beyond the base's: the denied
 * actions applied to its groups at registration and the access-check
 * strategy given to the server. Both absent: the server is as before.
 */
export interface ServerRestriction {
  readonly deniedActions?: DeniedActions | undefined;
  readonly accessChecks?: IAccessChecks | undefined;
  /** The approved git endpoints the server attaches credentials for (abapGit). */
  readonly abapGitEndpoints?: readonly ApprovedEndpoint[] | undefined;
  /** The restriction signal the launcher would compute (abapGit's import refusal). */
  readonly abapGitRestrictions?: AbapGitRestrictionSignal | undefined;
  /** The tool sets the server serves; absent: the full and the compact set. */
  readonly toolSets?: readonly ToolSet[] | undefined;
  /** The family the server is of (its instructions, its guide tools); absent: core. */
  readonly toolSetKind?: 'core' | 'compact' | undefined;
  /**
   * The runner of the server's owner of script runs (over a counted
   * in-memory store); absent: the server is given no owner, and lists no
   * script-run tool.
   */
  readonly scriptRunner?: ScriptRunner | undefined;
  /**
   * The resource providers the server is given, as a launcher gives its
   * own (`launcherResourceProviders`); absent: none, and no guide tool is
   * listed.
   */
  readonly resourceProviders?: readonly ResourceProvider[] | undefined;
  /**
   * `instance`: the server is its own long session, as a stdio binary's
   * process is — no `LongSession` given, so its session key is minted at its
   * start and a call that creates state (`background: true`, a script run)
   * runs without a `SessionOpen`. Absent: a Streamable HTTP instance, whose
   * state lives only inside a long session opened with `SessionOpen`.
   */
  readonly longSession?: 'instance' | undefined;
}

export interface PinServer {
  call(tool: string, args: ToolArgs): Promise<McpResult>;
  /** The instance's state handle: drawn from the random source when the server was built. */
  stateHandle(): string;
  /** The tool names the server lists (`tools/list`), in its order. */
  listed(): Promise<string[]>;
  /**
   * Settles once every background run the server started has ended: its
   * answer handed to the store (`finish`). A run's end is waited for on
   * the store, never polled.
   */
  runsEnded(): Promise<void>;
  /**
   * Settles once every script run the server started has its terminal
   * record asked of the store (`finish`) — after its cleanup logged its
   * connections off. Waited for on the store, never polled.
   */
  scriptRunsEnded(): Promise<void>;
  close(): Promise<void>;
}

const silent = { info() {}, debug() {}, warn() {}, error() {} };

/**
 * The launchers' store (`InMemoryBackgroundRuns`), its runs counted: how
 * many it took and has not been handed the answer of, and who waits for
 * none to be left.
 */
class PinBackgroundRuns implements IBackgroundRuns {
  private readonly kept = new InMemoryBackgroundRuns();
  private running = 0;
  private waiting: Array<() => void> = [];

  /** Settles once no run the store took is without its answer. */
  ended(): Promise<void> {
    if (this.running === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.waiting.push(resolve);
    });
  }

  async start(
    key: SessionKey,
    run: BackgroundRunStart,
  ): Promise<BackgroundRunStarted> {
    const started = await this.kept.start(key, run);
    if ('handle' in started) this.running += 1;
    return started;
  }

  async finish(
    key: SessionKey,
    handle: string,
    answer: BackgroundRunAnswer,
    finishedAt: string,
  ): Promise<void> {
    await this.kept.finish(key, handle, answer, finishedAt);
    this.running -= 1;
    if (this.running > 0) return;
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve();
  }

  get(key: SessionKey, handle: string) {
    return this.kept.get(key, handle);
  }

  list(key: SessionKey) {
    return this.kept.list(key);
  }

  discard(key: SessionKey, handle: string) {
    return this.kept.discard(key, handle);
  }

  endSession(key: SessionKey) {
    return this.kept.endSession(key);
  }
}

/**
 * The launchers' store of script runs (`InMemoryScriptRuns`), its runs
 * counted: how many it reserved and was not yet asked the terminal record
 * of, and who waits for none to be left.
 */
class PinScriptRuns implements IScriptRuns {
  private readonly kept = new InMemoryScriptRuns();
  private running = 0;
  private waiting: Array<() => void> = [];

  /** Settles once no run the store reserved is without its terminal record. */
  ended(): Promise<void> {
    if (this.running === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.waiting.push(resolve);
    });
  }

  reserve(key: SessionKey, startedAt: string) {
    const reserved = this.kept.reserve(key, startedAt);
    if ('handle' in reserved) this.running += 1;
    return reserved;
  }

  begin(key: SessionKey, handle: string) {
    return this.kept.begin(key, handle);
  }

  finish(key: SessionKey, handle: string, answer: ScriptRunAnswer) {
    const kept = this.kept.finish(key, handle, answer);
    this.running -= 1;
    if (this.running === 0) {
      const waiting = this.waiting;
      this.waiting = [];
      for (const resolve of waiting) resolve();
    }
    return kept;
  }

  get(key: SessionKey, handle: string) {
    return this.kept.get(key, handle);
  }

  list(key: SessionKey) {
    return this.kept.list(key);
  }

  discard(key: SessionKey, handle: string) {
    return this.kept.discard(key, handle);
  }

  endSession(key: SessionKey) {
    return this.kept.endSession(key);
  }
}

/**
 * A runner child that forks nothing and speaks the runner's wire: `ready`
 * once launched; once started, `done` with the length of the script it was
 * handed (`{ script_length }`), then it exits `0`. A kill ends it.
 */
class PinRunnerChild extends EventEmitter implements RunnerChild {
  readonly pid = 4242;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;

  constructor() {
    super();
    // The run listens once `launch` returned.
    setImmediate(() => this.emit('message', { type: 'ready' }));
  }

  send(
    message: RunnerParentMessage,
    callback: (error: Error | null) => void,
  ): boolean {
    queueMicrotask(() => callback(null));
    if (message.type === 'start') {
      const result = { script_length: message.script.length };
      setImmediate(() => {
        this.emit('message', { type: 'done', result, log: [] });
        this.end(0, null);
      });
    }
    return true;
  }

  kill(signal: NodeJS.Signals): boolean {
    setImmediate(() => this.end(null, signal));
    return true;
  }

  private end(code: number | null, signal: NodeJS.Signals | null): void {
    if (this.exitCode !== null || this.signalCode !== null) return;
    this.exitCode = code;
    this.signalCode = signal;
    this.emit('exit', code, signal);
  }
}

/** The pin server's runner: each launch a `PinRunnerChild`, read by the runner's own reader. */
export const pinScriptRunner: ScriptRunner = {
  launch: () => new PinRunnerChild(),
  readMessage: (raw) => readChildMessage(raw),
};

class PinMcpServer extends BaseMcpServer {
  use(source: ServerSource): void {
    this.setConnectionContext(
      'injected' in source
        ? {
            kind: 'injected',
            connection: source.injected,
            // An injected RFC connection answers no URL: its background runs
            // are kept under this key (one system per run).
            system: PIN_SYSTEM,
            destination: PIN_DESTINATION,
          }
        : {
            kind: 'built',
            source: {
              resolve: async () => ({
                ...source,
                credential: credentialFromDestination(source.credential),
              }),
            },
            destination: PIN_DESTINATION,
          },
    );
  }
  register(registry: CompositeHandlersRegistry): void {
    this.registerHandlers(registry);
  }
}

/** A set's stdio groups, and the groups only its Streamable HTTP binary adds. */
function groupsOf(toolSet: ToolSet) {
  const context = noConnectionContext();
  const stdio = toolSet.groups(context, 'stdio', { dataTools: true });
  const names = new Set(
    stdio.flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
  );
  const httpOnly = toolSet
    .groups(context, 'http', { dataTools: true })
    .filter((group) =>
      group
        .getHandlers()
        .every((entry) => !names.has(entry.toolDefinition.name)),
    );
  return [...stdio, ...httpOnly];
}

/**
 * Where an in-process server's connection comes from: built from settings
 * and a credential, or a connection handed in and used as given (a live
 * run's guarded connection, whose fresh connections its own registered
 * factory builds).
 */
export type ServerSource =
  | { settings: SapConfig; credential: IAuthProvider }
  | { injected: IAbapConnection };

/**
 * The full and compact sets in one server of `variant` against `stand`,
 * with what `setup` makes before it starts.
 */
export function pinServer(
  variant: SystemKind,
  stand: AdtStandIn,
  setup?: PinSetup,
): Promise<PinServer> {
  return inProcessServer(
    variant,
    {
      settings: {
        url: stand.url,
        client: '100',
        authType: 'basic',
        username: PIN_USER,
      },
      credential: new BasicAuthProvider(PIN_USER, 'pin-password'),
    },
    setup,
    {
      scriptRunner: pinScriptRunner,
      ...(setup === 'launcher-providers' ||
      setup === 'compact-launcher-providers'
        ? { resourceProviders: launcherResourceProviders({}) }
        : {}),
      // The compact stdio binary: its instance is its own long session, so
      // a resource write needs no open (HandlerSession opens on Streamable
      // HTTP alone).
      ...(setup === 'compact-launcher-providers'
        ? {
            toolSets: [compactToolSet],
            toolSetKind: 'compact' as const,
            longSession: 'instance' as const,
          }
        : {}),
    },
  );
}

/**
 * The full and compact sets in one server of `variant`, its connection
 * built from `source` (the stand-in, or a live destination), with what
 * `setup` makes before it starts.
 */
export async function inProcessServer(
  variant: SystemKind,
  source: ServerSource,
  setup?: PinSetup,
  restriction: ServerRestriction = {},
): Promise<PinServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-server-'));
  const runtime = path.join(dir, 'runtime');
  const leftoverSessions = new LeftoverSessions({
    directory: runtime,
    probe: fakeProbe(PIN_PID),
    report: () => {},
  });
  if (setup === 'leftover-session') {
    if ('injected' in source) {
      throw new Error(
        'a leftover session needs a server that builds its connection',
      );
    }
    await killedProcessSession(source.settings.url ?? '', runtime, {
      user: PIN_USER,
      destination: PIN_DESTINATION,
    });
  }
  const runs = new PinBackgroundRuns();
  const scriptRuns = new PinScriptRuns();
  const scriptRunOwner =
    restriction.scriptRunner === undefined
      ? undefined
      : new ScriptRunOwner({
          store: scriptRuns,
          resources: new MemoryResourceStore(),
          runner: restriction.scriptRunner,
        });
  const server = new PinMcpServer({
    name: 'pin-server',
    logger: silent,
    systemType: variant,
    systemContextResolver: defaultSystemContextResolver,
    batch: new InstanceBatch({ keepRawParts: false }),
    envelopes: new InstanceEnvelopes({ keepRawParts: false }),
    backgroundRuns: runs,
    leftoverSessions,
    ...(restriction.longSession === 'instance'
      ? {}
      : { longSession: new LongSession() }),
    ...(restriction.toolSetKind !== undefined
      ? { toolSetKind: restriction.toolSetKind }
      : {}),
    ...(scriptRunOwner !== undefined ? { scriptRunOwner } : {}),
    ...(restriction.accessChecks !== undefined
      ? { accessChecks: restriction.accessChecks }
      : {}),
    ...(restriction.abapGitEndpoints !== undefined
      ? { abapGitEndpoints: restriction.abapGitEndpoints }
      : {}),
    ...(restriction.abapGitRestrictions !== undefined
      ? { abapGitRestrictions: restriction.abapGitRestrictions }
      : {}),
    ...(restriction.resourceProviders !== undefined
      ? { resourceProviders: restriction.resourceProviders }
      : {}),
  });
  server.use(source);
  server.register(
    new CompositeHandlersRegistry(
      withoutDenied(
        (restriction.toolSets ?? [fullToolSet, compactToolSet]).flatMap(
          groupsOf,
        ),
        restriction.deniedActions ?? [],
      ),
    ),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  // No SDK Client: it arms a request timer on every call, and a live step
  // waits on SAP for as long as SAP takes (biome.json's noRestrictedImports).
  const client = new McpSession(clientSide);
  await server.connect(serverSide);
  await client.initialize();
  return {
    call: (tool, args) => client.callTool(tool, args),
    stateHandle: () => server.state.handle,
    listed: async () => (await client.listTools()).map((tool) => tool.name),
    runsEnded: () => runs.ended(),
    scriptRunsEnded: () => scriptRuns.ended(),
    close: async () => {
      await client.close();
      await server.terminalClose();
      // The host's shutdown: no run's child outlives the server.
      scriptRunOwner?.killAll();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
