/**
 * The compact types compact `HandlerGet`'s `part: "source_part"` reads
 * (spec §5.7), each with the ADT code `GetSourcePart` takes: the kinds read
 * in parts (`SOURCE_PART_TYPES`).
 */
import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import type { CompactObjectType } from './compactObjectTypes';

export const COMPACT_SOURCE_PART_CODES: ReadonlyMap<
  CompactObjectType,
  AdtTypeCode
> = new Map<CompactObjectType, AdtTypeCode>([
  ['CLASS', 'CLAS/OC'],
  ['INTERFACE', 'INTF/OI'],
  ['PROGRAM', 'PROG/P'],
  ['INCLUDE', 'PROG/I'],
  ['FUNCTION_GROUP', 'FUGR/F'],
  ['FUNCTION_MODULE', 'FUGR/FF'],
]);
