# Named tool profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Launch a server with only the tools one use case needs: shipped profiles derived from the guide pages on core, compact and tiny, custom profiles in YAML, one selected by `--profile`.

**Architecture:** A profile is a named triple of the existing restriction lists. Shipped profiles are computed from the guide pages' tool links per set (the same links FindTool's use-case facet reads), never hand-listed; the selected profile is intersected with the set before the ordinary `restrictions` evaluation, so it only narrows.

**Tech Stack:** TypeScript, the guides package (`guides/src`), lib config (`src/lib/config`), server-runtime launchers (stdio, HTTP), node:test.

**Spec:** `docs/superpowers/specs/2026-12-16-tool-profiles-design.md`

## Global Constraints

- Profile names of shipped profiles: `<group>/<page>` for every page of `guides/src/useCases.ts` and `guides/src/workarounds.ts` (`analytics/explain-report`, …, `workaround/class-enhancement`).
- Grammar of a profile's lists = the grammar of `restrictions.allow-actions` / `deny-actions` / `script-only-actions` (ACCESS_RESTRICTIONS.md), nothing new.
- Selection: CLI `--profile <name>`, env `MCP_PROFILE`, YAML `profile: <name>`, lib option on HandlerExporter (not EmbeddableMcpServer). Custom: YAML `profiles: { <name>: { allow-actions, deny-actions, script-only-actions } }`. Every option has its YAML row (`yamlConfigRows.test.ts`).
- A profile only narrows; `restrictions` (actions, packages, requests, tables) still apply.
- One profile at a time; no switching after start; no fallback on a bad profile — start refused with words naming the profile and the reason.
- No regex in production code, no `any`, no dodging `as`, static types first, no timers/TTLs/limits of our own.
- Builds on the `--tool-prompts` option (lands first, same config files): plumbing parallel to `--guides` and `--tool-prompts`.

## Review Focus

- A compact profile granting a whole `HandlerGet` instead of the page's `HandlerGet.<value>` values (the whole point is the narrow list).
- A shipped profile naming a tool the set does not serve, or a page whose profile is empty on a set (tiny) — must be refused at start, not served empty.
- `--profile` together with `restrictions.allow-actions`: the result must be the intersection, never the union.
- A custom profile named like a shipped one.
- Prompts under a profile: another page's prompts must not be listed; `--tool-prompts on` still adds the operations prompts.

---

### Task 1: Derive the shipped profiles

**Files:** Create `guides/src/profiles.ts`; test `guides/src/__tests__/profiles.test.ts`; touch `guides/src/pages.ts` only if a value-carrying variant of `toolsNamed` is needed.

**Interfaces:**
- Produces: `shippedProfiles(view: ProviderView): ReadonlyMap<string, ProfileGrants>`; `type ProfileGrants = { readonly allow: readonly string[]; readonly scriptOnly: readonly string[] }` — allow entries are `Tool` on core and `Tool.value` on compact where the link carries `compactValue`.

- [ ] Test: for every page × set, the profile equals: the page's served tool links (values on compact) + guide/resource tools (`ReadGuide`, `ListResources`, `ReadResource` or their compact names) + script-run tools where the page has a scripts route on that set; on tiny the page tools are in `scriptOnly`. Test: every name in every profile is served by its set. Test: a page with nothing served on a set yields no profile on that set.
- [ ] Run, see it fail; implement from the page links (reuse `toolsNamed`'s walk; carry `compactValue`); run, pass; commit.

### Task 2: Profile selection and custom profiles in config

**Files:** lib config (`src/lib/config/…` where `--guides` / `--tool-prompts` are parsed), server-runtime `stdio/config/coreParameters.ts`, `http/config/httpParameters.ts`, the YAML parser, launchers; tests beside each (`coreParameters.test.ts`, `httpParameters.test.ts`, `yamlConfigRows.test.ts`).

**Interfaces:**
- Consumes: `shippedProfiles` (Task 1).
- Produces: config field `profile?: string`, `profiles?: Record<string, ProfileGrants & { deny?: readonly string[] }>`; a resolver `resolveProfile(config, view): ProfileGrants | ProfileRefusal`.

- [ ] Tests: CLI, env, YAML `profile` and `profiles` parse; YAML rows present; unknown name → refusal naming it; custom name equal to a shipped one → refusal; profile empty on the set → refusal.
- [ ] Implement; run; commit.

### Task 3: Apply the profile to the served tools and prompts

**Files:** where restrictions decide registration (the access-restriction evaluation used at tool registration), `src/lib/prompts/register.ts` / the guides prompt provider; tests: served-surface tests (`servedSurface.ts` helper), prompts list tests.

- [ ] Tests (stdio and HTTP): `--profile analytics/explain-report` on core lists exactly the derived tools; on compact `HandlerGet` accepts only the page's values; with `restrictions.deny-actions` naming one of them it is gone (intersection); tools/list size drops (assert the count, not bytes); prompts/list holds only that page's prompts (+ operations prompts with `--tool-prompts on`).
- [ ] Implement as set ∩ profile, then `restrictions` unchanged; break the intersection once (union) and see the test red; restore; commit.

### Task 4: Docs

**Files:** `docs/user-guide/ACCESS_RESTRICTIONS.md` (profiles section and the shipped list), `CLI_OPTIONS.md`, `docs/configuration/YAML_CONFIG.md`, `docs/user-guide/GUIDES_AND_LIBRARY.md` (a profile per page), `docs/MIGRATION-26.6.md` (new, nothing to migrate), `CHANGELOG.md` [Unreleased] dated.

- [ ] The shipped list in ACCESS_RESTRICTIONS.md is checked by a test against `shippedProfiles` for every set; commit.

### Task 5: Bench arm "use-case profile"

**Files:** bench repo (local commits only): runner option `--profile`, recorded in run metadata; plan rows for core and compact × claude/codex/agy × 2 cases × 2 reps with the case's profile (`analytics/explain-report`, `workaround/class-enhancement`). Owner rule: no run both writes and runs a script — so two sub-arms: plain prompt with the script-run tool denied (tools only), and the case's library script by prompt start (claude now; codex/agy once the staged workaround scripts land). A control group with the profile and the script-run tool allowed (model writes and runs scripts) is reported apart.

- [ ] Reinstall the bench from the branch head; run one smoke run per set; commit the runner change. The arm's full runs join matrix 2.
