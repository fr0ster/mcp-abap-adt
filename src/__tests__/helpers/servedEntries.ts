/**
 * The entries a system kind serves, by tool name: the full and the compact
 * tool sets over both transports, each tool once, kept when it is listed for
 * the kind's stated environment.
 *
 * Shared by the pin harness (`pinCases.ts`, which re-exports it for the
 * pin suites) and the live files (`integration/helpers/live.ts`), so it
 * imports no test runner (D27) and reaches no global beyond node's types.
 */
import { compactToolSet } from '../../../compact/src/launcher';
import { CompactResourceHandlersGroup } from '../../lib/compact/resourceTools';
import type { HandlerEntry } from '../../lib/handlers/interfaces';
import { noConnectionContext } from '../../lib/handlers/registry/expositionRegistry';
import { listedTool, statedEnvironment } from '../../lib/listedTool';
import { ResourceHandlersGroup } from '../../lib/resources/group';
import { fullToolSet } from '../../lib/toolSet';
import type { SystemKind } from './servedTools';

/** The tools a variant serves through their entries, by name. */
const entriesByVariant = new Map<
  SystemKind,
  ReadonlyMap<string, HandlerEntry>
>();

export function servedEntries(
  variant: SystemKind,
): ReadonlyMap<string, HandlerEntry> {
  const known = entriesByVariant.get(variant);
  if (known !== undefined) return known;
  const environment = statedEnvironment(variant);
  const entries = new Map<string, HandlerEntry>();
  const context = noConnectionContext();
  for (const group of [
    new ResourceHandlersGroup(context),
    new CompactResourceHandlersGroup(context),
  ]) {
    for (const entry of group.getHandlers()) {
      entries.set(entry.toolDefinition.name, entry);
    }
  }
  for (const toolSet of [fullToolSet, compactToolSet]) {
    for (const transport of ['stdio', 'http'] as const) {
      for (const group of toolSet.groups(context, transport, {
        dataTools: true,
      })) {
        for (const entry of group.getHandlers()) {
          const name = entry.toolDefinition.name;
          if (entries.has(name)) continue;
          if (listedTool(entry.toolDefinition, environment).listed) {
            entries.set(name, entry);
          }
        }
      }
    }
  }
  entriesByVariant.set(variant, entries);
  return entries;
}
