/**
 * `@mcp-abap-adt/http/launcher` takes a family's two sets and no
 * `packageName`, checked by the compiler: `npm --prefix http run test:check` compiles this file, and it
 * stops compiling the moment `packageName` is required on this path again.
 * The runtime's own path keeps `packageName` required: the
 * `@ts-expect-error` below fails the check the moment it is not.
 *
 * Nothing runs here: it is not a test file, and the runner never loads it.
 */
import type { LauncherEdges } from '@mcp-abap-adt/lib/config';
import type { ToolSets } from '@mcp-abap-adt/lib/tool-set';
import { main as runtimeMain } from '@mcp-abap-adt/server-runtime/http';
import { type HttpLauncherOptions, launch, main } from '../launcher';

declare const toolSet: ToolSets;
declare const edges: LauncherEdges;
declare const config: Parameters<typeof launch>[0];
declare const deps: Parameters<typeof launch>[2];

/** An importer's call: no `packageName`. */
export const unnamed = (): Promise<unknown> =>
  main({ toolSet, program: 'mcp-abap-adt-x', version: '1.0.0' }, edges);

/** The options type: its three members fill it. */
export const options: HttpLauncherOptions = {
  toolSet,
  program: 'mcp-abap-adt-x',
  version: '1.0.0',
};

/** `launch`, the same options. */
export const launched = (): Promise<unknown> => launch(config, options, deps);

/** A `packageName` given still passes. */
export const named = (): Promise<unknown> =>
  main({ ...options, packageName: '@scope/own' }, edges);

/** The runtime's own path: `packageName` required. */
export const runtimeRequires = (): Promise<unknown> =>
  // @ts-expect-error packageName is required on @mcp-abap-adt/server-runtime/http
  runtimeMain({ toolSet, program: 'mcp-abap-adt-x', version: '1.0.0' }, edges);
