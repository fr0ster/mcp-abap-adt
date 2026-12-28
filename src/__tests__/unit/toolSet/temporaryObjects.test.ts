/**
 * `--allow-workaround` on the sets (`served.temporaryObjects`): the
 * set `ro` adds the class writing tools to the script view alone, each
 * marked `temporaryObject`, so the model's view never holds them and a
 * script's call of one is judged by the temporary objects' rule. Without
 * the permission neither view of `ro` holds them; `rw` serves them to both
 * as it always did, unmarked.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  isWriteRead,
  WRITE_ACTIONS,
} from '../../../lib/compact/write/definitions';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import {
  TEMPORARY_LINK_TOOLS,
  TEMPORARY_OBJECT_TOOLS,
} from '../../../lib/scriptRuns/temporaryObjects';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf,
  type ToolSet,
} from '../../../lib/toolSet';

const halves = {
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
};

const SETS: ReadonlyArray<{
  readonly name: string;
  readonly ro: ToolSet;
  readonly rw: ToolSet;
  readonly tools: readonly string[];
}> = [
  {
    name: 'core',
    ro: fullReadOnlyToolSet,
    rw: fullToolSet,
    tools: TEMPORARY_OBJECT_TOOLS.core,
  },
  {
    name: 'compact',
    ro: compactReadOnlyToolSetOf(halves),
    rw: compactToolSetOf(halves),
    tools: TEMPORARY_OBJECT_TOOLS.compact,
  },
];

/** Each entry of `groups` by name, with whether it is marked. */
function marks(groups: readonly IHandlerGroup[] | undefined) {
  const named = new Map<string, boolean>();
  for (const group of groups ?? []) {
    for (const entry of group.getHandlers()) {
      named.set(entry.toolDefinition.name, entry.temporaryObject === true);
    }
  }
  return named;
}

/**
 * Whether `groups` serve `tool` with a write: an entry of it that takes an
 * action no read is (HandlerWrite's read half, served under ro, takes none),
 * or any entry of a tool without actions.
 */
function servesWrite(
  groups: readonly IHandlerGroup[] | undefined,
  tool: string,
): boolean {
  return (groups ?? [])
    .flatMap((group) => group.getHandlers())
    .filter((entry) => entry.toolDefinition.name === tool)
    .some((entry) => {
      const action = entry.toolDefinition.inputSchema.shape.action;
      // A tool without actions writes whole; else an action no read is.
      return (
        action === undefined ||
        WRITE_ACTIONS.some(
          (each) => !isWriteRead(each) && action.safeParse(each).success,
        )
      );
    });
}

describe('the sets with and without --allow-workaround', () => {
  for (const set of SETS) {
    it(`${set.name} ro: the class writing tools reach the script view alone, marked`, () => {
      const registry = registryOf(set.ro, 'stdio', {
        dataTools: false,
        temporaryObjects: true,
      });
      const model = marks(registry.getHandlerGroups());
      const script = marks(registry.getScriptHandlerGroups());
      for (const tool of set.tools) {
        assert.equal(
          servesWrite(registry.getHandlerGroups(), tool),
          false,
          `${tool} in the model's view`,
        );
        assert.equal(script.get(tool), true, `${tool} not marked for scripts`);
      }
      // Nothing else is marked.
      assert.equal(
        [...script.values()].filter((marked) => marked).length,
        set.tools.length,
      );
    });

    it(`${set.name} ro without the permission: neither view holds them`, () => {
      const registry = registryOf(set.ro, 'stdio', { dataTools: false });
      for (const tool of set.tools) {
        assert.equal(servesWrite(registry.getHandlerGroups(), tool), false);
        assert.equal(
          servesWrite(
            registry.getScriptHandlerGroups() ?? registry.getHandlerGroups(),
            tool,
          ),
          false,
        );
      }
    });

    it(`${set.name} rw: served to both as always, unmarked`, () => {
      const registry = registryOf(set.rw, 'stdio', {
        dataTools: false,
        temporaryObjects: true,
      });
      const model = marks(registry.getHandlerGroups());
      for (const tool of set.tools) assert.equal(model.get(tool), false);
      assert.equal(registry.getScriptHandlerGroups(), undefined);
    });
  }
});

/** Whether `groups` serve `tool` able to link: a tool without actions, or one whose `action` takes `link`. */
function servesLink(
  groups: readonly IHandlerGroup[] | undefined,
  tool: string,
): boolean {
  return (groups ?? [])
    .flatMap((group) => group.getHandlers())
    .filter((entry) => entry.toolDefinition.name === tool)
    .some((entry) => {
      const action = entry.toolDefinition.inputSchema.shape.action;
      return action === undefined || action.safeParse('link').success;
    });
}

const LINK_SETS = [
  { name: 'core', ro: SETS[0]?.ro, tools: TEMPORARY_LINK_TOOLS.core },
  { name: 'compact', ro: SETS[1]?.ro, tools: TEMPORARY_LINK_TOOLS.compact },
] as const;

describe('the temporary links of --allow-workaround on ABAP Cloud (served.temporaryLinks)', () => {
  for (const set of LINK_SETS) {
    it(`${set.name} ro: the link and unlink tools reach the script view alone, marked`, () => {
      assert.ok(set.ro !== undefined);
      const registry = registryOf(set.ro, 'stdio', {
        dataTools: false,
        temporaryLinks: true,
      });
      const script = marks(registry.getScriptHandlerGroups());
      for (const tool of set.tools) {
        assert.equal(
          servesLink(registry.getHandlerGroups(), tool),
          false,
          `${tool} links in the model's view`,
        );
        assert.equal(
          servesLink(registry.getScriptHandlerGroups(), tool),
          true,
          `${tool} does not link in the script view`,
        );
        assert.equal(script.get(tool), true, `${tool} not marked for scripts`);
      }
      // Nothing else is marked: no class writing tool without temporaryObjects.
      assert.equal(
        [...script.values()].filter((marked) => marked).length,
        set.tools.length,
      );
    });

    it(`${set.name} ro without it: no view links`, () => {
      assert.ok(set.ro !== undefined);
      const registry = registryOf(set.ro, 'stdio', { dataTools: false });
      for (const tool of set.tools) {
        assert.equal(servesLink(registry.getHandlerGroups(), tool), false);
        assert.equal(
          servesLink(
            registry.getScriptHandlerGroups() ?? registry.getHandlerGroups(),
            tool,
          ),
          false,
        );
      }
    });
  }
});
