/**
 * The workaround guides (spec §7): what ADT offers no tool for but a script
 * can do — `mcp-abap://guide/workaround/<name>`. A workaround is a helper
 * class that calls standard function modules (owner, 2026-12-13); reading
 * a table is a tool (the data tools' SQL read) and is named in the tool
 * hints, never here. Only what the handler code shows no tool for: dumps,
 * text elements, system messages and the SAP Gateway error log are tools.
 *
 * Every SAP name below is checked live on an on-premise system before it
 * ships (Task 7), and a name the check refutes is removed: the classrun
 * interface `if_oo_adt_classrun`; `SUBMIT … EXPORTING LIST TO MEMORY`,
 * `LIST_FROM_MEMORY`, `LIST_TO_ASCI`; `BAL_DB_SEARCH`, `BAL_DB_LOAD`,
 * `BAL_LOG_MSG_READ`; `BP_JOB_SELECT`, `BP_JOBLOG_READ`;
 * `NUMBER_RANGE_INTERVAL_LIST`, `DATE_CONVERT_TO_FACTORYDATE`,
 * `CONVERT_TO_LOCAL_CURRENCY`; `SVRS_GET_VERSION_DIRECTORY_46`,
 * `SVRS_GET_REPS_FROM_OBJECT`, `SVRS_GET_VERSION_REPS_40`,
 * `CL_ENH_FACTORY=>GET_ENHANCEMENT` with `versno`, `IF_ENH_OBJECT~GET_DATA`,
 * `CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE`,
 * `CL_ENH_TOOL_HOOK_IMPL->GET_HOOK_IMPLS` (on premise, 2026-12-14).
 */
import type { Page } from './pages.js';
import {
  ACTIVATE_CLASS,
  CREATE_CLASS,
  DELETE_CLASS,
  LOCK_CLASS,
  RUN_ANY,
  RUN_CLASS,
  RUN_PROGRAM,
  UPDATE_CLASS,
  VERSIONS,
} from './pageTools.js';

const HELPER_CLASS = { workaround: 'helper-class' } as const;
/** The worked example of a helper class: the library script that reads a class enhancement. */
const READ_CLASS_ENHANCEMENT = {
  script: 'workaround/read-class-enhancement',
} as const;
/** The executable form of the version-history workaround: the library script. */
const READ_VERSION_HISTORY = {
  script: 'workaround/read-version-history',
} as const;

export const WORKAROUNDS: readonly Page[] = [
  {
    name: 'helper-class',
    title: 'Run code no tool runs: a helper class',
    summary:
      'Run ABAP no tool runs (a function module, a report with selection values): create a helper class, run it, read its output.',
    requires: [
      CREATE_CLASS,
      UPDATE_CLASS,
      ACTIVATE_CLASS,
      RUN_CLASS,
      { on: 'compact', link: LOCK_CLASS },
    ],
    steps: [
      {
        only: 'core',
        text: 'Create a class in a local package that implements if_oo_adt_classrun; write its main method to do the work and write the result with out->write( ). Name it so it is clearly a helper, and keep to released APIs on a cloud system.',
        needs: [CREATE_CLASS, UPDATE_CLASS],
        see: [{ hint: 'class-interface' }],
      },
      {
        only: 'compact',
        text: 'Create a class in a local package that implements if_oo_adt_classrun; lock it, write its main method with the lock handle to do the work and write the result with out->write( ), and unlock it. Name it so it is clearly a helper, and keep to released APIs on a cloud system.',
        needs: [CREATE_CLASS, LOCK_CLASS, UPDATE_CLASS],
        see: [{ hint: 'class-interface' }],
      },
      {
        text: 'Activate it, run it and read its console output.',
        needs: [ACTIVATE_CLASS, RUN_CLASS],
      },
      {
        text: 'Do it all in one script and delete the class at the end, also when a step failed. Write the result as one line per value, or as JSON, so the script can parse it.',
        needs: [DELETE_CLASS],
      },
      {
        text: 'A worked example of all of this, which reads the code of a class enhancement:',
        needs: [READ_CLASS_ENHANCEMENT],
      },
      {
        text: 'Do it all in one script. Write the result as one line per value, or as JSON, so the script can parse it. The class stays on the system: name it in the answer.',
        unless: [DELETE_CLASS],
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
    requires: [RUN_ANY],
    steps: [
      {
        text: 'Steps that share nothing: one script runs the classes and reports in order on one session, keeps each output, and stops at the first failure.',
        needs: [RUN_ANY],
        see: [RUN_CLASS, RUN_PROGRAM],
      },
      {
        text: 'Steps that must share state (one logical unit of work, memory, a function module and the commit after it): every run is its own session, so put the whole sequence into one helper class: its main method calls them in order, commits once at the end, and writes each step’s result.',
        needs: [HELPER_CLASS],
      },
      {
        text: 'A report with selection values (on premise): the helper class submits it with those values (SUBMIT … WITH … EXPORTING LIST TO MEMORY AND RETURN), reads the list back (LIST_FROM_MEMORY, LIST_TO_ASCI) and writes it.',
        needs: [HELPER_CLASS],
      },
    ],
  },
  {
    name: 'customizing',
    title: 'Customizing that only standard logic answers',
    summary:
      'Customizing whose value standard logic computes (number range levels, the factory calendar, conversions): call the function module from a helper class.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: 'Customizing kept in plain tables is a table read, as the dictionary hint says. This guide is for values standard logic computes from it: call the function module from a helper class instead of rebuilding its logic from the tables.',
        see: [{ hint: 'ddic' }],
      },
      {
        text: "Number ranges: the intervals of a number range object and each one's current level, with NUMBER_RANGE_INTERVAL_LIST.",
        needs: [HELPER_CLASS],
      },
      {
        text: 'The factory calendar: whether a date is a working day, and the next one, with DATE_CONVERT_TO_FACTORYDATE.',
        needs: [HELPER_CLASS],
      },
      {
        text: "Amounts in another currency at the system's exchange rates, with CONVERT_TO_LOCAL_CURRENCY.",
        needs: [HELPER_CLASS],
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
      'Read the logs no tool reads: application log messages (SLG1) and background job logs (SM37), through a helper class.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: 'Application log messages (SLG1) are stored compressed in a cluster, so no table read shows them. A helper class finds the logs with BAL_DB_SEARCH (by object, subobject, date and user), loads them with BAL_DB_LOAD, reads each message with BAL_LOG_MSG_READ, and writes its text.',
        needs: [HELPER_CLASS],
      },
      {
        text: "Background jobs (SM37): a helper class selects the jobs with BP_JOB_SELECT and reads a job's log with BP_JOBLOG_READ (its name and count), and writes each line.",
        needs: [HELPER_CLASS],
      },
      {
        text: {
          core: 'Short dumps, system messages and the SAP Gateway error log have tools of their own.',
          compact:
            'Short dumps, system messages and SAP Gateway errors have tools of their own.',
        },
        see: [{ hint: 'runtime-trace' }],
      },
    ],
  },
  {
    name: 'version-history',
    title: 'Read the version history ADT does not serve',
    summary:
      'Read the versions of an object whose history ADT does not serve (a data element, a domain, a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement) with the version function modules, through a helper class.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: "The version tools read the history ADT serves. For a data element, a domain or a package SAP lists the versions and refuses their content; a view, a message class and text elements have no version list there. A class enhancement has no history of its own there: on premise the version tools answer, for object_type enhancement, the version lists of its two program includes (…E the declarations and hooks, …EIMP the method bodies), and read each version with object_type include. SAP keeps only the active form of those includes, so the enhancement's own older versions, and an enhancement of another subtype, are read here.",
        see: [VERSIONS],
      },
      {
        text: 'No tool runs a function module: call the version function modules inside a temporary helper class, run it and delete it. SVRS_GET_VERSION_DIRECTORY_46 (objname, objtype; tables lversno_list of type VRSN, then version_list of type VRSD) lists the versions, 00000 the active one; SVRS_GET_REPS_FROM_OBJECT (object_name, object_type REPS, versno, 0 the active) or SVRS_GET_VERSION_REPS_40 reads one version of a program include into its table repos_tab.',
        needs: [HELPER_CLASS],
      },
      {
        text: "An enhancement implementation: its version list is under object type ENHO and its name. Read one version, the active one or an older one, as SAP's own version compare does: CL_ENH_FACTORY=>GET_ENHANCEMENT with that versno, then GET_DATA of its tool. A class enhancement's data (ENHCLASSMETHDATA) holds its attributes, its pre-, post- and overwrite methods and its new methods, and its method bodies (EIMP); CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE builds its E include (declarations and hooks) from that data and writes nothing. A hook implementation's GET_HOOK_IMPLS gives each implementation's spot, position and source. GET_DATA of a BAdI implementation (ENH_BADI_MAIN) holds its BAdIs, classes, flags and filter values; of an interface enhancement (ENHCLASSMETHDATA) its methods, attributes and events; of a function group enhancement (ENHFUGRDATA) the parameters it adds per function module; of a Web Dynpro enhancement (ENHWDYN) its controllers, their new code and its views. SAP keeps only the active form of the E and EIMP program includes.",
        needs: [HELPER_CLASS],
        see: [READ_CLASS_ENHANCEMENT],
      },
      {
        text: 'All of this in one script, which runs the function modules inside a temporary helper class in $TMP, deletes it at the end, and lists a deleted object as no versions:',
        needs: [READ_VERSION_HISTORY],
      },
    ],
  },
];
