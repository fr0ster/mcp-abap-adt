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
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
  'TRANSPORT',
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

/** The types with a log of events (`part: 'action_log'`). */
export const COMPACT_ACTION_LOG_MEMBERS = [
  'TRANSPORT',
] as const satisfies readonly CompactObjectType[];

/** Objects whose enhancement bindings HandlerGet can read. */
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
