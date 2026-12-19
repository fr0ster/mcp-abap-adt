# Set and profile: two independent filters — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** four binaries; `--set ro|rw` (default `ro`) and `--profile` (default `tiny`, also `full` and the twelve tasks) as independent filters; eight packages removed.

**Spec:** `docs/superpowers/specs/2026-12-19-set-and-profile-design.md`

## Global Constraints

- No regex in production code, no `any`, no dodging `as`, static types first, no timers.
- New dated `[Unreleased]` CHANGELOG entries only; nobody edits `docs/superpowers/` but the controller.
- One build or test run at a time in this worktree.
- Task 1 records the former sets before anything is removed; later tasks compare with that record.

## Review Focus

- A write reachable under `--set ro`: by a tool, a script, a nested script, a background run, or a profile switch.
- `full` or `tiny` on a set differing from the former binary of that pair by any tool, prompt or instruction.
- A tool that changes a development object reachable under `ro`, or a run tool missing there.
- A removed package still named in CI, Docker, registry files, install checks, docs or a dependency range.
- An unknown set or profile, or a task the set cannot carry out, starting a server instead of stopping it.

---

### Task 1: `--set` and the profiles `tiny` and `full`
**Files:** `src/lib/toolSet.ts`, `server-runtime/src/profiles.ts`, `src/lib/config/` (parameter tables, profiles), `guides/src/profiles.ts`, launchers, `BaseMcpServer`, prompts.
- [ ] Record the current tool, prompt and instruction sets of `core`, `compact`, their `-ro` and tiny twins on every transport and system kind as fixtures.
- [ ] Tests, each pair against its record: `rw`+`full` = the former binary; `ro`+`full` = the former `-ro` plus the debugger and the tools that start code; `rw`+`tiny` = tiny; `ro`+`tiny` = tiny-ro, its scripts gaining the same. No parameter = `ro`+`tiny`.
- [ ] Tests, the set: scripts, nested scripts and background runs under `ro` are refused a change of a development object under every profile and after a switch; no tool changes the set; a task the set cannot carry out stops the start naming `--set rw` and is not offered by `UseProfile`; env, YAML and CLI forms; the start log names both.
- [ ] Implement; CHANGELOG; commit.
- [ ] Live on onprem: attach, stack, variables, detach under `ro` with `support/debug`; a class run and a unit test under `ro`.

### Task 2: Remove the eight packages
**Files:** the eight package folders, root build and publish scripts, tsconfigs, CI and release workflows, Docker, `server-*.json`, install matrix, smoke scripts, tests that start those binaries.
- [ ] Tests that ran on a removed binary run on its replacement pair of parameters; a guard that no removed package name is left outside the CHANGELOG and MIGRATION.
- [ ] Remove; CHANGELOG under Removed, with the replacement per package; commit.

### Task 3: Docs
- [ ] MIGRATION-26.6 (first item, the table of the spec), README, INSTALLATION, ACCESS_RESTRICTIONS, CLI_OPTIONS, YAML_CONFIG, CLIENT_CONFIGURATION, GUIDES_AND_LIBRARY, Docker and registry texts; the npm deprecation commands for the owner; commit.

### Task 4: Measure switching (stdio)
- [ ] Start with no parameter (`ro`, `tiny`), core and compact, claude/codex/agy × 2 on RFBILA00, against the static `understand-development` runs of 2026-12-17 and arc-1: profile chosen and why, the list re-read, tokens, wall, errors, score.
