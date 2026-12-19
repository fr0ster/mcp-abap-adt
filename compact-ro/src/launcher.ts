/**
 * `mcp-abap-adt-compact-ro` — the read-only compact tool set over stdio.
 *
 * The runtime's stdio `main` (`@mcp-abap-adt/server-runtime/stdio`, the one
 * `mcp-abap-adt` runs) with `compactReadOnlyToolSetOf` over the half that
 * changes nothing, and this command's name and version. Nothing else: core's
 * table, credentials, cancellation, failures and shutdown. The package depends
 * on lib, the runtime, background-runs-memory, responsible-rules and the
 * read-only half, never on another binary package.
 *
 * **Why a package of its own:** the binary fixes the tool set (the owner's
 * decision), and a user installs only what they need. The tools
 * that change development objects are `mcp-abap-adt-compact`'s.
 */
import { compactRunEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { packageManifestOf, processEdges } from '@mcp-abap-adt/lib/config';
import {
  compactReadOnlyToolSetOf,
  type ToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import {
  main as coreMain,
  type StdioLauncherEdges,
} from '@mcp-abap-adt/server-runtime/stdio';

/**
 * The read-only compact tool set: the reads, the runs, the debugger and the
 * leftover-session list and logoff. Nothing that changes a development object.
 */
export const readOnlyToolSet: ToolSet = compactReadOnlyToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  run: compactRunEntries,
});

/**
 * THIS package's manifest, read by its shape (`packageManifestOf`). `require`,
 * not a file read: a bundler (the portable build) inlines it.
 */
const MANIFEST = packageManifestOf(require('../package.json'));

/** THIS package's version, for `--version` and `initialize`. */
export const COMPACT_RO_VERSION: string = MANIFEST.version;

/** THIS package's name, from the same manifest: what a second copy of lib asks to reinstall. */
export const COMPACT_RO_PACKAGE: string = MANIFEST.name;

export function main(
  edges: StdioLauncherEdges = processEdges(),
): Promise<void> {
  return coreMain(
    {
      toolSet: readOnlyToolSet,
      program: 'mcp-abap-adt-compact-ro',
      version: COMPACT_RO_VERSION,
      packageName: COMPACT_RO_PACKAGE,
    },
    edges,
  );
}
