/**
 * A function module name as the operator's RFC allow list (`rfc.allow` in
 * the config file, `rfcModules` on `ScriptRunOwner`) and a script's `@rfc`
 * state one. Plain code, no pattern.
 */

/**
 * Whether `name` is a function module name as the allow list states one:
 * 1 to 30 characters of `A`–`Z`, `0`–`9`, `_` and `/`. A wildcard is no
 * name.
 */
export function isRfcModuleName(name: string): boolean {
  if (name.length === 0 || name.length > 30) return false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    const allowed =
      (code >= 65 && code <= 90) ||
      (code >= 48 && code <= 57) ||
      code === 95 ||
      code === 47;
    if (!allowed) return false;
  }
  return true;
}
