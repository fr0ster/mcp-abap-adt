/**
 * Every tool of the core and of the compact family, read from the sets the
 * launchers serve, over both transports and every system type. The
 * profiles are made from it (`scripts/generate-pieces.ts`), and their tests
 * compare with it.
 */
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  profileTools,
  setProviderView,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import {
  type Family,
  familyOf,
  type LaunchView,
  type ToolFamily,
} from '../../guides/src/makeProfiles';

/**
 * The launches of a family's set `rw` or `ro`, on every transport and system
 * type, each with the tools its server lists there.
 */
function launchesOf(set: 'rw' | 'ro', tools: ToolSet): LaunchView[] {
  return (['stdio', 'http'] as const).flatMap((transport) =>
    (['onprem', 'cloud', 'legacy'] as const).map((systemType) => {
      const view = setProviderView(
        tools,
        transport,
        { dataTools: true },
        {
          resourceTools: true,
          scriptRuns: true,
          sessionKeys: 16,
          nestingDepth: 1,
          systemType,
        },
      );
      const listed = profileTools(
        tools,
        transport,
        { dataTools: true },
        {
          resourceTools: true,
          guideTools: false,
          scriptRuns: true,
          systemType,
        },
        {},
      );
      return {
        set,
        transport,
        systemType,
        view: {
          ...view,
          modelTools: new Map(
            [...view.modelTools].filter(([name]) => listed.has(name)),
          ),
        },
      };
    }),
  );
}

/** The tools of `name`, the whole set beside the set `ro`. */
export function toolFamily(name: Family): ToolFamily {
  return name === 'core'
    ? familyOf(name, [
        ...launchesOf('rw', fullToolSet),
        ...launchesOf('ro', fullReadOnlyToolSet),
      ])
    : familyOf(name, [
        ...launchesOf(
          'rw',
          compactToolSetOf({
            readOnly: compactReadOnlyEntries,
            data: compactDataEntries,
            modify: compactModifyEntries,
          }),
        ),
        ...launchesOf(
          'ro',
          compactReadOnlyToolSetOf({
            readOnly: compactReadOnlyEntries,
            data: compactDataEntries,
            run: compactRunEntries,
          }),
        ),
      ]);
}
