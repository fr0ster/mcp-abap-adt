/**
 * `mcp-abap-adt-compact` — the compact tool set over stdio.
 *
 * The same server as `mcp-abap-adt`, a different decomposition of its tool
 * list: the runtime's stdio `main` (`@mcp-abap-adt/server-runtime/stdio`, the one
 * `mcp-abap-adt` runs) with `compactToolSets` — the two halves' entry builders
 * composed by lib's `compactToolSetsOf` — and this command's name and version.
 * Nothing else: core's table, core's
 * destination, credentials, cancellation, failures and shutdown. The package
 * depends on lib, the runtime,
 * background-runs-memory, responsible-rules and the two halves, never on another binary
 * package.
 *
 * **Why a command at all**, rather than a flag on the first one: the host this is
 * for cannot build a retrieval pipeline and must be handed a tool list short by
 * construction. `--set` chooses what may change, `--profile` what the model
 * sees.
 */
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { packageManifestOf, processEdges } from '@mcp-abap-adt/lib/config';
import {
  compactToolSetsOf,
  type ToolSet,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import {
  main as coreMain,
  type StdioLauncherEdges,
} from '@mcp-abap-adt/server-runtime/stdio';

/** Compact's two sets: `--set` chooses one, `--profile` what the model sees of it. */
export const compactToolSets: ToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

/** The compact set `rw`: every compact tool. */
export const compactToolSet: ToolSet = compactToolSets.rw;

/**
 * THIS package's manifest, read by its shape (`packageManifestOf`) — never
 * core's: a version that belongs to a different package reads as the truth
 * (13.0.0 shipped that defect in the other direction). `require`, not a file
 * read: a bundler (the portable build) inlines it.
 */
const MANIFEST = packageManifestOf(require('../package.json'));

/** THIS package's version, for `--version` and `initialize`. */
export const COMPACT_VERSION: string = MANIFEST.version;

/** THIS package's name, from the same manifest: what a second copy of lib asks to reinstall. */
export const COMPACT_PACKAGE: string = MANIFEST.name;

export function main(
  edges: StdioLauncherEdges = processEdges(),
): Promise<void> {
  return coreMain(
    {
      toolSet: compactToolSets,
      program: 'mcp-abap-adt-compact',
      version: COMPACT_VERSION,
      packageName: COMPACT_PACKAGE,
    },
    edges,
  );
}
