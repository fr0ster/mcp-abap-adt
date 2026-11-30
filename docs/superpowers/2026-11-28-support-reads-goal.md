# Support reads over ADT — goal

## What it is for

An agent that supports an ABAP system answers "what does this statement do": it needs the ABAP
keyword documentation of the system it works on, not one from the web for another release. ADT
serves it on the cloud and on-premise systems measured. With this change the agent reads it
through MCP, in the core binaries, the `-ro` ones included, because nothing here changes the
system.

## Scope of 24.3.0 (the owner's decision)

The owner, 2026-11-30: «робимо те шо доступне з сервера. Нічого офлайна… Сенс показати
визначення логів і не показати вміст?» (we do what the server serves, nothing offline; what is
the point of showing the logs' definitions and not their contents?). So 24.3.0 ships the
keyword documentation read alone. The definitions of application log objects, application job
catalogs and application job templates (APLO, SAJC, SAJT) are left out: a definition without its
content is of no use. What an agent needs is the content, and ADT serves none of it:

| Content | On premise (S/4HANA 2025) | ABAP Cloud (trial) | Evidence |
|---|---|---|---|
| Application log entries (SLG1: by object, subobject, time) | no ADT endpoint | no ADT endpoint | recorded discoveries (`applicationlog/objects` is the APLO definition only); the feed list (`/sap/bc/adt/feeds`) of both kinds names none; on cloud a GET of the collection answers `400 uriMappingError`; the ADT resource classes found (`CL_ADT_RES_ABAP_LOGS` reads transport and DDIC logs, `CL_DLP_ADT_RES_*` dynamic logpoints) read no application log (measured 2026-11-30) |
| Job list, job run status, job log (SM37 / Application Jobs) | no ADT endpoint | no ADT endpoint | recorded discoveries; the feed lists (cloud's "BW Job Repository" is BW's); package `SBTI_APJ_ADTUI` holds only the SAJC/SAJT workbench classes, no resource controller; `CL_SEDI_ADT_PROGRAMRUN_JOB` only starts a job (`JOB_OPEN`/`JOB_SUBMIT`) (measured 2026-11-30) |
| ABAP keyword documentation | `/sap/bc/adt/docu/abap/langu` | the same | measured, below |

The feeds measured: on cloud the gateway error log, the Enterprise Event Enablement error log,
"BW Job Repository", runtime errors, URI creation errors, ATC findings, contract check
violations and system messages; on premise the same without "BW Job Repository", under "ABAP
System Monitoring". None is SLG1 or SM37.

What moves out of 24.3.0: the APLO, SAJC and SAJT definition reads, in full and compact sets
(`APLO/TYP`, `SAJC` and `SAJT` stay in `NOT_YET_SERVED`). The SLG1 and SM37 contents come
after 24.3.0: over RFC on premise, and over OData on cloud once that is measured.

## The behaviour

- **ABAP keyword documentation** (`/sap/bc/adt/docu/abap/langu`). The agent can use three
  forms:
  - the **query form**: search by a keyword and get the system's page for it, a hit list or
    the topic itself;
  - the **topic form** (`object=`): read one topic by the name a link carries;
  - the **position form** (`uri=`): read the topic for a position in a source.

  The language is the caller's; without it, SAP's default answers. A link on a page carries a topic name and a `version`. The
  topic form takes both and sends `version` as the link gave it, so the agent can follow a
  link to the page it points to (see "`version` is passed as a link carries it").

  Measured on cloud and on premise:
  - each of the three forms answered `200`;
  - the topic form is in neither discovery template, but every topic link on the pages read
    uses it;
  - asked with `Accept: application/xml`, the query form answered `406`, naming
    `application/vnd.sap.adt.docu.v1+html` as the accepted type; no other media type was
    tried;
  - a query with no hit answered `200` with a page titled "Not found", not `404`;
  - for the one position tried (a class source, line 1, column 1), the position form
    answered the documentation's start page. Whether a position inside a statement answers
    its topic is unverified.

  Measured on cloud only:
  - `language=DE` answered the same English page as `EN`. Whether another language is
    served depends on the system (unverified).
  - SAP's `sap-perf-fesrec` showed a first read of a page taking up to about 100 s on the
    server, and the same page asked again under 1 s.
- **Tool sets.**
  - Full sets (core, core-ro, on stdio, HTTP and SSE): `GetAbapKeywordDocumentation`, a
    long read (it may run in the background, as the listed long reads do): measured on cloud,
    a first read of a page took up to about 100 s on SAP's side.
  - Compact sets (compact, compact-ro): `HandlerSystem` action `keyword_documentation`.
    `HandlerSystem` is a long read already, and the action follows it as it is, so the compact
    tool count does not grow.
  - It is a read, so every `-ro` binary carries it. It is no data tool: the keyword
    documentation is SAP's product text.
- **Answer forms.** The tool takes `detail` like the other reads:
  - `raw` answers the document as ADT sent it;
  - for the keyword documentation, every level keeps every link the page carries: each
    topic link with its topic name, `version` and label, and each external link with its
    URL and label;
  - `terse` is the page's text and those links;
  - what `medium` and `full` add is set in the spec;
  - every level other than `raw` is a reading in adt-strategies, never trimmed afterwards.
- **Availability.** Three things decide it, kept apart:
  1. **Eligibility per system kind and per form, decided at development time from
     measurements.**
     - Each form is eligible on a kind only after a live read on that kind met that form's
       own condition. A `200` alone is not enough.
     - The conditions:
       - query form: a keyword with hits answers its hit list or its topic, with text;
       - topic form: a topic name answers that topic's page, with text;
       - position form: a position inside a statement answers that statement's topic, not
         the start page;
     - A tool is listed on a kind (`available_in`) when at least one of its forms is
       eligible there.
     - A form not eligible on the kind of the system reached is refused as not served,
       with no request, whatever discovery says. Which forms are eligible on which kind is
       a static table in the code, beside its live tests.
     - As measured:
       - on `onprem` and `cloud`, the query form and the topic form are eligible;
       - the position form is eligible nowhere yet, since the one position tried answered
         the start page; its live test has to show a statement's topic first;
       - the keyword documentation is off on `legacy` in 24.3.0: no form of it is measured
         there.
  2. **The runtime gate, from the system's discovery alone.** An eligible form is served
     only when the discovery of the system reached lists what that form needs. Otherwise it
     is refused as not served, with no request. Each form needs:
     - the query form: the collection with its `query` template;
     - the position form: the collection with its `uri` template;
     - the topic form: the collection, since no template announces it.

     The discovery answer is kept per system, as abapGit's is.
  3. **No runtime probing.** Nothing is sent to find out whether a form works. The
     measurements behind step 1 are made during development, by the live tests.

- **Access restrictions hold.** The new tool and the new `HandlerSystem` action can be denied
  through `--deny-actions` like any other.

## Invariants

- **SAP's answer reaches the model as it is, at every `detail`.**
  - A non-`2xx` answer reaches the model as a failure, with SAP's status and SAP's message
    (its exception document's text), whatever level was asked for.
  - No level turns a failure into a success or a success into a failure.
  - A `200` "Not found" page is a success at every level. Its text says there is no hit,
    as SAP wrote it; the server adds no verdict of its own.
  - Nothing is retried and nothing is substituted.
- **One adt-clients member, one request, one endpoint, no interpretation.** Each form of the
  keyword documentation is its own member. A member sends
  the caller's parameters as given and answers through the result and analyse strategies it
  is handed. Readings and verdicts live in adt-strategies.
- **`version` is passed as a link carries it.**
  - The discovery templates list `version`. On the pages read, the topic links carried
    `version=5` on cloud and `version=X` on premise, whether or not the page itself was
    asked with a `version`.
  - Measured on cloud for three topics and on premise for three topics: the page without
    `version` differed from the page with `5` and from the one with `X`, and those two
    differed from each other. So a link is followed only by sending its `version`.
  - Measured on both kinds: `1` and `6` answered `500`, while `2`, `3`, `4`, `5` and `X`
    answered `200`.
  - What each value selects is unverified. The parameter is described as "the `version` a
    documentation link carries", with no meaning of its own.
  - Without it, SAP's default answers.
- **No server-chosen limits.** The server sets no result count, size cut, page limit or
  timeout of its own on any of these reads. A page or a document is answered whole at the
  chosen `detail`.
- **Every SAP claim is measured or marked unverified,** in the code comments, the docs and
  the tests. Each tool is pinned by unit tests, and by live tests on every system kind that
  lists it.
- **Descriptions name nothing concrete.** No object, package or keyword example in a tool or
  parameter description.
- **Packages from the registry, in order.** Packages are published in this order:
  1. `@mcp-abap-adt/interfaces-adt`;
  2. `@mcp-abap-adt/adt-strategies` and `@mcp-abap-adt/adt-clients`;
  3. `mcp-abap-adt`.

  Each consumer builds only against the published version.

## Packages touched

- `@mcp-abap-adt/interfaces-adt`: the contracts.
- `@mcp-abap-adt/adt-clients`: the members.
- `@mcp-abap-adt/adt-strategies`: the readings.
- `mcp-abap-adt` 24.3.0: the keyword documentation tool, its `HandlerSystem` action and their
  docs. The library stages (interfaces-adt 34, adt-strategies 0.30, adt-clients 49) shipped the
  definition members too; the server leaves them unused in 24.3.0.

The breakdown within each package is the spec's.

## Out of scope

- The APLO, SAJC and SAJT definition reads (the owner's decision, "Scope of 24.3.0").
- SLG1 log entries and messages, SM37 jobs, steps and job logs, and SP01 spool.
  - No ADT collection or feed serves them on either kind (measured 2026-11-30, "Scope of
    24.3.0"); RFC-enabled function modules serve them on both.
  - After 24.3.0: over RFC on premise, and over OData on cloud once that is measured.
- Report variants and function-module test data.
- IMG and customizing search. The research found no ADT path for it, and reading the
  tables is excluded by the SAP API Policy (FAQ Q33).
- SM50 work processes. Measured: `403` on cloud, `405` on premise.
- SE61 general texts (DOCT).
- Writing, creating, locking or deleting any APLO, SAJC or SAJT object.
- The keyword documentation on `legacy`: it belongs to the legacy live-coverage task. That
  task measures each form against its condition from "Availability".
