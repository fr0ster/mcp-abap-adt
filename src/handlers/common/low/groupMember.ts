/**
 * A function module's or a function include's name as the low lock and
 * unlock read it: `GROUP|MEMBER`, exactly two components, neither blank.
 * Anything else names no one object and is refused before any request.
 */

/** `[group, member]` upper-cased, or `undefined` when the name is not `GROUP|MEMBER`. */
export function groupMemberOf(
  objectName: string,
): readonly [string, string] | undefined {
  const parts = objectName.toUpperCase().split('|');
  const [group, member] = parts;
  if (
    parts.length !== 2 ||
    group === undefined ||
    member === undefined ||
    group.trim() === '' ||
    member.trim() === ''
  ) {
    return undefined;
  }
  return [group, member];
}
