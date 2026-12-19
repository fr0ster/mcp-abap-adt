# Compact repository reads

`HandlerRepository` and `HandlerVersionHistory` are read-only tools. They
use the corresponding core reads and answer in the same format at each
supported detail level.

## Repository navigation

| `HandlerRepository` action | Core tool | What to supply |
| --- | --- | --- |
| `inactive_objects` | `GetInactiveObjects` | No object selector. Lists the system’s inactive objects. |
| `transaction` | `GetTransaction` | `transaction_name`, the transaction code (TCODE). |
| `adt_types` | `GetAdtTypes` | Optional `max_item_count` |
| `describe` | `DescribeByList` | Known names in `objects`, each with `name` and optional `type`. |
| `object_list` | `GetObjectsList` | `parent_type` and `parent_name`, or `objects`, each with those fields. Lists every object inside a program, class or function group. Optional `with_short_descriptions`. |
| `include_tree` | `GetIncludesList` | `object_type` and `object_name`, or `objects` with those fields. |
| `structures` | `GetStructuresList` | `structure_name` or `structure_names`. Optional `version` and `include_extensions`. Shows which structures are nested or appended. |
| `type_info` | `GetTypeInfo` | `type_name` when the DDIC kind is unknown. Optional `include_structure_fallback`. |

This lists the objects inside a program.

```json
{
  "action": "object_list",
  "parent_type": "program",
  "parent_name": "Z_DEMO"
}
```

Use `detail` to choose the output level where the action supports it. When
the server offers `background`, it applies to `describe`, `object_list`,
`include_tree` and `structures`. Retrieve the result with
`HandlerBackgroundRunGet`.

Use `HandlerGet` for a repository node, ADT object structure, package
contents, or the resolved field list of a table or structure. Use
`HandlerGetPartial` for a source outline or one unit and `HandlerSystem`
for a name search or a package hierarchy.

## Historical versions

| `HandlerVersionHistory` action | Core tool | What to supply |
| --- | --- | --- |
| `list` | `GetObjectVersions` | `object_type`, `object_name`, optional `detail`. Identify a function module as `GROUP|MODULE` or give `function_group_name` separately. |
| `source` | `GetObjectVersionSource` | `object_type` and the `content_uri` from the list. |
| `diff` | `GetObjectVersionDiff` | `object_type`, `content_uri_from` for the base, and `content_uri_to` for the comparison. |

For source and diff, use content addresses from the named kind’s version
history on the connected system. The single-level reads accept explicit
`detail: "terse"`.

For example, list the historical versions of an enhancement with
`{"action":"list","object_type":"enhancement","object_name":"ZDEMO"}`.
For a source code plugin, use `enhancement` with the content URI. Where
class-enhancement history is served through its two program includes, use
`include` with the corresponding content URI. A table type supports
listing. Where domain and data-element lists are available, the content
actions explain how to read beyond the list.

The compact `get` prompt points to version history when the selected kind
and the list action are available.

Administrators can restrict individual actions and version kinds through
`Tool.value`. See [Access restrictions](ACCESS_RESTRICTIONS.md).
