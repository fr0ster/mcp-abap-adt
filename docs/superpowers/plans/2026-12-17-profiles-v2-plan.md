# Profiles v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a profile serves the tools its page's steps name; twelve task profiles cover analytics, development and support.

**Architecture:** the derivation in `guides/src/profiles.ts` stops granting hint groups and starts following step links to workaround pages and scripts routes; use-case pages are merged, added and renamed in `guides/src/useCases.ts`; workaround pages stay pages without profiles.

**Spec:** `docs/superpowers/specs/2026-12-17-profiles-v2-design.md` (supersedes two rules of `2026-12-16-tool-profiles-design.md`).

**Execution:** implementers on Codex where the task is self-contained (owner, 2026-12-17); reviews by a fresh reviewer per task.

## Global Constraints

- Twelve profile names exactly: `analytics/understand-development`, `analytics/change-impact`, `analytics/data-and-customizing`, `analytics/authorization-analysis`, `analytics/quality-and-readiness`, `development/change-activate`, `development/create-rap`, `development/run-code`, `development/prepare-transport`, `support/debug`, `support/diagnose-incident`, `support/trace-profile`.
- No profile from a workaround page; workaround pages stay readable.
- Analytics profiles grant reads only (`[read-only]` tag).
- General guides give method + tool group, no call order; use-case steps name the tools; no text names a route the profile does not serve.
- No regex in production code, no `any`, no dodging `as`, static types first, no timers.

## Review Focus

- A step that tells the model to use a tool its profile does not serve (text naming a route without its link).
- A granted tool that can answer a `run_handle` while the profile lacks the run-result tools.
- An analytics profile receiving a write through a followed workaround link.
- Old ids (report explanation, usage listing, development documentation, code execution, short-dump analysis, workaround profile names) left in prompts, `FindTool`'s enum, docs, YAML examples, the bench.
- Compact grants as `Tool.value` (never a whole compact tool where the step names one value).

---

### Task 1: Derivation — step tools only
**Files:** `guides/src/profiles.ts` and its tests; `server-runtime/src/profiles.ts` if the shipped list is read there; fixture `shippedProfiles.ts`.
- [ ] Tests: a hint link grants nothing; a step link grants its tool (compact: its value); a step linking a workaround page grants that page's step tools; a step marked "in one script" grants the script-run tools; analytics drops non-read grants from any source; no profile for a workaround page; tiny profile = the tiny list with a start-log line saying it narrows nothing.
- [ ] Implement; re-record `shippedProfiles` (expect large shrinkage; list the before/after counts in the report).
- [ ] Commit.

### Task 2: Merged and renamed pages
**Files:** `guides/src/useCases.ts`, `workarounds.ts`, `pageTools.ts`, `prompts.ts`, prompt registration, `FindTool` use-case enum, tests and fixtures.
- [ ] `understand-development` from report explanation + development documentation (reports, classes, FMs, CDS, RAP; package or transport documentation as a branch); `change-impact` takes usage listing as its list-only branch; `run-code` from code execution + run-sequence; `diagnose-incident` from short-dump analysis + logs; `debug` takes dump reproduction.
- [ ] Old ids gone everywhere (grep the repo, docs, YAML examples); prompts follow the new pages.
- [ ] Re-record renderings, profiles, `guides-on.json`; commit.

### Task 3: Step links that close the known gaps
**Files:** `useCases.ts`, `pageTools.ts`, tests.
- [ ] Links: `GetClass`, `GetDdl` (understand-development); `GetTransport`, `ReadTransportObjects`, `SearchObject`, `GetPackageContents`, `GetObjectVersionSource` (change-impact); `UpdateClass` / compact `HandlerLock.CLASS`, `HandlerUpdate.CLASS` (create-rap); `RuntimeGetDumpById` / `HandlerDumpView` (run-code); run-result tools on every profile that grants a tool able to answer `run_handle`.
- [ ] Test: each profile can carry out every step of its page (every step's named tool is served; a test walks the steps).
- [ ] Re-record; commit.

### Task 4: New task pages
**Files:** `useCases.ts`, `pageTools.ts`, prompts, tests.
- [ ] `data-and-customizing` (field-catalog and customizing workarounds as its fallback steps), `authorization-analysis` (AUTHORITY-CHECK and DCL search, where-used of auth objects, what evidence confirms effective access), `quality-and-readiness` (ATC run or results, triage, readiness), `prepare-transport` (requests, tasks, objects, customizing keys via transport-keys).
- [ ] Each page's prompt; profile derived; the step-walk test passes.
- [ ] Re-record; commit.

### Task 5: Docs
- [ ] ACCESS_RESTRICTIONS profiles section and the shipped list, CLI_OPTIONS, YAML_CONFIG examples, GUIDES_AND_LIBRARY, MIGRATION-26.6, CHANGELOG `[Unreleased]`; commit.

### Task 6: Measure (bench, static only)
- [ ] Each task profile on its case, core and compact, claude/codex/agy × 2, against no profile and arc-1; new bench cases for the four new pages (authorization: RFBILA00 and the FMs it calls). Report tools reached for but not served, and served tools never used.
