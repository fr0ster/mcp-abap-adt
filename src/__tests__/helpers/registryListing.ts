/**
 * What the registry declares each of the fourteen starts lists, per declared
 * system type, read from the tool definitions without starting a server:
 * each binary's set on its transport (`--enable-data-tools` on, as the
 * listings in `servedTools.ts` are made), the resource tools every server
 * adds, the background-run and script-run tools where the set serves them,
 * and each tool as `listedTool` lists it on that system type — under a tiny
 * set's model ceiling, only the ceiling's tools, as its launcher serves them.
 * Last, the guide tools (FindGuide, ReadGuide, FindTool; compact's
 * HandlerHelp) of the resource
 * providers every launcher registers (`launcherResourceProviders`), built
 * as a server builds them: from the providers' guide pages and tool cards
 * in the view of the tools listed before them.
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

import { launcherResourceProviders } from '../../../server-runtime/src/resourceProviders';
import { isBackgroundRunTool } from '../../lib/backgroundRuns/tools';
import { compactGuideToolsGroup } from '../../lib/compact/helpTools';
import { resourceHandlersGroupOf } from '../../lib/compact/resourceTools';
import { servedScriptActions } from '../../lib/compact/scriptRuns/group';
import { HANDLER_SCRIPT } from '../../lib/compact/scriptRuns/handleHandlerScript';
import type { ToolDefinition } from '../../lib/handlers/interfaces';
import { noConnectionContext } from '../../lib/handlers/registry/expositionRegistry';
import { listedTool } from '../../lib/listedTool';
import { guideToolsGroup } from '../../lib/resources/guideTools';
import {
  providerViewOf,
  type ViewTool,
  viewToolOf,
} from '../../lib/resources/providerView';
import { isScriptRunTool } from '../../lib/scriptRuns/tools';
import { statedCodeRuns, statedSystemKind } from '../../lib/systemKind';
import { familyOf } from '../../lib/toolSet';
import { SERVED_STARTS, type SystemType } from './servedTools';
import { profileOf } from './tinySets';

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
  const providers = launcherResourceProviders({});
  for (const systemType of SYSTEM_TYPES) {
    for (const { transport, toolSet, bin } of SERVED_STARTS) {
      const context = noConnectionContext();
      const groups = [
        ...toolSet.groups(context, transport, { dataTools: true }),
        resourceHandlersGroupOf(familyOf(toolSet), context),
      ];
      const ceiling = profileOf(toolSet)?.modelCeiling;
      const names = new Set<string>();
      // The providers' view: the model's tools (under the ceiling) and a
      // script's (every listed tool, where the set serves script runs).
      const model: ViewTool[] = [];
      const script: ViewTool[] = [];
      for (const group of groups) {
        for (const given of group.getHandlers()) {
          // Compact's HandlerScript by the actions the owners serve.
          const served = servedScriptActions(given, {
            scriptRuns: toolSet.scriptRuns === true,
            backgroundRuns: toolSet.backgroundRuns === true,
          });
          if (served === undefined) continue;
          const { toolDefinition } = served;
          const name = toolDefinition.name;
          if (names.has(name)) continue;
          const byName = name !== HANDLER_SCRIPT;
          if (byName && isBackgroundRunTool(name) && !toolSet.backgroundRuns)
            continue;
          if (byName && isScriptRunTool(name) && !toolSet.scriptRuns) continue;
          const listed = listedTool(toolDefinition, systemType);
          if (!listed.listed) continue;
          names.add(name);
          const viewed = viewToolOf(
            name,
            listed.description,
            listed.inputSchema,
            listed.search,
            listed.outputSchema,
          );
          if (toolSet.scriptRuns) script.push(viewed);
          if (ceiling !== undefined && !ceiling.has(name)) continue;
          model.push(viewed);
          tools.push({
            systemType,
            bin,
            name,
            inputSchema: listed.inputSchema,
          });
        }
      }
      const view = providerViewOf({
        setKind: toolSet.kind.startsWith('compact') ? 'compact' : 'core',
        registered: { model, script },
        may: () => true,
        ceiling: ceiling !== undefined,
        sessionKeys: undefined,
        nestingDepth: undefined,
        systemKind: statedSystemKind(systemType),
        codeRuns: statedCodeRuns(systemType),
      });
      const guideFacts = {
        pages: providers.flatMap((each) => each.guidePages?.(view) ?? []),
        cards: providers.flatMap((each) => each.toolCards?.(view) ?? []),
        scripts: providers.flatMap(
          (each) => each.scriptInterfaces?.(view) ?? [],
        ),
        view,
        // The binaries keep own guides and scripts.
        own: { guides: true, scripts: true },
      };
      // Compact's guide tools are HandlerHelp (its switch added beside
      // every profile but full) and FindScript (spec §7).
      const guides =
        view.setKind === 'compact'
          ? compactGuideToolsGroup(context, guideFacts, undefined)
          : guideToolsGroup(context, guideFacts);
      for (const { toolDefinition } of guides?.getHandlers() ?? []) {
        const name = toolDefinition.name;
        if (ceiling !== undefined && !ceiling.has(name)) continue;
        tools.push({
          systemType,
          bin,
          name,
          inputSchema: toolDefinition.inputSchema,
        });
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
