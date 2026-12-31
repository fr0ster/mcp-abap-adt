import type { CompactObjectType } from './compactObjectTypes';

/** Object members with metadata and size routes. */
export const COMPACT_METADATA_MEMBERS = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
  'CHECK_VARIANT',
  'TRANSPORT',
  'ENHANCEMENT_IMPLEMENTATION',
  'ENHANCEMENT_SPOT',
] as const satisfies readonly CompactObjectType[];
export const COMPACT_SIZE_MEMBERS = [
  'CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'LOCAL_TEST_CLASS',
  'INTERFACE',
  'PROGRAM',
  'INCLUDE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'DDL',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'SERVICE_DEFINITION',
  'METADATA_EXTENSION',
  'TABLE',
  'STRUCTURE',
] as const satisfies readonly CompactObjectType[];

/** The includes of a class HandlerRead reads by `include`, each with the member that reads it. */
export const CLASS_INCLUDE_MEMBERS = {
  definitions: 'LOCAL_DEFINITIONS',
  implementations: 'LOCAL_TYPES',
  macros: 'LOCAL_MACROS',
  testclasses: 'LOCAL_TEST_CLASS',
} as const satisfies Readonly<Record<string, CompactObjectType>>;

/** An include of a class, as ADT names it. */
export type ClassInclude = keyof typeof CLASS_INCLUDE_MEMBERS;

/** Every include of {@link CLASS_INCLUDE_MEMBERS}, in its order. */
const CLASS_INCLUDES: readonly ClassInclude[] = [
  'definitions',
  'implementations',
  'macros',
  'testclasses',
];

/**
 * The includes of a class a call may name when only `members` may be read:
 * the ones whose own member is among them, and none without the class.
 */
export function classIncludesOf(
  members: readonly CompactObjectType[],
): readonly ClassInclude[] {
  return members.includes('CLASS')
    ? CLASS_INCLUDES.filter((include) =>
        members.includes(CLASS_INCLUDE_MEMBERS[include]),
      )
    : [];
}

/** The types with service and preview URLs to read (`part: 'urls'`). */
export const COMPACT_URL_MEMBERS = [
  'SERVICE_BINDING',
] as const satisfies readonly CompactObjectType[];

/** The types that hold objects to list (`part: 'contents'`). */
export const COMPACT_CONTENTS_MEMBERS = [
  'PACKAGE',
] as const satisfies readonly CompactObjectType[];

/** The types with a resolved field list (`part: 'fields'`). */
export const COMPACT_FIELDS_MEMBERS = [
  'TABLE',
  'STRUCTURE',
] as const satisfies readonly CompactObjectType[];

/**
 * The types with a layout (`part: 'layout'`, the XDP) and a data schema
 * (`part: 'schema'`, the XSD): an Adobe form, on premise.
 */
export const COMPACT_FORM_FILE_MEMBERS = [
  'ADOBE_FORM',
] as const satisfies readonly CompactObjectType[];

/** The types with a log of events (`part: 'action_log'`). */
export const COMPACT_ACTION_LOG_MEMBERS = [
  'TRANSPORT',
] as const satisfies readonly CompactObjectType[];

/** Objects whose enhancement bindings HandlerRead can read. */
export const COMPACT_ENHANCEMENT_HOSTS = [
  'PROGRAM',
  'INCLUDE',
  'CLASS',
  'FUNCTION_GROUP',
] as const satisfies readonly CompactObjectType[];

export function isEnhancementHost(
  type: string | undefined,
): type is (typeof COMPACT_ENHANCEMENT_HOSTS)[number] {
  return COMPACT_ENHANCEMENT_HOSTS.some((host) => host === type);
}
