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
