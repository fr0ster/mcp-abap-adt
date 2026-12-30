/**
 * A plausible value for every placeholder, `<…>`, the calls of the use cases
 * hold, as an answer before them gives one.
 */
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import { REPO_KEY } from '../../../src/__tests__/helpers/abapGitSap';
import type { JsonObject as Example } from '../useCases/types';

const VERSIONS = '/sap/bc/adt/oo/classes/zcl_demo/includes/main/versions';
const STATE = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4';
const DUMP =
  '20261220101500demohost_DEV_00                      DEVELOPER   100        7';
const SOURCE = "REPORT zdemo.\nWRITE 'demo'.\n";
const DIFF = '@@ -1,2 +1,2 @@\n REPORT zdemo.\n-WRITE 1.\n+WRITE 2.\n';
const XDP =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><template xmlns="http://www.xfa.org/schema/xfa-template/3.3/"><subform name="Form" layout="tb"/></template></xdp:xdp>';
const METADATA =
  '<?xml version="1.0" encoding="utf-8"?><blue:wbobj xmlns:blue="http://www.sap.com/wbobj/dictionary/dtel"/>';

/** A value of its kind for every placeholder the calls hold, as an answer before it gives one. */
export const VALUES: ReadonlyMap<string, string> = new Map([
  ['<check from the list of checks>', 'CL_DEMO_CHECK'],
  ['<content_uri from the list>', `${VERSIONS}/20261219101500/00001/content`],
  [
    '<content_uri of the newer version>',
    `${VERSIONS}/20261220101500/00002/content`,
  ],
  [
    '<content_uri of the older version>',
    `${VERSIONS}/20261219101500/00001/content`,
  ],
  [
    '<newer content_uri from the list>',
    `${VERSIONS}/20261220101500/00002/content`,
  ],
  [
    '<older content_uri from the list>',
    `${VERSIONS}/20261219101500/00001/content`,
  ],
  ['<debuggee_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<debuggee_id of the break event>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<link from the list>', '/sap/bc/adt/gw/errorlog/Backend%20Error/0A1B2C3D'],
  ['<display_id from the list>', '0A1B2C3D4E5F1EDF8C9D0E1F2A3B4C5D'],
  ['<dump_id from the list>', DUMP],
  ['<e-mail address>', 'developer@example.com'],
  ['<file name>', 'zcl_demo.clas.abap'],
  ['<id of the first snapshot>', 'demohost_DEV_00/first.abap.hprof'],
  ['<id of the second snapshot>', 'demohost_DEV_00/second.abap.hprof'],
  ['<snapshot id from the list>', 'demohost_DEV_00/first.abap.hprof'],
  ['<include of the part read>', 'ZCL_DEMO======================CM001'],
  ['<local state>', 'M'],
  ['<remote state>', ''],
  ['<name>', 'ZCL_DEMO'],
  ['<other task number>', 'DEVK900003'],
  ['<task number>', 'DEVK900002'],
  ['<parameter>', 'P_DEMO'],
  ['<path>', '/src/'],
  ['<position from the object list>', '000001'],
  ['<profiler id of the schedule>', '/sap/bc/adt/runtime/traces/parameters/1'],
  ['<ref from the outline>', 'method:RUN'],
  ['<repository key>', REPO_KEY],
  ['<run_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  ['<run_id of the activation>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
  [
    '<source_hash of the part read>',
    '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  ],
  ['<state_handle>', STATE],
  ['<the test classes>', 'CLASS ltcl_demo DEFINITION FOR TESTING.\nENDCLASS.'],
  ['<the whole include>', 'CLASS lcl_demo DEFINITION.\nENDCLASS.'],
  ['<the whole metadata document>', METADATA],
  ['<the whole planned source of the class>', SOURCE],
  ['<the whole source>', SOURCE],
  ['<the whole source of the earlier version>', SOURCE],
  ['<the whole source, the include named in it>', SOURCE],
  ['<the whole XDP>', XDP],
  ['<trace id from the list>', '/sap/bc/adt/runtime/traces/abaptraces/1'],
  ['<type>', 'CLAS/OC'],
  ['<unified diff of the include>', DIFF],
  ['<unified diff of the part>', DIFF],
  ['<uri>', '/sap/bc/adt/oo/classes/zcl_demo'],
  ['<value>', 'X'],
  ['<version>', 'active'],
  ['<wbkey>', 'CLASZCL_DEMO'],
  ['<worklist_id>', '080027A1B2C31EEF8C9D0E1F2A3B4C5D'],
]);

export const isPlaceholder = (text: string): boolean =>
  text.startsWith('<') && text.endsWith('>');

/** `args` with every text `of` answers another for replaced, at any depth. */
export const withTexts = (
  args: Example,
  of: (text: string) => string,
): JsonObject =>
  JSON.parse(JSON.stringify(args), (_, value: unknown) =>
    typeof value === 'string' ? of(value) : value,
  );
