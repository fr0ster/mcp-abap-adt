/**
 * The workaround guides (spec §7): what ADT offers no tool for but a script
 * can do — `mcp-abap://guide/workaround/<name>`. A workaround is a helper
 * class that calls standard function modules (owner, 2026-12-13); reading
 * a table is a tool (the data tools' SQL read) and is named in the tool
 * hints, never here: a workaround page names the library script and what
 * it reads, and leaves the route — that read or a helper class — to the
 * script (owner, 2026-12-14). Only what the handler code shows no tool for: dumps,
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
 * `CL_ENH_TOOL_HOOK_IMPL->GET_HOOK_IMPLS` (on premise, 2026-12-14);
 * `DOCU_GET` (version_active_or_last other than L: the newest active
 * version), `READ_TEXT`, `BAPI_APPLICATIONLOG_GETDETAIL` (a list of log
 * numbers), `DDIF_FIELDINFO_GET` with `DO_NOT_WRITE`, the tables `DOKHL`,
 * `DOKTL`, `STXH`, `TBTCO`, `BALHDR`, `E070` and `E071K` (on premise,
 * 2026-12-14). Where a table holds the answer and the data tools may be
 * off, a library script reads it with the SQL read where served and else
 * selects it inside its helper class (owner, 2026-12-14).
 */
import type { Page } from './pages.js';
import {
  ACTIVATE_CLASS,
  APPLICATION_LOG,
  CREATE_CLASS,
  DELETE_CLASS,
  DUMPS,
  LOCK_CLASS,
  LONG_TEXT,
  PACKAGE_CONTENTS,
  RUN_ANY,
  RUN_CLASS,
  RUN_PROGRAM,
  RUN_SCRIPT,
  SEARCH_OBJECT,
  TABLE_FIELDS,
  UPDATE_CLASS,
  VERSION_SOURCE,
  VERSIONS,
  WHERE_USED,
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
/** The library scripts of the logs, texts, field catalog and transport keys workarounds. */
const READ_APPLICATION_LOGS = {
  script: 'workaround/read-application-logs',
} as const;
const BACKGROUND_JOBS = { script: 'workaround/background-jobs' } as const;
const READ_DOCUMENTATION = { script: 'workaround/read-documentation' } as const;
const READ_SAPSCRIPT_TEXTS = {
  script: 'workaround/read-sapscript-texts',
} as const;
const READ_FIELD_CATALOG = { script: 'workaround/read-field-catalog' } as const;
const READ_TRANSPORT_KEYS = {
  script: 'workaround/read-transport-keys',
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
        text: {
          core: 'Before the class selects from a table, read the table’s columns first; a guessed column fails the activation, and every retry is another run:',
          compact:
            'Before the class selects from a table, read the table’s columns first (part fields); a guessed column fails the activation, and every retry is another run:',
        },
        needs: [TABLE_FIELDS],
      },
      {
        text: 'Activate it, run it and read its console output.',
        needs: [ACTIVATE_CLASS, RUN_CLASS],
      },
      {
        text: 'Do it all in one script and delete the class at the end, also when a step failed. Write the result as one line per value, or as JSON, so the script can parse it.',
        needs: [RUN_SCRIPT, DELETE_CLASS],
        inScript: true,
      },
      {
        text: 'A worked example of all of this, which reads the code of a class enhancement:',
        needs: [READ_CLASS_ENHANCEMENT],
      },
      {
        text: 'Do it all in one script. Write the result as one line per value, or as JSON, so the script can parse it. The class stays on the system: name it in the answer.',
        needs: [RUN_SCRIPT],
        unless: [DELETE_CLASS],
        inScript: true,
      },
      {
        text: 'Mind what it does: the class runs as your user and its database changes and commits are real.',
        facts: true,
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
        text: 'For independent class and report calls, use one script to run them in order, keep each output and stop at the first failure.',
        needs: [RUN_ANY, RUN_SCRIPT],
        see: [RUN_CLASS, RUN_PROGRAM],
        inScript: true,
      },
      {
        text: 'Steps that must share state (one logical unit of work, memory, a function module and the commit after it): every run is its own session, so put the whole sequence in one helper class. Its main method calls the steps in order, commits once at the end if required, and writes each step’s result.',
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
        text: 'This guide is for customizing values standard logic computes: call the function module from a helper class instead of rebuilding its logic from the customizing tables.',
        needs: [HELPER_CLASS],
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
        facts: true,
      },
    ],
  },
  {
    name: 'logs',
    title: 'Read application logs and job logs',
    summary:
      'Read application log messages (SLG1) and background job logs (SM37): each step names the tool, the tables or the helper class that reads it.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: 'Application logs (SLG1): the headers are rows of BALHDR (by object, subobject, external number, program, user and date), the messages a cluster in BALDAT. The application-log read selects the logs and decodes the messages itself, their texts from T100 in a language asked for; a log it cannot decode is named first with the reason. List the headers first (messages false) when a selection may hold many logs.',
        needs: [APPLICATION_LOG],
      },
      {
        text: 'Where the application-log read is not served, a helper class reads the messages of a list of log numbers with one call of BAPI_APPLICATIONLOG_GETDETAIL, or loads the logs with BAL_DB_LOAD (found with BAL_DB_SEARCH) and reads each message with BAL_LOG_MSG_READ, and writes its text.',
        needs: [HELPER_CLASS],
        unless: [APPLICATION_LOG],
      },
      {
        text: "Background jobs (SM37): the jobs are rows of TBTCO; a job's log, where SAP keeps it in its tables, is rows of the job log table TBTCO-JOBLOG names (DB<n>: TBTCJOBLOG<n>), each text built from T100. A log in TemSe, and the rest of job management (status, spool, start, cancel, deschedule, delete, copy), go through the XBP interface over RFC (BAPI_XBP_JOB_*, a logon with BAPI_XMI_LOGON where the system answers XM/028).",
        facts: true,
      },
      {
        text: 'Each in one script, which reads the log headers (BALHDR) and their messages and deletes any helper class it creates at the end, where the application-log read is not served:',
        needs: [READ_APPLICATION_LOGS],
      },
      {
        text: 'One script for background jobs: list and log from the tables, and over RFC everything through XBP, as far as the allow list reaches:',
        needs: [BACKGROUND_JOBS],
      },
      {
        text: 'Use the runtime feeds for short dumps, system messages and SAP Gateway errors. When the incident includes a short dump, note its ID and correlate its timestamp with the application or job log.',
        needs: [DUMPS],
        see: [{ hint: 'runtime-trace' }],
      },
    ],
  },
  {
    name: 'texts',
    title: 'Read documentation, message long texts and SAPscript texts',
    summary:
      'Read the long texts no ADT tool reads: SAPscript texts (SO10, forms and the long texts of documents), object documentation and message long texts (SE61); each step names the tool or the helper class that reads it.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: "SAPscript texts (object, name, ID, language; TEXT and ST for a standard text, FORM with DEF and TXT for a form's definition and texts) are rows of STXH, their lines compressed in STXL. The long-text read selects them by object, name or pattern, ID and language and decodes the lines itself: each text's header and lines, a text it cannot decode named first with the reason.",
        needs: [LONG_TEXT],
      },
      {
        text: "Documentation (a data element's, a function module's, a class's) and message long texts are SE61 documents: a document class (DE, FU, CL; NA for a message, its object the message class and number) and an object name. A helper class reads one with DOCU_GET; with version_active_or_last other than L it gives the newest active version, and nothing for a document that has none. Its rows are DOKHL (versions and state) and DOKTL (lines).",
        needs: [HELPER_CLASS],
      },
      {
        text: 'Where the long-text read is not served, a helper class reads each SAPscript text with READ_TEXT, its header too; its headers are rows of STXH, which a name pattern is looked up in.',
        needs: [HELPER_CLASS],
        unless: [LONG_TEXT],
      },
      {
        text: 'Each in one script, which reads the documents (DOKHL, DOKTL) line by line and deletes any helper class it creates at the end:',
        needs: [READ_DOCUMENTATION],
      },
      {
        text: 'The same for SAPscript texts (STXH and READ_TEXT), where the long-text read is not served:',
        needs: [READ_SAPSCRIPT_TEXTS],
      },
    ],
  },
  {
    name: 'field-catalog',
    title: "A table's field catalog: offsets, labels, fixed values",
    summary:
      'Read what the resolved field list of a table, a structure or a view does not state (offsets, domains, check tables, labels, fixed values) from the dictionary tables, and the offsets with DDIF_FIELDINFO_GET.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: "The field list of a table, a structure or a database view, its includes and appends resolved, has a tool of its own. Each field's offset, domain, check table, internal type and lengths, conversion exit, labels and fixed values come from DDIF_FIELDINFO_GET in a helper class: pass ALL_TYPES = 'X', since without it the function module raises NOT_FOUND for a structure with a substructure, and DO_NOT_WRITE = 'X', since without it it may write its text buffer; a field's fixed values with its name as LFIELDNAME.",
        needs: [HELPER_CLASS],
        see: [TABLE_FIELDS, { hint: 'ddic' }],
      },
      {
        text: 'All of this in one script, which takes each fact from the first route that gives it — the dictionary tables, DDIF_FIELDINFO_GET over RFC, then a helper class it deletes at the end — and says first what it could not read:',
        needs: [READ_FIELD_CATALOG],
      },
    ],
  },
  {
    name: 'transport-keys',
    title: 'The table keys a transport request carries',
    summary:
      'Read the table keys of a transport request and its tasks (which entries of a table or customizing object it carries), which the transport tools name but do not read.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: "The transport tools name a request's table entries (TABU, CDAT, …) but not their keys. The keys are rows of E071K, a request's tasks rows of E070 (its parent request STRKORR); a helper class selects them.",
        needs: [HELPER_CLASS],
        see: [{ hint: 'transport' }],
      },
      {
        text: 'All of this in one script, which reads the keys (E071K) of a request and its tasks (E070) and deletes any helper class it creates at the end:',
        needs: [READ_TRANSPORT_KEYS],
      },
    ],
  },
  {
    name: 'version-history',
    title: 'Read the version history ADT does not serve',
    summary:
      'Read the versions of an object whose history ADT does not serve (a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement; a data element or a domain where the version tools do not list it) with the version function modules, through a helper class.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: "On premise ADT lists a data element's and a domain's versions; SAP refuses those versions' content, and a package's too. A view, a message class and text elements have no version list there. A class enhancement has no history of its own there. Its two program includes hold the declarations and hooks (…E) and the method bodies (…EIMP). SAP keeps only the active form of those includes, so the enhancement's own older versions, and an enhancement of another subtype, are read here.",
        facts: true,
      },
      {
        text: 'Use the version tools for the history ADT serves. For `object_type: enhancement`, they list the versions of the two includes on premise. Read a listed version with `object_type: include`.',
        needs: [VERSIONS, VERSION_SOURCE, { kind: 'onprem' }],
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
        text: "A data element or a domain: SVRS_GET_VERSION_DTED_40 (object_name, versno; tables dd04v_tab of type DD04V, dd04tv_tab of type DD04TV) and SVRS_GET_VERSION_DOMD_40 (tables dd01v_tab DD01V, dd01tv_tab DD01TV, dd07v_tab DD07V, dd07tv_tab DD07TV) read one version and write nothing; versno 00000 reads the active one from the dictionary, and NO_VERSION answers a version SAP does not keep or an object with no active form. DD04V holds the data element's domain, type, length, decimals, flags and its labels' lengths; DD04TV its description and short, medium, long and heading labels per language. DD01V holds the domain's type, length, decimals, conversion exit and value table; DD01TV its description per language; DD07V its fixed values and intervals by position; DD07TV their texts per language.",
        needs: [HELPER_CLASS],
      },
      {
        text: "All of this in one script, which reads the version directory and a program include's version without a class where it can, runs the rest inside a temporary helper class where the server allows temporary objects, deletes it at the end, lists a deleted object as no versions, and renders a data element's or a domain's version as text:",
        needs: [READ_VERSION_HISTORY],
      },
    ],
  },
  {
    name: 'class-enhancement',
    title: 'Read a class enhancement',
    summary:
      'Read the code of a class enhancement (an enhancement implementation of a class), or of each active one of a class, which ADT does not serve as one object: it is read include by include.',
    requires: [HELPER_CLASS],
    steps: [
      {
        text: 'ADT does not read a class enhancement as an object. The object (ENHO, subtype XH) is listed by the package, the where-used list and the object search, and its object properties answer; a read of the object itself fails (500, or 406 for every content type), it serves no source of the whole, and the enhancement list of the class answers none (measured on premise, 2026-12-16). Its code is in program includes named after it, padded with = to 30 characters: …E (its declarations and hooks), …EIMP (its method bodies) and one …EMnnn per method it adds, each named by an INCLUDE statement of the first two; the numbers may have gaps. ADT refuses names of this length but serves the version history of each include, whose version 0 is the active source (measured on premise, 2026-12-31).',
        see: [PACKAGE_CONTENTS, WHERE_USED, SEARCH_OBJECT],
      },
      {
        text: 'Where ADT does not give them, a helper class finds the includes in TRDIR (the …E include and every one whose name continues it) and reads each with READ REPORT, writing every line out. To start from the class, its active class enhancements are rows of ENHOBJ (the class as the enhanced object) with ENHHEADER, tool CLASENH.',
        needs: [HELPER_CLASS],
      },
      {
        text: 'All of this in one script, by the enhancement or by the class it enhances, which reads the includes over ADT and creates a helper class, deleted at the end, only where ADT does not give them:',
        needs: [READ_CLASS_ENHANCEMENT],
      },
    ],
  },
];
