Scripts that read what ADT leaves unserved, served only where the server was started with
`--allow-workaround`, whatever they do. Each declares its ways in order of preference — the SQL
read where the server serves it to scripts, a function module over the run's RFC destination where
the operator's allow list holds it, and a temporary helper class where the server allows temporary
objects (`--allow-workaround`) — and takes the first this server gives. The **Here** line under
each script says, for this server, which way it takes and whether a run only reads or creates a
temporary class (in the server's package, under its prefix, deleted at the end of the run and by the
run's cleanup); where it names what the server would have to give, a run stops at the start and
says so. ABAP Cloud lacks a local package, so these scripts are listed on premise alone, but for
`abapgit-branch-info`, which ABAP Cloud alone serves.

Most answer `{ summary, data }`: `summary` first names what stayed `unread` and why, and a large
`data` is placed in resources of this session, which `data_stored` lists; read them with
`ReadResource` (compact: `HandlerResource` `read`). One that answers `resources` and `next` stored
its result unit by unit: read that index, then the units you need. `incomplete` is there only where an SQL read served fewer
rows than SAP counts: the result is then a part of what there is. Where a helper class stays after a
failed delete, its name is in `class_name` with `deleted: false`.

## read-class-enhancement

Answers: the code of a class enhancement (an enhancement implementation of a class: its pre-,
post- and overwrite methods, its added attributes and methods), by its name or by the class. Use it
when an analysis needs that code; `development` and `corpus` list such an enhancement as the gap
`enhancement_unread`.

## read-version-history

Answers: the version history the version tools leave out — a package, a view, a table, a message
class, an enhancement implementation, a data element or a domain — as the version directory lists
it, and one version's code (a program include, an enhancement implementation) or definition (a data
element, a domain). Use it when the version tools refuse the object type or list versions whose
content SAP refuses.

## read-documentation

Answers: object documentation and message long texts — SE61 documents such as a data element's, a
function module's or a class's documentation, and a message's long text — each document's newest
active version, in SAP's ITF.

## background-jobs

Answers: background jobs (SM37) — lists them, reads their status and their logs, from SAP's
tables first (by the SQL read, or by RFC_READ_TABLE where the release lacks the data preview) and over
RFC for what they leave open, and over RFC, through the XBP interface, also reads, starts, stops,
copies and deletes them, taking the XMI logon where the allow list holds it; its summary names
first what is left unread. Job control is bound by the RFC allow list, module by module, whatever
the server's set.

## read-application-logs

Answers: application logs (SLG1) with their messages, which SAP stores compressed.

## read-field-catalog

Answers: what the resolved field list of a table, a structure or a database view leaves out — each
field's position, offset, domain, check table, internal type and lengths, conversion exit, labels
and fixed values — added to that list, for several objects in one run; what this server leaves
unread (the offsets, which only DDIF_FIELDINFO_GET gives) comes first in the answer, with how to get
it. The run reads; a temporary class is made for the offsets only with `offsets: true`.

## read-transport-keys

Answers: the table keys of transport requests (`E071K`) — which entries of a table, a view or a
customizing object a request carries; the transport tools name such an entry, and this script gives
its keys. A request is read with its tasks.

## read-sapscript-texts

Answers: SAPscript texts — standard texts (SO10) and the long texts of documents and master data —
by key or by name pattern: each text's title, style, form, creation and last change, and its lines,
which SAP stores compressed; for a form, its pages and windows read from its definition. What stayed unread comes first in the answer, with how to get it.

## screens

Answers: the screens (dynpros) of programs, which only this script serves — `read`: their list,
titles and element texts, their header, containers, elements and flow logic; `write`: one screen
written in the shape `read` answers it (a new number creates it), generated, and read back. What
stayed unread comes first in the answer, with how to get it. A write changes the program: give the
transport request where its package needs one.

## adobe-form

Answers and changes: one Adobe form, of the new kind (made through ADT) or a classic one (transaction
SFP) — `read`, `copy`, `create`, `update`, `activate`, `delete`; the answer says which kind the form
is and the routes taken. Use it for a classic form, whose writes the form tools refuse: it reads the
form whole, copies, creates and deletes it by running SFP, and changes its layouts by language.
A new form it reads and writes with the form tools. A classic form is written in the local package
alone. What stayed unread comes first in the answer, with how to get it.

## read-modifications

Answers: SAP's log of modifications (`SMODILOG`) — which objects are changed, in which part, by
whom and by which request. The analysis scripts find a modification by the marks in its source and by
the requests of a development; this log also holds a change made outside the Modification
Assistant, which leaves the source unmarked, a change outside the code (a screen, a table, a
message), and one whose request is unknown.

## read-callers

Answers: who calls function modules and where messages are sent — each calling include and the
programs that include it — from SAP's cross-reference index (`CROSS`). Use it for the callers of a
customer exit (`EXIT_<program>_<number>`), whose where-used list SAP answers as unsupported, and,
beside the where-used list of one message (`GetWhereUsed`, `MSAG/NN`), for where a message is sent
as the index records it. A customer exit's callers come from the index alone, which can miss a
call; the answer names `search-exit-callers-in-source`, which searches the program's source.

## search-exit-callers-in-source

Answers: a customer exit's callers from its program's source, each include whose
`CALL CUSTOMER-FUNCTION` names the exit's number, where the index can miss them. A heavy operation:
it reads every include of the program, minutes on a large program — ask the user for confirmation
before running it.

## read-program-enhancements

Answers: every enhancement of a program — the enhancement implementations hooked into it, explicit
and implicit, with their packages, and its customer exits with their projects — from SAP's tables
(`ENHINCINX`, `MODSAP`) in a few SQL reads, where ADT reads a program's enhancements only include by
include (minutes for a large module pool). `packages` keeps the implementations of some packages, the
others counted. BAdI calls are in the source: search the includes for them.

## read-program-includes

Answers: which includes a program has, every level — how many, how many by the start of the name, and
every name — from SAP's program index (`D010INC`) in one SQL read.

## abapgit-branch-info

Answers: what a remote abapGit branch would bring to a package before it is linked — the branch's
commit and whether it is the head, the repository's access mode, and the folder logic and starting
folder its `.abapgit.xml` sets. A workaround that writes to read: SAP answers a branch's settings
for a package only for a linked repository, so the run links the package, reads, and removes the
link it made; decide whether that is acceptable before running it. The branches and the access
mode alone come from `CheckAbapGitExternalRepo` (compact: `HandlerAbapGit` `external_repo`), which
reads the remote alone. ABAP Cloud only.

## read-atc-setup

Answers: how ATC is set up on the system — the check variant a run uses by default and its checks,
which transports are checked at release and which findings block it, what pseudo comments do, the priorities changed from their
defaults and the exemption policy. It only reads: the settings are changed by their
administrator, in transaction ATC.

## atc-variant-usage

Answers: where a check variant is used — the ATC configurations and run series that name it, the
inspections of the Code Inspector, and how many results were made with it, by whom and when last. Use it
before a variant is changed or deleted.
