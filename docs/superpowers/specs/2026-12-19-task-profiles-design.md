# Task profiles from the developer's work — design

Owner decision 2026-12-19 (chat), for 26.6.0, in the `feat/guides-library` PR. Supersedes decision 2 (the twelve
pages) of `2026-12-17-profiles-v2-design.md`. Its decision 1 stays: a profile is the tools its page's steps name.

## Why

The set was made from guide pages, not from tasks. Laid over a developer's everyday work it fails:

- create or change a report: `change-activate` serves 78 tools on core, for classes, tables, domains and CDS
  together, yet no object search, no where-used, no text elements and no message classes;
- analyze a dump: no object search and no where-used;
- create a RAP object: on core, nothing reads back or checks what was created;
- BAdIs and enhancements: no task of their own; their reads are inside `understand-development`.

The tests could not see it: they prove that a step's tools are served, not that the steps are enough for the task.

## Goal

A developer names the task; its profile holds the smallest set of tools that completes it, without a switch of
profile and without a script standing in for a missing tool.

Not goals: new server tools; changes to `tiny`, `full`, `--set`, restrictions or what scripts may call.

## The profiles

| Profile | Set | The task | From |
|---|---|---|---|
| `analytics/write-spec` | ro, rw | explain a development and write its specification | `understand-development` |
| `analytics/change-impact` | ro, rw | who uses it, what a change would break | kept |
| `analytics/analyze-enhancements` | ro, rw | find the BAdIs, spots and plug-ins of a program or package, read what they do | new |
| `analytics/data-and-customizing` | ro, rw | where a value or a setting comes from | kept |
| `analytics/authorization-analysis` | ro, rw | which checks guard the code | kept |
| `analytics/quality-and-readiness` | ro, rw | ATC and migration findings | kept |
| `development/develop-report` | rw | create a report, change an existing one | split from `change-activate` |
| `development/develop-class` | rw | classes, interfaces, function groups and modules, with their tests; a BAdI's implementing class | split from `change-activate` |
| `development/develop-data-model` | rw | domains, data elements, structures, tables, CDS views | split from `change-activate` |
| `development/create-rap` | rw | create and publish a RAP object | kept, completed |
| `development/run-code` | ro, rw | run a class, report, function module or a sequence | kept |
| `development/prepare-transport` | ro, rw | assemble or audit a request | kept |
| `support/analyze-dump` | ro, rw | from a dump to its cause in code and data; logs beside it | `diagnose-incident` |
| `support/debug` | ro, rw | stop in running code, look at values | kept |
| `support/trace-profile` | ro, rw | where a run spends its time | kept |

`change-activate`, `understand-development` and `diagnose-incident` disappear as names. None was released.

## What each new or changed profile holds

Core names; compact holds the same abilities, with its lock and validate steps. Beside these come the guide and
resource reads and the script-run tools, as today.

- **develop-report.** Find: `SearchObject`, `SearchSource`, `GetWhereUsed`. Read: the event, form and include lists,
  the outline, `GetProgram`, `GetInclude`, the unit reads, `GetSourcePart`, `GetTextElements`, `GetMessageClass`; of
  what it calls: `GetMethodSignature`, `GetFunctionModuleSignature`, `GetDdicFields`. Write: `CreateProgram`,
  `UpdateProgram`, `CheckProgram`, `CreateInclude`, `UpdateInclude`, `GetMainPrograms`, `UpdateTextElements`,
  `CreateMessageClass`, `CreateMessageClassMessage`, `UpdateMessageClassMessage`, `ActivateObjects`. Transport: list and
  create. Prove: run the report, its unit tests, the dump of a failed run.
- **develop-class.** The same frame for classes, interfaces, function groups and modules: find, read, create, update,
  check, activate, unit tests with their result, text elements and messages, transport.
- **develop-data-model.** Find and where-used; read, create, update, check and activate domains, data elements,
  structures, tables and CDS views; resolved fields; a small data sample where data tools are served; transport.
- **create-rap.** Adds the read and the check of each object it creates, object search, and the behavior pool's class
  and its test classes by name.
- **analyze-dump.** Adds object search, where-used, the unit lists, whole reads of program, include and class, and the
  fields of a table. The helper-class tools stay only through the logs workaround and only under `rw`.
- **analyze-enhancements.** `GetEnhancements`, `GetEnhancementSpot`, `GetEnhancementImpl`, object and source search,
  package contents, where-used (the classes implementing a BAdI interface), the class and method reads, the program,
  include and function group lists.
- **write-spec.** As `understand-development`; its answer gains the outline of a specification: purpose, inputs, flow,
  data, outputs, messages, authorization, enhancements, dependencies, open points. Writing it needs no tool.

A step asks for a tool because the task needs it. A tool no task step needs is not granted.

## What no profile can do in 26.6.0

The server has no tools for creating BAdI or enhancement implementations, screens, GUI statuses, transaction codes or
report variants. The pages say so where the task meets it, with what the user does in the ABAP editor instead. New tools come
after the release.

## Proof that a profile is enough

1. **The task first.** For each profile one typical task is written down before its steps: its goal, the objects, and
   the calls that complete it, on core and compact. For the report two: create one, change one.
2. **Offline.** A test checks that every call of the task is served under the profile, that its arguments fit the
   tool's schema, and lists served tools no task uses; that list is reviewed, not failed on.
3. **Live, without a model.** The same calls run on premise through the server started with the profile. Writing tasks
   create their own objects, and remove them.
4. **Live, with a model.** The owner's cases: a dump, a new report, a changed report, a specification. The number of
   runs is agreed with the owner before they start. A run passes when the task is complete and the model neither
   reached for a hidden tool nor switched the profile.

A tool found missing in 3 or 4 is added to the step that needs it, and to the written task.

## Left to the builder

The step texts; sharing steps between the three `develop-*` pages; the prompts' arguments, which follow the pages.
Guides, prompts, profiles, FindTool's use cases and the documents change names together.
