/** `value[key]`, a throwing getter read as absent. */
export function readSafely(value: unknown, key: string): unknown {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return undefined;
  }
  try {
    const read: unknown = Reflect.get(value, key);
    return read;
  } catch {
    return undefined;
  }
}
