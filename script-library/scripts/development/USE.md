Scripts that change ABAP objects: create, write, check, activate and test, each step through the
tools of this server, stopping at the first failed step.

## read-class-enhancement

Answers: the code of a class enhancement (an enhancement implementation of a class: its pre-,
post- and overwrite methods, its added attributes and methods), which no tool reads. Use it when
an analysis needs that code; `development` and `corpus` list such an enhancement as a gap
`enhancement_unread`.

It is the worked example of the helper-class workaround: it creates a temporary class
(`ZCL_TMP_RCE_<8 hex digits>`, in `$TMP` by default) implementing `if_oo_adt_classrun`, whose
`main` reads the enhancement's include with `READ REPORT` and writes each line out; activates it;
runs it and takes the lines from its console output; and deletes the class at the end, also when
a step failed — an error then says whether the class was deleted, and names it when it was not.
The class runs as your user.

- **`enhancement`**: the enhancement implementation's name. Its code is in the include named after
  it, padded with `=` to 30 characters and followed by `E`.
- **`package`** (optional): where the class is created; `$TMP` by default. A cloud system has no
  `$TMP`: give your own package (and `READ REPORT` is not released there).
- **`transport`** (optional): the transport request for a package that is not local.
- Example: `{ enhancement: 'ZMY_CLASS_ENHANCEMENT' }`.

It returns `{ enhancement, include, lines, class_name, deleted }`: the include's lines as
`READ REPORT` read them.

## read-version-history

Answers: the version history ADT does not serve — a data element, a domain, a package, a view, a
table, a message class, a class enhancement — as the version directory lists it, and, for a program
include or a class enhancement, one version's code. Use it when the version tools refuse the object
type or list versions whose content SAP refuses.

It runs the version function modules: `SVRS_GET_VERSION_DIRECTORY_46` lists the versions (0 the
active one), `SVRS_GET_REPS_FROM_OBJECT` reads one version of an include as source lines. Where a
tool of this server runs a function module, it calls them directly; where none does (the server
answers that the tool is not found or not available), it creates a temporary class
(`ZCL_TMP_RVH_<8 hex digits>`, in `$TMP` by default) implementing `if_oo_adt_classrun` whose
`main` calls them and writes the result; activates it, runs it, takes the result from its console
output, and deletes the class at the end, also when a step failed — an error then says whether the
class was deleted, and names it when it was not. The class runs as your user.

- **`name`**: the object's name as the version directory keeps it; a class enhancement by its own
  name (its code is in two includes: the name padded with `=` to 30 characters, then `E` and
  `EIMP`).
- **`type`**: the version object type: `DTED` data element, `DOMD` domain, `DEVC` package, `VIED`
  view, `TABD` table, `MSAD` message class, `MESS` message, `ENHO` enhancement implementation,
  `REPS` program or include source. `DTEL`, `DOMA`, `VIEW`, `TABL` and `MSAG` are taken for theirs.
- **`version`** (optional): read that version's code too (`0` or `'active'`: the active one); only
  for `REPS` and `ENHO`. An older version of a class enhancement is always read through the helper
  class: SAP keeps only the active form of its includes, and `SVRS_GET_VERSION_ENHO_40` answers the
  version as an ABAP data cluster. The class compares that version's stored data with the active
  one's (`same_as_active`), reads its method bodies (the `EIMP` include) from the enhancement API of
  that version (`CL_ENH_FACTORY=>GET_ENHANCEMENT` with `versno`), and answers the `E` include as
  `missing`: SAP generates it from the enhancement's data.
- **`package`**, **`transport`** (optional): where the helper class is created, as for
  `read-class-enhancement`.
- Example: `{ name: 'ZMY_CLASS_ENHANCEMENT', type: 'ENHO', version: 'active' }`.

It returns `{ name, type, versions, note?, code?, same_as_active?, route, class_name?, deleted? }`:
each version's number, request, author, date and time; an object with no version (one deleted with
its history) is an empty list and a `note`, not an error; `code` holds each include's lines, or
`missing` with the reason (no such version, or the include SAP does not keep for that version);
`same_as_active`, for an older class enhancement version, whether its stored data equals the active
one's.
