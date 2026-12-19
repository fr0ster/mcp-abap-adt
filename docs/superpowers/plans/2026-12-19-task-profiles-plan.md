# Three Profiles, Own Profiles and Guides — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `analysis`, `development` and `support` replace the twelve task profiles, each the union of its use-case pages; users keep their own profiles and guides in the resource store.

**Architecture:** `guides/src/useCases.ts` holds one page per use case; `guides/src/profiles.ts` derives one profile per group from all its pages. The resource store gains the kinds `guide` and `profile`; one library module parses and judges an own profile, whoever calls it: the write, the start, the switch. `UseProfile` and the guide tools read the store at the call.

**Tech Stack:** TypeScript, node:test, zod, the repository's `yaml` dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-task-profiles-design.md`, approved by the owner 2026-12-19. Its appendix is the expected content of the profiles.

**Execution:** subagent-driven; every task reviewed by somebody who did not write it.

## Global Constraints

- Profile names exactly `analysis`, `development`, `support`, `tiny` (default), `full`. Script group `analytics` becomes `analysis`.
- Guide URIs `mcp-abap://guide/usecase/<group>/<use case>`; index `mcp-abap://guide/usecase/<group>`.
- A step marked for a script grants the script tools, not the tools it names.
- `analysis` grants only `[read-only]` tools. Scripts are never limited by a profile.
- Kinds: `transfer`, `script`, `checkpoint`, `guide`, `profile`. No new tool.
- Any faulty user profile stops the start, selected or not; all faults in one message, each with its place. Shipped profiles are checked at build.
- A tool only this launch does not serve is no fault.
- An own use case is a `guide` with a YAML header (`title`, `profiles`): information only. It grants no tool; tools come from the profile alone.
- `IResourceStore` keeps its methods; an embedder's store of 26.5 compiles and works for the old kinds.
- No regular expressions in production code, no `any`, no dodging `as`, static types first, no timers, limits or retries, no unscoped module globals.
- No SAP system names in committed text. CHANGELOG: only new dated entries under [Unreleased].
- Texts are generated at build and selected at run time, never assembled at run time.

## Review Focus

- A stored profile written under core and read by compact on the same directory: not offered, no fault.
- A guide discarded or a file edited by hand between two starts: the start names the file and the fault.
- Two sessions on Streamable HTTP with profiles of the same name: neither sees the other's.
- `UseProfile` to a profile broken after the start: refused, the tools served before stay.
- `MCP_RESOURCE_DIR` read-only, without the new directories: the server starts as today.

## Order

Task 0 first. Tasks 1 to 5 (pages) and tasks 6 to 9 (store) touch different files and run as two lines at once; 10 to 12 follow both.

---

### Task 0: The check of names at start
**Files:** branch `fix/own-profile-entries` (in work).
- [ ] Round 2 reviewed by a fresh reviewer, committed, merged into the release line.

**Produces:** the judgement of an entry against the family's whole catalogue, used by tasks 7 and 8.

### Task 1: One profile per group
**Files:** `guides/src/profiles.ts`, `server-runtime/src/profiles.ts`, `src/lib/access/profileSwitch.ts` (`groupOf`), their tests, fixture `shippedProfiles.ts`.

**Produces:** `SHIPPED_PROFILE_NAMES` = the three names; `profileOf(view, group, library)`; `profilePageUri(name)` = the group's index page.
- [ ] Failing tests: a profile is the union of its group's pages; a script step grants the run tools and not the tools it names; `analysis` drops a tool that is not read-only; `development` starts and is offered under `ro` without its writing tools, on both transports; `choose-profile` does not list the three under "this server's configuration".
- [ ] Implement; remove `profileWrites` and both refusals built on it.
- [ ] Group index pages, one line per page, generated at build; the start instructions and `UseProfile`'s answer name them.
- [ ] Tests pass; commit.

### Task 2: Pages of `analysis` (14)
**Files:** `guides/src/useCases.ts` split into `guides/src/useCases/{analysis,development,support}.ts`; `promptRows.ts`, `prompts.ts`, tests, fixtures.
- [ ] The split alone, no text changed, its own commit.
- [ ] Failing test: the group's pages are exactly the spec's 14; core and compact profiles equal the appendix.
- [ ] Pages, reusing the texts of the five `analytics` pages; each says what usually follows and whether that needs a switch. Prompts move to their use case.
- [ ] Every difference from the appendix is listed in the report with its reason; the controller decides. Commit.

### Task 3: Pages of `development` (19)
**Files:** `guides/src/useCases/development.ts`, prompts, tests, fixtures.
- [ ] As task 2, against the spec's 19 and the appendix. The debugger steps stand on the pages that run what was written.
- [ ] The limits of spec section 3 are said where the work meets them. Deleting and abapGit are script steps.
- [ ] Commit.

### Task 4: Pages of `support` (10) and the workaround page
**Files:** `guides/src/useCases/support.ts`, `workarounds.ts`, prompts, tests, fixtures.
- [ ] As task 2, against the spec's 10 and the appendix. AMDP debugging and memory growth are script steps.
- [ ] Handovers: dump to debugging; slow program to trace and back; dump to its fix in `development`.
- [ ] Workaround pages and scripts unchanged, still readable, no profile. Commit.

### Task 5: The old names go; the build check
**Files:** every file `git grep` finds outside `docs/superpowers`, `CHANGELOG.md` and ADT fixtures; `script-library/scripts/analytics` moves to `scripts/analysis`; `guides/src/makePieces.ts`; `FindTool`'s use cases.
- [ ] Failing test: none of the twelve names and no `analytics/` path is in the sources, the generated pieces or the user documents.
- [ ] Failing test: `pieces:generate` ends with an error that names page, step and tool when a page names a tool its family does not have.
- [ ] Implement, regenerate, re-record `guides-on.json`; commit.

### Task 6: The kinds `guide` and `profile`
**Files:** `src/lib/resources/index.ts`, `group.ts`, `server-runtime/src/resourceStore.ts`, tests.

**Produces:** `RESOURCE_KINDS` with the two kinds; a guide is `text/markdown`, a profile `application/yaml` by default.
- [ ] Failing tests: both kinds in both scopes are written, listed, read, discarded; files in `guides/` and `profiles/`, made at the first write; a start on a read-only directory without them; a 26.5 directory still read; the typecheck contract of the 26.5.14 store still compiles; a store refusing a kind is answered as refused.
- [ ] Implement; commit.

### Task 7: One judgement of an own profile and use case
**Files:** create `src/lib/resources/ownProfiles.ts` and its test; `src/lib/resources/group.ts`; the hosts that build the resource tools (`BaseMcpServer.ts`, `HandlerExporter`, scripts' calls).

**Consumes:** task 0's judgement; task 6's kinds.

**Produces:**
```ts
interface OwnProfile { name: string; purpose?: string; tools: 'core' | 'compact'; allow: readonly string[]; guide?: string }
interface OwnUseCase { title: string; profiles: readonly string[]; text: string }
interface PlacedUseCase { place: string; uri: string; useCase: OwnUseCase }
interface PlacedProfile { place: string; profile: OwnProfile }
function parseOwnProfile(text: string): OwnProfile | { faults: readonly string[] }
// undefined: a guide without a header
function parseOwnUseCase(text: string): OwnUseCase | { faults: readonly string[] } | undefined
function storedOwn(store: IResourceStore, key: SessionKey | undefined, rules: ProfileRules): Promise<{ profiles: readonly PlacedProfile[]; useCases: readonly PlacedUseCase[]; faults: readonly string[] }>
```
`ProfileRules` holds the family, the judgement of an entry, the taken names and the reading of a guide.
- [ ] Failing tests, each fault of the spec alone and all together; another family's profile is neither offered nor a fault; a global profile naming a session's guide is refused.
- [ ] Failing tests of a use case: an unknown profile, no profile, an unknown key, a title the index has, a header that does not close, an own profile named; a guide without a header is no use case.
- [ ] `WriteResource` of a profile answers every fault and stores nothing; `DiscardResource` of a guide or a profile in use is refused and names what holds it; the same from a script and from the exporter.
- [ ] Implement; commit.

### Task 8: Start and switch
- [ ] `deny-actions` goes from own profiles (code, docs, tests); in a profile it is an unknown key and so a fault.

**Files:** `server-runtime/src/profiles.ts`, `scriptRuns.ts`, both launchers, `src/lib/toolSet.ts`, `src/lib/access/profileSwitch.ts`, `src/embeddable/BaseMcpServer.ts`, `src/lib/config/profiles.ts`, tests.

**Produces:** `ToolProfileSwitch` whose names, profile and purpose are asked with the session key and answered as promises; `UseProfile.name` a string.
- [ ] Failing tests at start: faults of YAML, stored profiles and the access lists in one message with their places; an unreadable store stops the start; `--profile` takes a global stored name; YAML `purpose` and `guide`.
- [ ] Failing tests at the switch, stdio and HTTP: a profile saved in the session is usable at once; another session's is unknown; an unknown name is answered with the names there are; a broken one is refused and the tools stay; the same name with changed text is applied; the answer names the guide; `choose-profile` on HTTP lists the global ones; a stored use case changes no tool list.
- [ ] Implement; commit.

### Task 9: Use cases and own guides in the guide tools
**Files:** `guides/src/provider.ts`, `render.ts`, `src/lib/access/profileSwitch.ts`, `src/lib/resources/guideTools.ts`, `BaseMcpServer.ts`, tests.
- [ ] Failing tests: `UseProfile`'s answer lists the profile's use cases, own ones included; `FindGuide` answers the use cases of the profile in use first, the others apart with their profiles; the index asks to name the use case taken; a use case read under another profile opens with the line naming its own, and without `UseProfile` where none is served; under its own profile there is no such line.
- [ ] Failing tests: an own use case stands in the index of each profile it names, marked as the user's own; `FindGuide` finds a stored guide by its description, marked as the user's own; `ReadGuide` reads it; another session's is not available; with guides off `ReadResource` reads it; on HTTP outside a long session the global ones only.
- [ ] Implement; commit.

### Task 10: Every walk offline
**Files:** create `guides/src/__tests__/walks/` (one file per group) and `walks.test.ts`.
- [ ] For each of the 43 use cases its calls with arguments, core and compact. The test checks that each is served under its profile and that the arguments fit the registered schema; a script step's calls are checked against the script's tools.
- [ ] The choice, controller with Codex: three wordings per use case, the index alone; the misleading lines are rewritten and asked again.
- [ ] It lists served tools no walk uses; the list goes to the controller. Commit.

### Task 11: Documents
**Files:** `README.md`, `docs/MIGRATION-26.6.md`, `CHANGELOG.md`, `docs/user-guide/{ACCESS_RESTRICTIONS,CLI_OPTIONS,CLIENT_CONFIGURATION,DEBUGGER,GUIDES_AND_LIBRARY,HANDLERS_MANAGEMENT,PROMPTS,SCRIPT_RUNS}.md`, `docs/configuration/YAML_CONFIG.md`, `docs/installation/PORTABLE.md`, `src/embeddable/docs/ARCHITECTURE.md`, `guides/README.md`.
- [ ] Profiles, their sizes measured again; own profiles, use cases and guides with a ready example per family, each started by a test; what an embedder's store has to do.
- [ ] Commit.

### Task 12: Live, on premise
**Files:** create `src/__tests__/integration/coverage/useCases.live.test.ts`.
- [ ] The walks through the built server started with the profile, one process at a time, core then compact; writing walks remove their objects; the cleanup is verified.
- [ ] Own profile, use case and guide: write, switch, restart, use. A walk the system cannot show is named with the reason, never counted as run. The cloud cases are not run.

## Final
- [ ] Whole-branch review, Codex review, full test run, `test:check`, `lint:check`, speed gate, install of the packed release.
- [ ] The 24 bench runs, after the owner's word.
