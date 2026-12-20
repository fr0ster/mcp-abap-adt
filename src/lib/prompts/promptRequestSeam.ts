/**
 * The server's seam on the SDK's prompt handlers: prompts read at each
 * request, the own ones a session keeps, are answered beside those
 * registered with the SDK. `McpServer` installs its handlers through the
 * public `server.setRequestHandler` with its first prompt; the seam takes
 * that path over once, at the instance's construction. What the SDK answers
 * stays as it is: the list gains entries after its own, a prompt the SDK
 * lists is the SDK's to answer, and so is a request the seam does not answer.
 */
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  type AnyObjectSchema,
  type SchemaOutput,
  safeParse,
} from '@modelcontextprotocol/sdk/server/zod-compat.js';
import {
  CompleteRequestSchema,
  GetPromptRequestSchema,
  type GetPromptResult,
  ListPromptsRequestSchema,
  ListPromptsResultSchema,
  type Prompt,
} from '@modelcontextprotocol/sdk/types.js';
import type {
  ToolRequestAnswer,
  ToolRequestExtra,
} from '../abapGit/toolRequestSeam.js';

/** What the seam asks of the instance. */
export interface PromptRequestSeam {
  /** The prompts listed after the SDK's; one of a name the SDK lists is left out. */
  listed(): Promise<readonly Prompt[]>;
  /** The answer of `prompts/get` for a `name` the SDK does not list; `registered` is the SDK's. */
  got(
    name: string,
    args: Readonly<Record<string, string>>,
    registered: () => Promise<ToolRequestAnswer>,
  ): Promise<GetPromptResult | ToolRequestAnswer>;
  /** Whether `name`, which the SDK does not list, is one of the prompts the seam answers. */
  has(name: string): Promise<boolean>;
}

/** Takes over `server.setRequestHandler` for the prompt handlers the SDK installs; every other one is installed as given. */
export function installPromptRequestSeam(
  server: Server,
  seam: PromptRequestSeam,
): void {
  const install = server.setRequestHandler.bind(server);
  // The names the SDK lists, none before it installed its list.
  let registeredNames = async (
    _extra: ToolRequestExtra,
  ): Promise<ReadonlySet<string>> => new Set();
  server.setRequestHandler = <T extends AnyObjectSchema>(
    schema: T,
    handler: (
      request: SchemaOutput<T>,
      extra: ToolRequestExtra,
    ) => ToolRequestAnswer | Promise<ToolRequestAnswer>,
  ): void => {
    if (isSchema(schema, ListPromptsRequestSchema)) {
      registeredNames = async (extra) => {
        const asked = safeParse(schema, { method: 'prompts/list' });
        if (!asked.success) return new Set();
        const { prompts } = ListPromptsResultSchema.parse(
          await handler(asked.data, extra),
        );
        return new Set(prompts.map(({ name }) => name));
      };
      install(schema, async (request, extra) => {
        const answer = ListPromptsResultSchema.parse(
          await handler(request, extra),
        );
        const names = new Set(answer.prompts.map(({ name }) => name));
        const own = await seam.listed();
        return {
          ...answer,
          prompts: [
            ...answer.prompts,
            ...own.filter(({ name }) => !names.has(name)),
          ],
        };
      });
      return;
    }
    if (isSchema(schema, GetPromptRequestSchema)) {
      install(schema, async (request, extra) => {
        const registered = async () => handler(request, extra);
        const asked = GetPromptRequestSchema.safeParse(request);
        return asked.success &&
          !(await registeredNames(extra)).has(asked.data.params.name)
          ? seam.got(
              asked.data.params.name,
              asked.data.params.arguments ?? {},
              registered,
            )
          : registered();
      });
      return;
    }
    if (isSchema(schema, CompleteRequestSchema)) {
      install(schema, async (request, extra) => {
        const asked = CompleteRequestSchema.safeParse(request);
        const ref = asked.success ? asked.data.params.ref : undefined;
        // An own prompt's arguments are free text: nothing to complete.
        return ref?.type === 'ref/prompt' &&
          !(await registeredNames(extra)).has(ref.name) &&
          (await seam.has(ref.name))
          ? { completion: { values: [] } }
          : handler(request, extra);
      });
      return;
    }
    install(schema, handler);
  };
}

/** Whether `schema` is `expected` itself: the SDK installs each by its exported schema. */
function isSchema(schema: object, expected: object): boolean {
  return schema === expected;
}
