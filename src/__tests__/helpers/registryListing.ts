/**
 * What the registry declares each of the twelve binaries lists, per declared
 * system type, read from the tool definitions without starting a server:
 * each binary's set on its transport (`--enable-data-tools` on, as the
 * listings in `servedTools.ts` are made), the resource tools every server
 * adds, the background-run and script-run tools where the set serves them,
 * and each tool as `listedTool` lists it on that system type.
 *
 * What it gives is the declared membership (which binary lists which tool
 * on which system type) and each tool's schema as `listedTool` projects it:
 * enough for the coverage keys' dimension enums. It is not the complete
 * served schema: a server adds more at registration (`state_handle` over
 * Streamable HTTP, `envelope_handle`, `additionalProperties`), which only
 * `servedTools()` — the surface read as a client reads it — carries.
 * Synchronous, so a coverage key (`coverageKeys.ts`) can be read from it at
 * any call.
 */

import { isBackgroundRunTool } from '../../lib/backgroundRuns/tools';
import type { ToolDefinition } from '../../lib/handlers/interfaces';
import { noConnectionContext } from '../../lib/handlers/registry/expositionRegistry';
import { listedTool } from '../../lib/listedTool';
import { ResourceHandlersGroup } from '../../lib/resources/group';
import { isScriptRunTool } from '../../lib/scriptRuns/tools';
import { BINARIES } from '../../lib/toolSet';
import { KINDS, type SystemType, TRANSPORTS, toolSets } from './servedTools';

/** One tool one binary lists on one declared system type. */
export interface RegistryTool {
  readonly systemType: SystemType;
  readonly bin: string;
  readonly name: string;
  readonly inputSchema: ToolDefinition['inputSchema'];
}

const SYSTEM_TYPES: readonly SystemType[] = ['onprem', 'cloud', 'legacy'];

let listing: readonly RegistryTool[] | undefined;

/** Every tool every binary lists on every declared system type, built once. */
export function registryListing(): readonly RegistryTool[] {
  if (listing !== undefined) return listing;
  const tools: RegistryTool[] = [];
  for (const systemType of SYSTEM_TYPES) {
    for (const kind of KINDS) {
      for (const transport of TRANSPORTS) {
        const toolSet = toolSets[transport][kind];
        const context = noConnectionContext();
        const groups = [
          ...toolSet.groups(context, transport, { dataTools: true }),
          new ResourceHandlersGroup(context),
        ];
        const bin = BINARIES[transport][kind].bin;
        const names = new Set<string>();
        for (const group of groups) {
          for (const { toolDefinition } of group.getHandlers()) {
            const name = toolDefinition.name;
            if (names.has(name)) continue;
            if (isBackgroundRunTool(name) && !toolSet.backgroundRuns) continue;
            if (isScriptRunTool(name) && !toolSet.scriptRuns) continue;
            const listed = listedTool(toolDefinition, systemType);
            if (!listed.listed) continue;
            names.add(name);
            tools.push({
              systemType,
              bin,
              name,
              inputSchema: listed.inputSchema,
            });
          }
        }
      }
    }
  }
  listing = tools;
  return tools;
}

/**
 * Who lists each tool, as the coverage guard's `listed` input reads it:
 * tool → `[{ listedBy }]`, every `<system type> <binary>` listing it.
 */
export function listedByTool(
  tools: readonly RegistryTool[],
): Record<string, Array<{ listedBy: string[] }>> {
  const byTool = new Map<string, string[]>();
  for (const { systemType, bin, name } of tools) {
    const by = byTool.get(name) ?? [];
    by.push(`${systemType} ${bin}`);
    byTool.set(name, by);
  }
  return Object.fromEntries(
    [...byTool].map(([name, listedBy]) => [name, [{ listedBy }]]),
  );
}
