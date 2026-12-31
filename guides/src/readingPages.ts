/**
 * The guide on reading much (owner, 2026-12-20): which way fits one large
 * object, the users of something, a handful of whole sources and a task over
 * many objects. The prompts whose task reads that much name it
 * (`UseCase.guides`); what each way costs is said, never a number of objects.
 */
import type { Page } from './pages.js';
import {
  GET_BACKGROUND_RUN,
  GET_SCRIPT_RUN,
  OUTLINE,
  READ_CLASS,
  READ_ENVELOPE,
  RUN_SCRIPT,
  SEARCH_SOURCE,
  SOURCE_PARTS,
  USAGE_LINES,
  WHERE_USED,
} from './pageTools.js';

/** Its name under the guides' prefix, as a use case names it. */
export const READING_MUCH = 'reading-much';

export const READING_PAGES: readonly Page[] = [
  {
    name: READING_MUCH,
    title: 'Reading much code or many objects',
    // Found by these words: FindGuide matches the line, not the text.
    summary:
      'much code or many objects: outline, a text in known objects (source search), where-used (usages), batch or envelope, script; which way fits a large task.',
    requires: [{ anyOf: [OUTLINE, WHERE_USED, READ_CLASS] }],
    steps: [
      {
        text: 'One object, part by part: its outline lists its elements; then read the ones you need, several in one call. A whole source is worth its tokens only where you need most of it.',
        needs: [OUTLINE, { anyOf: SOURCE_PARTS }],
        see: SOURCE_PARTS,
      },
      {
        text: {
          core: "A text in objects you know — a program with all its includes, a function group, a class: one source search over them, each hit named by its include, line and snippet: `SearchSource({ query: 'AUTHORITY-CHECK', objects: [{ object_type: 'PROG/P', object_name: 'ZDEMO' }] })`. No corpus to build and no whole source to read for it.",
          compact:
            "A text in objects you know — a program with all its includes, a function group, a class: one source search over them, each hit named by its include, line and snippet: `HandlerSearch({ action: 'search_source', query: 'AUTHORITY-CHECK', source_objects: [{ object_adt_type: 'PROG/P', object_name: 'ZDEMO' }] })`. No corpus to build and no whole source to read for it.",
        },
        needs: [SEARCH_SOURCE],
      },
      {
        text: "Where something is used: the where-used list. At `detail: 'full'` it gives each usage an `object_identifier`; give those of the users that matter back as `object_identifiers`, several in one call, and the answer is their source lines alone.",
        needs: [USAGE_LINES],
      },
      {
        text: {
          core: "A handful of whole sources: one envelope. Open it, give its handle to each read, send it: `CreateReadEnvelope({})`; `GetClass({ class_name: 'ZCL_DEMO', envelope_handle: '<handle>' })` and the others, each recorded under a number; `ExecuteReadEnvelope({ envelope_handle: '<handle>' })` answers them all. SAP is asked once for all of them, and the calls fit in one turn; no tokens are saved, as each source comes to you whole.",
          compact:
            "A handful of whole sources: one batch. Begin it, make the reads, send it: `HandlerBatch({ action: 'begin' })`; `HandlerRead({ object_type: 'CLASS', object_name: 'ZCL_DEMO' })` and the others, each recorded under a number; `HandlerBatch({ action: 'end' })` sends them all, and `HandlerBatch` `answers` gives those whose `numbers` you name. SAP is asked once for all of them, and the calls fit in one turn; no tokens are saved, as each source you ask for comes to you whole.",
        },
        needs: [...READ_ENVELOPE, READ_CLASS],
      },
      {
        text: 'Many objects, many steps, or a result needed again: a script. What it reads costs you no tokens, its calls run in parallel, and it answers counts and the URIs of small pieces, of which you read the ones you need.',
        needs: [RUN_SCRIPT, { codeRuns: true }],
        see: [{ scriptsGuide: true }],
      },
      {
        text: 'A library script first, run by its URI; one of your own where none does the task.',
        needs: [{ library: true }, RUN_SCRIPT, { codeRuns: true }],
        see: [
          { script: 'analysis/development-overview' },
          { script: 'analysis/impact-analysis' },
          { script: 'analysis/corpus' },
          { script: 'analysis/classes' },
        ],
      },
      {
        facts: true,
        text: 'What costs and brings nothing: one read per turn where several go together; a whole source for one line of it; a search through a package for what a where-used list answers.',
      },
      {
        facts: true,
        text: 'Nor does asking for a run in the background again and again: each time is a turn. Let the call wait for its result, and use the background only where you have other work meanwhile.',
        needs: [{ anyOf: [GET_BACKGROUND_RUN, GET_SCRIPT_RUN] }],
      },
    ],
  },
];
