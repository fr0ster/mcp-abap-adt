import type { CompactUpdateArgs } from '../../../lib/compact/compactSchemas';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { ToolResultLike } from '../../../lib/toolResult';
import { return_error } from '../../../lib/utils';
import { checkVariantChanges } from '../checkVariantFields';
import {
  answeredOwnWrite,
  changedDocument,
  writeDocument,
} from '../checkVariantWrites';

/**
 * A check variant's update under the caller's lock: its document read under
 * that lock, refused unless it is the logged-on user's own, changed and
 * written back whole. The lock stays the caller's.
 */
export async function updateCheckVariantUnderLock(
  context: HandlerContext,
  args: CompactUpdateArgs,
  lockHandle: string,
): Promise<ToolResultLike> {
  const name = args.check_variant_name?.trim().toUpperCase();
  if (!name) return return_error(new Error('check_variant_name is required'));
  const changes = checkVariantChanges(args);
  if (changes instanceof Error) return return_error(changes);
  return answeredOwnWrite(
    context,
    { tool: 'HandlerWrite', detail: 'terse' },
    name,
    async (own) => {
      const changed = await changedDocument(context, own, changes);
      if (!changed.ok) return changed;
      return writeDocument(
        context,
        { name, transportRequest: args.transport_request || undefined },
        changed.getResult().value,
        lockHandle,
      );
    },
  );
}
