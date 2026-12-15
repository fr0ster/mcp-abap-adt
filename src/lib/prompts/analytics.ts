/**
 * The analytics prompts: one per analytics script of the library, each
 * asking the model to run the script by its URI with the arguments the
 * user gave, launched as the user's MCP client runs a long call (`client`),
 * then to read what the run stored and say why it takes each step.
 *
 * A prompt's arguments are its script's `@input` members — name, required
 * flag and description as the header writes them (the test reads each
 * header and compares) — and `client`. The script library is a provider of
 * this package, not a dependency, so the members are held here.
 *
 * Each prompt is listed where its run tool is — `RunScript` on core,
 * `HandlerScriptRun` on compact; a server that does not list it (the tool
 * denied, or not served) lists none of them — and its script is served by
 * the server's library (`PromptSource.servedScripts`). `client` comes
 * first, so a client that passes arguments by position reaches it, then
 * the script's required members, then its optional ones.
 */
import * as z from 'zod';
import { type JsonObject, type JsonValue, jsonOf } from '../json.js';
import { closedRequiredArgument } from './completion.js';
import { jsonLiteral } from './instruction.js';
import { offers, userValue } from './objectPrompts.js';
import { promptRefusal, requiredWords } from './refusals.js';
import { lowercaseKeyed, matchServed, requiredArgument } from './served.js';
import { listedProperty, toolStep } from './source.js';
import type {
  AbapPrompt,
  AnalyticsPromptName,
  AnalyticsScript,
  ListedPromptTool,
  PromptArgumentsSchema,
  PromptInstruction,
  PromptSource,
} from './types.js';

/** The MCP clients a prompt names a launch for, and `other` for any else. */
export const ANALYTICS_CLIENTS = [
  'claude',
  'codex',
  'antigravity',
  'other',
] as const;

/** One of {@link ANALYTICS_CLIENTS}. */
export type AnalyticsClient = (typeof ANALYTICS_CLIENTS)[number];

const CLIENT_WORDS =
  'The MCP client that runs the prompt, which decides how the long run is launched';

/**
 * How the run is launched, one paragraph per client: the only paragraph in
 * which a prompt's texts for two clients differ.
 */
export const LAUNCH_PARAGRAPHS: { readonly [C in AnalyticsClient]: string } = {
  claude:
    'Launch: make the call of step 1 once, with wait absent. Where Claude Code asks for background tasks, the call comes back as an MCP task, and the client follows the task until the run ends: do not call the tool again and do not poll the run; end your turn, and when the task completes, read what the run stored as below and report.',
  codex:
    "Launch: hand the call of step 1 to a subagent and go on; the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — stored_in with the index URI, resources with each URI and its one-line description, and next — so whoever needs them knows them. Codex needs subagents enabled (`[agents] enabled = true` in config.toml) and this server's `tool_timeout_sec` above the run's time: a call cut by the limit stops its run.",
  antigravity:
    "Launch: hand the call of step 1 to a subagent (`invoke_subagent`); the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — stored_in with the index URI, resources with each URI and its one-line description, and next — so whoever needs them knows them. Antigravity needs this server's `timeoutSeconds` in mcp_config.json above the run's time: a call cut by the limit stops its run.",
  other:
    "Launch: make the call of step 1 once; it waits until the run ends and answers with the result. Your client's per-tool time limit bounds that wait, and a call cut by it stops its run: where the work may take longer than the limit, split it into smaller runs that each fit, one call per run.",
};

/**
 * What every text asks after the run, of whoever needs the stored
 * resources (the main agent, or a subagent the reading was handed to):
 * the stored resources read from the run's index.
 */
export const READ_PARAGRAPH =
  "Read: whoever needs what the run stored reads it instead of reading the code again. The run's answer — stored_in, resources and next — names the resources it wrote; list them with ListResources and read each one needed with ReadResource, the index or overview first, then the resources it points to.";

/**
 * Where the subagent of codex and antigravity calls from, so the run and
 * the resources it stores are in the main agent's session: on stdio the
 * same server connection; where the transport has long sessions (every
 * listed tool declares `state_handle`), that long session's handle.
 */
export const SUBAGENT_SESSION = {
  connection:
    'The subagent calls through this same server connection, so the run and the resources it stores are in your session.',
  longSession:
    "Hand the subagent this long session's state_handle and have it send it on the call (the state_handle argument, or the x-mcp-state-handle header), so the run and the resources it stores live in your long session.",
} as const;

/** The launch paragraph of `client`, and for a subagent where it calls from: the one paragraph a prompt's four texts differ in. */
export function launchParagraph(
  client: AnalyticsClient,
  stateHandle: boolean,
): string {
  const launch = LAUNCH_PARAGRAPHS[client];
  if (client !== 'codex' && client !== 'antigravity') return launch;
  return `${launch} ${stateHandle ? SUBAGENT_SESSION.longSession : SUBAGENT_SESSION.connection}`;
}

/** What every text asks of each step: its reason, said before it is taken. */
export const EXPLAIN_PARAGRAPH =
  'Before each step — each call, each resource read — say why you take it; then answer from what was read, naming where each statement comes from.';

/** Which route to take first, where a prompt offers both. */
export const ROUTES_HEADLINE =
  "Two routes: read in parts with this server's tools for a bounded question (one object, a few units); run the analytics script when the work spans many objects.";

/** One member of a script's `@input`, as the prompt takes it. */
interface ScriptArgument {
  readonly name: string;
  /** Written as JSON (any type but a string); a string is taken as given. */
  readonly json: boolean;
  readonly required: boolean;
  readonly description: string;
}

/** One analytics script: its name, its `@description`, its `@input` members in order. */
interface AnalyticsUseCase {
  readonly script: AnalyticsScript;
  readonly description: string;
  readonly arguments: readonly ScriptArgument[];
}

/** The analytics scripts, in the order their prompts are listed; core and compact take the same `@input`. */
export const ANALYTICS_USE_CASES: readonly AnalyticsUseCase[] = [
  {
    script: 'corpus',
    description:
      'Reads ABAP code unit by unit — from a root object, a package, a transport, a list of objects or a development; stores it in session resources and returns the URIs of the index, its overview and the dynamic-call candidates.',
    arguments: [
      {
        name: 'package',
        json: false,
        required: false,
        description:
          'With package: the package whose objects are read (the mode: give package, objects, transport, root or development).',
      },
      {
        name: 'objects',
        json: true,
        required: false,
        description:
          'With objects: the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F).',
      },
      {
        name: 'transport',
        json: false,
        required: false,
        description:
          'With transport: a transport request (or task): its objects are the corpus — one development. An entry for a part of a class reads the class; one for a function module, its function group.',
      },
      {
        name: 'root',
        json: true,
        required: false,
        description:
          "With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.",
      },
      {
        name: 'development',
        json: false,
        required: false,
        description:
          "With development: the URI of a development (development.js's development_uri, or a corpus index with one). Alone: its objects are the corpus, with its modifications and enhancements. With root: the development the walk stays in — or a scope (packages, transports, namespace) in its place. An object is inside when its package is in the hierarchy, or when it is in one of the requests and in the namespace.",
      },
      {
        name: 'packages',
        json: true,
        required: false,
        description:
          "With root and a scope: the development's packages, each with its subpackages (default the root's main package; none for a standard root).",
      },
      {
        name: 'transports',
        json: true,
        required: false,
        description:
          "With root and a scope: the development's transport requests (default those in the root's version history, where the set reads one).",
      },
      {
        name: 'namespace',
        json: false,
        required: false,
        description:
          "With root and a scope: the development's namespace (default the root's: /NS/, Z or Y; none for standard).",
      },
      {
        name: 'depth',
        json: true,
        required: false,
        description:
          'With root: at most this many hops of references (0 reads the root alone); absent, the walk goes on inside the development until it finds no new object (for a standard root: the root, its logical database and what the root calls, and what the logical database calls as outlines).',
      },
      {
        name: 'subpackages',
        json: true,
        required: false,
        description:
          "With package: read its subpackages' objects too (default false).",
      },
      {
        name: 'name',
        json: false,
        required: false,
        description:
          "The corpus's name, which starts the description of its index, candidates and graphs (default DEVC <package>, or the first object).",
      },
    ],
  },
  {
    script: 'impact',
    description:
      'Reverse dependency graph of a corpus or targets: what uses them, with call sites; stores it in a session resource, returns its URI.',
    arguments: [
      {
        name: 'index',
        json: false,
        required: false,
        description:
          "With index: the URI of a corpus index (index_uri): the classes, interfaces, programs and function groups' function modules of its development are the targets (a standard object it read only to explain them — called, or an outline one step outside — is not). Give this or targets.",
      },
      {
        name: 'targets',
        json: true,
        required: false,
        description:
          'With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search).',
      },
      {
        name: 'development',
        json: false,
        required: false,
        description:
          "The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its call site, and its own users are not searched.",
      },
      {
        name: 'packages',
        json: true,
        required: false,
        description:
          "With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target).",
      },
      {
        name: 'transports',
        json: true,
        required: false,
        description:
          "With a scope: the development's transport requests (default those in the first target's version history, where the set reads one).",
      },
      {
        name: 'namespace',
        json: false,
        required: false,
        description:
          "With a scope: the development's namespace (default the first target's).",
      },
      {
        name: 'depth',
        json: true,
        required: false,
        description:
          'At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).',
      },
    ],
  },
  {
    script: 'development',
    description:
      'Computes a development (packages, namespace, transports, members) from a root or packages; stores it in a session resource, returns its URI.',
    arguments: [
      {
        name: 'root',
        json: true,
        required: false,
        description:
          'With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages.',
      },
      {
        name: 'packages',
        json: true,
        required: false,
        description:
          "With packages (or beside root): the development's packages, each with its subpackages (default the root's main package; none for a standard root: SAP's packages are no development).",
      },
      {
        name: 'transports',
        json: true,
        required: false,
        description:
          "The development's transport requests (default those in the root's version history, where the set reads one).",
      },
      {
        name: 'namespace',
        json: false,
        required: false,
        description:
          "The development's namespace (default the root's: /NS/, Z or Y; none for standard).",
      },
      {
        name: 'name',
        json: false,
        required: false,
        description:
          "The development's name, which starts its resource's description (default the root, else the first package).",
      },
    ],
  },
  {
    script: 'call-graph',
    description:
      'Builds the call graph of a corpus: which unit calls which; stores it in session resources and returns the URIs of the graph and its overview, with counts.',
    arguments: [
      {
        name: 'index',
        json: false,
        required: true,
        description:
          'The URI of the corpus index the corpus script answered (index_uri).',
      },
      {
        name: 'development',
        json: false,
        required: false,
        description:
          "The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.",
      },
    ],
  },
  {
    script: 'dependency-graph',
    description:
      'Builds the dependency graph of a corpus: which object uses which; stores it in a session resource and returns its URI, with counts.',
    arguments: [
      {
        name: 'index',
        json: false,
        required: true,
        description:
          'The URI of the corpus index the corpus script answered (index_uri).',
      },
      {
        name: 'development',
        json: false,
        required: false,
        description:
          "The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.",
      },
    ],
  },
  {
    script: 'excerpt',
    description:
      "Excerpts a corpus's stored code by unit, include, line range or text, from the stored resources alone; stores them in a session resource, returns its URI.",
    arguments: [
      {
        name: 'index',
        json: false,
        required: true,
        description:
          'The URI of the corpus index the corpus script answered (index_uri).',
      },
      {
        name: 'take',
        json: true,
        required: true,
        description:
          "What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`); include, an include's name or URI; from and to, the first and last line — of the unit, or of the include; pattern, a text a line must hold, case ignored.",
      },
      {
        name: 'format',
        json: false,
        required: false,
        description:
          'How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>` and then one line per line taken, `<INCLUDE>:<line> <text>` (`+<unit line> <text>` where no include is known), the shortest form to read or quote.',
      },
    ],
  },
  {
    script: 'classes',
    description:
      'Reads classes, each structured; stores them in session resources and returns the URIs written, what each holds, and the next steps.',
    arguments: [
      {
        name: 'classes',
        json: true,
        required: true,
        description: 'The class names to read, as an array of names.',
      },
      {
        name: 'name',
        json: false,
        required: false,
        description:
          'The name of the set, which starts the description of its index (default CLAS <first class> and N more).',
      },
    ],
  },
];

/** A tool a route names: listed, offering `member` and listing `part` among its parts where given. */
interface RouteTool {
  readonly tool: string;
  readonly member?: string;
  readonly part?: string;
}

/** A route of a use case through a set's own tools: its words, and every tool they name. */
interface PartialRoute {
  readonly text: string;
  readonly tools: readonly RouteTool[];
}

/** The tool families a set serves the analytics prompts with. */
type Family = 'core' | 'compact';

/**
 * Each use case read in parts through each set's own tools, as the guides
 * read code (`program-include`, the source parts): the outline first, then
 * only the parts needed. A route is shown only where every tool it names
 * is served.
 */
const PARTIAL_ROUTES: {
  readonly [S in AnalyticsScript]: { readonly [F in Family]: PartialRoute };
} = {
  corpus: {
    core: {
      text: "Partial reads: list a package's objects with `GetPackageContents`; read each object's outline with `GetObjectOutline`, then only the units the question needs with `GetSourcePart`; follow what the code calls by name the same way.",
      tools: [
        { tool: 'GetPackageContents' },
        { tool: 'GetObjectOutline' },
        { tool: 'GetSourcePart' },
      ],
    },
    compact: {
      text: "Partial reads: list a package's objects with `HandlerGet` (object_type `PACKAGE`, part `contents`); browse each object's structure with `HandlerGetPartial`, then read only the units the question needs with its `targets`; follow what the code calls by name the same way.",
      tools: [
        { tool: 'HandlerGet', member: 'PACKAGE', part: 'contents' },
        { tool: 'HandlerGetPartial' },
      ],
    },
  },
  impact: {
    core: {
      text: 'Partial reads: list where the object is used with `GetWhereUsed` (for a widely used object, narrow it by type first), then read each use in its unit: the outline with `GetObjectOutline`, the unit with `GetSourcePart`.',
      tools: [
        { tool: 'GetWhereUsed' },
        { tool: 'GetObjectOutline' },
        { tool: 'GetSourcePart' },
      ],
    },
    compact: {
      text: 'Partial reads: list where the object is used with `HandlerSystem` (action `where_used`; for a widely used object, narrow it by type first), then read each use in its unit with `HandlerGetPartial`: its structure, then the unit by its `targets`.',
      tools: [
        { tool: 'HandlerSystem', member: 'where_used' },
        { tool: 'HandlerGetPartial' },
      ],
    },
  },
  development: {
    core: {
      text: "Partial reads: `GetPackage` and `GetPackageContents` give the packages and their objects, `ReadTransportObjects` a transport request's objects, and `GetObjectVersions` the requests in an object's version history.",
      tools: [
        { tool: 'GetPackage' },
        { tool: 'GetPackageContents' },
        { tool: 'ReadTransportObjects' },
        { tool: 'GetObjectVersions' },
      ],
    },
    compact: {
      text: "Partial reads: `HandlerGet` with object_type `PACKAGE` gives a package and, with part `contents`, its objects; with object_type `TRANSPORT` a transport request's objects.",
      tools: [
        { tool: 'HandlerGet', member: 'PACKAGE', part: 'contents' },
        { tool: 'HandlerGet', member: 'TRANSPORT' },
      ],
    },
  },
  'call-graph': {
    core: {
      text: 'Partial reads: read the outline with `GetObjectOutline`, then follow the flow from the entry points (START-OF-SELECTION first) down the calls, reading each unit with `GetSourcePart`; read only the units the question needs.',
      tools: [{ tool: 'GetObjectOutline' }, { tool: 'GetSourcePart' }],
    },
    compact: {
      text: 'Partial reads: browse the structure with `HandlerGetPartial`, then follow the flow from the entry points (START-OF-SELECTION first) down the calls, reading each unit by its `targets`; read only the units the question needs.',
      tools: [{ tool: 'HandlerGetPartial' }],
    },
  },
  'dependency-graph': {
    core: {
      text: "Partial reads: read each object's outline with `GetObjectOutline` for what it declares and uses, and list what uses it with `GetWhereUsed`; read a unit with `GetSourcePart` only to confirm a use.",
      tools: [
        { tool: 'GetObjectOutline' },
        { tool: 'GetWhereUsed' },
        { tool: 'GetSourcePart' },
      ],
    },
    compact: {
      text: "Partial reads: browse each object's structure with `HandlerGetPartial` for what it declares and uses, and list what uses it with `HandlerSystem` (action `where_used`); read a unit by its `targets` only to confirm a use.",
      tools: [
        { tool: 'HandlerGetPartial' },
        { tool: 'HandlerSystem', member: 'where_used' },
      ],
    },
  },
  excerpt: {
    core: {
      text: 'Partial reads: read a unit, or a line range of it, with `GetSourcePart`, and find the lines that hold a text with `SearchSource`.',
      tools: [{ tool: 'GetSourcePart' }, { tool: 'SearchSource' }],
    },
    compact: {
      text: 'Partial reads: read a unit, or a line range of it, with `HandlerGetPartial` (its `targets`), and find the lines that hold a text with `HandlerSystem` (action `search_source`).',
      tools: [
        { tool: 'HandlerGetPartial' },
        { tool: 'HandlerSystem', member: 'search_source' },
      ],
    },
  },
  classes: {
    core: {
      text: "Partial reads: read each class's outline with `GetObjectOutline`, then only the methods and local classes the question needs with `GetSourcePart`; `GetClass` reads a whole class.",
      tools: [
        { tool: 'GetObjectOutline' },
        { tool: 'GetSourcePart' },
        { tool: 'GetClass' },
      ],
    },
    compact: {
      text: "Partial reads: browse each class's structure with `HandlerGetPartial`, then read only the methods and local classes the question needs by its `targets`; `HandlerGet` with object_type `CLASS` reads a whole class.",
      tools: [
        { tool: 'HandlerGetPartial' },
        { tool: 'HandlerGet', member: 'CLASS' },
      ],
    },
  },
};

/** Whether `source` serves every tool `route` names. */
function routeServed(source: PromptSource, route: PartialRoute): boolean {
  return route.tools.every(({ tool, member, part }) => {
    const listed = source.tools.get(tool);
    if (listed === undefined) return false;
    if (member !== undefined && !offers(source, listed, member)) return false;
    return (
      part === undefined ||
      (listedProperty(listed, 'part')?.values ?? []).includes(part)
    );
  });
}

/**
 * What a use case is by partial reads alone: its own description, and the
 * `@input` members only the script route reads — values a library script
 * answers (a corpus index, a corpus unit, a development's URI) or that
 * name the script's own resources. A use case one of whose required
 * members is the script's is not listed without the script route.
 */
export const ANALYTICS_PARTIAL_USE: {
  readonly [S in AnalyticsScript]: {
    readonly description: string;
    readonly scriptOnly: readonly string[];
  };
} = {
  corpus: {
    description:
      'Reads the ABAP code of a package, a transport, a list of objects or what a root object calls, in parts: each outline first, then only the units the question needs.',
    scriptOnly: ['development', 'name'],
  },
  impact: {
    description:
      'Finds what uses the given objects, from their where-used lists, and reads each use where it is.',
    scriptOnly: ['index', 'development'],
  },
  development: {
    description:
      'Finds what belongs to a development: its packages and their objects, its transport requests and their objects, and the requests in an object’s version history.',
    scriptOnly: ['name'],
  },
  'call-graph': {
    description:
      'Follows the calls of a program or class from its entry points, unit by unit.',
    scriptOnly: ['index', 'development'],
  },
  'dependency-graph': {
    description:
      'Finds which objects an object uses and which use it, from its outline and where-used list.',
    scriptOnly: ['index', 'development'],
  },
  excerpt: {
    description:
      'Reads lines of code by unit or line range, and finds the lines that hold a text.',
    scriptOnly: ['index', 'take', 'format'],
  },
  classes: {
    description:
      'Reads classes in parts: each outline first, then only the methods and local classes the question needs.',
    scriptOnly: ['name'],
  },
};

/** The words that mark an argument only the script route reads, where both routes are offered. */
export const SCRIPT_ONLY_WORDS = 'Script route only:';

/** The run tool of each family. */
const RUN_TOOLS: { readonly [F in Family]: string } = {
  core: 'RunScript',
  compact: 'HandlerScriptRun',
};

/** The family `source` serves: compact where it lists a compact tool the routes name, else core. */
function familyOf(source: PromptSource): Family {
  return [
    'HandlerScriptRun',
    'HandlerGetPartial',
    'HandlerGet',
    'HandlerSystem',
  ].some((name) => source.tools.has(name))
    ? 'compact'
    : 'core';
}

/** The URI of an analytics script of the library. */
export function analyticsScriptUri(script: AnalyticsScript): string {
  return `mcp-abap://library/analytics/${script}.js`;
}

const CLIENT_BY_NAME = lowercaseKeyed(ANALYTICS_CLIENTS);

/** The value of `argument` as the script takes it: a string as given, else parsed JSON. */
function argumentValue(
  prompt: AnalyticsPromptName,
  argument: ScriptArgument,
  given: string,
): JsonValue {
  if (!argument.json) return given;
  let parsed: JsonValue | undefined;
  try {
    parsed = jsonOf(JSON.parse(given));
  } catch {
    parsed = undefined;
  }
  if (parsed === undefined) {
    throw promptRefusal(`${prompt}: ${argument.name} is written as JSON.`);
  }
  return parsed;
}

/** The routes a prompt offers: at least one. */
type Routes =
  | { readonly partial: PartialRoute; readonly script?: ListedPromptTool }
  | { readonly partial?: PartialRoute; readonly script: ListedPromptTool };

/** The `client` given: one of the values, else refused. */
function clientOf(
  name: AnalyticsPromptName,
  args: Readonly<Record<string, string | undefined>>,
): AnalyticsClient {
  const given = requiredArgument(args, 'client');
  if (given === undefined) {
    throw promptRefusal(requiredWords(name, 'client'));
  }
  const client = matchServed(given, CLIENT_BY_NAME);
  if (client === undefined) {
    throw promptRefusal(
      `${name}: client is one of ${ANALYTICS_CLIENTS.join(', ')}.`,
    );
  }
  return client;
}

/**
 * The prompt of `useCase` with `routes`: `client` (only with the script
 * route, whose launch it shapes), then the script's required members, then
 * its optional ones.
 */
function analyticsPrompt(
  useCase: AnalyticsUseCase,
  routes: Routes,
  stateHandle: boolean,
): AbapPrompt {
  const name: AnalyticsPromptName = `analytics-${useCase.script}`;
  const uri = analyticsScriptUri(useCase.script);
  const partialUse = ANALYTICS_PARTIAL_USE[useCase.script];
  const scriptOnly = (argument: ScriptArgument): boolean =>
    partialUse.scriptOnly.includes(argument.name);
  // Without the script route, only what a user supplies; with both, a
  // member only the script reads is marked as the script route's.
  const taken = useCase.arguments.filter(
    (argument) => routes.script !== undefined || !scriptOnly(argument),
  );
  const described = (argument: ScriptArgument): string =>
    routes.partial !== undefined && scriptOnly(argument)
      ? `${SCRIPT_ONLY_WORDS} ${argument.description}`
      : argument.description;
  const argsSchema: Record<string, PromptArgumentsSchema[string]> =
    routes.script === undefined
      ? {}
      : { client: closedRequiredArgument(CLIENT_WORDS, ANALYTICS_CLIENTS) };
  for (const argument of taken.filter(({ required }) => required)) {
    argsSchema[argument.name] = z.string().describe(described(argument));
  }
  for (const argument of taken.filter(({ required }) => !required)) {
    argsSchema[argument.name] = z
      .string()
      .optional()
      .describe(described(argument));
  }
  const description =
    routes.script === undefined
      ? partialUse.description
      : routes.partial === undefined
        ? useCase.description
        : `Partial reads: ${partialUse.description} Library script: ${useCase.description}`;
  return {
    name,
    description,
    argsSchema,
    instruction: (args): PromptInstruction => {
      const client =
        routes.script === undefined ? undefined : clientOf(name, args);
      const scriptArgs: JsonObject = {};
      for (const argument of taken) {
        const value = requiredArgument(args, argument.name);
        if (value === undefined) {
          if (argument.required) {
            throw promptRefusal(requiredWords(name, argument.name));
          }
          continue;
        }
        scriptArgs[argument.name] = argumentValue(name, argument, value);
      }
      const asked = `The analytics use case ${useCase.script}, for ${jsonLiteral(scriptArgs)}.`;
      if (routes.script === undefined || client === undefined) {
        return {
          headline: [asked, routes.partial?.text ?? ''].join('\n'),
          steps: [],
          notes: [EXPLAIN_PARAGRAPH],
        };
      }
      return {
        headline: [
          asked,
          ...(routes.partial === undefined
            ? [`Run the analytics script ${uri}.`]
            : [ROUTES_HEADLINE, routes.partial.text]),
        ].join('\n'),
        steps: [
          toolStep(
            routes.script,
            [
              ['script_uri', userValue(uri)],
              ['args', userValue(scriptArgs)],
            ],
            { lead: 'Script' },
          ),
        ],
        notes: [
          launchParagraph(client, stateHandle),
          READ_PARAGRAPH,
          EXPLAIN_PARAGRAPH,
        ],
      };
    },
  };
}

/**
 * The analytics prompts `source` serves, one per use case with at least
 * one route served: the route through the set's own tools where it serves
 * every tool the route names; the script route where it lists its run tool
 * and its library serves the script (a script URI is named only where the
 * library serves it). Nothing switched off is shown.
 */
export function analyticsPrompts(source: PromptSource): readonly AbapPrompt[] {
  const family = familyOf(source);
  const runTool = source.tools.get(RUN_TOOLS[family]);
  return ANALYTICS_USE_CASES.flatMap((useCase) => {
    const route = PARTIAL_ROUTES[useCase.script][family];
    const partial = routeServed(source, route) ? route : undefined;
    const script =
      runTool !== undefined &&
      source.servedScripts.has(analyticsScriptUri(useCase.script))
        ? runTool
        : undefined;
    if (script !== undefined) {
      return [
        analyticsPrompt(
          useCase,
          partial === undefined ? { script } : { partial, script },
          source.stateHandle,
        ),
      ];
    }
    const userSupplied = useCase.arguments.every(
      ({ name, required }) =>
        !required ||
        !ANALYTICS_PARTIAL_USE[useCase.script].scriptOnly.includes(name),
    );
    if (partial !== undefined && userSupplied) {
      return [analyticsPrompt(useCase, { partial }, source.stateHandle)];
    }
    return [];
  });
}
