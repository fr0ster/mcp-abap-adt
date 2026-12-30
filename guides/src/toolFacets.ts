/**
 * FindTool's facets (owner, 2026-12-13): what a tool does (`action`) and
 * what it works on (`object`), built from what exists — the tool's name
 * (one verb per tool family), the tool hint groups that list it, and, on
 * compact, the values its schema offers for the group's dispatch field.
 * Every served tool has at least one action and one object
 * (`facets.test.ts`).
 */
import type { ProviderSetKind } from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';

/** What a group's tools work on, where nothing narrower is known. */
export const GROUP_OBJECTS: Readonly<Record<ToolGroup, readonly string[]>> = {
  'class-interface': ['class', 'interface'],
  'program-include': ['program', 'include'],
  function: ['function'],
  cds: ['cds'],
  ddic: [
    'table',
    'structure',
    'domain',
    'data-element',
    'table-type',
    'type-group',
    'message-class',
  ],
  texts: ['text'],
  rap: ['rap'],
  package: ['package'],
  transport: ['transport'],
  search: ['any'],
  debugger: ['code'],
  'runtime-trace': ['class', 'program', 'log'],
  'scripts-resources': ['script', 'resource'],
};

/** A name's object tokens, longest first, each with the object it means. */
const NAME_OBJECTS: readonly (readonly [string, string])[] = [
  ['MetadataExtension', 'cds'],
  ['ServiceDefinition', 'rap'],
  ['ServiceBinding', 'rap'],
  ['ApplicationLog', 'log'],
  ['MessageClass', 'message-class'],
  ['DataElement', 'data-element'],
  ['TableType', 'table-type'],
  ['TypeGroup', 'type-group'],
  ['Behavior', 'rap'],
  ['Structure', 'structure'],
  ['Interface', 'interface'],
  ['Transport', 'transport'],
  ['Function', 'function'],
  ['Program', 'program'],
  ['Package', 'package'],
  ['Include', 'include'],
  ['Domain', 'domain'],
  ['Table', 'table'],
  ['Class', 'class'],
  ['Ddl', 'cds'],
  ['Cds', 'cds'],
];

/** A compact `object_type` value and the object it means. */
export const OBJECT_TYPES: Readonly<Record<string, string>> = {
  CLASS: 'class',
  INTERFACE: 'interface',
  LOCAL_DEFINITIONS: 'class',
  LOCAL_TYPES: 'class',
  LOCAL_MACROS: 'class',
  LOCAL_TEST_CLASS: 'class',
  UNIT_TEST: 'class',
  CLASS_TEXT_ELEMENTS: 'class',
  PROGRAM: 'program',
  INCLUDE: 'include',
  PROGRAM_TEXT_ELEMENTS: 'program',
  FUNCTION_GROUP: 'function',
  FUNCTION_MODULE: 'function',
  FUNCTION_INCLUDE: 'function',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'function',
  DDL: 'cds',
  METADATA_EXTENSION: 'cds',
  CDS_UNIT_TEST: 'cds',
  DOMAIN: 'domain',
  DATA_ELEMENT: 'data-element',
  STRUCTURE: 'structure',
  TABLE: 'table',
  TABLE_SETTINGS: 'table',
  TABLE_TYPE: 'table-type',
  TYPE_GROUP: 'type-group',
  MESSAGE_CLASS: 'message-class',
  MESSAGE_CLASS_MESSAGE: 'message-class',
  ENHANCEMENT_IMPLEMENTATION: 'enhancement',
  ENHANCEMENT_SPOT: 'enhancement',
  FORM: 'text',
  ADOBE_FORM: 'text',
  STYLE: 'text',
  STANDARD_TEXT: 'text',
  LONG_TEXT: 'text',
  APPLICATION_LOG: 'log',
  PROGRAM_VARIANT: 'program',
  CHECK_VARIANT: 'check-variant',
  BEHAVIOR_DEFINITION: 'rap',
  BEHAVIOR_IMPLEMENTATION: 'rap',
  SERVICE_DEFINITION: 'rap',
  SERVICE_BINDING: 'rap',
  PACKAGE: 'package',
  TRANSPORT: 'transport',
};

/** `HandlerSearch`'s actions and what each does. */
export const SEARCH_ACTIONS: Readonly<Record<string, string>> = {
  search_object: 'search',
  search_source: 'search',
  keyword_documentation: 'search',
  where_used: 'where-used',
  package_tree: 'read',
  transports: 'transport',
  inactive_objects: 'read',
  adt_types: 'read',
  describe: 'read',
  structures: 'read',
  type_info: 'read',
  object_list: 'read',
  browse: 'read',
};

/** `HandlerTest`'s actions and what each does. */
export const TEST_ACTIONS: Readonly<Record<string, string>> = {
  syntax: 'check',
  unit_status: 'test',
  unit_result: 'test',
  cds_status: 'test',
  cds_result: 'test',
  atc_status: 'check',
  atc_findings: 'check',
  atc_results: 'check',
  atc_result: 'check',
  atc_customizing: 'check',
  atc_variants: 'check',
  atc_checks: 'check',
};

/** `HandlerWrite`'s actions and what each does. */
export const WRITE_ACTIONS: Readonly<Record<string, string>> = {
  create: 'create',
  update: 'update',
  delete: 'delete',
  delete_check: 'check',
  lock: 'lock',
  unlock: 'lock',
  activate: 'activate',
  validate: 'check',
  binding_types: 'check',
  activation_status: 'read',
  activation_results: 'read',
};

/** The guide tools: they find guidance. */
const GUIDE_TOOLS = new Set([
  'FindGuide',
  'ReadGuide',
  'FindTool',
  'FindScript',
  // Compact's: its guide actions and the switch (spec §7).
  'HandlerHelp',
]);

/** `name` without compact's `Handler` prefix. */
function bare(name: string): string {
  return name.startsWith('Handler') ? name.slice('Handler'.length) : name;
}

/**
 * What `name` does, by its name family; `[]` where none applies.
 * `HandlerSearch`'s and `HandlerTest`'s actions are their `action` values'
 * ({@link SEARCH_ACTIONS}, {@link TEST_ACTIONS}, {@link WRITE_ACTIONS}).
 */
export function actionsOf(name: string): string[] {
  if (GUIDE_TOOLS.has(name)) return ['guide'];
  if (
    name === 'HandlerSearch' ||
    name === 'HandlerTest' ||
    name === 'HandlerWrite'
  ) {
    return [];
  }
  const tool = bare(name);
  if (tool.includes('UnitTest') || tool === 'RunAbapUnit') {
    for (const [verb, action] of [
      ['Create', 'create'],
      ['Update', 'update'],
      ['Delete', 'delete'],
    ] as const) {
      if (tool.startsWith(verb)) return [action, 'test'];
    }
    return ['test'];
  }
  if (tool.includes('ATC')) return ['check'];
  if (
    tool.startsWith('Debug') ||
    tool.startsWith('Amdp') ||
    tool.startsWith('MemorySnapshot')
  ) {
    return ['debug'];
  }
  // Compact's runs: code, a scheduled trace, ABAP Unit and ATC.
  if (tool === 'Run') return ['run', 'trace', 'test', 'check'];
  if (tool.includes('Profile')) {
    return tool === 'ProfileRun' ? ['run', 'trace'] : ['trace'];
  }
  if (tool === 'RuntimeRunClass' || tool === 'RuntimeRunProgram') {
    return ['run'];
  }
  if (
    tool.startsWith('Runtime') ||
    tool.startsWith('Dump') ||
    tool === 'Feed' ||
    tool.includes('ErrorLog')
  ) {
    return ['read', 'log'];
  }
  if (tool.includes('AbapGit')) return ['git'];
  if (tool.includes('Script')) return ['script'];
  if (tool.includes('Resource')) {
    return [tool.startsWith('Write') ? 'write' : 'read', 'resource'];
  }
  if (tool.includes('Session')) return ['session'];
  if (tool.includes('Envelope') || tool === 'Batch') return ['batch'];
  if (tool.includes('BackgroundRun')) return ['read'];
  if (tool === 'GetWhereUsed') return ['where-used'];
  if (tool.includes('Transport')) {
    return tool.startsWith('Get') ||
      tool.startsWith('List') ||
      tool.startsWith('Read')
      ? ['read', 'transport']
      : ['transport'];
  }
  for (const [verb, action] of [
    ['Search', 'search'],
    ['Get', 'read'],
    ['List', 'read'],
    ['Read', 'read'],
    ['Describe', 'read'],
    ['Create', 'create'],
    ['Update', 'update'],
    ['Delete', 'delete'],
    ['Deletion', 'check'],
    ['Activate', 'activate'],
    ['Check', 'check'],
    ['Validate', 'check'],
    ['ServiceBinding', 'check'],
    ['Lock', 'lock'],
    ['Move', 'transport'],
    ['Sort', 'transport'],
    ['Add', 'transport'],
    ['Remove', 'transport'],
  ] as const) {
    if (tool.startsWith(verb)) return [action];
  }
  return [];
}

/**
 * What `name` works on, listed in `groups`: guidance for the guide tools;
 * on core, the objects its name names; else its groups' objects, an
 * enhancement read's with them. On compact the `object_type` values a schema
 * offers decide first, within the groups' restrictions ({@link OBJECT_TYPES}).
 */
export function objectsOf(
  name: string,
  set: ProviderSetKind,
  groups: readonly ToolGroup[],
): string[] {
  if (GUIDE_TOOLS.has(name)) return ['guide'];
  const objects = new Set<string>();
  if (set !== 'compact') {
    let rest = bare(name);
    for (const [token, object] of NAME_OBJECTS) {
      const at = rest.indexOf(token);
      if (at === -1) continue;
      objects.add(object);
      // A longer token's span is taken: `TableType` is no `Table`.
      rest = `${rest.slice(0, at)}_${rest.slice(at + token.length)}`;
    }
    if (objects.size > 0) return [...objects];
    // An enhancement lies in the objects of its groups: the tool works on both.
    if (name.includes('Enhancement')) objects.add('enhancement');
  }
  for (const group of groups) {
    for (const object of GROUP_OBJECTS[group]) objects.add(object);
  }
  return [...objects];
}
