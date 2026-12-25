/**
 * The script calls a guide shows with their arguments, for the tools whose
 * schema's `required` list alone does not make a call the tool takes: a
 * tool that takes one of two forms (`object_name` with `object_type`, or a
 * list of objects) declares neither required, and its rule refuses a call
 * with none. A tool here is shown with this example; every other tool with
 * its required arguments named (`scriptCall`). `scriptCalls.test.ts` runs
 * every hint call a set shows through the tool's registered schema and its
 * own rules, so a tool whose shown call is refused fails until it has its
 * example here. A value in angle brackets comes from an earlier answer;
 * the names are examples.
 */
import type { Example } from './compactExamples.js';

export const SCRIPT_EXAMPLES: Readonly<Record<string, Example>> = {
  // One object, or several in a list: neither form is required alone.
  GetIncludesList: { object_name: 'ZCL_DEMO', object_type: 'CLAS' },
  GetPackageContents: { package_name: 'ZDEMO' },
  // Packages or objects: neither is required alone.
  SearchSource: {
    query: 'AUTHORITY-CHECK',
    objects: [{ object_type: 'PROG/P', object_name: 'ZDEMO_REPORT' }],
  },
  GetPackageTree: { package_name: 'ZDEMO' },
  GetStructuresList: { structure_name: 'ZDEMO_STRUCTURE' },
  GetWhereUsed: { object_name: 'ZCL_DEMO', object_type: 'class' },
  GetEnhancements: { object_name: 'ZDEMO_REPORT', object_type: 'program' },
  GetObjectInfo: { parent_type: 'package', parent_name: 'ZDEMO' },
  GetObjectsList: {
    parent_name: 'ZDEMO',
    parent_tech_name: 'ZDEMO',
    parent_type: 'program',
  },
  // The units to read, each by its outline address (type and name, as
  // GetObjectOutline lists them) or by the ref the outline gave.
  GetSourcePart: {
    object_type: 'PROG/P',
    object_name: 'ZDEMO_REPORT',
    targets: [
      { address: { type: 'PROG/PE', name: 'START-OF-SELECTION' } },
      { address: { type: 'PROG/PU', name: 'GET_DATA' } },
    ],
  },
  // A kind of SAPscript text, or its text object: the object is required
  // only without a kind of its own.
  GetLongText: { kind: 'FORM', name: 'ZDEMO', id: 'DEF' },
  // At least one selection criterion.
  GetApplicationLog: { object: 'ZDEMO', date_from: '20260101' },
  // A program is required; a variant name or pattern is not.
  GetProgramVariant: { program: 'ZDEMO', variant: 'SAP*' },
  // A word or a topic: exactly one.
  GetAbapKeywordDocumentation: { query: 'SELECT' },
  // A script by its URI or as text: exactly one.
  RunScript: { script_uri: '<script_uri>' },
  RunScripts: { runs: [{ script_uri: '<script_uri>' }] },
  // A write names at least one thing to write.
  UpdateTableSettings: {
    table_name: 'ZDEMO_TAB',
    data_class: 'APPL0',
    activate: true,
  },
  UpdateTextElements: {
    object_kind: 'program',
    object_name: 'ZDEMO',
    symbols: [{ key: '001', text: 'Demo', max_length: 20 }],
    activate: true,
  },
};
