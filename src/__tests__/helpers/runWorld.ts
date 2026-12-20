/**
 * A script run over a real instance of a shipped set: the run's own context,
 * built from the instance's snapshot as a server builds it, and connections
 * that answer an envelope part by part and any other request by itself, both
 * by `answer`. What a run of a script meets between its call and SAP, with
 * SAP played; nothing leaves the process. A suite that uses it sets
 * `SAP_SYSTEM_TYPE` first.
 */
import assert from 'node:assert/strict';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import { BaseMcpServer } from '../../embeddable/BaseMcpServer';
import type { IAccessChecks } from '../../lib/access/accessChecks';
import { parseDeniedEntry } from '../../lib/access/deniedActions';
import { InstanceBatch } from '../../lib/batch/InstanceBatch';
import { InstanceEnvelopes } from '../../lib/batch/InstanceEnvelopes';
import { noopLogger } from '../../lib/handlerLogger';
import type { JsonObject } from '../../lib/json';
import { registerFreshConnectionFactory } from '../../lib/packageSessions';
import { detachedContext } from '../../lib/scriptRuns/dispatcher';
import type { ToolSet } from '../../lib/toolSet';
import {
  envelopeConnection,
  envelopeResponse,
  type InnerRequest,
  type PartAnswer,
  statusError,
} from './batchEnvelope';
import { registryOf } from './tinySets';

export type Fake = ReturnType<typeof envelopeConnection>;

export interface RunWorldOptions {
  readonly openEnvelopes?: number;
  /** The host gives no owner of envelopes and no batch. */
  readonly noOwners?: boolean;
  readonly denied?: readonly string[];
  /** Whether the tools that read table data are served. */
  readonly dataTools?: boolean;
  readonly accessChecks?: IAccessChecks;
  /** Held until settled: an envelope's answer. */
  readonly gate?: Promise<void>;
  /** How many requests one envelope holds at most (`--batch-parts-per-envelope`). */
  readonly partsPerEnvelope?: number;
  /** SAP's answer to one request, in an envelope or not; absent, the request's own address as a source. */
  readonly answer?: (inner: InnerRequest) => PartAnswer;
}

class RunInstance extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    set: ToolSet,
    options: RunWorldOptions,
    owners: { batch?: InstanceBatch; envelopes?: InstanceEnvelopes },
  ) {
    super({
      name: 'run-batch',
      logger: noopLogger,
      systemType: 'onprem',
      ...(options.partsPerEnvelope !== undefined && {
        partsPerEnvelope: options.partsPerEnvelope,
      }),
      scriptRunPrincipal: 'principal',
      ...(options.accessChecks !== undefined && {
        accessChecks: options.accessChecks,
      }),
      ...owners,
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(
      registryOf(
        set,
        'stdio',
        { dataTools: options.dataTools === true },
        (options.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
      ),
    );
  }
  source() {
    return this.scriptRunSource(new AbortController().signal);
  }
}

const ownAddress = (inner: InnerRequest): PartAnswer => ({
  status: 200,
  headers: { 'content-type': 'text/plain' },
  body: `* ${inner.url.split('?')[0]}`,
});

/** One call of a run: its tool, its arguments, its session key, the signal that stops it. */
export type RunWorldCall = (
  name: string,
  args?: JsonObject,
  key?: number,
  signal?: AbortSignal,
) => Promise<{ isError: boolean; text: string; answer: CallAnswer }>;

/** An instance of `set`, and the connections its runs opened, in order. */
export async function runWorld(set: ToolSet, options: RunWorldOptions = {}) {
  const fresh: Fake[] = [];
  const made = (): IAbapConnection => {
    const answer = options.answer ?? ownAddress;
    const fake = envelopeConnection(
      async (parts) => {
        await options.gate;
        return envelopeResponse(parts.map(answer));
      },
      async (request) => {
        const headers = { 'content-type': 'text/plain' };
        if (request.url.includes('systeminformation')) {
          const data = JSON.stringify({ userName: 'EMB', systemID: 'SID' });
          return { status: 200, statusText: 'OK', headers, data };
        }
        const { status, body = '' } = answer({
          method: request.method,
          url: request.url,
          headers: {},
          body: String(request.data ?? ''),
        });
        if (status >= 400) throw statusError(status, 'refused', body);
        return { status, statusText: 'OK', headers, data: body };
      },
    );
    fresh.push(fake);
    return fake.connection as unknown as IAbapConnection;
  };
  const starting = made();
  fresh.length = 0;
  registerFreshConnectionFactory(starting, async () => made());
  const envelopes = new InstanceEnvelopes({
    keepRawParts: false,
    openEnvelopes: options.openEnvelopes,
  });
  const batch = new InstanceBatch({ keepRawParts: false });
  const instance = new RunInstance(
    starting,
    set,
    options,
    options.noOwners === true ? {} : { batch, envelopes },
  );
  const source = await instance.source();
  assert.ok('snapshot' in source);
  const { snapshot } = source;
  const run = async () => {
    const { context } = detachedContext(snapshot, {}, 16);
    await context.connect();
    const call: RunWorldCall = async (
      name,
      args = {},
      key = 0,
      signal = new AbortController().signal,
    ) => {
      const answer = await context.dispatch(name, args, signal, key);
      const text = answer.content.map((entry) => entry.text).join('');
      return { isError: answer.isError === true, text, answer };
    };
    return { call, dispose: () => context.dispose() };
  };
  return { fresh, envelopes, batch, snapshot, run };
}
