/**
 * FindTool's facets (owner, 2026-12-13): what a tool does (`action`) and
 * what it works on (`object`), built from what exists — the tool's name
 * (one verb per tool family), the tool hint groups that list it, and, on
 * compact, the values its schema offers for the group's dispatch field.
 * Every served tool has at least one action and one object
 * (`facets.test.ts`).
 */
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import { enumOf } from './render.js';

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
  rap: ['rap'],
  package: ['package'],
  transport: ['transport'],
  search: ['any'],
  debugger: ['code'],
  'runtime-trace': ['class', 'program'],
  'scripts-resources': ['script', 'resource'],
};

/** A name's object tokens, longest first, each with the object it means. */
const NAME_OBJECTS: readonly (readonly [string, string])[] = [
  ['MetadataExtension', 'cds'],
  ['ServiceDefinition', 'rap'],
  ['ServiceBinding', 'rap'],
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
const OBJECT_TYPES: Readonly<Record<string, string>> = {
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
  BEHAVIOR_DEFINITION: 'rap',
  BEHAVIOR_IMPLEMENTATION: 'rap',
  SERVICE_DEFINITION: 'rap',
  SERVICE_BINDING: 'rap',
  PACKAGE: 'package',
  TRANSPORT: 'transport',
};

/** `HandlerSystem`'s actions and what each does. */
const SYSTEM_ACTIONS: Readonly<Record<string, string>> = {
  search_object: 'search',
  search_source: 'search',
  keyword_documentation: 'search',
  where_used: 'where-used',
  package_tree: 'read',
  transports: 'transport',
  atc_run: 'check',
  atc_status: 'check',
  atc_findings: 'check',
  atc_results: 'check',
  atc_result: 'check',
};

/** The guide tools: they find guidance. */
const GUIDE_TOOLS = new Set(['FindGuide', 'ReadGuide', 'FindTool']);

/** `name` without compact's `Handler` prefix. */
function bare(name: string): string {
  return name.startsWith('Handler') ? name.slice('Handler'.length) : name;
}

/** The actions of a tool's name family; `[]` where none applies. */
function familyActions(name: string): string[] {
  if (GUIDE_TOOLS.has(name)) return ['guide'];
  if (name === 'HandlerRepository' || name === 'HandlerVersionHistory')
    return ['read'];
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
  if (tool.includes('Profile')) {
    return tool === 'ProfileRun' ? ['run', 'trace'] : ['trace'];
  }
  if (tool === 'RuntimeRunClass' || tool === 'RuntimeRunProgram') {
    return ['run'];
  }
  if (
    tool.startsWith('Runtime') ||
    tool.startsWith('Dump') ||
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

/** The values a view's tool offers for `field`, model's and script's. */
function offered(view: ProviderView, name: string, field: string): string[] {
  return [view.modelTools.get(name), view.scriptTools.get(name)].flatMap(
    (tool) => (tool === undefined ? [] : enumOf(tool.inputSchema, field)),
  );
}

/** What `name` does, in `view`. */
export function actionsOf(view: ProviderView, name: string): string[] {
  if (name === 'HandlerSystem') {
    const actions: string[] = [];
    for (const value of offered(view, name, 'action')) {
      const action = SYSTEM_ACTIONS[value];
      if (action !== undefined && !actions.includes(action)) {
        actions.push(action);
      }
    }
    return actions;
  }
  return familyActions(name);
}

/**
 * What `name` works on, in `view`, listed in `groups`: guidance for the
 * guide tools; on compact, the objects of the `object_type` values its
 * schema offers within the groups' restrictions (`restricted`); on core,
 * the objects its name names; else its groups' objects, an enhancement
 * read's with them.
 */
export function objectsOf(
  view: ProviderView,
  name: string,
  groups: readonly ToolGroup[],
  restricted: readonly string[] | undefined,
): string[] {
  if (GUIDE_TOOLS.has(name)) return ['guide'];
  const objects: string[] = [];
  const add = (object: string) => {
    if (!objects.includes(object)) objects.push(object);
  };
  if (restricted !== undefined) {
    for (const value of offered(view, name, 'object_type')) {
      const object = OBJECT_TYPES[value];
      if (object !== undefined && restricted.includes(value)) add(object);
    }
    if (objects.length > 0) return objects;
  }
  if (view.setKind !== 'compact') {
    let rest = bare(name);
    for (const [token, object] of NAME_OBJECTS) {
      const at = rest.indexOf(token);
      if (at === -1) continue;
      add(object);
      // A longer token's span is taken: `TableType` is no `Table`.
      rest = `${rest.slice(0, at)}_${rest.slice(at + token.length)}`;
    }
    if (objects.length > 0) return objects;
    // An enhancement lies in the objects of its groups: the tool works on both.
    if (name.includes('Enhancement')) add('enhancement');
  }
  for (const group of groups) {
    for (const object of GROUP_OBJECTS[group]) add(object);
  }
  return objects;
}
