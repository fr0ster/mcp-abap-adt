/**
 * The tools each listed prompt's steps call, read from the instruction data
 * of the prompts the binary's tool set builds in process — never from a
 * description or a text: the operation prompts from the set's prompt
 * source, the guides' catalog prompts from a stdio instance of the set
 * with the launchers' providers (its `providedPrompts`). `listed-prompts.json`
 * carries them as `tools`, and the tool pages' prompt pointers are
 * generated from them.
 */
import assert from 'node:assert/strict';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { launcherResourceProviders } from '../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../server-runtime/src/stdio/StdioServer';
import { InstanceBatch } from '../../lib/batch/InstanceBatch';
import { abapPrompts } from '../../lib/prompts/prompts';
import type { ProvidedPrompt } from '../../lib/resources/providers';
import { statedSystemKind } from '../../lib/systemKind';
import { registryOf, type ToolSet } from '../../lib/toolSet';
import { scriptRunsOf } from './listingScriptRuns';
import { closedArgumentOf, promptArguments } from './promptArguments';
import { promptSourceFor } from './promptSources';
import {
  declare,
  type ListedPrompt,
  type PromptListing,
  temporaryObjectsOf,
} from './servedTools';

/** A stdio instance that hands out the prompts its providers offer. */
class ProvidedPromptsServer extends StdioServer {
  provided(): readonly ProvidedPrompt[] {
    return this.providedPrompts;
  }
}

/** The catalog prompts a stdio instance of `toolSet` builds, as a launcher starts it (`--allow-workaround` with `temporaryObjects`). */
async function providedOf(
  toolSet: ToolSet,
  temporaryObjects: boolean,
): Promise<readonly ProvidedPrompt[]> {
  const temporary = temporaryObjectsOf(temporaryObjects);
  const server = new ProvidedPromptsServer(
    registryOf(toolSet, 'stdio', {
      dataTools: true,
      workaround: temporaryObjects,
      temporaryObjects: temporary,
    }),
    undefined,
    {
      allowWorkaround: temporaryObjects,
      batch: new InstanceBatch({ keepRawParts: false }),
      ...(toolSet.backgroundRuns
        ? { backgroundRuns: new InMemoryBackgroundRuns() }
        : {}),
      ...scriptRunsOf(toolSet),
      resourceProviders: launcherResourceProviders({}),
    },
  );
  const [, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  try {
    return server.provided();
  } finally {
    await server.close();
  }
}

/** The arguments `listed` lists as required. */
const requiredOf = (listed: ListedPrompt): string[] =>
  (listed.prompt.arguments ?? [])
    .filter(({ required }) => required === true)
    .map(({ name }) => name);

/** Every `<value, arguments>` a listed prompt is asked for: one per value its closed argument completes. */
export function askedOf(listed: ListedPrompt) {
  const name = listed.prompt.name;
  const values = listed.completions[closedArgumentOf(name)] ?? [];
  return values.map((value) => ({
    value,
    args: promptArguments(name, value, requiredOf(listed)),
  }));
}

/** The prompts `listing`'s tool set builds in process on its kind, by name. */
async function builtPrompts(
  listing: PromptListing,
): Promise<ReadonlyMap<string, ProvidedPrompt>> {
  const set = listing.toolSet;
  const source = promptSourceFor(
    set,
    statedSystemKind(
      listing.systemType === 'none' ? undefined : listing.systemType,
    ),
    {
      transport: listing.transport,
      backgroundRuns: set.backgroundRuns,
      scriptRuns: set.scriptRuns,
    },
  );
  declare(listing.systemType);
  const prompts: readonly ProvidedPrompt[] = [
    ...abapPrompts(source),
    ...(await providedOf(set, listing.temporaryObjects)),
  ];
  return new Map(prompts.map((each) => [each.name, each]));
}

/**
 * Per listing, prompt name -> the tools its steps call over every value it
 * is asked for, sorted; as the function `renderListedPrompts` reads.
 */
export async function listedPromptTools(
  listings: readonly PromptListing[],
): Promise<(listing: PromptListing, prompt: string) => readonly string[]> {
  const byListing = new Map<PromptListing, Map<string, readonly string[]>>();
  for (const listing of listings) {
    const byName = new Map<string, readonly string[]>();
    byListing.set(listing, byName);
    if (listing.prompts.length === 0) continue;
    const built = await builtPrompts(listing);
    for (const listed of listing.prompts) {
      const prompt = built.get(listed.prompt.name);
      assert.ok(prompt, `${listing.bin} builds ${listed.prompt.name}`);
      const tools = new Set<string>();
      for (const { args } of askedOf(listed)) {
        for (const step of prompt.instruction(args).steps) tools.add(step.tool);
      }
      byName.set(listed.prompt.name, [...tools].sort());
    }
  }
  return (listing, prompt) => {
    const tools = byListing.get(listing)?.get(prompt);
    assert.ok(tools, `${listing.bin} lists ${prompt}`);
    return tools;
  };
}
