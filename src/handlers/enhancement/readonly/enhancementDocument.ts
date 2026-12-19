import { parseStructure } from '../../../lib/strategies/reading';
import { isWellFormed } from '../../../lib/xml/ordered';
import { entries, isList, text, type XmlNode } from '../../../lib/xml/tree';

/** Read the single root of a well-formed ADT document. */
export function enhancementRootOf(
  body: string,
  ...names: string[]
): XmlNode | undefined {
  if (!isWellFormed(body)) return undefined;
  const roots = entries(parseStructure(body)).filter(
    ([name]) => !name.startsWith('?'),
  );
  const root = roots[0];
  if (roots.length !== 1 || root === undefined) return undefined;
  const [name, node] = root;
  if (!names.includes(name) || isList(node) || text(node)?.trim())
    return undefined;
  return node;
}
