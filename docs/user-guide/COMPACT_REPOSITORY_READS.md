# Compact repository reads

`HandlerSearch` and `HandlerRead`'s version parts are read-only. They
use the corresponding core reads and answer in the same format at each
supported detail level.

## Searches and repository navigation

`HandlerSearch` takes one `action`; a field the action does not take is
refused as `<field> is not an argument of action <action>`, a field it needs
and is not given as `<field> is required for <action>`.

| `HandlerSearch` action | Core tool | What to supply |
| --- | --- | --- |
| `search_object` | `SearchObject` | `query`, the name or a mask. Optional `object_type`, or several types in `search_object_types`, and `max_results`. |
| `search_source` | `SearchSource` | `query`, and `packages` or `source_objects` (each `object_adt_type` and `object_name`). |
| `where_used` | `GetWhereUsed` | `object_type` and `object_name`, or `objects`. A function module or a message names its function group or message class in `parent_name`; text elements name their holder in `parent_type` (`PROG` or `FUGR`) and `parent_name`. |
| `package_tree` | `GetPackageTree` | `package_name` or `package_names`. With `flat: true`, the flat list of `GetPackageContents`. |
| `transports` | `ListTransports` | Optional `user` and `modifiable_only`. |
| `keyword_documentation` | `GetAbapKeywordDocumentation` | `query`, or a `topic`. |
| `browse` | `GetVirtualFoldersLow` | Optional `object_search_pattern`, `preselection` and `facet_order`. |
| `inactive_objects` | `GetInactiveObjects` | No object selector. Lists the system's inactive objects. |
| `adt_types` | `GetAdtTypes` | Optional `max_item_count`. |
| `describe` | `DescribeByList` | Known names in `objects`, each with `object_name` and optional `object_type`. |
| `object_list` | `GetObjectsList` | `object_type` and `object_name`, or `objects`, each with those fields. Lists every object inside a program, class or function group. Optional `with_short_descriptions`. |
| `structures` | `GetStructuresList` | `structure_name` or `structure_names`. Optional `version` and `include_extensions`. Shows which structures are nested or appended. |
| `type_info` | `GetTypeInfo` | `type_name` when the DDIC kind is unknown. Optional `include_structure_fallback`. |

This lists the objects inside a program.

```json
{
  "action": "object_list",
  "object_type": "program",
  "object_name": "Z_DEMO"
}
```

Use `detail` to choose the output level where the action supports it. When
the server offers `background`, every action but `inactive_objects`,
`adt_types` and `type_info` (one request each) takes it. Retrieve the result
with `HandlerScript` `run_get`.

Use `HandlerRead` for an ADT object structure (part `object_structure`) or
the resolved field list of a table or structure (part `fields`), and its parts
`outline` and `elements` for a source outline or one unit. A program's
includes are the elements of type `PROG/I` in its `HandlerRead` outline
(`element_types`); read each one on its own.

## Historical versions

| `HandlerRead` part | Core tool | What to supply |
| --- | --- | --- |
| `versions` | `GetObjectVersions` | `object_type`, `object_name`, optional `detail`. A function module names its function group in `parent_name`. |
| `version_source` | `GetObjectVersionSource` | `object_type`, `object_name` and the `version_id` from the list. |
| `version_diff` | `GetObjectVersionDiff` | `object_type`, `object_name`, `version_id_from` for the base, and `version_id_to` for the comparison. |

`version_id` is the version's number as the list answers it (`00017`; `17`
names the same version); `00000` is the active version. A source or a diff
reads the version list first and then the content of the versions named, so
a number the list does not hold is answered with the numbers it holds, and no
content is read. No answer but `detail: "raw"` shows a version's SAP address.
The single-level reads answer the same at every `detail` but `raw`, which they
refuse. The core tools per type (`Get<Type>VersionSource`,
`Get<Type>VersionDiff`) take the type's own name argument and the same numbers.

For example, list the historical versions of an enhancement with
`{"part":"versions","object_type":"ENHANCEMENT_IMPLEMENTATION","object_name":"ZDEMO"}`,
and read one with
`{"part":"version_source","object_type":"ENHANCEMENT_IMPLEMENTATION","object_name":"ZDEMO","version_id":"00001"}`.
The list of a class enhancement is that of its two program includes, each
labelled: read a version of one as an `INCLUDE` by the include's name.

SAP refuses the content of the versions of a domain, a data element and a table
type: their list says so, and for a domain and a data element it names the
library script that reads the content, where the server serves it.

A failed version list or version source names SAP's cause, in both families: an object
absent from the system (`WB_VERSIONING 001`, `ADT_OBJECT_NOT_FOUND`), a
version SAP no longer holds (`SADT_RESOURCE 002`,
`ADT_OBJECT_NOT_FOUND`), a type outside SAP's version management
(`WB_VERSIONING 005`), a refused authorization (`WB_VERSIONING 008`), a
version list that changed while the version was read
(`WB_VERSIONING 006`/`007`, HTTP 400: make the call again), and an address
no ADT resource matches (`ADT_UNSUPPORTED_OPERATION`, SAP's text quoted).
Any other 404 or 406 is the version read this system leaves out.

The compact `get` prompt points to version history when the selected kind
and the list action are available.

Administrators can restrict individual actions and version kinds through
`Tool.value`. See [Access restrictions](ACCESS_RESTRICTIONS.md).
