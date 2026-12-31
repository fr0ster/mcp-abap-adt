/**
 * Per-object HIGH-LEVEL version-history tools (#30).
 *
 * For each versioned object_type this factory builds a pair of tools that
 * mirror the existing high-level Get<X> accessor (e.g. GetClass → GetClassVersions
 * / GetClassVersionSource), so development (HighLevel) clients can read version
 * history without the generic tools. The readonly group serves the same
 * tools, so the read-only sets read them too.
 *
 *   Get<Display>Versions       — version history of that object.
 *   Get<Display>VersionSource  — source of one version, by its number.
 *   Get<Display>VersionDiff    — two versions compared, by their numbers.
 *
 * All delegate to the SAME reads the generic ReadOnly handlers use
 * (resolveVersionedObject, versionContent), so the wire behaviour is identical. The generic GetObjectVersions/GetObjectVersionSource
 * (ReadOnly group) stay beside these per-type equivalents.
 */

import * as z from 'zod';
import type {
  VersionedKind,
  VersionSourceKind,
} from '../../../lib/adtProjections';
import { answerFailure, type McpResult } from '../../../lib/answer';
import { adtClientOf } from '../../../lib/clients';
import {
  toolDescription,
  versionHistoryReader,
  versionSourceReader,
} from '../../../lib/description';
import type {
  HandlerContext,
  SapEnvironment,
  ToolArgs,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { moduleGroupOf } from '../../../lib/strategies/functionModuleGroup';
import { asError } from '../../../lib/thrownValue';
import { return_error, return_response } from '../../../lib/utils';
import {
  answerVersionDiff,
  versionDiffParts,
} from '../readonly/handleGetObjectVersionDiff';
import { answerVersionSource } from '../readonly/handleGetObjectVersionSource';
import {
  isListOnly,
  listOnlyNote,
  readVersions,
  resolveVersionedObject,
  shownVersion,
} from '../readonly/resolveVersionedObject';
import {
  VERSION_ID_FIELD,
  VERSION_IDS_SHAPE,
  type VersionedName,
} from '../readonly/versionContent';

/**
 * A version tool's handler: the arguments as its schema parses them — the
 * name parameter is the type's own (`nameParam`), so the keys are known
 * only per row, and each is read as a value of unknown shape.
 */
type RawHandler = (
  context: HandlerContext,
  args: ToolArgs,
) => Promise<McpResult>;

export interface ObjectVersionToolEntry {
  toolDefinition: ToolDefinition;
  handler: RawHandler;
}

interface VersionedTypeRow<K extends VersionedKind> {
  /** The kind resolveVersionedObject reads: one of `VERSIONED_ROUTES`. */
  object_type: K;
  /** PascalCase display matching the existing high-level Get<Display> tool. */
  display: string;
  /** The natural name input param (e.g. class_name) — required on the Versions tool. */
  nameParam: string;
  /** Human label used in descriptions (e.g. "ABAP class", "CDS view"). */
  label: string;
  /** A sentence appended to each version tool's description, when the type needs one. */
  note?: string;
  /** What the object read is on some system, said in its version tools' purpose. */
  aside?: string;
  /** Environments — MUST match this type's existing high-level Get<X> TOOL_DEFINITION. */
  available_in?: readonly SapEnvironment[];
}

/**
 * One row per versioned object_type. `available_in` is copied from each type's
 * existing high-level Get<X> handler (src/handlers/<type>/high/handleGet<X>.ts).
 *
 * Only object types whose adt-clients handler implements version history
 * (IAdtSourceObject) appear here — same supported set as VERSIONED_OBJECT_TYPES
 * in resolveVersionedObject. Non-versioned lockable types (function_group,
 * domain, data_element, package) are deliberately excluded: their
 * getVersions/getVersionSource throw "not supported", so per-type version tools
 * for them would always error.
 */
export const VERSIONED_TYPES: VersionedTypeRow<VersionSourceKind>[] = [
  {
    object_type: 'class',
    display: 'Class',
    nameParam: 'class_name',
    label: 'ABAP class',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'program',
    display: 'Program',
    nameParam: 'program_name',
    label: 'ABAP program',
    note: "On ABAP Cloud, the programs are SAP's standard programs.",
    aside: "on ABAP Cloud one of SAP's standard programs",
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'interface',
    display: 'Interface',
    nameParam: 'interface_name',
    label: 'ABAP interface',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'function_module',
    display: 'FunctionModule',
    nameParam: 'function_module_name',
    label: 'ABAP function module',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'table',
    display: 'Table',
    nameParam: 'table_name',
    label: 'ABAP table',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'structure',
    display: 'Structure',
    nameParam: 'structure_name',
    label: 'ABAP structure',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'ddl',
    display: 'Ddl',
    nameParam: 'ddl_name',
    label: 'CDS view',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'behavior_definition',
    display: 'BehaviorDefinition',
    nameParam: 'behavior_definition_name',
    label: 'RAP behavior definition',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'metadata_extension',
    display: 'MetadataExtension',
    nameParam: 'metadata_extension_name',
    label: 'CDS metadata extension',
    available_in: ['onprem', 'cloud'],
  },
  {
    object_type: 'type_group',
    display: 'TypeGroup',
    nameParam: 'type_group_name',
    label: 'ABAP type group',
    available_in: ['onprem', 'cloud'],
  },
];

/**
 * The versioned types whose version list SAP serves and whose version source
 * it refuses: the table type (403 "Request version for TTYP is not
 * supported", measured on premise 2026-11-01 and on ABAP cloud 2026-11-02).
 * Each gets its Versions tool alone.
 */
export const LIST_ONLY_VERSIONED_TYPES: VersionedTypeRow<
  Exclude<VersionedKind, VersionSourceKind>
>[] = [
  {
    object_type: 'table_type',
    display: 'TableType',
    nameParam: 'table_type_name',
    label: 'ABAP table type',
    available_in: ['onprem', 'cloud'],
  },
];

/** The object a version tool reads, with its article: `an ABAP class`. */
function objectOf(row: VersionedTypeRow<VersionedKind>): string {
  const article = row.label.startsWith('ABAP') ? 'an' : 'a';
  return `${article} ${row.label}${row.aside === undefined ? '' : `, ${row.aside}`}`;
}

/**
 * A function module's group, optional: one instance for every build of the
 * tools, as the tools' other fields are plain values (an optional field
 * carries its own `unwrap`, so a field built per call would make two builds
 * of one definition differ).
 */
const FUNCTION_GROUP_FIELD = z
  .string()
  .optional()
  .describe(
    'Owning function group name. Optional: without it, the group the repository search names is read.',
  );

function buildVersionsTool(
  row: VersionedTypeRow<VersionedKind>,
): ObjectVersionToolEntry {
  const isFm = row.object_type === 'function_module';
  const inputSchema = z.object(nameShape(row));

  const toolDefinition: ToolDefinition = {
    name: `Get${row.display}Versions`,
    ...(row.available_in ? { available_in: row.available_in } : {}),
    description: toolDescription(versionHistoryReader(objectOf(row))),
    inputSchema,
  };

  const handler: RawHandler = async (context, args) => {
    const { connection, logger } = context;
    try {
      const name = args?.[row.nameParam];
      if (!name) {
        return return_error(new Error(`${row.nameParam} is required`));
      }
      let functionGroupName = isFm ? args?.function_group_name : undefined;
      if (isFm && !functionGroupName) {
        // Without a group, the one SAP's repository search names (one search).
        const found = await moduleGroupOf(context, String(name), undefined);
        if (!found.ok) return answerFailure(found.getError());
        functionGroupName = found.getResult().value;
      }

      const client = adtClientOf(connection, logger);
      let resolved: ReturnType<typeof resolveVersionedObject>;
      try {
        resolved = resolveVersionedObject(
          client,
          row.object_type,
          String(name),
          functionGroupName ? String(functionGroupName) : undefined,
        );
      } catch (e) {
        return return_error(asError(e));
      }

      try {
        const { versions } = await readVersions(resolved);
        return return_response({
          data: JSON.stringify({
            success: true,
            object_type: row.object_type,
            object_name: String(name).toUpperCase(),
            ...(isListOnly(row.object_type)
              ? { note: listOnlyNote(context, row.object_type, String(name)) }
              : {}),
            versions: versions.map(shownVersion),
          }),
        });
      } catch (error) {
        return return_error(asError(error));
      }
    } catch (error) {
      return return_error(error);
    }
  };

  return { toolDefinition, handler };
}

/** The arguments naming the object of `row`: its own name, and a function module's group. */
function nameShape(row: VersionedTypeRow<VersionedKind>) {
  return {
    [row.nameParam]: z.string().describe(`${row.label} name.`),
    ...(row.object_type === 'function_module'
      ? { function_group_name: FUNCTION_GROUP_FIELD }
      : {}),
  };
}

/** The object of `row` the arguments name; `undefined` where they name none. */
function namedBy(
  row: VersionedTypeRow<VersionSourceKind>,
  args: ToolArgs,
): VersionedName | undefined {
  const name = args?.[row.nameParam];
  if (!name) return undefined;
  const group =
    row.object_type === 'function_module'
      ? args?.function_group_name
      : undefined;
  return {
    object_type: row.object_type,
    object_name: String(name),
    ...(group ? { function_group_name: String(group) } : {}),
  };
}

function buildVersionSourceTool(
  row: VersionedTypeRow<VersionSourceKind>,
): ObjectVersionToolEntry {
  const toolDefinition: ToolDefinition = {
    name: `Get${row.display}VersionSource`,
    ...(row.available_in ? { available_in: row.available_in } : {}),
    description: toolDescription(versionSourceReader(objectOf(row))),
    inputSchema: z.object({
      ...nameShape(row),
      version_id: VERSION_ID_FIELD,
    }),
  };

  const handler: RawHandler = async (context, args) => {
    const named = namedBy(row, args);
    const version_id = args?.version_id;
    if (named === undefined || !version_id) {
      return return_error(
        new Error(`${row.nameParam} and version_id are required`),
      );
    }
    return answerVersionSource(
      toolDefinition.name,
      context,
      named,
      String(version_id),
    );
  };

  return { toolDefinition, handler };
}

function buildVersionDiffTool(
  row: VersionedTypeRow<VersionSourceKind>,
): ObjectVersionToolEntry {
  const toolDefinition: ToolDefinition = {
    name: `Get${row.display}VersionDiff`,
    ...(row.available_in ? { available_in: row.available_in } : {}),
    description: toolDescription(versionDiffParts(`the same ${row.label}`)),
    inputSchema: z.object({
      ...nameShape(row),
      ...VERSION_IDS_SHAPE,
    }),
  };

  const handler: RawHandler = async (context, args) => {
    const named = namedBy(row, args);
    const version_id_from = args?.version_id_from;
    const version_id_to = args?.version_id_to;
    if (named === undefined || !version_id_from || !version_id_to) {
      return return_error(
        new Error(
          `${row.nameParam}, version_id_from and version_id_to are required`,
        ),
      );
    }
    return answerVersionDiff(
      toolDefinition.name,
      context,
      named,
      String(version_id_from),
      String(version_id_to),
    );
  };

  return { toolDefinition, handler };
}

/**
 * Build the 28 high-level per-object version tools: {Versions, VersionSource,
 * VersionDiff} for each of the 9 types with a version source, and Versions
 * alone for each list-only type. The handlers take (context, args); the
 * registering group wraps each with withContext.
 */
export function buildObjectVersionTools(): ObjectVersionToolEntry[] {
  const entries: ObjectVersionToolEntry[] = [];
  for (const row of VERSIONED_TYPES) {
    entries.push(buildVersionsTool(row));
    entries.push(buildVersionSourceTool(row));
    entries.push(buildVersionDiffTool(row));
  }
  for (const row of LIST_ONLY_VERSIONED_TYPES) {
    entries.push(buildVersionsTool(row));
  }
  return entries;
}
