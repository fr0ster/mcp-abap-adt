/**
 * The parts of the compact tools' descriptions (plan step 10.4, compact
 * descriptions): a compact tool, or one value of its action, operation or
 * part, states the function of the full tool it maps to, in that tool's own
 * assembled parts — its purpose and its facts — so the two cannot drift.
 */

import { type DescriptionParts, partsOfDescription } from './toolDescription';

/**
 * The parts a full tool's description was assembled from. Every full tool
 * is assembled (plan step 10.6), so a description without parts is a
 * defect of the tool named, refused where the compact tool is defined.
 */
export function assembledParts(description: string): DescriptionParts {
  const parts = partsOfDescription(description);
  if (parts === undefined) {
    throw new Error(
      `the description "${description.slice(0, 60)}" is not assembled`,
    );
  }
  return parts;
}
