/**
 * What a `HandlerWrite` activate call names its objects by, in the order the tool
 * reads its arguments: a list of objects, else an ADT code, else the name of
 * a kind. An empty list names nothing. The handler dispatches on it, and the
 * guides' build reads the use cases' examples by it.
 */

/** The arguments the form is read from, each as its caller types it. */
export interface ActivationArguments<T, N> {
  readonly objects?: readonly T[] | undefined;
  readonly object_adt_type?: N | undefined;
  readonly object_type?: N | undefined;
}

export type ActivationCall<T, N> =
  | { readonly by: 'list'; readonly objects: readonly T[] }
  | { readonly by: 'code'; readonly code: N }
  | { readonly by: 'name'; readonly name: N }
  | { readonly by: 'nothing' };

/** How `args` name what is activated. */
export function activationCallOf<T, N>({
  objects,
  object_adt_type: code,
  object_type: name,
}: ActivationArguments<T, N>): ActivationCall<T, N> {
  if (objects !== undefined && objects.length > 0) {
    return { by: 'list', objects };
  }
  if (code) return { by: 'code', code };
  if (name) return { by: 'name', name };
  return { by: 'nothing' };
}
