/**
 * A declaration branded as a tool's listing holds it, for a test that
 * writes a listing of its own: the writers take no other (`[declared]`).
 */
import { declared, toolListing } from '../../lib/detail';
import type { DeclarationShape } from '../../lib/detail/listing';

/** `declaration`, as the listing projected from it holds it for its writer. */
export function listed<const D extends DeclarationShape>(declaration: D) {
  return toolListing(declaration)[declared];
}
