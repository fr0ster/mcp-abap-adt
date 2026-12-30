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
| `version_source` | `GetObjectVersionSource` | `object_type`, `object_name` and the `content_uri` from the list. |
| `version_diff` | `GetObjectVersionDiff` | `object_type`, `object_name`, `content_uri_from` for the base, and `content_uri_to` for the comparison. |

For source and diff, use content addresses from the named kind’s version
history on the connected system. The single-level reads answer the same at every
`detail` but `raw`, which they refuse.

For example, list the historical versions of an enhancement with
`{"action":"list","object_type":"enhancement","object_name":"ZDEMO"}`.
For a source code plugin, use `enhancement` with the content URI. Where
class-enhancement history is served through its two program includes, use
`include` with the corresponding content URI. A table type supports
listing. Where domain and data-element lists are available, the content
actions explain how to read beyond the list.

A failed version list or version source names SAP's cause, in both families: an object
absent from the system (`WB_VERSIONING 001`, `ADT_OBJECT_NOT_FOUND`), a
version number its list does not hold (`SADT_RESOURCE 002`,
`ADT_OBJECT_NOT_FOUND`), a type outside SAP's version management
(`WB_VERSIONING 005`), a refused authorization (`WB_VERSIONING 008`), a
content address whose timestamp is older than the current list
(`WB_VERSIONING 006`/`007`, HTTP 400: read the list again), and an address
no ADT resource matches (`ADT_UNSUPPORTED_OPERATION`, SAP's text quoted).
Any other 404 or 406 is the version read this system leaves out.

The compact `get` prompt points to version history when the selected kind
and the list action are available.

Administrators can restrict individual actions and version kinds through
`Tool.value`. See [Access restrictions](ACCESS_RESTRICTIONS.md).
