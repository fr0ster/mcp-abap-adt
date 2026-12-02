/**
 * The name `HandlerLock` locks and unlocks an object by: its `object_name`,
 * and for a function include `GROUP|INCLUDE`, its group from
 * `function_group_name` — the name the low lock and unlock read a function
 * include by, as they read a function module's `GROUP|MODULE`.
 */

/** The words of a function include named without its group. */
export const FUNCTION_INCLUDE_NEEDS_GROUP_WORDS =
  'function_group_name is required with object_type FUNCTION_INCLUDE: the function group of the include';

/** The words of a function include named with its group in `object_name`. */
export const FUNCTION_INCLUDE_NAME_ALONE_WORDS =
  'object_name names the include alone with object_type FUNCTION_INCLUDE: its function group goes in function_group_name';

/**
 * The lock's name for `member`, or the refusal of a function include without
 * its group, or with a `|` in its name (the include alone; its group beside it).
 */
export function lockedNameOf(
  member: string,
  objectName: string,
  functionGroupName: string | undefined,
): string | Error {
  if (member !== 'FUNCTION_INCLUDE') return objectName;
  if (objectName.includes('|')) {
    return new Error(FUNCTION_INCLUDE_NAME_ALONE_WORDS);
  }
  if (functionGroupName === undefined || functionGroupName.trim() === '') {
    return new Error(FUNCTION_INCLUDE_NEEDS_GROUP_WORDS);
  }
  return `${functionGroupName.trim()}|${objectName}`;
}
