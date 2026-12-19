import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { whereUsedListReading } from '../../lib/strategies/whereUsedList';

/** A success carrying whatever a result strategy would have produced. */
export function okResponse<T>(value: T): IAdtResponse<T, IAdtError> {
  return {
    ok: true,
    getResult: () => ({ value }),
    getError: () => {
      throw new Error('asked for the error of a success');
    },
  } as unknown as IAdtResponse<T, IAdtError>;
}

/** A refusal shaped the way a strategy from the package builds one. */
export function refusedResponse(
  message: string,
  extra: Partial<IAdtError> = {},
): IAdtResponse<never, IAdtError> {
  return {
    ok: false,
    getResult: () => {
      throw new Error('asked for the result of a failure');
    },
    getError: () => ({ message, origin: 'refusal', ...extra }),
  } as unknown as IAdtResponse<never, IAdtError>;
}

/**
 * Default successful responses. An enhancement elements read gets an empty ADT document.
 * Other reads get an empty reading —
 * except `discovery`, whose default is the set `utilDiscoveryCollections`
 * reads from a system that offers background activation runs (S/4HANA 2025,
 * ABAP cloud), so a group activation takes the run sequence it took before
 * the discovery was read (fr0ster/mcp-abap-adt#351). A test about the
 * discovery itself answers it.
 */
function defaultAnswer(member: string): IAdtResponse<unknown, IAdtError> {
  if (member === 'discovery') return okResponse(RUNS_OFFERED);
  if (member === 'readEnhancementElements') {
    return okResponse('<enh:enhancements/>');
  }
  return okResponse(reading(undefined, '', 200));
}

/** The activation collections of a system that offers runs. */
export const RUNS_OFFERED: ReadonlySet<string> = new Set([
  '/sap/bc/adt/activation',
  '/sap/bc/adt/activation/inactiveobjects',
  '/sap/bc/adt/activation/runs',
  '/sap/bc/adt/activation/results',
]);

/** A reading, mirroring what invoking one of the result strategies produces. */
export const reading = <T>(
  value: T,
  raw = String(value ?? ''),
  status = 200,
) => ({ value, raw, status });

/**
 * The members a fake answers, each typed as the test types it — by the
 * contract it stands in for, where it reads its arguments (`never[]` takes
 * any parameter list).
 */
type Members = Record<string, (...args: never[]) => unknown>;

/**
 * A client whose every factory answers the same member table.
 *
 * Handlers reach members through `client.getX(results)`, and a test does not
 * care which X. Anything not named answers a success with an empty reading
 * (no value, no body, `200`), as `recordAnalyse` does, so a test says only
 * what it is about.
 *
 * **Known limitation:** The outer proxy ignores the factory name (getX), so every
 * factory accessor returns the same member table. A test can therefore exercise
 * a handler that calls the wrong factory, or calls a member never named, without
 * the test failing — only an explicit assertion on the call will catch it.
 */
export function fakeClientOf(members: Members) {
  const object = new Proxy(members, {
    get: (target, name: string) =>
      target[name] ?? (async () => defaultAnswer(name)),
  });
  return new Proxy({} as Record<string, unknown>, {
    get: () => () => object,
  });
}

/**
 * `fakeClientOf`, with the one thing its own doc comment names as missing:
 * which factory (`getX`) was actually asked for.
 *
 * A read-modify-write handler (`readMetadata` then `updateMetadata`) is
 * exactly the shape `fakeClientOf`'s blindness can hide a real defect
 * behind: two families can carry the identical `{readMetadata,
 * updateMetadata}` member pair, so a handler that called the wrong factory
 * — `getPackage()` where `getDataElement()` belonged — would still read and
 * write through this double without a single assertion noticing, because
 * every factory name resolves to the same table. `factory` is filled in as
 * soon as any accessor is read, the same way `recordAnalyse`'s `calls[].
 * factory` is, but here the caller still controls each member's answer
 * directly instead of taking the recorder's canned one — which is what a
 * document-driven read-modify-write test needs.
 */
export function fakeClientOfWithFactory(members: Members) {
  let factory: string | undefined;
  const object = new Proxy(members, {
    get: (target, name: string) =>
      target[name] ?? (async () => defaultAnswer(name)),
  });
  const client = new Proxy({} as Record<string, unknown>, {
    get: (_target, name: string) => () => {
      factory = name;
      return object;
    },
  });
  return {
    client,
    get factory() {
      return factory;
    },
  };
}

/** A client that refuses whatever it is asked. */
export function refusingClient(
  message: string,
  extra: Partial<IAdtError> = {},
) {
  return new Proxy({} as Record<string, unknown>, {
    get: () => () =>
      new Proxy({} as Members, {
        get: () => async () => refusedResponse(message, extra),
      }),
  });
}

/**
 * A client that throws (not refuses) whatever it is asked.
 *
 * A structured refusal (`refusingClient`) is `IAdtResponse.ok === false` —
 * `answer()` reads its `getError()` straight into the failure payload, and
 * that payload never carries `ctx.tool`. A throw is a different path
 * entirely: `answer()`'s own try/catch names it `client_threw` and builds
 * the payload from the answer's own context, `tool` included. Use this
 * client when the assertion is about that path, not about a refusal's
 * message.
 */
export function throwingClient(message: string) {
  return new Proxy({} as Record<string, unknown>, {
    get: () => () =>
      new Proxy({} as Members, {
        get: () => async () => {
          throw new Error(message);
        },
      }),
  });
}

/**
 * Which `analyse` the handler passed, and how often a member was called.
 *
 * What goes wrong at the scale of a hundred handlers is a handler taking the
 * wrong strategy, and that is visible from the call rather than from the answer.
 *
 * **`factory` is captured too, unlike `fakeClientOf`'s outer proxy.** Two
 * families can share an identical result-set shape — same slot names, so
 * `resultsFor` hands both the same reading functions — while addressing the
 * object with the same config key (`name`). Swapping which family's factory
 * gets called is then invisible to every reading and every projection; only
 * the factory name itself proves which one ran. `getX` is captured as asked
 * for, not resolved against the client's real method names, so a call
 * through a factory this double was never told about still shows up as
 * whatever string the handler used.
 */
/**
 * `answers` supplies what a named member resolves to — keyed by the member,
 * or by `factory.member` for one factory's member alone — for the handlers that
 * read one call's value to make the next. Everything else keeps the default
 * empty reading: a recorder exists to record, and a member whose value nobody
 * reads should not need one stated.
 */
/**
 * The call's own arguments, without the strategy.
 *
 * Since interfaces-adt 10/11 every member takes `options.analyse`, and where a
 * member had no options it is a new last parameter. The strategy is recorded
 * apart (`analyse`, `carriedAnalyse`), so `args` stays what the caller asked
 * for: `analyse` is taken out of the last argument, and a last argument that
 * held nothing else is dropped.
 */
function ownArguments(args: unknown[], carriedAnalyse: boolean): unknown[] {
  if (!carriedAnalyse) return args;
  const { analyse: _analyse, ...rest } = args.at(-1) as Record<string, unknown>;
  return Object.keys(rest).length === 0
    ? args.slice(0, -1)
    : [...args.slice(0, -1), rest];
}

export function recordAnalyse(answers: Record<string, () => unknown> = {}) {
  const calls: Array<{
    member: string;
    factory: string;
    analyse: unknown;
    carriedAnalyse: boolean;
    args: unknown[];
  }> = [];
  const client = new Proxy({} as Record<string, unknown>, {
    get: (_target, factory: string) => () =>
      new Proxy({} as Members, {
        get:
          (_t, member: string) =>
          async (...args: unknown[]) => {
            const lastArg = args.at(-1);
            const carried =
              typeof lastArg === 'object' &&
              lastArg !== null &&
              'analyse' in lastArg
                ? { analyse: lastArg.analyse }
                : undefined;
            const carriedAnalyse = carried !== undefined;
            calls.push({
              member,
              factory,
              analyse: carried?.analyse,
              carriedAnalyse,
              args: ownArguments(args, carriedAnalyse),
            });
            const supplied = answers[`${factory}.${member}`] ?? answers[member];
            return supplied ? okResponse(supplied()) : defaultAnswer(member);
          },
      }),
  });
  return {
    client,
    calls,
    get last() {
      const lastCall = calls.at(-1);
      return lastCall
        ? {
            analyse: lastCall.analyse,
            carriedAnalyse: lastCall.carriedAnalyse,
            factory: lastCall.factory,
          }
        : undefined;
    },
    countOf: (member: string) =>
      calls.filter((c) => c.member === member).length,
  };
}

/** A result set as a factory receives it: a reading per slot. */
export type ResultSet = Record<string, (answer: unknown) => unknown>;

/**
 * {@link fakeClientOf}, with the member table built from the result set the
 * handler passed to the factory: a member answers what that set reads out of
 * a wire answer ({@link answerThrough}), so the handler's choice of reading
 * is exercised, not bypassed.
 */
export function fakeClientThroughSet(members: (set: ResultSet) => Members) {
  return new Proxy({} as Record<string, unknown>, {
    get:
      () =>
      (set: ResultSet = {}) => {
        const table = members(set);
        return new Proxy(table, {
          get: (target, name: string) =>
            target[name] ?? (async () => defaultAnswer(name)),
        });
      },
  });
}

/** A success: the wire answer `data` read by the set's reading of `slot`. */
export function answerThrough(set: ResultSet, slot: string, data: string) {
  const read = set[slot];
  if (read === undefined) {
    throw new Error(`the result set has no slot ${slot}`);
  }
  return okResponse(read({ status: 200, statusText: 'OK', headers: {}, data }));
}

/**
 * A where-used answer as the handler's set reads it: `references` read by
 * the shipped slot reading (`ourUtils.whereUsed`) out of a `/usageReferences`
 * document naming each `[name, type]`.
 */
export function whereUsedAnswer(...references: [string, string][]) {
  const objects = references
    .map(
      ([name, type]) =>
        `<usagereferences:referencedObject uri="/sap/bc/adt/x/${name.toLowerCase()}" usageInformation="gradeDirect"><usagereferences:adtObject adtcore:name="${name}" adtcore:type="${type}"/></usagereferences:referencedObject>`,
    )
    .join('');
  return okResponse(
    whereUsedListReading({
      status: 200,
      statusText: 'OK',
      headers: {},
      data: `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences" xmlns:adtcore="http://www.sap.com/adt/core" numberOfResults="${references.length}"><usagereferences:referencedObjects>${objects}</usagereferences:referencedObjects></usagereferences:usageReferenceResult>`,
    }),
  );
}
