/**
 * The source-parts reads on a stated legacy system (SAP_BASIS 7.40, design
 * §11): `part: "size"`, the outline views and their filters, `GetSourcePart`
 * and compact `source_part` / `size` are not measured there, so they are
 * refused before any request — as the compact sub-resources are
 * (`subResourceRefusal`, `src/lib/compact/subResources.ts`): the connection
 * reads legacy as on premise (`statedSystemKind`), so the stated system type
 * decides. The schemas stay shared with on premise.
 */

import type { HandlerContext } from '../../handlers/interfaces';
import type { McpResult } from '../answer';
import { statedEnvironment } from '../listedTool';
import { refusalAnswer } from './answers';

/** The words of the refusal. */
export const LEGACY_SOURCE_PARTS_WORDS =
  'The source-parts reads (part "size", the outline views and their filters, the part reads) and the partial update are served on onprem and cloud systems; the stated system type is legacy, so nothing was sent.';

/** The refusal on a stated legacy system, or `undefined` where the reads are served. */
export function legacyRefusal(
  context: Pick<HandlerContext, 'systemType'>,
): McpResult | undefined {
  return statedEnvironment(context.systemType) === 'legacy'
    ? refusalAnswer({
        code: 'not_served_on_legacy',
        message: LEGACY_SOURCE_PARTS_WORDS,
      })
    : undefined;
}
