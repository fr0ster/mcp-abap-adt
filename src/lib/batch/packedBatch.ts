/**
 * A communication batch packed by the parts per envelope (the owner,
 * 2026-12-29: large envelopes load the system): what its calls record is
 * kept here, by call, until the batch end; then the calls are packed into
 * consecutive envelopes of at most `bound` parts — each call's parts
 * together, in the order recorded, balanced (`packByParts`) — and each
 * envelope is handed to an `AdtBatchConnection` of its own, executed one
 * after another. Within one, adt-clients still sends consecutive requests
 * of one session type together and a call's follow-ups in its next
 * envelope; a follow-up recorded while an envelope executes goes into the
 * batch connection executing it. A call that alone needs more parts than
 * the bound is sent nothing: its parts are answered `oversizedReadWords`,
 * both numbers.
 *
 * This packs; it refuses nothing between calls. adt-clients' own guard on
 * the envelopes of one `execute()` stays as it is.
 */

import { AdtBatchConnection } from '@mcp-abap-adt/adt-clients';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { ServerRefusal } from '../auth/serverRefusal';
import { oversizedReadWords, packByParts } from './phases';

type Session = 'stateful' | 'stateless';

/** One request kept until the batch end, with the session it was recorded under. */
interface Kept {
  readonly request: IAbapRequestOptions;
  readonly session: Session;
  readonly resolve: (response: IAdtWireResponse) => void;
  readonly reject: (error: unknown) => void;
}

/** The requests one call recorded before the batch end, in order. */
interface KeptCall {
  readonly requests: Kept[];
  /** The batch connection its requests went into at the batch end. */
  into?: AdtBatchConnection;
}

/** A connection that never sends: the shape check's, never executed. */
const NEVER_SENT: IAbapConnection = {
  connect: async () => undefined,
  getBaseUrl: async () => undefined,
  getSessionId: () => null,
  setSessionType: () => undefined,
  makeAdtRequest: async () => {
    throw new ServerRefusal('batch_ended');
  },
};

/** The errors of parts that were never sent (a call over the bound). */
const unsentErrors = new WeakSet<object>();

/** Whether `error` is the answer of a part this batch never sent. */
export function isUnsent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && unsentErrors.has(error);
}

/** One call's way into a packed batch: what the recorder records into. */
export interface PackedCall {
  /** Records `request` under the session set: kept until the batch end, or into the envelope executing now. */
  record(request: IAbapRequestOptions): Promise<IAdtWireResponse>;
  setSessionType(type: Session): void;
  getSessionType(): Session;
}

export class PackedBatch {
  /** The batch connections, one per envelope run; the first is the open batch's own. */
  private readonly pieces: AdtBatchConnection[];
  private readonly calls: KeptCall[] = [];
  /** The shape check of a kept request: adt-clients' own, on a batch connection never executed. */
  private readonly validator = new AdtBatchConnection(NEVER_SENT, {
    endpoint: 'communication',
  });
  /** The batch connection executing now; `undefined` before the batch end. */
  private live: AdtBatchConnection | undefined;

  constructor(
    private readonly first: AdtBatchConnection,
    private readonly make: () => AdtBatchConnection,
    /** The most parts one envelope carries. */
    readonly bound: number,
  ) {
    this.pieces = [first];
  }

  /** How many envelope runs the batch end handed to adt-clients. */
  runs(): number {
    return this.pieces.length;
  }

  /** A new call's way in: its requests are kept together. */
  call(): PackedCall {
    const own: KeptCall = { requests: [] };
    let session: Session = 'stateless';
    return {
      setSessionType: (type) => {
        session = type;
      },
      getSessionType: () => session,
      record: (request) => {
        // The switch is scoped to this request, as adt-clients' own is.
        const recordedUnder = session;
        session = 'stateless';
        const into = this.live ?? own.into;
        if (into !== undefined) {
          into.setSessionType(recordedUnder);
          return into.makeAdtRequest(request);
        }
        // The request's shape, checked now as adt-clients checks it: a
        // shape it refuses throws here, and nothing is kept.
        this.validator.makeAdtRequest(request).catch(() => undefined);
        if (own.requests.length === 0) this.calls.push(own);
        return new Promise<IAdtWireResponse>((resolve, reject) => {
          own.requests.push({
            request,
            session: recordedUnder,
            resolve,
            reject,
          });
        });
      },
    };
  }

  /**
   * The batch end: the kept calls packed and recorded into their batch
   * connections, then each executed in turn. A rejection of one `execute()`
   * ends the batch end with it: the later envelopes are not sent.
   */
  async execute(): Promise<void> {
    const sizes = this.calls.map((call) => call.requests.length);
    const indexes = this.calls.map((_, at) => at);
    const packed = packByParts(indexes, sizes, this.bound);
    let taken = false;
    for (const run of packed) {
      const parts = run.reduce((n, at) => n + (sizes[at] ?? 0), 0);
      if (parts > this.bound) {
        // One call over the bound, alone in its run: nothing of it is sent.
        const words = oversizedReadWords(parts, this.bound);
        for (const at of run) {
          for (const kept of this.calls[at]?.requests ?? []) {
            const error = new Error(words);
            unsentErrors.add(error);
            kept.reject(error);
          }
        }
        continue;
      }
      // The first run goes into the open batch's own batch connection.
      const piece = taken ? this.added() : this.first;
      taken = true;
      for (const at of run) {
        const call = this.calls[at];
        if (call === undefined) continue;
        call.into = piece;
        for (const kept of call.requests) {
          piece.setSessionType(kept.session);
          piece.makeAdtRequest(kept.request).then(kept.resolve, kept.reject);
        }
      }
    }
    for (const piece of this.pieces) {
      this.live = piece;
      await piece.execute();
    }
  }

  /** A batch connection for the next run, after the first. */
  private added(): AdtBatchConnection {
    const piece = this.make();
    this.pieces.push(piece);
    return piece;
  }
}

/** A packed batch over `through`, its first batch connection `first`. */
export function packedBatch(
  first: AdtBatchConnection,
  through: IAbapConnection,
  bound: number,
  logger?: ILogger,
): PackedBatch {
  return new PackedBatch(
    first,
    () =>
      new AdtBatchConnection(through, {
        endpoint: 'communication',
        ...(logger !== undefined ? { logger } : {}),
      }),
    bound,
  );
}
