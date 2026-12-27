/**
 * The server's `instructions` (spec §5): the text an MCP server sends at
 * initialize, fixed when the server is constructed. It is built from what
 * a constructor knows — the tool set's family and the resource providers
 * registered —, never from the access view, which exists only once the
 * tools are registered: what a server actually offers, the model reads in
 * the guides. No tool list.
 */
import { USE_PROFILE } from './config/profiles.js';
import type {
  InstructionScope,
  ResourceProvider,
} from './resources/providers.js';
import { type ProviderSetKind, runWordsOf } from './resources/providerView.js';

/**
 * The fixed opening line on `setKind`: where resources are found and read,
 * that a script runs by its URI, and that a run's answer names the SAP
 * system (its id, `system`).
 */
function openingLine(
  setKind: ProviderSetKind,
  scope: InstructionScope,
): string {
  const resources =
    setKind === 'compact'
      ? 'Resources: HandlerResource list lists them (its query keeps those whose URI or description holds every word), HandlerResource read reads one'
      : 'Resources: ListResources lists them (its query keeps those whose URI or description holds every word), ReadResource reads one';
  // No run tool served: no word of a run (owner, 2026-12-16).
  return scope.scriptRuns
    ? `${resources}; ${runWordsOf(setKind)} runs a script by its URI (script_uri) without its code being read, and its answer names the SAP system the run reached (system: its id).`
    : `${resources}.`;
}

/**
 * The line on running independent calls together (owner, 2026-12-21:
 * everything that can run in parallel runs in parallel), its words in one
 * place: `scripts` where the model is served a script run, with `several`
 * the run tool for several scripts (`RunScripts`, compact
 * `HandlerScript run`); `tools` where it is served none — the same on both
 * families.
 */
export const TOGETHER_LINE = {
  scripts: (several: string) =>
    `Independent calls go together — tool calls in one turn, scripts in one ${several} call where served, reads inside a script with \`Promise.all\` — up to the limits the descriptions state; a call that takes another's data waits for it.`,
  tools:
    "Independent tool calls go together in one turn, up to the limits the descriptions state; a call that takes another's data waits for it.",
} as const;

/** {@link TOGETHER_LINE} on `setKind` under `scope`. */
function togetherLine(
  setKind: ProviderSetKind,
  scope: InstructionScope,
): string {
  return scope.scriptRuns
    ? TOGETHER_LINE.scripts(
        setKind === 'compact' ? 'HandlerScript run' : 'RunScripts',
      )
    : TOGETHER_LINE.tools;
}

/** The line that names the tool profile the server starts with, and what it is for. */
function profileLines(
  setKind: ProviderSetKind,
  { profile, profileSwitch }: InstructionScope,
): string[] {
  if (profile === undefined) return [];
  // Compact's switch is HandlerHelp's use_profile (spec §7).
  const switcher =
    setKind === 'compact' ? 'HandlerHelp use_profile' : USE_PROFILE;
  const { name, purpose } = profile;
  return [
    `The server starts with the tool profile "${name}"${purpose === undefined ? '.' : `. ${purpose}`}${profileSwitch === true ? ` ${switcher} switches the tools to another kind of work, and its answer names the profile that holds from then on.` : ''}`,
  ];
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
 * serves `providers`: the opening line, the line on running independent
 * calls together, the line of the tool profile it starts with, then each
 * provider's
 * `instructionLines(setKind, scope)` in the providers' order, one per
 * line. `scope` says what may be named: no run where the model is served
 * none, and the profile of the start (default: a script run is served). A
 * `BaseMcpServer` sends it itself; an embedder with its own `McpServer`
 * passes it as `instructions` to that server's constructor.
 */
export function instructionsFor(
  setKind: ProviderSetKind,
  providers: readonly ResourceProvider[],
  scope: InstructionScope = { scriptRuns: true },
): string {
  return [
    openingLine(setKind, scope),
    togetherLine(setKind, scope),
    ...profileLines(setKind, scope),
    ...providers.flatMap(
      (provider) => provider.instructionLines?.(setKind, scope) ?? [],
    ),
  ].join('\n');
}
