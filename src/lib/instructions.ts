/**
 * The server's `instructions` (spec §5): the text an MCP server sends at
 * initialize, fixed when the server is constructed. It is built from what
 * a constructor knows — the tool set's family and the resource providers
 * registered —, never from the access view, which exists only once the
 * tools are registered: what a server actually offers, the model reads in
 * the guides. No tool list.
 */
import type { ResourceProvider } from './resources/providers.js';
import { type ProviderSetKind, runToolOf } from './resources/providerView.js';

/**
 * The fixed opening line on `setKind`: where resources are found and read,
 * that a script runs by its URI, and that a run's answer names the SAP
 * system (its id, `system`).
 */
function openingLine(setKind: ProviderSetKind): string {
  return `Resources: ListResources lists them (its query keeps those whose URI or description holds every word), ReadResource reads one; ${runToolOf(setKind)} runs a script by its URI (script_uri) without its code being read, and its answer names the SAP system the run reached (system: its id).`;
}

/**
 * The server's description (`serverInfo.description`, sent at initialize):
 * what it is and where its guidance starts — the first provider's
 * `entryUri`, else the instructions.
 */
export function serverDescriptionFor(
  providers: readonly ResourceProvider[],
): string {
  const entry = providers.find(
    (provider) => provider.entryUri !== undefined,
  )?.entryUri;
  return `MCP server for SAP ABAP systems through ADT: it reads, searches and analyses ABAP objects and, where served, changes, tests and debugs them. ${
    entry === undefined
      ? 'Its instructions say how to work here.'
      : `Its guidance starts at ${entry}; its instructions say how to find what you need.`
  }`;
}

/**
 * The instructions of a server whose tools are of `setKind` and that
 * serves `providers`: the fixed opening line, then each provider's
 * `instructionLines(setKind)` in the providers' order, one per line. A
 * `BaseMcpServer` sends it itself; an embedder with its own `McpServer`
 * passes it as `instructions` to that server's constructor.
 */
export function instructionsFor(
  setKind: ProviderSetKind,
  providers: readonly ResourceProvider[],
): string {
  return [
    openingLine(setKind),
    ...providers.flatMap(
      (provider) => provider.instructionLines?.(setKind) ?? [],
    ),
  ].join('\n');
}
