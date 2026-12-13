/**
 * The family of the tool set a server instance serves, read from its
 * registry when the instance is constructed (`toolSetKind` of
 * `BaseMcpServer`): what its `instructions` name (spec §5) — the declared
 * `ToolSet`'s family on a registry `registryOf` built; else not stated.
 */
import {
  CompositeHandlersRegistry,
  type IHandlersRegistry,
} from '@mcp-abap-adt/lib/handlers';

export function toolSetKindOf(
  registry: IHandlersRegistry,
): 'core' | 'compact' | undefined {
  return registry instanceof CompositeHandlersRegistry
    ? registry.toolSetKind()
    : undefined;
}
