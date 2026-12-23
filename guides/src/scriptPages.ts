/**
 * What the prompts that run a script say of their task, where no guide page
 * does: the two library scripts of `analysis`, and a script of the model's
 * own with the steps to write it. No guide is made of them.
 */
import type { Page } from './pages.js';
import {
  GET_SCRIPT_RUN,
  LIST_RESOURCES,
  READ_RESOURCE,
  RUN_SCRIPT,
  STOP_SCRIPT,
  WHERE_USED,
  WRITE_RESOURCE,
  WRITE_SCRIPT,
} from './pageTools.js';

/** A script may run library scripts below itself. */
const NESTED = { nestedRuns: true } as const;
/** The script library lists a catalog here. */
const LIBRARY = { library: true } as const;
/** Code runs on the system: a script run is one; none runs on legacy. */
const CODE_RUNS = { codeRuns: true } as const;

export const SCRIPT_PAGES: readonly Page[] = [
  {
    name: 'explain-development',
    title: 'Understand a development',
    summary:
      'Explain a report, class, function module, CDS or RAP object, or document the objects in a package or transport.',
    requires: [],
    steps: [],
  },
  {
    name: 'examine-change',
    title: 'Find usages and assess change impact',
    summary:
      'List the users of an object or one of its parts, or assess what a change would affect.',
    requires: [WHERE_USED],
    steps: [],
  },
  {
    name: 'write-specification',
    title: 'Collect the facts of a specification',
    summary:
      'Collect the facts for a specification of a report, class, function group, package or transport.',
    requires: [],
    steps: [],
  },
  {
    name: 'script-generation',
    title: 'Write a script of your own',
    summary:
      'Write and run a script of your own where no library script does the work: reuse the library, read in parallel, answer a summary and the data.',
    requires: [RUN_SCRIPT, CODE_RUNS],
    steps: [
      {
        text: 'Look for a library script that does the work first: the library catalogs list each with its args and what it returns. Run one that fits by its URI, and write a script of your own only for what none does.',
        needs: [LIBRARY],
        see: [LIST_RESOURCES, READ_RESOURCE, RUN_SCRIPT],
      },
      {
        text: "Find the tools your script needs by action, object or use case, with the guides' tool search: it shows each tool with its call from a script. A script reaches every tool this server was started with, whatever your tool profile.",
        see: [{ scriptsGuide: true }],
      },
      {
        text: "Compose library scripts in your script instead of writing their work again: run each by its URI with the run tool (a script runs scripts a level below itself), and name each in your script's header with `@runs`.",
        needs: [LIBRARY, NESTED],
        see: [RUN_SCRIPT],
      },
      {
        text: 'Make independent reads together inside the script: start them with `Promise.all`, as many at a time as `mcp.parallelCalls` allows; keep dependent calls in order.',
        see: [{ scriptsGuide: true }],
      },
      {
        text: 'Return `{ summary, data }`: the summary says what the data holds and what could not be read. The run keeps a result above the size limit in session resources and gives the model the summary and their URIs; store a resource yourself only for what a later script reads.',
        see: [WRITE_RESOURCE, LIST_RESOURCES, READ_RESOURCE],
      },
      {
        text: "Keep each run within your client's time limit for one call: a call cut by it stops its run. Split work that may take longer into stages, one run each, every stage storing in resources what the next one reads; a client that follows a run as a task takes one long run. A run started without waiting answers its handle at once: follow it by that handle, and stop it when it is no longer needed.",
        see: [GET_SCRIPT_RUN, STOP_SCRIPT, { scriptsGuide: true }],
      },
      {
        text: 'Try the script on a small input first — one object, one narrow package —, then run it on the whole.',
        see: [RUN_SCRIPT],
      },
      {
        text: 'The user starts the task and decides which scripts to keep. Save the code that worked as a script resource when the user chooses to keep it, and give them its URI. Reuse that code on related work, improve it with what you learn and run it again. Save the improved copy if the user chooses to keep it.',
        needs: [
          RUN_SCRIPT,
          READ_RESOURCE,
          { anyOf: [WRITE_SCRIPT, WRITE_RESOURCE] },
        ],
        see: [WRITE_SCRIPT, WRITE_RESOURCE],
      },
    ],
    answer:
      'What the script did, in its stages; the resources it stored, each with its URI and what it holds; what the user reads first; what stays open (objects not read, stages not run).',
  },
];
