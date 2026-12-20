/**
 * The 2026-07-28 listen stream on Streamable HTTP, and `UseProfile`'s held
 * answer (owner-approved design 2026-12-16, §3–§4).
 *
 * A profile switch is the state of a long session, so its list changes
 * belong to that long session's instance. A client opens a listen by a
 * `subscriptions/listen` POST naming the long session in its
 * `x-mcp-state-handle` header: the answer is an SSE stream — the
 * acknowledgment, then each list change the instance makes that the listen
 * asked for, stamped with the listen's id. It never takes the instance's
 * turn (it stays open while the long session's calls run). A listen that
 * names no open long session — no handle, an unknown one, an ended one,
 * whatever it is — is acknowledged with nothing to deliver and closed, as
 * one asking for nothing is: there is no list change outside a long
 * session. A listen ends when the client closes it, gracefully (its empty
 * result) when its instance leaves the pool, and at the shutdown.
 *
 * Once a tools change went out on a listen of an instance, `UseProfile`'s
 * answer on that instance is held (no timer) until the client re-reads
 * `tools/list` on that long session — released right after that answer —
 * or sends any other request to it, whichever comes first; a client that
 * closes the held POST drops it. Held answers are released when the
 * instance leaves the pool and at the shutdown.
 */
import type {
  ListenFilter,
  ServerDiscovery,
} from '@mcp-abap-adt/lib/embeddable';
import type {
  JSONRPCMessage,
  RequestId,
} from '@modelcontextprotocol/sdk/types.js';
import type { Response } from 'express';
import {
  acknowledgedNotification,
  deliversNothing,
  honoredFilter,
  listenClosedAnswer,
  stampedNotification,
} from '../protocol/listen.js';

/** What a listen reads of the instance it follows. */
export interface ListenSource {
  /** What `server/discover` states of it: the capabilities a filter is honored against. */
  discovery(): ServerDiscovery;
  /** Each list that changed, by a profile switch or an own prompt stored or discarded; answers the unsubscribe. */
  onListChanged(listener: (list: 'tools' | 'prompts') => void): () => void;
}

/** One open listen. */
interface Stream {
  readonly id: RequestId;
  readonly res: Response;
  readonly serverInfo: ServerDiscovery['serverInfo'];
  unsubscribe: () => void;
}

/** One held `UseProfile` answer. */
interface Held {
  readonly res: Response;
  readonly answer: JSONRPCMessage;
}

/** An SSE frame carrying one JSON-RPC message. */
function frameOf(message: JSONRPCMessage): string {
  return `event: message\ndata: ${JSON.stringify(message)}\n\n`;
}

export class ListenStreams<T extends ListenSource> {
  private readonly streams = new Map<T, Set<Stream>>();
  /** Instances a tools change went out to a listen of, not re-listed since. */
  private readonly relistExpected = new Set<T>();
  private readonly held = new Map<T, Held[]>();

  /**
   * Serves the listen `id` asking for `requested` on `res`, following
   * `instance` (the long session its header named; `undefined`: none).
   */
  open(
    res: Response,
    id: RequestId,
    requested: ListenFilter,
    instance: T | undefined,
    discovery: ServerDiscovery,
  ): void {
    const honored =
      instance === undefined
        ? {}
        : honoredFilter(requested, discovery.capabilities);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.flushHeaders();
    res.write(frameOf(acknowledgedNotification(id, honored)));
    if (instance === undefined || deliversNothing(honored)) {
      res.end(frameOf(listenClosedAnswer(id, discovery.serverInfo)));
      return;
    }
    const stream: Stream = {
      id,
      res,
      serverInfo: discovery.serverInfo,
      unsubscribe: () => {},
    };
    stream.unsubscribe = instance.onListChanged((list) => {
      const asked =
        list === 'tools'
          ? honored.toolsListChanged
          : honored.promptsListChanged;
      if (asked !== true || res.destroyed) return;
      if (list === 'tools') this.relistExpected.add(instance);
      res.write(
        frameOf(
          stampedNotification(
            {
              jsonrpc: '2.0',
              method:
                list === 'tools'
                  ? 'notifications/tools/list_changed'
                  : 'notifications/prompts/list_changed',
            },
            id,
          ),
        ),
      );
    });
    let open = this.streams.get(instance);
    if (open === undefined) {
      open = new Set();
      this.streams.set(instance, open);
    }
    open.add(stream);
    const opened = open;
    // The client closed it: nothing more is sent on it.
    res.once('close', () => {
      stream.unsubscribe();
      opened.delete(stream);
      if (opened.size === 0 && this.streams.get(instance) === opened) {
        this.streams.delete(instance);
      }
    });
  }

  /**
   * Whether `UseProfile`'s `answer` on `instance` is held: a tools change
   * went out on one of its listens since its last re-list. Held, it is
   * written on `res` when released.
   */
  holdSwitchAnswer(
    instance: T,
    res: Response,
    answer: JSONRPCMessage,
  ): boolean {
    if (!this.relistExpected.has(instance)) return false;
    let held = this.held.get(instance);
    if (held === undefined) {
      held = [];
      this.held.set(instance, held);
    }
    held.push({ res, answer });
    return true;
  }

  /** The client re-read `tools/list` on `instance`, its answer written: every held answer released. */
  relisted(instance: T): void {
    this.relistExpected.delete(instance);
    this.release(instance);
  }

  /**
   * Another request reached `instance`'s long session — on its arrival, and
   * again when its turn comes, for an answer held while it waited: every
   * held answer released, before it is served.
   */
  otherRequest(instance: T): void {
    if (!this.held.has(instance)) return;
    this.relistExpected.delete(instance);
    this.release(instance);
  }

  /** Every held answer of `instance` written, where its POST is still open. */
  private release(instance: T): void {
    const held = this.held.get(instance);
    if (held === undefined) return;
    this.held.delete(instance);
    for (const { res, answer } of held) {
      if (!res.destroyed && !res.headersSent) res.status(200).json(answer);
    }
  }

  /** `instance` left the pool: its held answers released, its listens closed with their empty result. */
  closeFor(instance: T): void {
    this.release(instance);
    this.relistExpected.delete(instance);
    const open = this.streams.get(instance);
    if (open === undefined) return;
    this.streams.delete(instance);
    for (const stream of open) {
      stream.unsubscribe();
      if (!stream.res.destroyed) {
        stream.res.end(
          frameOf(listenClosedAnswer(stream.id, stream.serverInfo)),
        );
      }
    }
  }

  /** The shutdown: every instance's held answers released and listens closed. */
  closeAll(): void {
    for (const instance of new Set([
      ...this.streams.keys(),
      ...this.held.keys(),
    ])) {
      this.closeFor(instance);
    }
  }
}
