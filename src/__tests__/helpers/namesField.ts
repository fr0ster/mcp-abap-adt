/**
 * Whether a schema's issue refuses `field`: raised at it (`path[0]`), or —
 * a compact refusal whose words begin with the field (§12, `refusalPath`) —
 * raised with no path, the field the first word of its message.
 */
export function namesField(
  issue:
    | { readonly path: readonly PropertyKey[]; readonly message: string }
    | undefined,
  field: string,
): boolean {
  if (issue === undefined) return false;
  return issue.path.length === 0
    ? issue.message.startsWith(`${field} `)
    : issue.path[0] === field;
}
