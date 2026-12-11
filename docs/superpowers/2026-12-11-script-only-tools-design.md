# Script-only tools — design

Status: for the owner's review. Tree read: `origin/main` at `13641d9e2` (26.5.14, the
parallel-calls work of #481 merged). Every file:line below is re-read on that tree.
Plan: `docs/superpowers/2026-12-11-script-only-tools-plan.md`.

## 1. Intent

An operator hides a tool from the model's direct calls, and a script can still call it with
`mcp.call`. A pipeline the model starts can then reach tools whose descriptions never enter the
model's context. Later work builds on the same decision: the tiny packages, and the guides that
list exactly what may be called.

## 2. The owner's decisions (binding)

From the draft, as the owner approved it:

- A third list in lib's access-restriction contract, beside deny and allow, with the deny
  grammar (`*`, `Tool`, `Prefix*`, `Tool.value`, `Tool.CODE`, `Tool.prefix*`).
  - Our servers read it as `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and
    `restrictions.script-only-actions`.
  - Embedders and the hub pass it through lib (`scriptOnlyActions`), as they pass deny and allow.
- A matched tool is absent from tools/list, is refused on a direct call as a tool not served is,
  and stays callable from a script.
- By default nothing is hidden. With nothing set, everything is open.

The final decisions of 2026-12-11, which override the draft where they differ:

1. **Precedence.**
   - Script-only **overrides deny**. A tool in both is hidden from the model and callable by
     scripts.
   - Allow works as today. An exact allow opens a tool for the model and for scripts.
   - An allowlist still switches the default to deny, as today. A tool in neither allow nor
     script-only is then closed. Script-only opens tools for scripts.
   - The script view counts script-only entries as allows for scripts, beating deny.
   - The model view counts script-only entries as denials for the model, unless an exact allow
     names the tool.
2. **The model ceiling (lib only, never configured).** tiny's model always has the script-run
   tools plus the resource tools `ListResources`, `ReadResource`, `WriteResource` (and
   `ListResourceTemplates`, which does not exist on this tree). Everything else in tiny is
   governed by allow / deny as script permission only. Settings never widen the model's view
   beyond the ceiling.
3. **Script-run tools are never hidden from the model by script-only.** A script-only pattern
   skips them. An exact script-only entry naming one stops the start.
4. **The start line** reports counts only, as for deny, plus how many tools a script-only entry
   closed for everyone. It names only the entries that match nothing. **An exact script-only
   entry on a tool no script may call** does not stop the start: the tool is closed and counted.
5. A server serves core or compact, never both. Nothing is designed for mixing them.
6. **Docs:** `ACCESS_RESTRICTIONS.md` carries the config examples (YAML; CLI and env;
   `script-only: *` plus exact allows; script-only with deny; an embedder or the hub passing the
   list through lib). `CLI_OPTIONS.md` and `YAML_CONFIG.md` gain the option.
7. **One access decision** (`toolAccess`) answers "may the model call X" and "may a script call
   X". The guides and tiny reuse it. No other list exists.

Two points where the code shows that the decisions as worded cannot both hold are in §11, "Needs
the owner". The design builds the reading that changes no existing configuration and isolates
each point to one rule.

## 3. Global constraints

- No regular expression in production code.
- No `any`.
- No `as` casts to dodge types.
- No timers.
- Static types first.
- Tests carry no time bounds and use small data.

## 4. How it works today (origin/main `13641d9e2`)

**Parsing** (`src/lib/config/accessRestrictions.ts`):

- The rows `DENY_ACTIONS_ROW` (:107), `ALLOW_ACTIONS_ROW` (:116) and `DEFAULT_ACTION_ROW`
  (:125–134). The list of rows is `ACCESS_RESTRICTION_ROWS` (:173–181). Every binary's parameter
  table picks the rows up from that list.
- `readAccessRestrictions` (:215–277). CLI beats env beats YAML, row by row. A present empty
  YAML `allow-actions: []` is an allowlist (:261–267). A row given in no form is absent.

**Grammar** (`src/lib/access/deniedActions.ts`):

- `parseDeniedEntry` (:85–146) accepts `Tool`, `Prefix*`, `*`, `Tool.value` and `Tool.prefix*`.
  A value entry on `HandlerUnlock` is refused (:132–138).
- `parseAllowedEntry` (:149–159) accepts exact entries only.
- `ToolActionPolicy { allowedActions?, defaultAction? }` (:39–42).
- `AccessRestrictions extends ToolActionPolicy` (`accessLists.ts:30–33`).
- `HandlerExporterOptions extends ToolActionPolicy` (`HandlerExporter.ts:293`) and adds
  `deniedActions` (:363).
- `src/lib/access/index.ts:23–34` exports all of these. `src/index.ts:16` re-exports that module
  from lib.

**Enforcement happens once, at registration** (`src/lib/access/withoutDenied.ts`):

- `withoutDenied` (:413–443). Nothing denied, no allowlist and no `default-action: deny` returns
  the same groups (:428–433). A group that is not a `BaseHandlerGroup` is the embedder's and is
  left as it is (:437).
- `narrowedEntries` (:356–410):
  - the derived denials are built first: the unlock (`withUnlockAction`, :42–59), the partial
    read (:119–121) and the partial update (:124–131), then `UpdateSourcePart`'s rows
    (`closedRows`, :367);
  - only exact allow entries count (:368–370);
  - an allowlist makes the implicit default `deny` (:371–373);
  - an exact allow keeps the whole tool (:378–381);
  - a compact tool's values are narrowed by `NARROWINGS` (:384–407) through `narrowed`
    (:254–353). `narrowed` rebuilds the schema and re-parses each call against it, so
    `Tool.value` entries work by value.
- `unmatchedEntries` (:469–486) names the deny entries that match nothing.
- Nothing is checked per call (`docs/user-guide/ACCESS_RESTRICTIONS.md:88–91`).

**Servers** (`src/lib/toolSet.ts`):

- `registryOf` (:174–189) wraps `withoutDenied` over the set's groups. It hands the same filter
  to `CompositeHandlersRegistry` as `filterImplicitGroups` (:182–188), for the groups the server
  infers later.
- `restrictedStart` (:653–688) computes `unmatched` over the set's groups and the resource group
  (:660–668), the registry (:674–680) and the start line (`accessStartLine`, `startLine.ts:9–41`).
- Its callers pass the restrictions `readAccessRestrictions` read:
  `server-runtime/src/stdio/launcher.ts:909`, `http/launcher.ts:184` and `sse/launcher.ts:182`.
- `CompositeHandlersRegistry`
  (`src/lib/handlers/registry/CompositeHandlersRegistry.ts:31–55`) carries the groups and the
  optional `filterImplicitGroups`. That filter is a member of the class, not of
  `IHandlersRegistry` (`interfaces.ts:405–439`).

**tools/list and direct calls** (`src/embeddable/BaseMcpServer.ts`, `registerHandlers`
:2540–2801):

- The inferred groups (background-run tools, script-run tools, the resource group) pass through
  `filterImplicitGroups` (:2543–2555).
- `servesCommunicationBatch` (:2560) and `served` (:2582) are computed over all groups.
- Each listed entry:
  - is skipped where no background-run strategy (:2607) or no script-run owner (:2612–2614)
    exists, and where `listedTool` refuses it (:2634–2642);
  - is pushed to the prompts' list `promptTools` (:2682);
  - is set into `siteTools` (:2688–2696);
  - is registered with the SDK through `registerStructuredTool` (:2762–2789), which serves
    tools/list. Its handler is `executeValidated(this.callSite(), …)` (:2700–2701).
- An abapGit tool's schema goes into `abapGitSchemas` (:2702–2712).
- The SDK answers a name that was never registered as an unknown tool.

**Script calls:**

- A run's snapshot copies `siteTools` (`BaseMcpServer.ts:3622`) and reads `abapGitSchemas` for its
  raw admission (:3637).
- `RunScript`'s `script_uri` is offered only when `siteTools` holds `ReadResource` (:3394).
- `dispatchScriptCall` (`src/lib/scriptRuns/dispatcher.ts:199–222`) applies `scriptExclusion`
  (`exclusions.ts:37–56`). `scriptEligible` (`eligibility.ts:12–22`) refuses the entries marked
  `scriptExcluded`: session, batch, envelope, debugger, background-run and script-run tools.
- The strategy's `admit` and `embedderTools` (`scriptTools.ts:84–92`) only narrow further.
- So today a script reaches exactly what is registered. The model's map and the script's map
  are one map.

**Exporter paths** (`src/lib/handlers/HandlerExporter.ts`):

- `withoutDenied` is applied once, in the constructor, to `handlerGroups` and `registryGroups`
  (:701–721). The same applies to the resource entries (:752–766) and to the script-run group
  (`groupsOf`, :769–781). `filterImplicitGroups` is set at :709–710.
- `getHandlerEntries` (:828–834) hands out `handedOut(key)` (:866–879). Its run map is
  `scriptRunMap(this.handedOut(key))` (:871–872).
- `libraryEntries` (:919) feeds RunScript's scope (`scriptRunScope`, :804 and :942).
- `registerOnServer` (:1346–1373) registers `handlerGroups`. `registerScriptTools`
  (:1389–1450) records `[...library, ...resources, ...scripts]` as the run map (:1415–1418).
- `createRegistry` (:1500–1536) hands `registryGroups` to an `ExportedRegistry` (:173–195).

**The script-run tools** are `RunScript`, `StopScript`, `GetScriptRun`, `HandlerScriptRun`,
`HandlerScriptStop` and `HandlerScriptGet` (`scriptRuns/tools.ts:38–50`, `isScriptRunTool`).
They are excluded from scripts (`ScriptRunHandlersGroup.ts:45`).

**The resource tools** are `ReadResource`, `WriteResource`, `WriteScript`, `ListResources` and
`DiscardResource` (`src/lib/resources/group.ts:14–18`), each `connectionless` and
`scriptResource` (:218–223). No `ListResourceTemplates` exists.

## 5. Design

### 5.1 One decision, two views

`toolAccess` (new, `src/lib/access/toolAccess.ts`) holds the one rule. `narrowedEntries` runs it
once per view, with the view's inputs:

| Input | Model view | Script view |
|---|---|---|
| Kept whole (beats every denial) | exact allow entries | exact allow entries, plus every script-only `Tool` / `Prefix*` / `*` entry |
| Allowed values | exact allow value entries | exact allow value entries, plus every script-only `Tool.value` / `Tool.prefix*` entry |
| Denied | deny, plus script-only (a script-only tool entry skips the script-run tools) | deny |
| Derived denials (unlock, partial read, partial update, `UpdateSourcePart` rows) | from the view's denied list | from the view's denied list |
| Default for what nothing names | `default-action`, else `deny` with an allowlist, else `allow` | the same |

- In the script view a script-only entry is exactly an allow with the deny grammar. It beats deny
  (decision 1), including a deny pattern and a deny `*`.
- In the model view a script-only entry is exactly a deny. An exact allow beats it, as an exact
  allow beats deny today (`withoutDenied.ts:378`). It closes the derived routes as a deny does:
  a script-only `HandlerGet` also hides `HandlerGetPartial` from the model.
- An exact allow entry of `HandlerLock` and its pair rule (`allowsPair`, :207–211) work as today
  in both views. A script-only `HandlerLock.unlock` under a deny of `HandlerLock` leaves scripts
  the unlock alone.
- A script-only entry in the script view opens only what it names. It does not re-open a derived
  route a deny closed, just as an allow does not today. Under `deny: HandlerGet` plus
  `script-only: HandlerGet`, scripts get `HandlerGet` and not `HandlerGetPartial`. Naming
  `HandlerGetPartial` in script-only opens it too.
- A script-only `Tool.value` entry narrows the model's tool and leaves the script's whole. With
  `script-only: HandlerGet.CLASS`, the model's `HandlerGet` lists no `CLASS`, and a script's
  `HandlerGet` takes it.
- Eligibility stays where it is. The script view keeps a tool no script may call in its map, and
  `scriptExclusion` refuses its call with today's words. The view decides policy, not eligibility.

### 5.2 The table

Rows for an eligible tool X, with `default-action` not stated unless the row says so. "allow"
means an exact allow entry names X; "script-only" and "deny" mean an entry of that list names X
(exactly or by a pattern). "Allowlist given" means `allow-actions` is present, X in it or not.

| # | Allowlist given | X in allow | X in script-only | X in deny | Model | Script |
|---|---|---|---|---|---|---|
| 1 | no | — | no | no | yes | yes |
| 2 | no | — | yes | no | no | yes |
| 3 | no | — | no | yes | no | no |
| 4 | no | — | yes | yes | no | yes |
| 5 | yes | yes | no | no | yes | yes |
| 6 | yes | yes | yes | no | yes | yes |
| 7 | yes | yes | no | yes | yes | yes |
| 8 | yes | yes | yes | yes | yes | yes |
| 9 | yes | no | no | no | no | no |
| 10 | yes | no | yes | no | no | yes |
| 11 | yes | no | no | yes | no | no |
| 12 | yes | no | yes | yes | no | yes |
| 13 | yes, `default-action: allow` | no | no | no | yes | yes |
| 14 | no, `default-action: deny` | — | no | no | no | no |
| 15 | no, `default-action: deny` | — | yes | no | no | yes |

Rows for the special tools and the ceiling:

| # | Case | Model | Script |
|---|---|---|---|
| 16 | X is a script-run tool and a script-only **pattern** matches it | the pattern is skipped: X follows rows 1, 3, 5, 7, 9, 11, 13, 14 | never (excluded from scripts, as today) |
| 17 | An **exact** script-only entry names a script-run tool (`RunScript`, `RunScript.x`) | the start stops: `[MCP] Invalid <form> entry "RunScript": the script-run tools start scripts; hide them with --deny-actions` | — |
| 18 | X is not script-eligible (session, batch, envelope, debugger, background-run) and script-only names it, no exact allow | no | no: closed for everyone, counted on the start line |
| 19 | As 18, with an exact allow | yes | no (excluded from scripts, as today) |
| 20 | A model ceiling is given (lib only) | yes exactly when X is in the ceiling, whatever the lists say | as rows 1–19 |

Every row holds per value of a compact tool too: read X as `Tool.value` (or `Tool.CODE`).

### 5.3 The model ceiling

- `toolAccess` takes an optional `modelCeiling: ReadonlySet<string>` of tool names. It is a lib
  option only: no row, flag, variable or YAML key reads it.
- Given a ceiling, the model view is every entry of a `BaseHandlerGroup` whose name is in the
  ceiling, whole and unnarrowed. Allow, deny and script-only do not touch it, so "always has"
  holds and no setting widens it. A ceiling tool that the server does not serve is simply absent:
  the script-run tools without an owner, the resource tools without a store.
- The script view under a ceiling is the script view of §5.1. allow / deny / script-only are
  then script permission only. Script-only adds nothing a plain allow would not.
- Lib exports `SCRIPT_MODEL_CEILING`: the six script-run tool names plus `ListResources`,
  `ReadResource` and `WriteResource`, exactly as decision 2 names them. tiny passes it. A
  `ListResourceTemplates` joins the constant when such a tool exists.
- Groups that are not `BaseHandlerGroup`s are the embedder's, and stay as they are in both views
  (`withoutDenied.ts:437`).

### 5.4 The script-run tools and the closed-for-everyone tools

- A script-only `Tool` / `Prefix*` / `*` entry denies X in the model view only when
  `isScriptRunTool(X)` is false. So `script-only: *` never hides `RunScript` from the model.
- `parseScriptOnlyEntry` refuses an entry whose tool part is exact and names a script-run tool,
  with or without a value (row 17). This covers a future script-run tool added to
  `SCRIPT_RUN_TOOLS` as well.
- A script-only entry naming a tool no script may call (row 18) is not refused, so one
  configuration fits all twelve binaries. The tool falls out of the model view and stays refused
  to scripts. `script-only: *` therefore leaves the model only the script-run tools, plus what an
  exact allow names.

### 5.5 `RunScript`'s `script_uri`

`script_uri` is offered when `ReadResource` is in the model view **or** the script view. A
script-only `ReadResource` keeps it working (the draft's rule). Under a ceiling with `deny: *`,
`ReadResource` is in the model view, so the model can still run a stored script. A deny of
`ReadResource` with no script-only or allow entry closes it in both views, which still prevents
`script_uri`, as `ACCESS_RESTRICTIONS.md` states today.

### 5.6 The public function

```ts
type Caller = 'model' | 'script';
interface ToolAccessOptions { readonly modelCeiling?: ReadonlySet<string> | undefined }
interface ToolAccess {
  forModel(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];   // + IHandlerGroup[] overload
  forScripts(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[]; // + IHandlerGroup[] overload
  may(caller: Caller, tool: string, value?: string): boolean;
  hasScriptView(): boolean;  // a script-only list or a ceiling is given
  unmatched(groups: readonly IHandlerGroup[]): { denied: readonly string[]; scriptOnly: readonly string[] };
  closedForEveryone(groups: readonly IHandlerGroup[]): number;
}
function toolAccess(denied: DeniedActions, policy?: ToolActionPolicy, options?: ToolAccessOptions): ToolAccess;
```

- `may` answers the policy for a tool name (and value) with the same per-view rule
  `narrowedEntries` uses. It does not answer whether the binary serves X or whether a script may
  call X at all (`scriptEligible`). A guide lists `forScripts(groups)`'s entries that pass
  `scriptEligible`, so it reads no list of its own.
- `withoutDenied(groups, denied, policy)` stays, with its overloads, and equals
  `toolAccess(denied, policy).forModel(groups)`. Every caller of today keeps its meaning.
- `forScripts` returns the same groups unchanged when no deny, no allowlist and no
  `default-action: deny` is given (script-only only opens). `forModel` returns them unchanged
  when, in addition, no script-only list and no ceiling is given (today's `withoutDenied.ts:428`).
- When `hasScriptView()` is false, every caller builds one map exactly as today. That is what
  makes "nothing configured, nothing changes" hold by construction.

### 5.7 The start line

`accessStartLine` gains a clause after `deny-actions`:

```
script-only-actions 3 (matching nothing here: GetFoo; closed for everyone: 2)
```

- The count is the entries given. The unmatched entries are named, as for deny.
- `closed for everyone: M` counts the tools of the set's groups (and the resource group, where
  served) that the list closed for everyone (row 18). Each part appears only when non-empty or
  non-zero.
- The background-run tools, which the server infers after the start line, are closed the same
  way but not counted. The start line is written before the server exists.
- A ceiling adds `model ceiling N` (the ceiling's size), so a tiny start says why the model sees
  so little.

## 6. Changes, file by file

- `src/lib/access/deniedActions.ts`:
  - `ToolActionPolicy` gains `readonly scriptOnlyActions?: DeniedActions | undefined`.
    `AccessRestrictions` and `HandlerExporterOptions` inherit it.
  - `parseScriptOnlyEntry(text, name): DeniedEntry`: `parseDeniedEntry`, then the row 17
    refusal. It imports `isScriptRunTool` from `../scriptRuns/tools.js`, which imports nothing.
- `src/lib/access/toolAccess.ts` (new): `toolAccess`, `ToolAccess`, `Caller`,
  `ToolAccessOptions` and `SCRIPT_MODEL_CEILING`. The per-view inputs of §5.1 and the ceiling.
- `src/lib/access/withoutDenied.ts`:
  - `narrowedEntries` takes the view's inputs (`ViewRules`: denied, whole, allowed values,
    default) instead of reading `policy` itself;
  - the derived denials are computed from the view's denied list;
  - `withoutDenied` delegates to `toolAccess(…).forModel`;
  - `unmatchedEntries` stays and serves both lists.
- `src/lib/access/startLine.ts`: the §5.7 clauses. `accessStartLine` takes
  `{ denied, scriptOnly }` unmatched lists and the closed count. The `restrictedStart` call site
  is its only producer.
- `src/lib/access/index.ts`: export `toolAccess`, `parseScriptOnlyEntry`, `SCRIPT_MODEL_CEILING`
  and the types `ToolAccess`, `ToolAccessOptions` and `Caller`. `src/index.ts:16` carries them
  to lib.
- `src/lib/config/accessRestrictions.ts`: `SCRIPT_ONLY_ACTIONS_ROW` (key `scriptOnlyActions`,
  `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS`, `restrictions.script-only-actions`, grammar
  `parseScriptOnlyEntry`). It goes into `ACCESS_RESTRICTION_ROWS` right after `DENY_ACTIONS_ROW`.
  `readAccessRestrictions` sets `scriptOnlyActions` only when a form gives entries; an empty list
  is absent, as for deny. The http, sse and stdio tables pick the row up through the list. The
  launchers need no change, because they pass the restrictions on whole.
- `src/lib/handlers/registry/CompositeHandlersRegistry.ts`: a fourth optional constructor
  parameter `scriptView?: { groups: Group[]; filterImplicitGroups: (groups: IHandlerGroup[]) =>
  IHandlerGroup[] }`, read through `getScriptHandlerGroups(): Group[] | undefined` and
  `filterImplicitScriptGroups`. It is on the class, beside `filterImplicitGroups`, not on
  `IHandlersRegistry`: the draft put it on the interface, but the server reads both filters only
  from a composite registry (`BaseMcpServer.ts:2541`). Absent means no script view: the server
  builds one map.
- `src/lib/toolSet.ts`:
  - `registryOf` takes an optional `options: ToolAccessOptions`. It builds both views and passes
    `scriptView` only when `hasScriptView()`.
  - `restrictedStart` takes an optional sixth parameter `options: ToolAccessOptions`. Its start
    line gets the script-only unmatched list and the closed count.
- `src/embeddable/BaseMcpServer.ts`:
  - The body of the per-entry loop in `registerHandlers` (:2594–2790) splits into a private
    `siteToolOf(entry, …)`. It holds the skips, `listedTool`, the long-tool definition, the
    `state_handle` and envelope steps and the `SiteTool`. The model loop adds `promptTools`, the
    abapGit schema and the SDK registration.
  - With a script view, a second loop runs `siteToolOf` over `getScriptHandlerGroups()` plus
    `filterImplicitScriptGroups(inferred)`. It fills `scriptSiteTools` and `scriptAbapGitSchemas`
    and registers nothing.
  - `siteTools` stays the model's map (the SDK, `callSite()` :3882–3884, the output-schema reads
    :3112, :3234, :3504). The inferred groups are built once and filtered per view.
  - `scriptRunSource` copies `scriptSiteTools ?? siteTools` (:3622) and reads
    `scriptAbapGitSchemas ?? abapGitSchemas` (:3637).
  - `script_uri` (:3394) follows §5.5.
  - `promptTools`, `served`, `servesCommunicationBatch`, the batch sentence and the search
    members come from the model view only.
- `src/lib/handlers/HandlerExporter.ts`:
  - `HandlerExporterOptions` gains `modelCeiling?: ReadonlySet<string> | undefined`.
  - The constructor (:701–721) keeps `handlerGroups`, `registryGroups` and
    `filterImplicitGroups` as the model view. It adds `scriptHandlerGroups`,
    `scriptRegistryGroups` and `filterImplicitScriptGroups` (each equal to the model's when there
    is no script view). The resource entries (:752–766) are kept per view. The script-run group
    (`groupsOf`) stays model-only: scripts never call it.
  - `libraryEntries(view)` and `handedOut(key, view)`. `getHandlerEntries` hands out the model
    view; its run map is `scriptRunMap(this.handedOut(key, 'script'))`.
  - `registerOnServer` registers the model view. `registerScriptTools` registers the model view's
    resource tools, records the script view's library and resources in the run map, and reads
    RunScript's scope from the script view (:1395–1418).
  - `createRegistry` hands `ExportedRegistry` both views. `ExportedRegistry` (:173–195) passes
    `scriptView` to its super.
- Docs: §9.

Nothing changes in `scriptRuns/dispatcher.ts`, `exclusions.ts`, `eligibility.ts`, the launchers,
or any handler.

## 7. Approaches considered

1. **Two views of the one decision (chosen).** It reuses every derivation (unlock, partial
   routes, `UpdateSourcePart` rows, `NARROWINGS`) and supports values by construction. It costs
   a second narrowed copy of the groups and a split site map, both only when a script-only list
   or a ceiling is given.
2. **A per-entry marker `modelHidden`, like `scriptExcluded`.** It is smaller, since the server
   only skips the SDK registration. It handles whole tools only: `HandlerGet.CLASS` needs a
   second schema anyway, which breaks "same pattern grammar". It also cannot express "script-only
   beats deny", because a denied entry is already gone from the groups.
3. **A per-call check in `admitAndExecute`.** It contradicts "applied once, at registration", and
   the model would still see the tool in tools/list.

## 8. Testing

node:test only. Each new test is proven load-bearing: break the rule it protects, watch it go
red, revert. Each test's plan step names the break. Tests carry no time bounds and use small
data.

- **Grammar** (`src/__tests__/unit/access/deniedActions.test.ts`):
  - `parseScriptOnlyEntry` accepts every deny form;
  - it refuses `RunScript`, `HandlerScriptGet` and `RunScript.x` with the row 17 words;
  - it accepts `Run*` and `*`.
- **Config** (`src/__tests__/unit/config/accessRestrictions.test.ts`):
  - the CLI, env and YAML forms, and CLI over env over YAML;
  - a malformed entry stops the start, named in its form;
  - an exact `RunScript` stops the start;
  - absent when not given; an empty YAML list is absent;
  - the row sits after the deny row in `ACCESS_RESTRICTION_ROWS`.
- **The decision** (`src/__tests__/unit/access/toolAccess.test.ts`, new):
  - the fifteen rows of §5.2 as one table, each row asserting `may('model', …)`, `may('script',
    …)` and the presence of X in `forModel` and `forScripts` over a small two-group fixture;
  - rows 16–20;
  - value entries on `HandlerGet` (row 2 and row 4 by value);
  - `HandlerLock.unlock` script-only under a deny of `HandlerLock`;
  - the derived routes (`HandlerGetPartial`, `HandlerUpdatePartial`, `UpdateSourcePart`) in both
    views;
  - the identity returns of §5.6;
  - `withoutDenied` equals `forModel` for a sample of today's configurations.
- **Start line** (`src/__tests__/unit/access/startLine.test.ts`): the clause with and without
  unmatched entries and closed tools, the ceiling clause, and today's lines unchanged.
- **Registry** (`src/__tests__/unit/access/scriptOnlyRegistry.test.ts`, new):
  - `registryOf` without a script-only list carries no script view;
  - with one, the two group lists differ exactly by the script-only tools;
  - `filterImplicitScriptGroups` applies the script view to inferred groups.
- **Server** (`src/__tests__/unit/access/restrictedServer.test.ts`):
  - a script-only tool is absent from tools/list, the prompts and the search members;
  - its direct-call answer is byte-equal to a denied tool's;
  - `RunScript` stays listed under `script-only: *`.
- **Script parity** (`src/__tests__/unit/scriptRuns/admissionParity.test.ts`): `mcp.call`
  reaches a script-only tool with the same admission, and the package, request and table checks
  still refuse it; a tool closed for everyone is refused with today's exclusion words.
- **Resources** (`src/__tests__/unit/resources/resourcePolicyParity.test.ts`): a script-only
  `ReadResource` still offers `script_uri`; a ceiling with `deny: *` offers it; a plain
  `deny: ReadResource` still withholds it.
- **Exporter and embedder** (`src/__tests__/unit/access/exporterDenied.test.ts`,
  `src/__tests__/unit/scriptRuns/embedder.test.ts`):
  - all three exporter paths (`getHandlerEntries`, `registerOnServer`, `createRegistry`) hand out
    the model view and run scripts on the script view;
  - the embedder's own groups are untouched;
  - RunScript's scope is read from the script view.
- **Unchanged behaviour** (`src/__tests__/unit/access/nothingConfigured.test.ts`): no list gives
  the same groups and entries, and no script view.
- **Live** (`src/__tests__/integration/coverage/scriptOnlyTools.live.test.ts`, hard mode, new):
  tools/list lacks a script-only read tool, and `RunScript` calls it on the system.

## 9. Docs

- `docs/user-guide/ACCESS_RESTRICTIONS.md`:
  - a "Script-only actions" row in "The settings";
  - a section "Script-only actions" after "Select tools and actions", holding the §5.2 table, the
    script-run rule (row 16–17) and the closed-for-everyone note (row 18);
  - the examples:
    - YAML;
    - CLI and env;
    - `script-only: *` plus exact allows (with the script-run tools in the allowlist, §11 item
      1);
    - script-only with deny, where script-only wins;
    - an embedder or the hub passing `scriptOnlyActions` (and a `modelCeiling`) to
      `HandlerExporter` and `restrictedStart` in code;
  - "The start line" gains the clause;
  - "Script runs" no longer says the lists apply alike to an MCP call and `mcp.call`: they do,
    except for script-only;
  - "Embedding" names `toolAccess` and `parseScriptOnlyEntry`.
- `docs/user-guide/CLI_OPTIONS.md` (the rows at :62–64) and `docs/configuration/YAML_CONFIG.md`
  (the rows at :53–55) gain the option.
- `docs/user-guide/SCRIPT_RUNS.md`, "Which tools a script may call" (:316): the script view.
- `docs/architecture/HANDLER_EXPORTER.md`, `src/embeddable/docs/ARCHITECTURE.md` (:159),
  `docs/user-guide/HANDLERS_MANAGEMENT.md`: the two views and the exporter option.
- `README.md` (:44 and :587): the new option beside the action lists.
- `CHANGELOG.md`: the 26.6.0 entry (§10).

## 10. Migration and release note (26.6.0, minor)

The change is additive. With no script-only list and no ceiling, every set, listing, run map and
verdict is as in 26.5.x; `nothingConfigured.test.ts` proves it. No existing configuration
changes meaning: deny, allow and `default-action` keep their rules in both views.

- An embedder or the hub adds `scriptOnlyActions` beside `deniedActions`, parsed with
  `parseScriptOnlyEntry`.
- tiny passes `modelCeiling: SCRIPT_MODEL_CEILING`.
- A `CompositeHandlersRegistry` built by hand, without the new parameter, serves no script-only
  tools.

Release note:

> **Script-only actions** (`--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS`,
> `restrictions.script-only-actions`, lib `scriptOnlyActions`). A matched tool is hidden from the
> model and callable from scripts. Script-only wins over deny. An exact allow opens the tool for
> both. The script-run tools are never hidden by it, and naming one exactly stops the start. lib
> also takes a `modelCeiling`, which fixes the model's tools whatever the lists say. `toolAccess`
> answers both questions for embedders.

## 11. Needs the owner

1. **Deny and the allowlist's default still close the script-run tools.** Decision 3 is built
   as the draft proposed: only script-only skips the script-run tools, and deny and the
   allowlist's implicit default reach them as today. The row 17 words say "hide them with
   --deny-actions". Two consequences follow in a core or compact server, without a ceiling:
   - Decision 1's example, `deny: *` + `script-only: GetClass,UpdateClass`, leaves the model
     **no** tool, `RunScript` included, so nothing can start a script. It leaves the model "only
     its fixed tools" only under a ceiling (tiny).
   - `script-only: *` plus exact allows leaves `RunScript` closed unless the allowlist names it
     (row 16 falls to row 9).

   As built, the docs examples name `RunScript`, `StopScript` and `GetScriptRun` (compact:
   `HandlerScript*`) in `allow-actions`. To have the example work as worded, choose one of these
   instead:
   - (a) a deny pattern and the implicit default skip the script-run tools whenever a script-only
     list is given, while an exact deny still closes them;
   - (b) the script-run tools are never closed by any list, and the row 17 words change.

   Either is one rule in `toolAccess`'s model view, with its table rows.
2. **The ceiling's list.** Decision 2 names `ListResources`, `ReadResource`, `WriteResource` and
   `ListResourceTemplates`. On this tree `ListResourceTemplates` does not exist, and two more
   resource tools do: `WriteScript` (writes a script for `script_uri`) and `DiscardResource`.
   `SCRIPT_MODEL_CEILING` holds exactly the named tools that exist. `WriteResource` with
   `kind: 'script'` still stores a script, so the tiny model is not cut off from `script_uri`.
   Say whether `WriteScript` and `DiscardResource` belong in the ceiling.
