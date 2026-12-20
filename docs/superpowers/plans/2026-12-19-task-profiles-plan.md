# Three Profiles, Own Profiles and Guides — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `analysis`, `development` and `support` replace the twelve task profiles, each generated from its use cases; users keep their own profiles, guides and prompts in the resource store.

**Architecture:** `guides/src/useCases/` holds each use case as data: the task and its calls on core and compact. Clusters (`guides/src/clusters/`) are the tools of no use apart; a call brings its cluster whole. The build generates the profiles, the task words of `FindTool` and the offline walks from it. The twelve pages go; no guide of a use case is shipped. The resource store gains the kinds `guide` and `profile`; one library module parses and judges an own profile, whoever calls it: the write, the start, the switch. `UseProfile` and the guide tools read the store at the call.

**Tech Stack:** TypeScript, node:test, zod, the repository's `yaml` dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-task-profiles-design.md`, approved by the owner 2026-12-19. Its appendix is the expected content of the profiles.

**Execution:** subagent-driven; every task reviewed by somebody who did not write it.

## Global Constraints

- Profile names exactly `analysis`, `development`, `support`, `tiny` (default), `full`. Script group `analytics` becomes `analysis`.
- Use cases are never shown to the model as something to choose.
- A call marked as a script's is not in the profile; scripts reach it themselves.
- A profile's tools are listed nowhere by hand.
- 26.6.0 ships no guide of a use case. A recorded misuse is closed in the code; a guide comes in a later patch, only for what code cannot close. The guide tools, own guides, the pages by object class, the workarounds and the scripts guide stay.
- A profile holds a cluster whole or not at all, core and compact, `ro` and `rw`.
- `analysis` grants only `[read-only]` tools. Scripts are never limited by a profile.
- A guide is a skill: one `SKILL.md` by the Agent Skills specification. A prompt names it; a profile does not, and nothing offers a choice of guides.
- A prompt is the tie: goal, profile, optional guides. Ours come from the use cases, one each; users store theirs.
- Kinds: `transfer`, `script`, `checkpoint`, `guide`, `profile`, `prompt`. No new tool.
- Every validation is deterministic: keys, forms, names that exist. No model judges a text.
- Any faulty user profile stops the start, selected or not; all faults in one message, each with its place. Shipped profiles are checked at build.
- A tool only this launch does not serve is no fault.
- No compatibility with 26.5 stores (owner): one set of six kinds; a store is asked only for the kinds its scopes list.
- No regular expressions in production code, no `any`, no dodging `as`, static types first, no timers, limits or retries, no unscoped module globals.
- No SAP system names in committed text. CHANGELOG: only new dated entries under [Unreleased].
- Texts are generated at build and selected at run time, never assembled at run time.

## Review Focus

- A stored profile written under core and read by compact on the same directory: not offered, no fault.
- A profile's file edited by hand between two starts: the start names the file and the fault.
- Two sessions on Streamable HTTP with profiles of the same name: neither sees the other's.
- `UseProfile` to a profile broken after the start: refused, the tools served before stay.
- `MCP_RESOURCE_DIR` read-only, without the new directories: the server starts as today.

## Order

Task 0 first. Tasks 1 to 5 (use cases, guides) and tasks 6 to 9b (store) touch different files and run as two lines at once; 10 to 12 follow both.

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

### Task 2: Use cases as data, profiles from them
**Files:** create `guides/src/useCases/{types,analysis,development,support}.ts`, `guides/src/clusters/{types,core,compact}.ts`; the present `useCases.ts` is kept as `formerPages.ts` until task 4 has emptied it; `guides/src/profiles.ts`, `makePieces.ts`, tests, fixture `shippedProfiles.ts`.

**Produces:**
```ts
interface UseCaseCall { tool: string; args: JsonObject; inScript?: true; when?: string }
// `when`: the variant of the goal a call belongs to
interface UseCaseArgument { name: string; description: string; required: boolean }
// `oneOf`: arguments of which at least one is given
interface UseCase { name: string; title: string; group: 'analysis' | 'development' | 'support'; task: string; arguments: readonly UseCaseArgument[]; oneOf?: readonly string[]; core: readonly UseCaseCall[]; compact: readonly UseCaseCall[] }
// a compact member is `Tool.value`; `writes`: the part `ro` leaves out
interface ToolCluster { name: string; members: readonly string[]; writes?: readonly string[] }
```
- [ ] The renaming alone, its own commit.
- [ ] Every tool of both families is in one cluster or named as standing alone; a test fails for a new tool in neither, and for one in two clusters.
- [ ] Failing tests: a call brings its cluster whole, compact by tool and value; the build fails for a profile with a part of a cluster, naming profile, cluster and the missing members; members no use case calls are listed; a script's call grants nothing; `ro` drops writing tools; `pieces:generate` fails naming use case and tool for an unknown tool; under `ro` `development` keeps unit tests, ATC, the debugger and the reading tools.
- [ ] Implement, with the 10 of `analysis`; its profiles equal the appendix. Differences go to the report with the reason; the controller decides. Commit.

### Task 3: The 9 of `development`
**Files:** `guides/src/useCases/development.ts`, tests, fixtures.
- [ ] As the last step of task 2, against the appendix. The debugger's calls stand in the use cases that run what was written. Commit.

### Task 4: The 5 of `support`; the twelve pages go
**Files:** `guides/src/useCases/support.ts`, `formerPages.ts`, `provider.ts`, `toolFacets.ts`, tests, fixtures.
- [ ] As task 3, for support. `formerPages.ts` is empty and goes; the report lists each sentence of the twelve pages that says what no tool's description says; the controller decides whether it goes to the tool or is dropped.
- [ ] Failing tests: no page and no index of a use case is listed, found, read or linked; the start instructions and `UseProfile`'s answer name the profile and its purpose; each use case has one prompt, made at build, its sections in XML tags (`<goal>`, `<arguments>`, `<profile>`, `<guides>`): its goal, its profile with `UseProfile` where another is in use, its arguments (a required one absent, or none of `oneOf`, is refused by name), its `purpose` inside `<goal>` where the use case takes one, no page that is gone; without `UseProfile` only the prompts of the profile in use are listed; the script prompts stay; `FindTool` finds tools by a use case's words; a page by object class, a workaround and the scripts guide link to nothing that is gone.
- [ ] Implement; workaround pages and scripts unchanged. Commit.

### Task 5: The old names go; the build check
**Files:** every file `git grep` finds outside `docs/superpowers`, `CHANGELOG.md` and ADT fixtures; `script-library/scripts/analytics` moves to `scripts/analysis`; `guides/src/makePieces.ts`; `FindTool`'s use cases.
- [ ] Failing test: none of the twelve names and no `analytics/` path is in the sources, the generated pieces or the user documents.
- [ ] Failing test: `pieces:generate` ends with an error that names page, step and tool when a guide names a tool its family does not have.
- [ ] Implement, regenerate, re-record `guides-on.json`; commit.

### Task 6: The kinds `guide`, `profile` and `prompt`
**Files:** `src/lib/resources/index.ts`, `group.ts`, `server-runtime/src/resourceStore.ts`, tests.

**Produces:** `RESOURCE_KINDS` with the three kinds; a guide and a prompt are `text/markdown`, a profile `application/yaml` by default.
- [ ] Failing tests: the three kinds in both scopes are written, listed, read, discarded; files in `guides/`, `profiles/` and `prompts/`, made at the first write; a start on a read-only directory without them; a 26.5 directory still read; a kind the store's scopes do not list is refused before the store is called; a store refusing a kind is answered as refused.
- [ ] Implement; commit.

### Task 7: One judgement of an own profile
**Files:** create `src/lib/resources/ownProfiles.ts` and its test; `src/lib/resources/group.ts`; the hosts that build the resource tools (`BaseMcpServer.ts`, `HandlerExporter`, scripts' calls).

**Consumes:** task 0's judgement; task 6's kinds.

**Produces:**
```ts
interface OwnProfile { name: string; purpose?: string; tools: 'core' | 'compact'; allow: readonly string[] }
interface PlacedProfile { place: string; profile: OwnProfile }
function parseOwnProfile(text: string): OwnProfile | { faults: readonly string[] }
function storedOwn(store: IResourceStore, key: SessionKey | undefined, rules: ProfileRules): Promise<{ profiles: readonly PlacedProfile[]; faults: readonly string[] }>
```
`ProfileRules` holds the family, the judgement of an entry, and the taken names.
- [ ] Failing tests, each fault of the spec alone and all together; another family's profile is neither offered nor a fault.
- [ ] `WriteResource` of a guide checks the `SKILL.md`: no frontmatter, a missing or malformed `name` or `description` is refused with every fault named, other fields pass; nothing is stored.
- [ ] `WriteResource` of a profile answers every fault and stores nothing; the same from a script and from the exporter.
- [ ] Implement; commit.

### Task 8: Start and switch
**Files:** `server-runtime/src/profiles.ts`, `scriptRuns.ts`, both launchers, `src/lib/toolSet.ts`, `src/lib/access/profileSwitch.ts`, `src/embeddable/BaseMcpServer.ts`, `src/lib/config/profiles.ts`, tests.

**Produces:** `ToolProfileSwitch` whose names, profile and purpose are asked with the session key and answered as promises; `UseProfile.name` a string.
- [ ] Failing tests at start: faults of YAML, stored profiles and the access lists in one message with their places; an unreadable store stops the start; `--profile` takes a global stored name; YAML `purpose`.
- [ ] Failing tests at the switch, stdio and HTTP: a profile saved in the session is usable at once; another session's is unknown; an unknown name is answered with the names there are; a broken one is refused and the tools stay; the same name with changed text is applied; `choose-profile` on HTTP lists the global ones.
- [ ] Implement; commit.

### Task 9: Own guides in the guide tools
**Files:** `guides/src/provider.ts`, `render.ts`, `src/lib/access/profileSwitch.ts`, `src/lib/resources/guideTools.ts`, `BaseMcpServer.ts`, tests.
- [ ] Failing tests: `FindGuide` finds a stored guide by the name and description of its frontmatter, marked as the user's own; `ReadGuide` reads it; another session's is not available; with guides off `ReadResource` reads it; on HTTP outside a long session the global ones only.
- [ ] Implement; commit.

### Task 9b: Own prompts
**Files:** create `src/lib/resources/ownPrompts.ts` and its test; `src/embeddable/BaseMcpServer.ts`, `server-runtime/src/profiles.ts`, both launchers, tests.

**Consumes:** task 7's judgement and faults; task 8's names asked with the session key.

**Produces:**
```ts
interface OwnPrompt { name: string; description?: string; tools?: 'core' | 'compact'; profile?: string; guides: readonly string[]; arguments: readonly UseCaseArgument[]; goal: string }
// The frontmatter is read by the guide's reader (task 7). `plain`: none; stored as it is, not listed, never judged
function parseOwnPrompt(text: string): OwnPrompt | 'plain' | { faults: readonly string[] }
```
- [ ] Failing tests: a stored prompt is listed and got beside ours on stdio and HTTP (global ones only there); its text states the goal, the switch, the guides and the values given; `prompts/list_changed` on storing and discarding; each fault of the frontmatter (an unknown key, a malformed value, an unknown profile or guide, a taken name) at the write, and at start in the one message; a plain text and any text below a frontmatter (ABAP with `<fs>`, a tag) are stored without a word, reach the model as written inside `<goal>` and stop no start; a frontmatter with a name alone is listed; another family's prompt is neither listed nor a fault; discarding the guide or profile a stored prompt names is refused and names the prompt.
- [ ] Implement; commit.

### Task 9c: The use cases of own work
After both lines are merged. **Files:** create `guides/src/useCases/own.ts`; `types.ts` (`group` takes `'tiny'`), `makeProfiles.ts`, the generated prompts, `src/lib/resources/group.ts`, tests.

- [ ] Failing tests: `WriteScript` takes `scope` with the words and the values of `WriteResource`, offered where the store has more than one; without it nothing changes; its text and `WriteResource`'s say where this server keeps what is written, that the answer gives the URI, and that a change is a new copy; each of the four prompts names its writing call.
- [ ] Failing tests: core and compact each have the four in their own words: the example names tools of that family alone, carries its `tools` and the profile in use (`tiny` under `tiny`), and passes the judgement on that server.
- [ ] Failing tests: the four (a script, a prompt, a guide, a profile; a new one and a changed one) are listed as prompts under every profile and name `tiny`; the switch is asked for only where the profile in use lacks a tool they call (a user's own profile without the resource tools); the build fails where `tiny`, or a shipped profile, lacks a tool they call that its set serves; each text states its format, and a document written by the example in it passes the judgement of tasks 7 and 9b; format words have one source with the refusals; no tool they call is served, the prompt is not listed.
- [ ] Implement; commit.

### Task 10: Every walk offline
**Files:** create `guides/src/__tests__/walks.test.ts`.
- [ ] From the use-case data: each call is served under its profile, its arguments fit the registered schema; a script's call is checked against the script's tools. Core and compact, `rw`, and under `ro` the reading ones. Commit.

### Task 11: Documents
**Files:** `README.md`, `docs/MIGRATION-26.6.md`, `CHANGELOG.md`, `docs/user-guide/{ACCESS_RESTRICTIONS,CLI_OPTIONS,CLIENT_CONFIGURATION,DEBUGGER,GUIDES_AND_LIBRARY,HANDLERS_MANAGEMENT,PROMPTS,SCRIPT_RUNS}.md`, `docs/configuration/YAML_CONFIG.md`, `docs/installation/PORTABLE.md`, `src/embeddable/docs/ARCHITECTURE.md`, `guides/README.md`.
- [ ] Profiles, their sizes measured again; own profiles and guides with a ready example per family, each started by a test; what an embedder's store has to do.
- [ ] Commit.

### Task 12: Live, on premise
**Files:** create `src/__tests__/integration/coverage/useCases.live.test.ts`.
- [ ] The calls of the use-case data through the built server started with the profile, one process at a time, core then compact; writing walks remove their objects; the cleanup is verified.
- [ ] Own profile and guide: write, switch, restart, use. A walk the system cannot show is named with the reason, never counted as run. The cloud cases are not run.

## Final
- [ ] Whole-branch review, Codex review, full test run, `test:check`, `lint:check`, speed gate, install of the packed release.
- [ ] The bench on the final build, before the release (owner): the same tasks on one agent, ours by tools with the profile, by a ready script, by writing a script and by running it (the last two measured apart), against ARC-1 and Vibing Steampunk; completeness of the goal, tokens, time, and why the tokens went. Its plan is in the bench repository. Run on the owner's word.
