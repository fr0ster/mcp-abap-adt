/**
 * Every tool of the core and of the compact family, read from the sets the
 * launchers serve, over both transports and both kinds of system. The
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
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  setProviderView,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import {
  type Family,
  familyOf,
  type ToolFamily,
} from '../../guides/src/makeProfiles';

/** The views of `set` on every transport and kind of system. */
function viewsOf(set: ToolSet): ProviderView[] {
  return (['stdio', 'http'] as const).flatMap((transport) =>
    (['onprem', 'cloud'] as const).map((systemType) =>
      setProviderView(
        set,
        transport,
        { dataTools: true },
        {
          resourceTools: true,
          scriptRuns: true,
          sessionKeys: 16,
          nestingDepth: 1,
          systemType,
        },
      ),
    ),
  );
}

/** The tools of `name`, the whole set beside the set `ro`. */
export function toolFamily(name: Family): ToolFamily {
  return name === 'core'
    ? familyOf(name, viewsOf(fullToolSet), viewsOf(fullReadOnlyToolSet))
    : familyOf(
        name,
        viewsOf(
          compactToolSetOf({
            readOnly: compactReadOnlyEntries,
            data: compactDataEntries,
            modify: compactModifyEntries,
          }),
        ),
        viewsOf(
          compactReadOnlyToolSetOf({
            readOnly: compactReadOnlyEntries,
            data: compactDataEntries,
            run: compactRunEntries,
          }),
        ),
      );
}
