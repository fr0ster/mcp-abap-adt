Scripts that read what ADT does not serve. Each takes the existing ways first: the SQL read where
the server serves it (`--enable-data-tools`), and, where a function module is all it takes, a call of
it over the run's RFC destination where the operator's allow list holds it (`mcp.rfc` tells; the
module is named under each script). Where those do not reach, it creates a temporary class
implementing `if_oo_adt_classrun`, runs it, takes its result from the console output, and deletes it
at the end, also when a step failed — an error then says whether the class was deleted, and names
it when it was not. The class is created only where the server was started with
`--allow-temporary-objects`, in the package and under the name the server gives
(`mcp.temporaryObjects`); the server refuses any other, and deletes in the run's cleanup a class a
stopped run left. Without the permission, and without another way, a script says what it lacks —
the parameter or the module — and creates nothing. ABAP Cloud has no local package, so there is no
temporary class there, and these scripts are not listed there.

Each stores its result unit by unit — one job, one log, one document, one object, one request, one
text, one screen, one version list or code read — each a resource of this session (JSON), so a broad read is
never refused whole by the store's bound of one resource; and an index resource lists every unit as
`{ of, unit, holds, uri }`: the result's field it belongs to, its name, one line saying what it holds,
its resource. It answers only the index in `resources` (in parts, each listing its `first` to `last`
unit, when the store refuses it whole), `next` — read it with `ReadResource`, then the units you
need —, `counts` (the length of each list), `stored` (the units stored), and its route and helper
class. `incomplete` is there only where an SQL read served fewer rows than SAP counts, one line for
each such read: the result is then not all there is, and an object asked for is never said not to
exist because of it. Where the helper class could not be deleted, what was read is answered all the
same, with `deleted: false`, the reason in `delete_failed` and the name in `class_name`: the class is
still there. A unit the store refuses alone (its bound, which the server's operator sets) is named in
`refused` with the store's words, and in the index; the other units are stored. The result each
section below describes is the units put back in their fields.

Each script's args, with their types, and what it returns are in its block below and in its
`ListResources` description, one line from its header.

## read-class-enhancement

Answers: the code of a class enhancement (an enhancement implementation of a class: its pre-,
post- and overwrite methods, its added attributes and methods), which ADT does not serve. Use it when
an analysis needs that code; `development` and `corpus` list such an enhancement as a gap
`enhancement_unread`.

It is the worked example of the helper-class workaround: it creates a temporary class
(the server's prefix, `RCE_` and 8 hex digits) implementing `if_oo_adt_classrun`, whose
`main` finds every include of each enhancement — in `TRDIR`, the include named after it, padded
with `=` to 30 characters and followed by `E`, and every include whose name continues it: `EIMP`
(the method bodies), `EM001`, `EM002`, … (one per enhanced method) — reads each with
`READ REPORT` and writes its lines out; activates it; runs it and takes the lines from its console
output; and deletes the class at the end, also when a step failed — an error then says whether the
class was deleted, and names it when it was not. The class runs as your user.

Where the run's RFC destination allows `RPY_PROGRAM_READ` (`mcp.rfc`), no class is created: each
include is read with that module (route `rfc`). The includes are those `TRDIR` lists under the `E`
include's name, by the SQL read where it is served — one the module does not find is `missing`;
without the SQL read the script reads `E` and `EIMP` where they are there, then `EM001`, `EM002`,
… until the module answers that one is not there (its exception `NOT_FOUND`); any other failure of
the module is an error. Given a `class`, its enhancements are found by the SQL read; without it,
over RFC, by the class's where-used list (`GetWhereUsed`, compact `HandlerSystem` `where_used`):
each class enhancement (`ENHO/XH`) it names is kept where the module finds its `E` include and its
`EIMP` makes it a friend of the class (`CLASS <class> DEFINITION LOCAL FRIENDS`), as SAP writes it
for a class enhancement — another class's enhancement that only uses the class is left out.

- **`enhancement`**: the enhancement implementation's name; all its includes are read.
- **`class`**: instead, the enhanced class: its active class enhancements (`ENHOBJ` with
  `ENHHEADER`, tool `CLASENH`) are found — by SQL where the SQL read is served (`GetSqlQuery`,
  compact `HandlerGetData`), which creates no class when there is none; else by the same `SELECT`
  inside the helper class — and each is read whole.
- Example: `{ enhancement: 'ZMY_CLASS_ENHANCEMENT' }`, or `{ class: 'ZCL_MY_CLASS' }`.

It returns `{ class?, found_by?, enhancements, absent?, note?, includes, route?, class_name?,
deleted?, delete_failed?, incomplete? }`:
each include as `{ enhancement, include, lines }` (its lines as `READ REPORT` or `RPY_PROGRAM_READ`
read them) or
`{ enhancement, include, missing }`, in name order; `absent` names an enhancement with no
include; with `class`, `found_by` says whether SQL, the where-used list or the helper class found
the enhancements, and
`note` says when the class has none; `route` is `rfc` or `helper-class`, as the includes were read.
An enhancement given by name with no include is an error.

## read-version-history

Answers: the version history ADT does not serve — a package, a view, a table, a message class,
an enhancement implementation, a data element or a domain where the version tools list none — as the version directory lists it, and,
for a program include or an enhancement implementation, one version's code, and for a data element
or a domain, one version's definition as text. Use it when the version tools refuse the object type
or list versions whose content SAP refuses (a data element's or a domain's).

The version directory (`VRSD`) is read with the SQL read where it is served, and one version of a
program include over RFC with `SVRS_GET_VERSION_REPS_40` where allowed: then no class is created
(route `sql` or `sql+rfc`). Everything else runs inside a temporary class
(the server's prefix, `RVH_` and 8 hex digits) implementing `if_oo_adt_classrun`: it creates
the class, activates it, runs it, takes the result from its console output, and deletes the class
at the end, also when a step failed — an error then says whether the class was deleted, and names
it when it was not. The class runs as your user. Its `main`:

- lists the versions with `SVRS_GET_VERSION_DIRECTORY_46` (0 the active one);
- reads one version of a program include (`REPS`) with `SVRS_GET_REPS_FROM_OBJECT`;
- reads one version of an enhancement implementation (`ENHO`), the active one or an older one, the
  way SAP's own version compare does: `CL_ENH_FACTORY=>GET_ENHANCEMENT` with that `versno`, then
  `GET_DATA`. A class enhancement gives its `E` include (declarations and hooks), built from that
  version's data by `CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE`, which writes nothing; its
  `EIMP` include (method bodies); and a summary of what it adds. A hook implementation gives each
  implementation's spot, position and source. A BAdI implementation gives its spot and each
  implementation: BAdI definition, implementing class, `active` and `is_default`, filter values. An
  interface enhancement gives its added attributes, methods with their parameters, and events. A
  function group enhancement gives each function module with the parameters it adds, by kind
  (`importing`, `exporting`, `changing`, `tables`). A Web Dynpro enhancement gives its controllers
  with their new code (`code_body`, line by line) and its views. These rows are read field by field
  (RTTI): every component that is set, a table as its row count (`<name>_count`). Any other tool (a
  Web Dynpro configuration enhancement) is named, with a plain statement that the script does not
  read its content yet;
- reads one version of a data element (`DTED`) with `SVRS_GET_VERSION_DTED_40` and of a domain
  (`DOMD`) with `SVRS_GET_VERSION_DOMD_40` — version `0` the active one, read from the dictionary —
  and writes each row of the tables they fill (`DD04V`, `DD04TV`; `DD01V`, `DD01TV`, `DD07V`,
  `DD07TV`) field by field. Neither writes anything.

- **`name`**: the object's name as the version directory keeps it; an enhancement implementation by
  its own name.
- **`type`**: the version object type: `DTED` data element, `DOMD` domain, `DEVC` package, `VIED`
  view, `TABD` table, `MSAD` message class, `MESS` message, `ENHO` enhancement implementation,
  `REPS` program or include source. `DTEL`, `DOMA`, `VIEW`, `TABL` and `MSAG` are taken for theirs.
- **`version`** (optional): read that version too (`0` or `'active'`: the active one): its code for
  `REPS` and `ENHO`, its definition for `DTED` and `DOMD`; refused for any other type.
- Example: `{ name: 'ZMY_CLASS_ENHANCEMENT', type: 'ENHO', version: 1 }`, or
  `{ name: 'ZMY_DOMAIN', type: 'DOMA', version: 'active' }`.

It returns `{ name, type, versions, note?, code?, enhancement?, definition?, route, class_name?,
deleted?, delete_failed? }` (`route` `sql`, `sql+rfc` or `helper-class`):

- `versions`: each version's number, request, author, date and time. Where the version directory lists
  none, it is an empty list and a `note` that says so, not an error; a `version` asked for is read also
  then, and answered with its content or why it is missing.
- `code`: a program include's lines, a class enhancement's `E` and `EIMP` includes
  (`{ include, version, lines }`, or `missing` with the reason), or a hook implementation's
  implementations (`{ hook, spot, position, version, lines }`).
- `enhancement`: the enhancement's tool; for a class enhancement, its summary (`class`,
  `attributes`, `pre_methods`, `post_methods`, `overwrite_methods`, `new_methods`, and the counts of
  `types`, `events` and `interfaces`); for a hook implementation, the object it enhances and its
  program; for a BAdI implementation `spot` and `implementations` (each with `filter_values`); for
  an interface enhancement `interface`, `attributes`, `methods` (each with `parameters`), `events`;
  for a function group enhancement `function_group` and `functions` (each with its parameters by
  kind); for a Web Dynpro enhancement `component`, `controllers` (each with `code`) and `views`;
  `missing` with SAP's words when the version cannot be read.
- `definition`: a data element's or a domain's version as lines of text (`{ version, lines }`). A
  data element: its domain, type, length, decimals and output length, the flags that are set
  (conversion exit, value table, parameter ID, search help, change document, original language),
  who changed it last, then its texts per language (description and the short, medium, long and
  heading labels, each with its length). A domain: its type, length, decimals and output length,
  conversion exit, value table and other set flags, who changed it last, its description per
  language, then its fixed values (a value or an interval, each with its texts per language).
  `{ version, missing }` says why there is none: SAP keeps no such version (`no such version`), the
  object has no active form (`no active version`, a deleted object), or SAP stored the version
  empty.

## read-documentation

Answers: object documentation and message long texts — SE61 documents such as a data element's, a
function module's or a class's documentation, and a message's long text — which ADT does not serve. Each
document's newest active version, line by line in SAP's ITF.

With the SQL read served (the data tools on), it reads the document tables (`DOKHL` for the versions
and their state, `DOKTL` for the lines; both reads side by side) and creates nothing. Without it, it
calls `DOCU_GET` for each document inside a temporary class (the server's prefix, `RDO_` and 8 hex digits
by default), runs it and deletes it at the end, also when a step failed. Either way the version is
the newest active one (state `A` or `O`), as `DOCU_GET` picks it; a document with no active version
is answered `missing`.

- **`documents`** (optional): each `{ id, object, language?, type? }` — `id` the document class (`DE`
  data element, `FU` function module, `CL` class, `NA` message long text, …), `object` its name as
  SE61 keeps it, `language` a one-letter SAP language key, `type` `E` or `T`. Without a `type` the
  route decides: the SQL read takes the newest active version of either type (`E` before `T` in the
  same version), the helper class reads `E`, as `DOCU_GET` does by default — a document with a `T`
  version only is found by SQL alone, so name the type where it matters.
- **`messages`** (optional): message long texts, each `{ class, number, language? }`; read as the
  document `NA` `<class><number>`.
- **`language`** (optional): the one-letter SAP language key of every document that names none.
- Example: `{ language: 'E', documents: [{ id: 'DE', object: 'ZMY_DATA_ELEMENT' }], messages: [{ class: 'ZMY_MESSAGES', number: 1 }] }`.

It returns `{ documents, route, class_name?, deleted?, delete_failed?, incomplete? }`: each document
as asked, in order, one asked for twice once —
`{ id, object, language, type, version, state?, lines }`, each line its paragraph format (two
characters) and its text, or `{ id, object, language, missing }` with the reason. A document
whose lines may not all be there says so in its own `incomplete`; so does one whose newest active
version could not be established, as where its lines came without their header (it has no `state`
then). `route` is `sql` or `helper-class`.

## background-jobs

Answers: background jobs (SM37), which ADT does not serve: lists them and reads their logs and,
over RFC, also reads, starts, stops, copies and deletes them. `action` names what is done.

**Over RFC**, with the XBP modules an action needs on the server's allow list (`mcp.rfc`), every
action goes through the XBP interface (`BAPI_XBP_*`, as the external user `MCP-ABAP-ADT`):

| `action` | Module | Writes |
| --- | --- | --- |
| `list` | `BAPI_XBP_JOB_SELECT` | no |
| `log` | `BAPI_XBP_JOB_JOBLOG_READ` (by `name`, `BAPI_XBP_JOB_SELECT` first): a log in TemSe too, each text as SAP built it | no |
| `read` | `BAPI_XBP_JOB_READ`: the header and the steps | no |
| `status` | `BAPI_XBP_JOB_STATUS_GET` | no |
| `spool` | `BAPI_XBP_JOB_SPOOLLIST_READ_20`: the plain list of one step | no |
| `create` | `BAPI_XBP_JOB_OPEN`, `BAPI_XBP_JOB_ADD_ABAP_STEP`, `BAPI_XBP_JOB_CLOSE`: a scheduled job of one ABAP step | yes |
| `start` | `BAPI_XBP_JOB_START_IMMEDIATELY` or `BAPI_XBP_JOB_START_ASAP` (`when`) | yes |
| `abort` | `BAPI_XBP_JOB_ABORT` | yes |
| `deschedule` | `BAPI_XBP_DESCHEDULE_JOB` | yes |
| `delete` | `BAPI_XBP_JOB_DELETE` | yes |
| `copy` | `BAPI_XBP_JOB_COPY` | yes |

A writing action runs only where the server's set writes (`mcp.writes`, a server started with
`--set rw`); on a server serving `ro` it is refused before any call. Where `create` cannot add the
step or close the job, the job it opened is deleted again (`BAPI_XBP_JOB_DELETE`, where allowed),
and the error says so. A system without the default XBP logon answers `XM/028`: with
`BAPI_XMI_LOGON` allowed the run logs on to XBP 3.0 once, repeats that call and logs off at its end
(`BAPI_XMI_LOGOFF`), and `logon` says so; else `XM/028` is the error, naming `BAPI_XMI_LOGON`. A
call SAP refuses fails a writing action, `read` and `spool` with SAP's message; for `log` and
`status` the job is `missing` with it.

**Without the XBP modules**, `list` and `log` are a plain table read with the SQL read
(`--enable-data-tools`; without it the script says so and reads nothing): the jobs from the job
table `TBTCO`, then each job's log from the job log table `TBTCO` names (`JOBLOG` `DB<n>`:
`TBTCJOBLOG<n>`), by job name and count, in line order. Each text is built from `T100` as
`BP_JOBLOG_READ` builds it (`&1` to `&4` by number, each other `&` the next variable), in English
(`language: 'E'`: a script cannot know the logon language). A stored line that names no message is
answered as `BP_JOBLOG_READ` answers it, no message and no text, with `blank` saying so; a line
whose text cannot be built keeps its `variables` and says why in `unread`. A log `TBTCO` marks
trivial (`TRIV`) has no stored line (`log: []`, `empty`); a job for which `TBTCO` names none is
`missing`. A log kept in TemSe (any other `JOBLOG`) is not in a table: the job is `missing` with
words naming the way to it, this action over RFC. The other actions have no way without RFC and
say so. `route` is `rfc` or `sql`.

- **`action`** (required): `list`, `log`, `read`, `status`, `spool`; `create`, `start`, `abort`,
  `deschedule`, `delete`, `copy`.
- **`jobs`** (`list`, `log`, `status`): each `{ name, count }`, as SM37 shows them.
- **`name`**: for `list` and `log` a job name or a pattern with `*` (a `_` or a `%` in it is
  itself; give `jobs` or `name`); for an action on one job its name, with **`count`** (8 digits);
  for `create` the new job's name.
- **`from`**, **`to`**, **`user`**, **`status`** (`list`, `log`): the start dates (`YYYY-MM-DD`),
  the user who scheduled the job, the status letters to keep (`P` scheduled, `S` released, `Y`
  ready, `R` active, `F` finished, `A` cancelled).
- **`step`** (`spool`, required; `copy`: the one step copied), **`first_page`**, **`last_page`**
  (`spool`).
- **`program`** (`create`, required), **`variant`**, **`user`** (the step's user),
  **`language`**, **`job_class`** (`A`, `B`, `C`), **`target_server`** (`create`, `start`).
- **`when`** (`start`, required): `immediately` (refused where no work process is free) or `asap`.
- **`target_name`** (`copy`): the copy's name.
- Examples: `{ action: 'log', name: 'Z_NIGHTLY*', from: '2026-12-01', status: 'A' }`;
  `{ action: 'start', name: 'Z_NIGHTLY', count: '12345678', when: 'asap' }`.

Every answer is stored by the library's contract: `list`, `log` and `status` job by job — each job
`{ name, count, status, started?, ended?, user, client }`, with `log` for `log` (each line `{ time,
type, message, text }`, the message as `ID/number`), or `missing` with the reason; a job asked for
in `jobs` that is not there is `{ name, count, missing }` —, `read` as one `definition` (`{ name,
count, header, steps }`, their empty fields left out), `spool` as one `spool` (`{ name, count, step,
lines }`). A writing action stores its index alone and answers beside it `{ job, done }`, `create`
also `step`, `copy` also `copy` (the new job's `{ name, count }`). It returns `{ action, route,
logon?, language?, incomplete?, … }` beside the index.

## read-application-logs

Answers: application logs (SLG1), which ADT does not serve — their messages are stored compressed.

The headers come from the log table `BALHDR` — with the SQL read where it is served (no class is
created when no log matches), else selected by the helper class itself. All their messages are read
with one call of `BAPI_APPLICATIONLOG_GETDETAIL` for the whole list — over RFC where allowed (route
`sql+rfc`, no class; a message the BAPI answers without text keeps its `variables`), else inside a temporary class
(the server's prefix, `RAL_` and 8 hex digits), deleted at the end, also when a step failed. A
message whose text the BAPI leaves empty is built from its class, number and variables.

- **`lognumbers`** (optional): the log numbers (leading zeros may be left out).
- **`object`** (optional): the log object. Give `lognumbers` or `object`.
- **`subobject`**, **`external_id`** (optional): the subobject and the external number, each a value
  or a pattern with `*` (a `_` or a `%` in it is itself).
- **`from`**, **`to`** (optional): the log dates, `YYYY-MM-DD`.
- **`user`** (optional): the user who wrote the log.
- **`language`** (optional): the one-letter SAP language key of the message texts.
- Example: `{ object: 'ZMY_OBJECT', from: '2026-12-14' }`.

It returns `{ logs, route, class_name?, deleted?, delete_failed?, incomplete?, detail_refused? }`: each log `{ number, object, subobject,
external_id, time, user, transaction, program, message_count }` with its `messages` in order, each
`{ type, message, text }`, and `unread` when fewer came than its header counts; a log asked for in
`lognumbers` that is not there is `{ number, missing }`. A refusal of the BAPI is in `detail_refused`,
beside the logs that came.

## read-field-catalog

Answers: what the resolved field list of a table, a structure or a database view does not state —
each field's offset, domain, check table, internal type and lengths, conversion exit, labels and
fixed values — added to that list.

The field list comes from `GetDdicFields` (compact: `HandlerGet` part `fields`) where it is served,
one read per object side by side with the helper class. The rest comes from `DDIF_FIELDINFO_GET`
with `DO_NOT_WRITE = 'X'` (so it writes nothing), a field's fixed values from a second call for that
field, inside a temporary class (the server's prefix, `RFD_` and 8 hex digits), deleted at the
end, also when a step failed. An object whose list is not read gets the catalog's own facts, and one
whose catalog SAP refuses keeps its list; `unread` names the half that is not there, and why.

- **`objects`**: the tables, structures or database views.
- **`language`** (optional): the one-letter SAP language key of the labels and fixed value texts.
- Example: `{ objects: ['ZMY_TABLE', 'ZMY_STRUCTURE'] }`.

It returns `{ objects, class_name, deleted, delete_failed? }`: each object `{ name, object_type?,
description?, unread?, fields, includes? }`, a field with the list's facts (`key`, `data_element`, `type`, `length`,
`decimals`, `include`, `level`, `text`) and the catalog's (`position`, `offset`, `domain`,
`check_table`, `internal_type`, `internal_length`, `output_length`, `reference`, `conversion_exit`,
`lowercase`, `labels` short, medium, long and heading, `fixed_values` each `{ low, high?, text }`,
or `fixed_values_unread` with the reason they were not read); or `{ name, missing, unread? }`.

## read-transport-keys

Answers: the table keys of transport requests (`E071K`) — which entries of a table, a view or a
customizing object a request carries — which ADT does not serve: the transport tools name such an entry,
never its keys. A request is read with its tasks.

With the SQL read served it reads the request tables (`E070`, `E071K`; both reads side by side) and
creates nothing. Without it, the same two SELECTs run inside a temporary class
(the server's prefix, `RTK_` and 8 hex digits), deleted at the end, also when a step failed.

- **`requests`**: the transport requests or tasks.
- Example: `{ requests: ['<request>'] }`.

It returns `{ requests, route, class_name?, deleted?, delete_failed?, incomplete? }`: each request as
asked, `{ request, keys, incomplete? }` (`incomplete`: not all of its keys may be
there, or the request itself was not among the rows read),
each key `{ task?, pgmid, object, name, master_type, master_name, view?, function?, language?, key }`
(`task` names the task it sits in, `key` is the table key, `*` a generic one), or
`{ request, missing }` where it is not in the system.

## read-sapscript-texts

Answers: SAPscript texts — standard texts (SO10) and the long texts of documents and master data —
which ADT does not serve: their lines are stored compressed.

Each text's lines are read with `RFC_READ_TEXT` over RFC where allowed (route `rfc` or `sql+rfc`,
no class; no title or change then), else with `READ_TEXT`, its header too, inside a temporary class
(the server's prefix, `RST_` and 8 hex digits), deleted at the end, also when a step failed. A
text named with a `*` pattern, or without its language, is first looked up in the text headers
(`STXH`) with the SQL read where it is served (no class is created when none matches), else by the
helper class itself.

- **`texts`**: each `{ object, name, id, language? }` — the text object (`TEXT` for a standard
  text), the text name (a `*` pattern finds every matching one; a `_` or a `%` in it is itself), the text ID (`ST` for a standard
  text) and a one-letter SAP language key (absent: every language).
- Example: `{ texts: [{ object: 'TEXT', name: 'ZMY_TEXT*', id: 'ST', language: 'E' }] }`.

It returns `{ texts, route, class_name?, deleted?, delete_failed?, incomplete? }`: each text `{ object, name, id, language,
title?, changed_by?, changed_on?, lines }`, each line its paragraph format (two characters) and its
text; or, for a text asked for by its full key, `{ …, missing }`.

## read-screens

Answers: the screens (dynpros) of programs — their list, titles and field texts, their header,
containers, fields and flow logic — which ADT does not serve.

The list (`D020S`), the titles (`D020T`) and the field texts (`D021T`), in every language, are read
with the SQL read where it is served, side by side, and create nothing. The header, the containers,
the fields and the flow logic come from `RPY_DYNPRO_READ`, which takes no RFC call, so it runs for
each screen inside a temporary class (the server's prefix, `RSC_` and 8 hex digits), deleted at the
end, also when a step failed. Without `--allow-temporary-objects` the list, titles and field texts
are answered and `gaps` names the parameter the rest needs; without the SQL read the helper class
selects the three tables itself; without either, the script says what it lacks and creates nothing.

- **`programs`**: the programs whose screens are read — a report, a module pool, or a function
  group's main program (`SAPL` and the group's name).
- **`screens`** (optional): the screen numbers to read of each program; absent, every screen.
- Example: `{ programs: ['ZMY_MODULE_POOL'], screens: ['0100'] }`.

It returns `{ screens, absent?, gaps?, route, class_name?, deleted?, delete_failed?, incomplete? }`:
each screen `{ program, screen, type, titles, field_texts, header?, containers?, fields?,
flow_logic?, params?, unread? }` — `type` from `D020S`, else from the header (`N` normal, `M` modal dialog box, `I`
subscreen, `S` selection screen); `titles` by language, `{ E: … }`; `field_texts` by element and
language, `{ ELEMENT: { E: … } }`; `header`, `containers`, `fields` and `params` with SAP's
component names in lower case, as the module gives them, their texts in the logon language;
`flow_logic` its source lines; `unread` why the module did not read that screen. `absent` names
each program, or program and screen number, asked for with no screen found.

## read-modifications

Answers: SAP's log of modifications (`SMODILOG`) — which objects are changed, in which part, by
whom and by which request — which ADT does not serve. The analysis scripts find a modification by
the marks in its source and by the requests of a development; this log also holds a change made
without the Modification Assistant, which leaves no mark in the source, a change outside the code
(a screen, a table, a message), and one whose request is not known.

It reads the log with the SQL read where it is served (`--enable-data-tools`); without it, it says
so and reads nothing. It creates nothing. Corrections of SAP notes (operation `NOTE`) are no
development's modification: they are counted apart, per object and in all.

- **`objects`**: the changed objects, each a name in the object directory; a program also finds
  the changes logged for its includes (`MAIN_PROG`).
- **`packages`**: instead, the packages whose objects are read (the log joined with `TADIR`).
- **`requests`**: instead, transport requests or tasks; a task is read as its request, as the log
  names the request.
- Example: `{ objects: ['SAPMV45A'] }`, or `{ requests: ['<request>'] }`.

It returns `{ objects, absent?, note_corrections, without_request, incomplete? }`: each object
`{ object_type, object, changes, note_corrections }`, each change `{ part_type, part, element_type?,
element?, operation, main_program?, include?, user, date, time, request?, attributes? }` by date
and time — `part_type` and `part` the part changed (`REPS` an include, `METH` a method, `DYNP` a
screen …), `element_type` and `element` what in it (`PU` a form, `MODL` a module of a screen's
flow logic …), `operation` as SAP logs it (`MOD` a change made with the Modification Assistant,
`ALL` the whole part, `NEW`, `IMP` …), `attributes` the log's other columns that hold a value, in
lower case (`prot_only` `X`: only logged, without upgrade support). Measured on premise on a user
exit include changed without the Modification Assistant: `ALL` with `prot_only` `X`, and no mark in
its source. `request` is absent where the log holds none, and `without_request` counts those
changes. `absent` names each object, package or request asked for with no row in the log.

## read-enhancements

Answers: the implementations of BAdIs and customer exits — which are there, in which enhancement
implementation or project, with which class, and whether each is active — which ADT lists for
none of them. It takes the fullest way the server serves and names it in `route`:

- **`sql`** (the SQL read, `--enable-data-tools`): SAP's tables. A new BAdI from `BADI_MAIN`,
  `BADI_SPOT` and `BADI_IMPL` — an implementation there is active —, and each inactive one from
  ADT's metadata of the spot's other enhancement implementations (`ENHOBJ`): an inactive
  implementation that sits beside an active one of the same BAdI in one enhancement implementation
  is not found. A classic BAdI from `SXS_ATTR`, `SXS_INTER`, `SXC_EXIT`, `SXC_ATTR` and
  `SXC_CLASS`; a customer exit from `MODSAP`, `MODACT` and `MODATTR` (a project is active where
  its status is `A`).
- **`helper-class`** (no SQL read, `--allow-temporary-objects`): the same tables, read by one
  temporary class, deleted at the end; the same answer.
- **`adt`** (neither): ADT alone. A new BAdI's definition is found by its exact name (never a near
  one), its spot read for its interface, and the interface's where-used list names the enhancement
  implementations, each read for its implementations, classes and active state. A classic BAdI's
  interface is `IF_EX_<name>`, SAP's convention, said by `interface_by: convention`; the classes
  its where-used list names are listed — its implementing classes, and any class that uses it —,
  SAP's proxy `CL_EX_` left out; SAP's example class `CL_EXM_IM_`, which an implementation may use
  as its class, is listed and named again in `example_classes`. A customer exit's function is read for
  its group and the code of each include it names; an include never created — the exit's code never
  written — is `created: false`. What only the tables hold is a gap: single use
  and default class, a classic implementation by name, its activity and whether it uses the example class, the SAP enhancement and
  project of a customer exit.

It creates nothing but the helper class, and reads nothing over RFC.

- **`badis`**: new BAdIs, each a name, or `{ name, interface?, spot? }` where these are known: a
  value given is used as it is, and route `adt` then searches nothing.
- **`classic`**: classic BAdIs, each a name, or `{ name, interface? }`.
- **`functions`**: customer exit function modules (`EXIT_<program>_<number>`).
- **`facts`**: the `enhancement_calls` table a `code-facts` run stored: each BAdI named there, a
  classic one with its interface where the row has it, and each customer function by its main
  program.
- Example: `{ badis: ['BADI_SD_SALES'], classic: ['ME_GUI_PO_CUST'], functions: ['EXIT_SAPMM06E_012'] }`.

It returns `{ route, badis, classic, functions, absent?, gaps?, incomplete?, class_name?, deleted?,
delete_failed? }`: each new BAdI `{ badi, spot?, interface?, single_use?, default_class?,
implementations }`, each implementation `{ implementation, enhancement, class?, default?, active? }`;
each classic one `{ badi, interface?, interface_by?, multiple_use?, filter_type?, internal?,
migrated_to?, implementations? | classes?, example_classes? }`; each customer exit `{ function, enhancement?,
projects? | function_group?, includes? }`, each include `{ include, lines?, created? }`. `gaps` names each thing not known, `{ target, code,
message }`. `absent` names each name SAP knows nothing of — on route `adt` only a new BAdI whose
definition is not found.
