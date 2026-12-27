/**
 * What the suites of the work the analysis scripts run side by side share:
 * the scripts' code, predicates that pick a recorded call by what it reads,
 * a fixture server that answers some calls late, and the check that a run
 * with sixteen keys answers as a run with one key does.
 */
import assert from 'node:assert/strict';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import {
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
} from './fixtures/analysisCorpus';
import { legacyRead } from './fixtures/legacyRead';
import { canonical, canonicalResources, runScript } from './quickjsRun';

export const SETS = ['core', 'compact'] as const;
export type SetName = (typeof SETS)[number];

export const ROOT = { type: 'PROG', name: 'ZROOT' };
export const DEVELOPMENT = { transports: [DEVELOPMENT_TRANSPORT] };

/** The shipped code of `analysis/<set>/<name>.js`. */
export function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `analysis/${set}/${name}.js is shipped`);
  return script.code;
}

export function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    `an object: ${JSON.stringify(value)}`,
  );
  return value;
}

export function listOf(value: JsonValue | undefined): JsonValue[] {
  assert.ok(Array.isArray(value), `a list: ${JSON.stringify(value)}`);
  return value;
}

/** A recorded call, as a predicate sees it. */
export interface Call {
  readonly name: string;
  readonly args: JsonValue;
}

/**
 * A member of a call's args; a member a HandlerRead call does not carry, as
 * the read it replaced names it (`include_name` for its `object_name`).
 */
export const arg = (call: Call, key: string): JsonValue | undefined =>
  objectOf(call.args)[key] ??
  objectOf(legacyRead(call.name, call.args).args)[key];

/** Whether `call` reads the outline of `name`. */
export const outlineOf =
  (name: string) =>
  (call: Call): boolean =>
    (call.name === 'GetObjectOutline' ||
      (call.name === 'HandlerRead' && arg(call, 'part') === 'outline')) &&
    arg(call, 'object_name') === name;

/** Whether `call` reads a package's facts (the package branch of a development). */
export const packageRead = (call: Call): boolean =>
  call.name === 'GetPackage' ||
  (call.name === 'HandlerRead' &&
    arg(call, 'object_type') === 'PACKAGE' &&
    arg(call, 'part') === 'metadata');

/** Whether `call` reads a transport: its objects (the requests' branch), or what it is (a mark's). */
export const transportRead = (call: Call): boolean =>
  call.name === 'ReadTransportObjects' ||
  call.name === 'GetTransport' ||
  (call.name === 'HandlerRead' && arg(call, 'object_type') === 'TRANSPORT');

/** Whether `call` works out a development: its package's search, a package's facts, a request. */
export const developmentRead = (call: Call): boolean =>
  packageRead(call) ||
  transportRead(call) ||
  call.name === 'GetObjectVersions' ||
  (call.name === 'HandlerRead' && arg(call, 'part') === 'versions') ||
  call.name === 'DescribeByList' ||
  call.name === 'SearchObject' ||
  (call.name === 'HandlerSearch' && arg(call, 'action') === 'search_object');

/** Whether `call` is a where-used call for a whole hop. */
export const hopWhereUsed = (call: Call): boolean =>
  (call.name === 'GetWhereUsed' ||
    (call.name === 'HandlerSearch' && arg(call, 'action') === 'where_used')) &&
  arg(call, 'objects') !== undefined;

/** Whether `call` is the hop's where-used for the targets `names`. */
export const whereUsedFor =
  (...names: string[]) =>
  (call: Call): boolean =>
    hopWhereUsed(call) &&
    JSON.stringify(
      listOf(arg(call, 'objects')).map((each) => objectOf(each).object_name),
    ) === JSON.stringify(names);

/** Whether `call` reads a modified standard include's source. */
export const modifiedRead = (call: Call): boolean =>
  call.name === 'GetInclude' ||
  (call.name === 'HandlerRead' && arg(call, 'object_type') === 'INCLUDE');

/** Whether `call` lists the development's packages' contents. */
export const contentsRead = (call: Call): boolean =>
  (call.name === 'GetPackageContents' ||
    (call.name === 'HandlerSearch' &&
      arg(call, 'action') === 'package_tree' &&
      arg(call, 'flat') === true)) &&
  arg(call, 'package_names') !== undefined;

/** A fixture server whose answers to the calls `slow` picks come `turns` turns later. */
export class SlowServer extends FixtureServer {
  constructor(
    private readonly slow: (call: Call) => boolean,
    private readonly turns = 40,
  ) {
    super();
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    if (this.slow({ name, args })) {
      for (let at = 0; at < this.turns; at += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    return super.answer(name, args);
  }
}

/** The script's answer on a fresh server with `bound` keys, with the server. */
export async function ran(
  set: SetName,
  name: string,
  args: JsonObject,
  bound?: number,
  server: FixtureServer = new FixtureServer(),
): Promise<{ answer: JsonValue | undefined; server: FixtureServer }> {
  return {
    answer: await runScript(codeOf(set, name), args, server, bound),
    server,
  };
}

/** The script's answer and resources at 16 keys and at 1 are canonically the same. */
export async function sameAsOneKey(
  set: SetName,
  name: string,
  args: JsonObject,
): Promise<void> {
  const many = new FixtureServer();
  const one = new FixtureServer();
  const wide = await ran(set, name, args, 16, many);
  const narrow = await ran(set, name, args, 1, one);
  assert.ok(narrow.server.calls.every((call) => call.session === 0));
  assert.equal(
    canonical(wide.server.resources, wide.answer),
    canonical(narrow.server.resources, narrow.answer),
  );
  assert.deepEqual(
    canonicalResources(wide.server.resources),
    canonicalResources(narrow.server.resources),
  );
}

/** The resource a script's answer names under `key`, as JSON. */
export function resourceOf(
  server: FixtureServer,
  answer: JsonValue | undefined,
  key: string,
): JsonObject {
  const uri = objectOf(answer)[key];
  const stored = server.resources.get(String(uri));
  assert.ok(stored !== undefined, `${String(uri)} is written`);
  return objectOf(JSON.parse(stored.text));
}
