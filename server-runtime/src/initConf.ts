/**
 * `--init-conf <name>` (owner, 2026-12-22): a binary writes its config file
 * — every setting it reads from one, commented out, with its action
 * catalogue and what the shipped scripts call over RFC and read — into
 * `<folder>/conf/<name>.yaml`, the folder it keeps `sessions/` and
 * `service-keys/` in (`getPlatformPaths`), and exits; a start then names it
 * `--conf @<name>`. Answered before anything else is read, like `--help`.
 */

import {
  type ConfLibraryScript,
  type ConfTemplate,
  type ConfWritten,
  confStartCommand,
  initConfText,
  type LauncherEdges,
  ParameterRefusal,
  type ParameterTable,
  refuseRemovedParameters,
  writeInitConf,
} from '@mcp-abap-adt/lib/config';
import { actionCatalogue, type ToolSets } from '@mcp-abap-adt/lib/tool-set';
import { shippedLibrary } from '@mcp-abap-adt/script-library';
import { getPlatformPaths } from './platformPaths.js';

/** The CLI form. */
export const INIT_CONF_CLI = '--init-conf';

/** The CLI form of the folder of the stores, where a binary has one. */
const AUTH_BROKER_PATH_CLI = '--auth-broker-path';

/**
 * The value of `name` in `argv` (`name=<v>` or `name <v>`), `undefined`
 * where it is not given; `null` where it is given without a value.
 */
function cliValue(
  argv: readonly string[],
  name: string,
): string | null | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
    if (arg === name) {
      const next = argv[index + 1];
      return next === undefined || next.startsWith('-') ? null : next;
    }
  }
  return undefined;
}

/**
 * The folder a binary keeps its stores and configs in: `--auth-broker-path`
 * where `table` reads it and it is given, else `AUTH_BROKER_PATH`, else the
 * platform's (`~/.config/mcp-abap-adt`, `Documents/mcp-abap-adt`).
 */
export function confFolder(
  table: ParameterTable,
  argv: readonly string[],
): string {
  return confFolderOf(table, argv).folder;
}

/**
 * The folder of the configs, and whether a form named it — the CLI's
 * `--auth-broker-path` or `AUTH_BROKER_PATH` — rather than the platform.
 */
function confFolderOf(
  table: ParameterTable,
  argv: readonly string[],
): { readonly folder: string; readonly named: boolean } {
  const reads = table.rows.some((row) => row.cli === AUTH_BROKER_PATH_CLI);
  const given = reads ? cliValue(argv, AUTH_BROKER_PATH_CLI) : undefined;
  const folder = getPlatformPaths(given ?? undefined)[0];
  if (folder === undefined) {
    throw new ParameterRefusal(
      `${INIT_CONF_CLI}: the folder of the configs cannot be found`,
    );
  }
  const named =
    (given !== undefined && given !== null && given !== '') ||
    (process.env.AUTH_BROKER_PATH ?? '').trim() !== '';
  return { folder, named };
}

/**
 * The shipped library's scripts as the config file lists them: one per
 * `<group>/<name>` (the copies of both families declare the same), with
 * what each calls over RFC and the tables it reads.
 */
export function libraryForConf(): readonly ConfLibraryScript[] {
  const listed = new Map<string, ConfLibraryScript>();
  for (const { group, name, header } of shippedLibrary().scripts) {
    const script = `${group}/${name}`;
    if (listed.has(script)) continue;
    listed.set(script, {
      script,
      purpose: header.purpose,
      modules: [
        ...header.rfc.map((module) => ({ name: module, optional: false })),
        ...header.rfcWhenAllowed.map((module) => ({
          name: module,
          optional: true,
        })),
      ].map((module) => ({
        ...module,
        writes: header.rfcWrites.includes(module.name),
      })),
      tables: header.tables,
    });
  }
  return [...listed.values()];
}

/** What a binary writes its config from. */
export interface InitConfAnswer {
  readonly table: ParameterTable;
  readonly version: string;
  readonly toolSet: ToolSets;
}

/** The binary's config file as `written` names it: one text for `--init-conf` and `--conf <path>`. */
export function confText(answer: InitConfAnswer, written: ConfWritten): string {
  return initConfText({
    table: answer.table,
    version: answer.version,
    written,
    catalogue: actionCatalogue(answer.toolSet, answer.table.served),
    library: libraryForConf(),
  });
}

/** What `--conf <path>` writes where no file is: the `--init-conf` text, for that path. */
export function confTemplate(answer: InitConfAnswer): ConfTemplate {
  return (path) => confText(answer, { by: 'conf', path });
}

/**
 * `--init-conf <name>`: the config written, one line to stderr, exit `0`;
 * a name that is none, a file already there, a folder that cannot be
 * written, or an argument the binary refuses (`--auth-broker-path` to an
 * HTTP binary, which keeps no stores: never ignored in silence), one line
 * and exit `1`. True when it was given — the launcher then stops.
 */
export function answerInitConf(
  edges: LauncherEdges,
  answer: InitConfAnswer,
): boolean {
  const name = cliValue(edges.argv, INIT_CONF_CLI);
  if (name === undefined) return false;
  try {
    if (name === null) {
      throw new ParameterRefusal(
        `${INIT_CONF_CLI} needs a value: ${INIT_CONF_CLI} <name>`,
      );
    }
    // What the binary refuses at a start, it refuses here: the CLI's forms.
    refuseRemovedParameters(answer.table, edges.argv, {});
    const { folder, named } = confFolderOf(answer.table, edges.argv);
    const written: ConfWritten = {
      by: 'init-conf',
      name,
      ...(named && { folder }),
    };
    const file = writeInitConf(folder, name, confText(answer, written));
    edges.stderr(
      `[MCP-CONFIG] Wrote ${file}: uncomment what you need, then start: ${confStartCommand(answer.table, written)}`,
    );
    edges.exit(0);
  } catch (error) {
    if (!(error instanceof ParameterRefusal)) throw error;
    edges.stderr(`[MCP] ${error.words}`);
    edges.exit(1);
  }
  return true;
}
