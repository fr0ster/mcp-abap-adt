import * as z from 'zod';
import { SCAN_CODES, SCAN_MAIN_TYPES_OF_ONE } from './packageEnumerator';

/**
 * One object SearchSource searches by name, as its `objects` and compact's
 * `source_objects` take it: the same element in both, so the two list the
 * same type and words.
 */
export const SEARCH_SOURCE_OBJECT = z.object({
  object_type: z
    .enum([...SCAN_CODES, ...SCAN_MAIN_TYPES_OF_ONE])
    .describe(
      'ADT object type: PROG/P a program, PROG/I an include, FUGR/F (or FUGR) a function group, CLAS/OC (or CLAS) a class, INTF/OI (or INTF) an interface, DDLS/DF (or DDLS), BDEF/BDO (or BDEF), DDLX/EX (or DDLX), SRVD/SRV (or SRVD).',
    ),
  object_name: z.string().min(1).describe('Name of the object.'),
});
