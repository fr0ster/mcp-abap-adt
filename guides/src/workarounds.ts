/**
 * The workaround guides (spec §7): what ADT offers no tool for but a script
 * can do — `mcp-abap://guide/workaround/<name>`. Only those the handler
 * code shows no tool for: dumps, a program's text elements and the logs
 * the runtime tools read are covered by tools and named in the tool
 * hints instead. Each is verified on an on-premise system before it ships.
 */
import type { Page } from './pages.js';
import {
  ACTIVATE_CLASS,
  CREATE_CLASS,
  DELETE_CLASS,
  LOCK,
  RUN_CLASS,
  RUN_PROGRAM,
  SQL,
  UPDATE_CLASS,
} from './pageTools.js';

const HELPER_CLASS = { workaround: 'helper-class' } as const;

export const WORKAROUNDS: readonly Page[] = [
  {
    name: 'helper-class',
    title: 'Run code no tool runs: a helper class',
    summary:
      'Run ABAP no tool runs (a function module, a report with selection values): create a helper class, run it, read its output, delete it.',
    requires: [CREATE_CLASS, UPDATE_CLASS, ACTIVATE_CLASS, RUN_CLASS],
    steps: [
      {
        text: 'Create a class in a local package that implements if_oo_adt_classrun; its main method does the work and writes the result with out->write( ). Name it so it is clearly a helper, and keep to released APIs on a cloud system.',
        needs: [CREATE_CLASS, UPDATE_CLASS],
        see: [LOCK, { hint: 'class-interface' }],
      },
      {
        text: 'Activate it, run it and read its console output.',
        needs: [ACTIVATE_CLASS, RUN_CLASS],
      },
      {
        text: 'Delete the class afterwards, also when a step failed.',
        needs: [DELETE_CLASS],
      },
      {
        text: 'Do it all in one script: create, write, activate, run, delete. Write the result as one line per value, or as JSON, so the script can parse it.',
      },
      {
        text: 'Mind what it does: the class runs as your user and its database changes and commits are real.',
      },
    ],
  },
  {
    name: 'run-sequence',
    title: 'Run several function modules, reports or classes in order',
    summary:
      'Run a sequence of function modules, reports or classes, with or without shared state between the steps.',
    requires: [RUN_CLASS],
    steps: [
      {
        text: 'Steps that share nothing: one script runs the classes and reports in order on one session, keeps each output, and stops at the first failure.',
        see: [RUN_CLASS, RUN_PROGRAM],
      },
      {
        text: 'Steps that must share state (one logical unit of work, memory, a function module and the commit after it): every run is its own session, so put the whole sequence into one helper class: its main method calls them in order, commits once at the end, and writes each step’s result.',
        needs: [HELPER_CLASS],
      },
      {
        text: 'A report with selection values (on premise): the helper class submits it with those values, exporting its list to memory, and writes the list it reads back.',
        needs: [HELPER_CLASS],
      },
    ],
  },
  {
    name: 'customizing',
    title: 'Analyse customizing (SPRO)',
    summary:
      'Analyse what an IMG activity configures: find its tables or views, read their rows, see who changed them.',
    requires: [SQL],
    steps: [
      {
        text: 'Find what the IMG activity maintains: its customizing object, from the IMG activity table (CUS_IMGACH, field C_ACTIVITY), and that object’s tables or views (CUS_ACTOBJ). Read them with SQL.',
        needs: [SQL],
      },
      {
        text: "A maintenance view: read the view's base tables and fields from the dictionary tables DD26S and DD27S, then the tables' structure.",
        see: [{ hint: 'ddic' }],
      },
      {
        text: 'Read the rows with SQL, in the logon client, filtered by the keys that matter; compare clients or systems by running the same select on each.',
      },
      {
        text: 'Who changed it: the table change log (DBTABLOG) holds the changes where logging is on for the table; the transports that carry its keys are in E071K.',
        see: [{ hint: 'transport' }],
      },
      {
        text: 'A cloud system has no SPRO: its configuration is in business configuration apps, not here.',
      },
    ],
  },
  {
    name: 'logs',
    title: 'Read application logs and job logs',
    summary:
      'Read the logs no tool reads: application logs (SLG1) and background job logs (SM37).',
    requires: [SQL],
    steps: [
      {
        text: 'Application log headers: read BALHDR with SQL, filtered by OBJECT, SUBOBJECT, ALDATE and ALUSER; each header names its LOG_HANDLE.',
        needs: [SQL],
      },
      {
        text: 'Application log messages are stored compressed: read them through a helper class that loads the logs (BAL_DB_SEARCH, BAL_DB_LOAD), reads each message (BAL_LOG_MSG_READ) and writes its text.',
        needs: [HELPER_CLASS],
      },
      {
        text: 'Background jobs: read TBTCO (one row per job run: JOBNAME, JOBCOUNT, STATUS, start date and time) and TBTCP (its steps) with SQL.',
        needs: [SQL],
      },
      {
        text: 'A job log: read it through a helper class that calls BP_JOBLOG_READ with the job name and count and writes each line.',
        needs: [HELPER_CLASS],
      },
      {
        text: {
          core: 'Short dumps, system messages and the SAP Gateway error log have tools of their own.',
          compact: 'Short dumps have tools of their own.',
        },
        see: [{ hint: 'runtime-trace' }],
      },
    ],
  },
];
