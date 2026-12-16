/**
 * How the prompts reach an SDK `McpServer`: each prompt registered with its
 * description and arguments, its answer the instruction's text.
 */
import type {
  McpServer,
  RegisteredPrompt,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CompositeHandlersRegistry } from '../handlers/registry/CompositeHandlersRegistry.js';
import type { ProvidedPrompt } from '../resources/providers.js';
import { abapPrompts } from './prompts.js';
import { promptResult } from './result.js';
import { promptKindOf, promptSourceOf } from './source.js';

/**
 * Registers each of `prompts` on `server`, in their order — lib's
 * operation prompts, or a provider's (`ResourceProvider.prompts`) after
 * them —; answers what was registered, for the server to remove when it
 * registers them again. All or nothing: where one throws, those it
 * registered before are removed and the throw goes on.
 */
export function registerPrompts(
  server: McpServer,
  prompts: readonly ProvidedPrompt[],
): RegisteredPrompt[] {
  const registered: RegisteredPrompt[] = [];
  try {
    for (const prompt of prompts) {
      registered.push(
        server.registerPrompt(
          prompt.name,
          { description: prompt.description, argsSchema: prompt.argsSchema },
          (args) => promptResult(prompt, args),
        ),
      );
    }
  } catch (thrown) {
    for (const each of registered) each.remove();
    throw thrown;
  }
  return registered;
}

/**
 * Registers on `server` the operation prompts of the tools `registry` registers
 * plainly (`registerAllTools`, `HandlerExporter.registerOnServer`): built
 * from its listing on the kind its groups state, with no background-run
 * strategy and no `state_handle`. The opt-in of a plain registration, which
 * registers no prompt itself; on `legacy` none is registered. It has no
 * provider, so it lists the operation prompts alone (no catalog prompt). A second call
 * on the same server throws the SDK's `Prompt <name> is already registered`.
 */
export function registerAbapPrompts(
  server: McpServer,
  registry: CompositeHandlersRegistry,
): void {
  const { kind, tools } = registry.plainListing();
  const stated = promptKindOf(kind);
  if (stated === undefined) return;
  registerPrompts(
    server,
    abapPrompts(promptSourceOf(stated.kind, false, tools)),
  );
}
