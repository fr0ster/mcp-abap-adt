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
import { userValue } from './objectPrompts.js';
import { promptRefusal, requiredWords } from './refusals.js';
import { lowercaseKeyed, matchServed, requiredArgument } from './served.js';
import { toolStep } from './source.js';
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

/** What every text asks of each step: its reason, said before it is taken. */
export const EXPLAIN_PARAGRAPH =
  'Before each step — the run, each resource read — say why you take it; then answer from what was read, naming the resource each statement comes from.';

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
          "What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS ZCL_X / method RUN`); include, an include's name or URI; from and to, the first and last line — of the unit, or of the include; pattern, a text a line must hold, case ignored.",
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
        description: 'The class names to read, e.g. ["ZCL_A", "ZCL_B"].',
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

/** The run tool of each family: the full set's, else compact's. */
const RUN_TOOLS = ['RunScript', 'HandlerScriptRun'] as const;

/** The run tool `source` lists, or none. */
function runToolOf(source: PromptSource): ListedPromptTool | undefined {
  for (const name of RUN_TOOLS) {
    const tool = source.tools.get(name);
    if (tool !== undefined) return tool;
  }
  return undefined;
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

/** The prompt of `useCase`, run with `tool`. */
function analyticsPrompt(
  useCase: AnalyticsUseCase,
  tool: ListedPromptTool,
): AbapPrompt {
  const name: AnalyticsPromptName = `analytics-${useCase.script}`;
  const uri = analyticsScriptUri(useCase.script);
  const argsSchema: Record<string, PromptArgumentsSchema[string]> = {
    client: closedRequiredArgument(CLIENT_WORDS, ANALYTICS_CLIENTS),
  };
  for (const argument of useCase.arguments.filter(({ required }) => required)) {
    argsSchema[argument.name] = z.string().describe(argument.description);
  }
  for (const argument of useCase.arguments.filter(
    ({ required }) => !required,
  )) {
    argsSchema[argument.name] = z
      .string()
      .optional()
      .describe(argument.description);
  }
  return {
    name,
    description: useCase.description,
    argsSchema,
    instruction: (args): PromptInstruction => {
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
      const scriptArgs: JsonObject = {};
      for (const argument of useCase.arguments) {
        const value = requiredArgument(args, argument.name);
        if (value === undefined) {
          if (argument.required) {
            throw promptRefusal(requiredWords(name, argument.name));
          }
          continue;
        }
        scriptArgs[argument.name] = argumentValue(name, argument, value);
      }
      return {
        headline: `Run the analytics script ${uri} and explain what it found.`,
        steps: [
          toolStep(tool, [
            ['script_uri', userValue(uri)],
            ['args', userValue(scriptArgs)],
          ]),
        ],
        notes: [LAUNCH_PARAGRAPHS[client], READ_PARAGRAPH, EXPLAIN_PARAGRAPH],
      };
    },
  };
}

/**
 * The analytics prompts `source` serves: where it lists a run tool, one
 * per script its library serves (a script URI is named only where the
 * library serves it); else none.
 */
export function analyticsPrompts(source: PromptSource): readonly AbapPrompt[] {
  const tool = runToolOf(source);
  if (tool === undefined) return [];
  return ANALYTICS_USE_CASES.filter((useCase) =>
    source.servedScripts.has(analyticsScriptUri(useCase.script)),
  ).map((useCase) => analyticsPrompt(useCase, tool));
}
