/**
 * `mcp-abap-adt-compact-http` — the compact tool set over Streamable HTTP.
 *
 * The runtime's Streamable HTTP `main` with `compactToolSets` — the two halves' entry
 * builders composed by lib's `compactToolSetsOf` — and this command's name and
 * version. Nothing else: http's table, and
 * http's credentials, cancellation, failures and shutdown. The launcher is
 * `@mcp-abap-adt/server-runtime/http`'s; the package depends on lib, the runtime,
 * background-runs-memory, responsible-rules and the two halves, never on another binary package.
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
  type LauncherEdges,
  packageManifestOf,
  processEdges,
} from '@mcp-abap-adt/lib/config';
import {
  compactToolSetsOf,
  type ToolSet,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import { main as httpMain } from '@mcp-abap-adt/server-runtime/http';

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
 * THIS package's manifest, read by its shape (`packageManifestOf`). `require`,
 * not a file read: a bundler (the portable build) inlines it.
 */
const MANIFEST = packageManifestOf(require('../package.json'));

/** THIS package's version, for `--version` and `initialize`. */
export const COMPACT_HTTP_VERSION: string = MANIFEST.version;

/** THIS package's name, from the same manifest: what a second copy of lib asks to reinstall. */
export const COMPACT_HTTP_PACKAGE: string = MANIFEST.name;

export function main(
  edges: LauncherEdges = processEdges(),
): ReturnType<typeof httpMain> {
  return httpMain(
    {
      toolSet: compactToolSets,
      program: 'mcp-abap-adt-compact-http',
      version: COMPACT_HTTP_VERSION,
      packageName: COMPACT_HTTP_PACKAGE,
    },
    edges,
  );
}
