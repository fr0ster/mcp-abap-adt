/**
 * HandlerRead's object parts (`GetPart`, `compactGetReads`) are the
 * read-part union the routes dispatch, and each is a part of HandlerRead's
 * `part` (no-assertions plan, S3b): the dispatch tests each part by its
 * literal, so no runtime check of a part stands where the type proves it.
 * Checked by `test:check`; never emitted (excluded from the package build).
 */
import type { ReadPart } from '@mcp-abap-adt/lib/compact-shared';
import type { GetPart } from '../handlers/compactGetReads';

type ObjectPart =
  | 'source'
  | 'metadata'
  | 'urls'
  | 'main_programs'
  | 'action_log'
  | 'enhancements'
  | 'draft'
  | 'object_structure'
  | 'size'
  | 'fields'
  | 'layout'
  | 'schema';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
/** Compiles only for `true`. */
type Holds<T extends true> = T;

export type Parts = Holds<Equal<GetPart, ObjectPart>>;
export type OfHandlerRead = Holds<[GetPart] extends [ReadPart] ? true : false>;
