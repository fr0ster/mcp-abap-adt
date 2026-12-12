/**
 * `mcp-abap-adt-tiny-http-ro` — the read-only tiny tool set over Streamable HTTP.
 *
 * The runtime's Streamable HTTP `main` with `tinyHttpReadOnlyToolSet`, and this command's name and
 * version. Nothing else: http's table, credentials, cancellation, failures and
 * shutdown. The set carries its model ceiling (`SCRIPT_MODEL_CEILING_HTTP`), which the
 * launcher applies: the model sees the script runs and the resources and the long session,
 * whatever the lists say; scripts reach the read-only set under allow / deny. The package
 * depends on lib, the runtime, background-runs-memory, script-runs,
 * responsible-rules, never on another binary package.
 *
 * **Why a package of its own:** the binary fixes the tool set (the owner's
 * decision), and a user installs only what they need.
 */
import {
  type LauncherEdges,
  packageManifestOf,
  processEdges,
} from '@mcp-abap-adt/lib/config';
import {
  type ToolSet,
  tinyHttpReadOnlyToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { main as httpMain } from '@mcp-abap-adt/server-runtime/http';

/**
 * The read-only tiny set: `fullReadOnlyToolSet`'s groups under a fixed model ceiling.
 */
export const toolSet: ToolSet = tinyHttpReadOnlyToolSet;

/**
 * THIS package's manifest, read by its shape (`packageManifestOf`). `require`,
 * not a file read: a bundler (the portable build) inlines it.
 */
const MANIFEST = packageManifestOf(require('../package.json'));

/** THIS package's version, for `--version` and `initialize`. */
export const TINY_HTTP_RO_VERSION: string = MANIFEST.version;

/** THIS package's name, from the same manifest: what a second copy of lib asks to reinstall. */
export const TINY_HTTP_RO_PACKAGE: string = MANIFEST.name;

export function main(
  edges: LauncherEdges = processEdges(),
): ReturnType<typeof httpMain> {
  return httpMain(
    {
      toolSet,
      program: 'mcp-abap-adt-tiny-http-ro',
      version: TINY_HTTP_RO_VERSION,
      packageName: TINY_HTTP_RO_PACKAGE,
    },
    edges,
  );
}
