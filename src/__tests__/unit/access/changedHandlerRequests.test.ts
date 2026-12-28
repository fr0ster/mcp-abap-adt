/**
 * The requests of every compact handler the access restrictions rebuild or
 * narrow (plan Task 12a), pinned as the base sent them.
 *
 * Each case calls the entry, as an embedder's raw call does, on the parity
 * stand-in (`parityConnection`: real adt-clients code, the requests
 * recorded), once per value of the tool's dispatching argument on each
 * variant, and records what was sent — method, URL with its query, headers,
 * body — and how the call ended. The expectation is
 * `tests/fixtures/tools/changed-handler-requests.json`, written from the
 * base before the definitions were rebuilt (`WRITE_CHANGED_HANDLER_REQUESTS=1
 * npm test -- <this file>`) and reviewed in its diff; every later change
 * must leave it equal.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import * as z from 'zod';
import { activateObjects } from '../../../../compact-modify/src/handlers/activateTargets';
import * as handlerWrite from '../../../../compact-modify/src/handlers/handleHandlerWrite';
import * as writeReads from '../../../../compact-readonly-entries/src/handlers/handleHandlerWriteReads';
import { handleCreateOnly } from '../../../handlers/common/low/handleCreateOnly';
import { handleDeleteOnly } from '../../../handlers/common/low/handleDeleteOnly';
import { handleUpdateUnderLock } from '../../../handlers/common/low/handleUpdateUnderLock';
import {
  COMPACT_CREATE,
  COMPACT_DELETE,
  COMPACT_UPDATE,
} from '../../../lib/adtProjections';
import { variantOf } from '../../../lib/clients';
import {
  isObjectTypeTool,
  memberTokens,
} from '../../../lib/compact/compactDescriptions';
import { isMessageClassType } from '../../../lib/compact/compactObjectTypes';
import {
  COMPACT_CREATE_TAKES,
  COMPACT_DELETE_TAKES,
  COMPACT_UPDATE_TAKES,
} from '../../../lib/compact/compactSchemas';
import { syntaxTypesOn } from '../../../lib/compact/test/definitions';
import { writeTypesOf } from '../../../lib/compact/write/definitions';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  schemaOn,
  type ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  activateArgsOf,
  callActivate,
  callLock,
  callWrite,
  type ObjectWrite,
  writeArgsOf,
} from '../../helpers/handlerWriteCalls';
import { holdingLockOf } from '../../helpers/heldLocks';
import { listedJson } from '../../helpers/listedJson';
import {
  type ParityRequest,
  parityConnection,
  parityRequests,
  silentLogger,
} from '../../helpers/lowToCompact';
import { setSystemContext } from '../../helpers/processSystemContext';
import { repositoryRoot } from '../../helpers/repoRoot';

const FIXTURE = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
  'changed-handler-requests.json',
);

const VARIANTS = ['onprem', 'cloud'] as const;
type Variant = (typeof VARIANTS)[number];

const LOCK_HANDLE = 'LOCK_HANDLE_PLACEHOLDER';

/** The holder HandlerRead's `parent_name` names, by the nested type. */
const READ_PARENT: Readonly<Record<string, string>> = {
  FUNCTION_MODULE: 'FUGR_A',
  MESSAGE_CLASS_MESSAGE: 'MSAG_A',
  PROGRAM_VARIANT: 'PROG_A',
};

/** The value each argument takes in every case that declares it. */
const VALUES: Readonly<Record<string, unknown>> = {
  object_name: 'OBJ_A',
  text_name: 'TEXT_A',
  text_object: 'VBBK',
  log_object: 'LOG_A',
  package_name: 'PKG_A',
  super_package: 'SUP_A',
  domain_name: 'DOMA_A',
  data_element_name: 'DTEL_A',
  table_name: 'TAB_A',
  structure_name: 'STRU_A',
  table_type_name: 'TTYP_A',
  ddl_name: 'DDL_A',
  service_definition_name: 'SRVD_A',
  service_binding_name: 'SRVB_A',
  class_name: 'CLAS_A',
  program_name: 'PROG_A',
  include_name: 'INCL_A',
  enhancement_name: 'IMPL_A',
  enhancement_spot: 'SPOT_A',
  interface_name: 'INTF_A',
  function_group_name: 'FUGR_A',
  function_module_name: 'FM_A',
  name: 'NAME_A',
  behavior_definition: 'BDEF_A',
  cds_view_name: 'DDLS_A',
  behavior_definition_name: 'BDEF_A',
  behavior_implementation_name: 'BIMP_A',
  metadata_extension_name: 'DDLX_A',
  root_entity: 'ROOT_A',
  superclass: 'SUPER_A',
  description: 'Description',
  transport_request: 'XXXK900001',
  transport_number: 'XXXK900001',
  run_id: 'RUN_A',
  lock_handle: LOCK_HANDLE,
  source_code: 'SOURCE',
  ddl_code: 'SOURCE',
  ddl_source: 'SOURCE',
  test_class_code: 'SOURCE',
  local_types_code: 'SOURCE',
  definitions_code: 'SOURCE',
  macros_code: 'SOURCE',
  test_class_source: 'SOURCE',
  implementation_code: 'SOURCE',
  service_name: 'SERVICE_A',
  message_class_name: 'MSAG_A',
  msgno: '001',
  msgtext: 'Text',
  adobe_form_name: 'AF_A',
};

/** Enum arguments a case takes, each at the first value its schema lists. */
const FIRST_OF_ENUM = new Set([
  'implementation_type',
  'binding_variant',
  'desired_publication_state',
]);

/** The value of an enum argument a tool takes as a free string. */
const ENUM_FREE: Readonly<Record<string, string>> = {
  implementation_type: 'managed',
  binding_variant: 'ODATA_V4_UI',
  desired_publication_state: 'published',
};

/** The tools whose dispatching argument is projected, and that argument. */
const PROJECTED: ReadonlyArray<readonly [string, string]> = [
  ['HandlerActivate', 'object_type'],
  ['HandlerTest', 'object_type'],
  ['HandlerCreate', 'object_type'],
  ['HandlerDelete', 'object_type'],
  ['HandlerDeletionCheck', 'object_type'],
  ['HandlerRead', 'object_type'],
  ['HandlerLock', 'object_type'],
  ['HandlerUpdate', 'object_type'],
  ['HandlerValidate', 'object_type'],
  ['HandlerRun', 'object_type'],
];

interface Case {
  readonly key: string;
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
}

/** What a case sent and how it ended. */
interface Recorded {
  readonly requests: ParityRequest[];
  readonly ended: string;
}

/**
 * HandlerWrite's actions (compact regroup, 2026-12-25), by the names the
 * record keeps: each case is HandlerWrite's call of the action, so the
 * requests recorded per name are the ones HandlerWrite sends.
 */
const WRITE_ROUTES: readonly HandlerEntry[] = [
  throughTarget(
    'HandlerCreate',
    'create',
    COMPACT_CREATE_TAKES,
    COMPACT_CREATE,
  ),
  throughTarget(
    'HandlerUpdate',
    'update',
    COMPACT_UPDATE_TAKES,
    COMPACT_UPDATE,
  ),
  throughTarget(
    'HandlerDelete',
    'delete',
    COMPACT_DELETE_TAKES,
    COMPACT_DELETE,
  ),
  throughCall('HandlerLock', 'lock', callLock, [
    'object_type',
    'object_name',
    'action',
    'lock_handle',
    'super_package',
    'function_group_name',
  ]),
  throughCall('HandlerActivate', 'activate', activateOrTarget, [
    'object_type',
    'object_name',
    'function_group_name',
    'object_adt_type',
    'parentName',
    'objects',
    'preaudit',
  ]),
  throughWrite('HandlerDeletionCheck', 'delete_check', []),
  throughWrite('HandlerValidate', 'validate', [
    'package_name',
    'super_package',
    'superclass',
    'description',
    'behavior_definition',
    'root_entity',
    'implementation_type',
    'service_definition_name',
    'service_binding_version',
  ]),
];

/**
 * HandlerWrite's activate, or — for a code its contract does not offer on
 * the call's kind (`PROG/I` on the cloud) — the activation's target alone,
 * as the record keeps it.
 */
function activateOrTarget(
  context: HandlerContext,
  args: Readonly<Record<string, unknown>>,
): ReturnType<HandlerEntry['call']> {
  return schemaOn(
    handlerWrite.TOOL_DEFINITION,
    variantOf(context.connection),
  ).safeParse(activateArgsOf(args)).success
    ? callActivate(context, args)
    : activateObjects(context, args as never);
}

/**
 * HandlerWrite's lock or activate under the record's `name` (no route of
 * its own since 26.6.0): its cases are the action's types on each kind,
 * each given the arguments the former route declared (`declared`), and the
 * call is HandlerWrite's (`callLock`, `callActivate` place them where
 * HandlerWrite takes them).
 */
function throughCall(
  name: string,
  action: 'lock' | 'activate',
  call: HandlerEntry['call'],
  declared: readonly string[],
): HandlerEntry {
  const inputSchema = z.object(
    Object.fromEntries(declared.map((field) => [field, z.string().optional()])),
  );
  const variant = (kind: Variant) => ({
    description: '',
    inputSchema,
    members: writeTypesOf(action, kind),
  });
  return {
    toolDefinition: {
      name,
      available_in: ['onprem', 'cloud'],
      description: '',
      inputSchema,
      variants: { onprem: variant('onprem'), cloud: variant('cloud') },
    },
    call,
  };
}

/**
 * A read HandlerWrite serves itself (no route of its own since 26.6.0),
 * kept under the name the record keeps: its cases are the action's types on
 * each kind, each given the arguments the former route took (`object_type`,
 * `object_name` and `taken`), and sent through HandlerWrite with `action`.
 */
function throughWrite(
  name: string,
  action: 'delete_check' | 'validate',
  taken: readonly string[],
): HandlerEntry {
  // Each field as HandlerWrite declares it: an enum's first value is what
  // the case gives (`implementation_type`).
  const shape = writeReads.TOOL_DEFINITION.inputSchema.shape;
  const inputSchema = z.object(
    Object.fromEntries(
      ['object_type', 'object_name', ...taken].map((field) => [
        field,
        Object.entries(shape).find(([name]) => name === field)?.[1] ??
          z.never(),
      ]),
    ),
  );
  const variant = (kind: Variant) => ({
    description: '',
    inputSchema,
    members: writeTypesOf(action, kind),
  });
  const write = defineTool(
    writeReads.TOOL_DEFINITION,
    writeReads.handleHandlerWriteReads,
  );
  return {
    toolDefinition: {
      name,
      available_in: ['onprem', 'cloud'],
      description: '',
      inputSchema,
      variants: { onprem: variant('onprem'), cloud: variant('cloud') },
    },
    call: (context, args) => write.call(context, { ...args, action }),
  };
}

/**
 * HandlerWrite's `action` under the record's `name`: a case names its
 * object as the type's target reads it, the arguments the type takes
 * (`takes`) listed per kind over `members`, and the call is HandlerWrite's
 * (`callWrite` places the name in `object_name`). The unit tests, which
 * HandlerWrite does not write (D5), go to the target alone; so does a case
 * that names no object (a type group's: no value for its name), which
 * HandlerWrite's contract refuses before its target, as its own tests pin
 * (`object_name is required for <action>`): the record keeps the target's
 * refusal.
 */
function throughTarget(
  name: string,
  action: ObjectWrite,
  takes: {
    readonly every: readonly string[];
    readonly members: {
      readonly [member: string]: readonly string[] | undefined;
    };
  },
  members: { readonly [V in Variant]: readonly string[] },
): HandlerEntry {
  // Each field as HandlerWrite declares it, where it does: an enum's first
  // value is what the case gives (`implementation_type`).
  const shape = handlerWrite.TOOL_DEFINITION.inputSchema.shape;
  const schemaOf = (kind: Variant) =>
    z.object(
      Object.fromEntries(
        [
          ...new Set([
            ...takes.every,
            ...members[kind].flatMap((member) => takes.members[member] ?? []),
          ]),
        ].map((field) => [
          field,
          Object.entries(shape).find(([key]) => key === field)?.[1] ??
            z.string().optional(),
        ]),
      ),
    );
  const variant = (kind: Variant) => ({
    description: '',
    inputSchema: schemaOf(kind),
    members: members[kind],
  });
  return {
    toolDefinition: {
      name,
      available_in: ['onprem', 'cloud'],
      description: '',
      inputSchema: schemaOf('onprem'),
      variants: { onprem: variant('onprem'), cloud: variant('cloud') },
    },
    call: (context, args) =>
      'object_name' in writeArgsOf(action, args) &&
      (args.object_type !== 'UNIT_TEST' || action === 'create')
        ? callWrite(action, context, args)
        : action === 'create'
          ? handleCreateOnly(context, args as never)
          : action === 'update'
            ? handleUpdateUnderLock(context, args as never)
            : handleDeleteOnly(context, args as never),
  };
}

function entries(): ReadonlyMap<string, HandlerEntry> {
  return new Map(
    [
      ...compactModifyEntries(),
      ...compactReadOnlyEntries(),
      ...compactDataEntries(),
      ...WRITE_ROUTES,
    ].map((entry) => [entry.toolDefinition.name, entry]),
  );
}

/** The properties a definition lists, as JSON Schema. */
function propertiesOf(definition: ToolDefinition) {
  return listedJson(definition.inputSchema).properties ?? {};
}

/** The first value of an enum property, if it is one. */
function firstEnum(definition: ToolDefinition, key: string): unknown {
  const node = propertiesOf(definition)[key];
  if (node === undefined || typeof node === 'boolean') return undefined;
  return node.enum?.[0];
}

/** Whether `c` may be part of an argument name. */
function nameCharacter(c: string): boolean {
  return (c >= 'a' && c <= 'z') || c === '_';
}

/**
 * The arguments the variant's description names for `member`: the text of
 * its `MEMBER(…)` token, each comma- or semicolon-separated piece read for
 * the argument name it starts with. Plain code.
 */
function tokenArguments(description: string, member: string): string[] {
  const opening = `${member}(`;
  let at = description.indexOf(opening);
  // A member name inside another (`TABLE` in `TABLE_TYPE`) is not its token.
  while (at > 0 && nameCharacter(description[at - 1]?.toLowerCase() ?? '')) {
    at = description.indexOf(opening, at + 1);
  }
  if (at === -1) return [];
  let depth = 0;
  let end = at + opening.length;
  for (; end < description.length; end += 1) {
    const c = description[end];
    if (c === '(') depth += 1;
    if (c === ')') {
      if (depth === 0) break;
      depth -= 1;
    }
  }
  const names: string[] = [];
  let piece = '';
  for (const c of `${description.slice(at + opening.length, end)},`) {
    if (c === ',' || c === ';') {
      let name = '';
      for (const d of piece.trim()) {
        if (!nameCharacter(d)) break;
        name += d;
      }
      if (name.length > 0) names.push(name);
      piece = '';
    } else {
      piece += c;
    }
  }
  return names;
}

/** What each tool takes beside its member's token. */
const BESIDE: Readonly<Record<string, readonly string[]>> = {
  HandlerCreate: ['description', 'transport_request'],
  HandlerUpdate: ['lock_handle'],
};

/**
 * The arguments of `member`'s case on `variant`: the arguments its token
 * names (else `object_name`), those the tool takes beside it, each at its
 * `VALUES` value or its enum's first, and the dispatching argument.
 */
function argsFor(
  tool: string,
  definition: ToolDefinition,
  variant: Variant,
  argument: string,
  member: string,
  given: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  // The variant's own arguments: one only on-premise serves (an Adobe
  // form's name) is not among the arguments listed on no kind.
  const declared = variantProperties(definition, variant);
  const named = isObjectTypeTool(tool)
    ? tokenArguments(memberTokens(tool, variant), member)
    : [];
  const wanted = [
    ...(named.length > 0 ? named : ['object_name']),
    // The message types' writes take their own locks.
    ...(tool === 'HandlerUpdate' && isMessageClassType(member)
      ? []
      : (BESIDE[tool] ?? [])),
    ...(member === 'FUNCTION_MODULE' || member === 'FUNCTION_INCLUDE'
      ? ['function_group_name']
      : []),
    // HandlerRead names a nested object's holder in parent_name, every
    // compact tool a function module's group.
    ...((tool === 'HandlerRead' && member in READ_PARENT) ||
    member === 'FUNCTION_MODULE'
      ? ['parent_name']
      : []),
  ];
  const args: Record<string, unknown> = {};
  for (const key of wanted) {
    if (!(key in declared)) continue;
    if (key === 'parent_name') {
      args[key] = READ_PARENT[member];
    } else if (key === 'object_name' && member === 'FUNCTION_MODULE') {
      args[key] = 'FM_A';
    } else if (key in VALUES) {
      args[key] = VALUES[key];
    } else if (FIRST_OF_ENUM.has(key)) {
      args[key] = firstEnum(definition, key) ?? ENUM_FREE[key];
    }
  }
  // HandlerRun's target is its run's.
  const action = tool === 'HandlerRun' ? { action: 'run' } : {};
  return { ...args, ...action, [argument]: member, ...given };
}

/** The properties `definition` lists on `variant`, its own where it has variants. */
function variantProperties(definition: ToolDefinition, variant: Variant) {
  const schema = definition.variants?.[variant].inputSchema;
  return schema === undefined
    ? propertiesOf(definition)
    : (listedJson(schema).properties ?? {});
}

/**
 * A part of `HandlerRead`, as its schema lists them on `variant`: a part
 * one kind of system alone serves (an Adobe form's layout and schema, on
 * premise) is not listed on the other.
 */
function partsOf(
  definition: ToolDefinition,
  variant: Variant,
): readonly string[] {
  const node = variantProperties(definition, variant).part;
  if (node === undefined || typeof node === 'boolean') return [];
  const values = node.enum ?? [];
  return values.filter((value): value is string => typeof value === 'string');
}

/** Every case of `variant`. */
function casesOf(
  variant: Variant,
  tools: ReadonlyMap<string, HandlerEntry>,
): Case[] {
  const cases: Case[] = [];
  const entryOf = (tool: string): HandlerEntry => {
    const entry = tools.get(tool);
    if (entry === undefined) throw new Error(`no compact tool ${tool}`);
    return entry;
  };
  for (const [tool, argument] of PROJECTED) {
    const definition = entryOf(tool).toolDefinition;
    // HandlerTest's members are its actions: its cases are the object
    // types of its syntax check.
    const members =
      tool === 'HandlerTest'
        ? [...syntaxTypesOn(variant)]
        : (definition.variants?.[variant].members ?? []);
    for (const member of members) {
      if (tool === 'HandlerTest') {
        cases.push({
          key: `${variant} ${tool} ${member}`,
          tool,
          args: {
            action: 'syntax',
            object_type: member,
            ...(member === 'FUNCTION_MODULE'
              ? { object_name: 'FM_A', parent_name: 'FUGR_A' }
              : { object_name: VALUES.object_name }),
          },
        });
        continue;
      }
      if (tool === 'HandlerRead') {
        for (const part of partsOf(definition, variant)) {
          // The one typeless part is pinned below, with its own address.
          if (part === 'object_structure') continue;
          cases.push({
            key: `${variant} ${tool} ${member} part=${part}`,
            tool,
            args: argsFor(tool, definition, variant, argument, member, {
              part,
            }),
          });
        }
        continue;
      }
      cases.push({
        key: `${variant} ${tool} ${member}`,
        tool,
        args: argsFor(tool, definition, variant, argument, member),
      });
    }
  }
  const get = entryOf('HandlerRead').toolDefinition;
  const getBare = (given: Record<string, unknown>) => {
    const args: Record<string, unknown> = { ...given };
    return args;
  };
  cases.push({
    key: `${variant} HandlerRead part=object_structure CLAS/OC`,
    tool: 'HandlerRead',
    args: getBare({
      part: 'object_structure',
      object_adt_type: 'CLAS/OC',
      object_name: 'CLAS_A',
    }),
  });
  if (partsOf(get, variant).length === 0)
    throw new Error('HandlerRead lists no part');
  const activate = (given: Record<string, unknown>) => given;
  cases.push(
    {
      key: `${variant} HandlerActivate object_adt_type CLAS/OC`,
      tool: 'HandlerActivate',
      args: activate({ object_adt_type: 'CLAS/OC', object_name: 'CLAS_A' }),
    },
    {
      key: `${variant} HandlerActivate objects one CLAS/OC`,
      tool: 'HandlerActivate',
      args: activate({ objects: [{ name: 'CLAS_A', type: 'CLAS/OC' }] }),
    },
    {
      key: `${variant} HandlerActivate objects two`,
      tool: 'HandlerActivate',
      args: activate({
        objects: [
          { name: 'CLAS_A', type: 'CLAS/OC' },
          { name: 'INTF_A', type: 'INTF/OI' },
        ],
      }),
    },
    {
      key: `${variant} HandlerActivate object_adt_type PROG/I`,
      tool: 'HandlerActivate',
      args: activate({ object_adt_type: 'PROG/I', object_name: 'INCL_A' }),
    },
    {
      key: `${variant} HandlerGetData object_name`,
      tool: 'HandlerGetData',
      args: { object_name: 'TAB_A', max_rows: 100 },
    },
    {
      key: `${variant} HandlerGetData sql_query`,
      tool: 'HandlerGetData',
      args: { sql_query: 'SELECT carrid FROM scarr', max_rows: 100 },
    },
  );
  return cases;
}

/** The words a thrown value carries, or its kind. */
function wordsOf(error: unknown): string {
  return error instanceof Error ? error.message : typeof error;
}

/** The text of an answer's first content item, if it has one. */
function firstText(answer: object): string {
  if (!('content' in answer) || !Array.isArray(answer.content)) return '';
  const [first] = answer.content;
  return typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
    ? first.text
    : '';
}

/** How an answer ended: an error answer with its words, or a result. */
function endOf(answer: unknown): string {
  if (
    typeof answer === 'object' &&
    answer !== null &&
    'isError' in answer &&
    answer.isError === true
  ) {
    return `error answer: ${firstText(answer)}`;
  }
  return 'answered';
}

const BOUNDARY = 'batch_';
const UUID_LENGTH = 36;

/** Whether `text` is 36 characters of hex digits and dashes. */
function uuidShaped(text: string): boolean {
  if (text.length !== UUID_LENGTH) return false;
  for (const c of text) {
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || c === '-')) {
      return false;
    }
  }
  return true;
}

/** `text` with every `batch_<uuid>` boundary as `batch_<boundary>`. Plain code. */
function fixedBoundaries(text: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const found = text.indexOf(BOUNDARY, at);
    if (found === -1) return out + text.slice(at);
    const start = found + BOUNDARY.length;
    const id = text.slice(start, start + UUID_LENGTH);
    out += text.slice(at, start) + (uuidShaped(id) ? '<boundary>' : id);
    at = start + UUID_LENGTH;
  }
}

/**
 * A request as the pin compares it: a batch's random boundary and the
 * cache-busting `_` query parameter (a clock reading) stated as placeholders.
 */
function canonical(request: ParityRequest): ParityRequest {
  /** A value as JSON carries it, every boundary a placeholder. */
  const fixed = (value: unknown): unknown =>
    JSON.parse(fixedBoundaries(JSON.stringify(value)));
  const params = request.params;
  const fixedParams =
    typeof params === 'object' && params !== null && '_' in params
      ? { ...params, _: '<clock>' }
      : params;
  const headers = request.headers;
  return {
    method: fixedBoundaries(request.method),
    url: fixedBoundaries(request.url),
    ...(request.data !== undefined ? { data: fixed(request.data) } : {}),
    ...(fixedParams !== undefined ? { params: fixed(fixedParams) } : {}),
    ...(headers !== undefined
      ? {
          headers: Object.fromEntries(
            Object.entries(headers).map(([name, value]) => [
              name,
              fixedBoundaries(value),
            ]),
          ),
        }
      : {}),
  };
}

/** A message class holding message 001, the one message a delete can name. */
const CLASS_WITH_MESSAGE =
  '<?xml version="1.0" encoding="utf-8"?><mc:messageClass xmlns:mc="http://www.sap.com/adt/MessageClass" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="MSAG_A"><mc:messages mc:msgno="001" mc:msgtext="Text" mc:selfexplainatory="false"/></mc:messageClass>';

/** The recording connection, its message class holding 001 where `held`. */
function connectionOf(held: boolean): ReturnType<typeof parityConnection> {
  const connection = parityConnection();
  if (!held) return connection;
  const send = connection.makeAdtRequest.bind(connection);
  connection.makeAdtRequest = async (request) => {
    const answered = await send(request);
    return request.method === 'GET'
      ? ({ ...answered, data: CLASS_WITH_MESSAGE } as never)
      : (answered as never);
  };
  return connection;
}

async function record(
  variant: Variant,
  entry: HandlerEntry,
  args: Readonly<Record<string, unknown>>,
): Promise<Recorded> {
  const connection = connectionOf(
    entry.toolDefinition.name === 'HandlerDelete' &&
      args.object_type === 'MESSAGE_CLASS_MESSAGE',
  );
  declareSystemKind(connection, variant);
  const context: HandlerContext = {
    connection,
    logger: silentLogger,
    heldLocks: holdingLockOf(args),
  };
  let ended: string;
  try {
    ended = endOf(await entry.call(context, structuredClone(args)));
  } catch (error) {
    ended = `threw: ${wordsOf(error)}`;
  }
  return {
    requests: parityRequests(connection.requests).map(canonical),
    ended,
  };
}

const WRITE = process.env.WRITE_CHANGED_HANDLER_REQUESTS === '1';

/** The committed expectation, read as JSON. */
function pinned(): Readonly<Record<string, unknown>> {
  if (WRITE) return {};
  const parsed: unknown = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('the fixture is not an object');
  }
  return Object.fromEntries(Object.entries(parsed));
}

describe('the requests of the handlers the access restrictions change', () => {
  const tools = entries();
  const expected = pinned();
  const recorded: Record<string, Recorded> = {};
  const cases = VARIANTS.flatMap((variant) =>
    casesOf(variant, tools).map((one) => ({ variant, one })),
  );

  before(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });
  after(() => {
    resetSystemContextCache();
    if (WRITE) {
      fs.writeFileSync(FIXTURE, `${JSON.stringify(recorded, null, 2)}\n`);
    }
  });

  it('pins exactly these cases', () => {
    if (WRITE) return;
    assert.deepEqual(
      cases.map(({ one }) => one.key),
      Object.keys(expected),
    );
  });

  for (const { variant, one } of cases) {
    it(one.key, async () => {
      const entry = tools.get(one.tool);
      if (entry === undefined) throw new Error(`no compact tool ${one.tool}`);
      const sent = await record(variant, entry, one.args);
      recorded[one.key] = sent;
      if (!WRITE) {
        assert.deepEqual(JSON.parse(JSON.stringify(sent)), expected[one.key]);
      }
    });
  }
});
