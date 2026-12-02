/**
 * The name `HandlerLock` locks and unlocks an object by: its `object_name`,
 * and for a function include `GROUP|INCLUDE`, its group from
 * `function_group_name` — the name the low lock and unlock read a function
 * include by, as they read a function module's `GROUP|MODULE`.
 */

/** The words of a function include named without its group. */
export const FUNCTION_INCLUDE_NEEDS_GROUP_WORDS =
  'function_group_name is required with object_type FUNCTION_INCLUDE: the function group of the include';

/** The lock's name for `member`, or the refusal of a function include without its group. */
export function lockedNameOf(
  member: string,
  objectName: string,
  functionGroupName: string | undefined,
): string | Error {
  if (member !== 'FUNCTION_INCLUDE') return objectName;
  if (functionGroupName === undefined || functionGroupName.trim() === '') {
    return new Error(FUNCTION_INCLUDE_NEEDS_GROUP_WORDS);
  }
  return `${functionGroupName.trim()}|${objectName}`;
}
