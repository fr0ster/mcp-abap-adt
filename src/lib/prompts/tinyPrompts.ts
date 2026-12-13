/**
 * The tiny binaries' prompts (spec §6): written for scripts. A tiny model
 * sees the script runs and the resources only, so the prompts of the other
 * binaries — steps of direct tool calls — serve nothing there. Each of
 * these tells the model to read the script guide and the library's
 * catalog, to run a fitting library script by its URI or to write one,
 * and to pass data through resources; none asks for a direct tool call.
 *
 * What a text names is read from the server's view and its providers when
 * the prompts are registered: the run tool of the set, whether the model
 * writes a script (`WriteScript`) or keeps a long session (`SessionOpen`),
 * whether a provider serves the script guide, and the library catalogs
 * listed (catalogs under `mcp-abap://library/`) — none when the library is
 * switched off, and then the text says
 * to write a script. Every step a text gives a script follows the
 * effective script view: `analyse-object` is listed where a script reads
 * source, `where-used-impact` where it reads the where-used list
 * (`GetWhereUsed`), `change-object` where it reads source, updates it
 * (an `Update…` tool) and activates (`ActivateObjects`) — not on tiny-ro,
 * nor where the access lists take one of them away. Without `WriteResource`
 * in the script view no text asks a script to write a resource.
 */
import type {
  McpServer,
  RegisteredPrompt,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import type { ResourceProvider } from '../resources/providers.js';
import { type ProviderView, runToolOf } from '../resources/providerView.js';
import { jsonLiteral } from './instruction.js';
import { promptRefusal, requiredWords } from './refusals.js';
import { requiredArgument } from './served.js';
import type {
  GetPromptResult,
  PromptArgumentsSchema,
  TinyPromptName,
} from './types.js';

/** The script guide's URI (`@mcp-abap-adt/guides`). */
export const SCRIPT_GUIDE_URI = 'mcp-abap://guide/scripts';

/** Every library URI starts with it (`@mcp-abap-adt/script-library`): its catalogs are the library's. */
export const LIBRARY_URI_PREFIX = 'mcp-abap://library/';

/** The tool a script activates with. */
const ACTIVATION_TOOL = 'ActivateObjects';

/** The tool a script reads the where-used list with. */
const WHERE_USED_TOOL = 'GetWhereUsed';

/** The tools a script reads an object's source with: one of them is enough. */
const SOURCE_READ_TOOLS: readonly string[] = [
  'GetSourcePart',
  'GetObjectOutline',
  'GetClass',
  'GetInterface',
  'GetProgram',
  'GetInclude',
  'GetFunctionModule',
];

/** The prefix of the tools a script writes an object's source with (`UpdateClass`, …). */
const UPDATE_PREFIX = 'Update';

/** A library catalog as the texts name it. */
export interface TinyCatalog {
  readonly uri: string;
  readonly description: string;
}

/** What the tiny prompts' texts name, read from one server's view and providers. */
export interface TinyPromptContext {
  /** The set's run tool (`RunScript`). */
  readonly runTool: string;
  /** The model writes a script as a resource (`WriteScript`). */
  readonly writesScripts: boolean;
  /** A script writes resources (`WriteResource`). */
  readonly writesResources: boolean;
  /** The model keeps a long session (`SessionOpen`, `SessionClose`). */
  readonly longSession: boolean;
  /** A provider serves the script guide. */
  readonly guide: boolean;
  /** The library catalogs listed; empty with the library switched off. */
  readonly catalogs: readonly TinyCatalog[];
  /** A script reads an object's source: `analyse-object` is served. */
  readonly readsSource: boolean;
  /** A script reads the where-used list: `where-used-impact` is served. */
  readonly readsWhereUsed: boolean;
  /** A script reads, updates and activates: `change-object` is served. */
  readonly changes: boolean;
}

/**
 * The context of the tiny prompts on a server of `view` serving
 * `providers`; `undefined` where they are not served — no model ceiling
 * (not tiny), or no run tool for the model.
 */
export function tinyPromptContextOf(
  view: ProviderView,
  providers: readonly ResourceProvider[],
): TinyPromptContext | undefined {
  const runTool = runToolOf(view.setKind);
  if (!view.ceiling || !view.modelTools.has(runTool)) return undefined;
  const entries = providers.flatMap((provider) => provider.list(view));
  const readsSource = SOURCE_READ_TOOLS.some((name) =>
    view.scriptTools.has(name),
  );
  return {
    runTool,
    writesScripts: view.modelTools.has('WriteScript'),
    writesResources: view.scriptTools.has('WriteResource'),
    longSession:
      view.modelTools.has('SessionOpen') && view.modelTools.has('SessionClose'),
    guide: entries.some((entry) => entry.uri === SCRIPT_GUIDE_URI),
    catalogs: entries
      .filter(
        (entry) =>
          entry.kind === 'catalog' && entry.uri.startsWith(LIBRARY_URI_PREFIX),
      )
      .map(({ uri, description }) => ({ uri, description })),
    readsSource,
    readsWhereUsed: view.scriptTools.has(WHERE_USED_TOOL),
    changes:
      readsSource &&
      view.scriptTools.has(ACTIVATION_TOOL) &&
      [...view.scriptTools.keys()].some((name) =>
        name.startsWith(UPDATE_PREFIX),
      ),
  };
}

/** One tiny prompt as the server registers it. */
export interface TinyPrompt {
  readonly name: TinyPromptName;
  readonly description: string;
  readonly argsSchema: PromptArgumentsSchema;
  /** The text for the given arguments; throws a prompt refusal for a blank one. */
  text(args: Record<string, string | undefined>): string;
}

const OBJECT_ARGUMENTS = {
  object_type: z
    .string()
    .describe(
      'The object type, as ADT names it or in words: CLAS, INTF, PROG, FUGR, … or class, program, …',
    ),
  name: z.string().describe('The object name'),
} as const;

/** The value of `key` in `args`, or the prompt's refusal when it is blank. */
function given(
  prompt: TinyPromptName,
  args: Record<string, string | undefined>,
  key: string,
): string {
  const value = requiredArgument(args, key);
  if (value === undefined) throw promptRefusal(requiredWords(prompt, key));
  return value;
}

/** `<type> <name>` as JSON literals: a value never breaks the line. */
function objectWords(
  prompt: TinyPromptName,
  args: Record<string, string | undefined>,
): string {
  return `${jsonLiteral(given(prompt, args, 'object_type'))} ${jsonLiteral(given(prompt, args, 'name'))}`;
}

/** How the model writes and runs its own script on this server. */
function writeWords(context: TinyPromptContext): string {
  return context.writesScripts
    ? `WriteScript stores its code as a resource and answers its URI; run it with ${context.runTool} by that URI (script_uri, with args)`
    : `run its code with ${context.runTool} (script, with args)`;
}

/** The lines every text shares around its task: session, guide, library, resources. */
function scriptLines(
  context: TinyPromptContext,
  task: string,
): readonly string[] {
  const library = context.catalogs.length > 0;
  return [
    ...(context.longSession
      ? [
          'Open a long session with SessionOpen first and pass its state_handle with every call, so the runs and their resources stay in it; close it with SessionClose at the end.',
        ]
      : []),
    ...(context.guide
      ? [
          `Read ${SCRIPT_GUIDE_URI} with ReadResource: how a script calls this server's tools, which tools it may call, and how it keeps its results.`,
        ]
      : []),
    ...(library
      ? [
          `Read the library's catalog with ReadResource — ${context.catalogs
            .map(({ uri, description }) => `${uri} (${description})`)
            .join(
              '; ',
            )}: what each script answers, its args and an example run.`,
          `If a library script fits, run it by its URI: ${context.runTool} with script_uri and args, as its catalog shows. If none fits, write a script: ${writeWords(context)}.`,
        ]
      : [`Write a script for it: ${writeWords(context)}.`]),
    task,
    context.writesResources
      ? 'Pass data through resources: a script writes what it found with WriteResource and returns their URIs; read them with ReadResource, or give the URIs to the next script in its args. Never copy large results into arguments.'
      : "A script cannot write resources on this server: it returns what it found as its result, kept short; pass a script's input through its args.",
    "Do not call the ABAP tools directly: this server serves them to scripts only, so every read or change goes through a script's mcp.call.",
  ];
}

/** Where the script keeps what it found: resources where it writes them, else its result. */
function keptWords(context: TinyPromptContext, what: string): string {
  return context.writesResources
    ? `writes ${what} as resources; answer from those resources`
    : `returns ${what} as its result; answer from it`;
}

/** The tiny prompts `context` serves, in order, each only where the script view carries its steps. */
export function tinyPrompts(context: TinyPromptContext): readonly TinyPrompt[] {
  const analyse: TinyPrompt = {
    name: 'analyse-object',
    description:
      'Analyse an ABAP object through scripts: its code unit by unit, its structure and its dependencies, by a library script run by its URI or a script you write.',
    argsSchema: OBJECT_ARGUMENTS,
    text: (args) => {
      const object = objectWords('analyse-object', args);
      return [
        `Analyse the ABAP object ${object} through scripts.`,
        ...scriptLines(
          context,
          `The script reads ${object}: its code unit by unit (methods, forms, function modules), its outline and what it uses, and ${keptWords(context, 'each part')}.`,
        ),
      ].join('\n');
    },
  };
  const impact: TinyPrompt = {
    name: 'where-used-impact',
    description:
      'Find what uses an ABAP object and what a change to it would touch, through scripts: a library script run by its URI or a script you write.',
    argsSchema: OBJECT_ARGUMENTS,
    text: (args) => {
      const object = objectWords('where-used-impact', args);
      return [
        `Find what uses the ABAP object ${object} and what a change to it would touch, through scripts.`,
        ...scriptLines(
          context,
          `The script reads the where-used list of ${object}, reads in each using object the places that use it, and ${keptWords(context, 'per using object what a change would touch')}.`,
        ),
      ].join('\n');
    },
  };
  const change: TinyPrompt = {
    name: 'change-object',
    description:
      'Change an ABAP object and activate it through a script: a library script run by its URI or a script you write.',
    argsSchema: {
      ...OBJECT_ARGUMENTS,
      change: z.string().describe('What to change, in words'),
    },
    text: (args) => {
      const object = objectWords('change-object', args);
      const what = jsonLiteral(given('change-object', args, 'change'));
      return [
        `Change the ABAP object ${object} through a script: ${what}.`,
        ...scriptLines(
          context,
          `The script checks the answer of every call before the next step and stops at the first answer with isError, returning that answer: it reads the current source of ${object}; it writes the changed source back; only after a write that succeeded does the script activate the object, and it returns the activation's messages. After a failed read or write nothing is activated. Check what it returned, and after an error read the source again before the next attempt.`,
        ),
      ].join('\n');
    },
  };
  return [
    ...(context.readsSource ? [analyse] : []),
    ...(context.readsWhereUsed ? [impact] : []),
    ...(context.changes ? [change] : []),
  ];
}

/** `prompt`'s answer for `args`: one user message, its text. */
function tinyPromptResult(
  prompt: TinyPrompt,
  args: Record<string, string | undefined>,
): GetPromptResult {
  return {
    description: prompt.description,
    messages: [
      { role: 'user', content: { type: 'text', text: prompt.text(args) } },
    ],
  };
}

/** Registers each of `prompts` on `server`, in their order; answers what was registered. */
export function registerTinyPrompts(
  server: McpServer,
  prompts: readonly TinyPrompt[],
): RegisteredPrompt[] {
  return prompts.map((prompt) =>
    server.registerPrompt(
      prompt.name,
      { description: prompt.description, argsSchema: prompt.argsSchema },
      (args) => tinyPromptResult(prompt, args),
    ),
  );
}
