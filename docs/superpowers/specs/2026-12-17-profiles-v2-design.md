# Profiles v2: step tools only, twelve task profiles — design

Owner decisions 2026-12-17 (chat), for 26.6.0, in the `feat/guides-library` PR. Supersedes, in
`2026-12-16-tool-profiles-design.md`, the derivation rule "hint groups granted whole" and "one profile per
workaround page".

## Why

The profile audit (`.superpowers/sdd/2026-12-16-tool-profiles-plan/profiles-audit.md`) and the Codex coverage
review (`…/codex-profiles-coverage-review.md`) found:

- whole hint groups make most of a profile: 47 % of report explanation's list bytes (the bench used 8 of those
  52 tools), 79 % of `change-activate` (89 writes), 92 % of `customizing`;
- profiles that cannot carry out their own page (`customizing`, every "in one script" step, `create-rap`
  without `UpdateClass`);
- near-duplicates (usage listing ⊂ `change-impact`, `run-sequence` ⊂ code execution, `debug` ~
  short-dump analysis 0.84) and no task for authorization, data/customizing, quality/ATC, transport preparation;
- tiny: every profile equals the whole tiny list.

## Decisions

1. **A profile is the tools its page's steps name**, plus the guide and resource tools, plus the script-run
   tools when the page has a scripts route (a step that says to do it "in one script" is a scripts route).
   A hint link no longer grants its group: a hint stays reading matter. A step that needs a tool links that
   tool. Analytics pages still grant reads only.
2. **Twelve task profiles**, each a use-case page:

   | Profile | From | Scope |
   |---|---|---|
   | `analytics/understand-development` | report explanation + development documentation | explain one object (report, class, FM, CDS, RAP) or document a package or transport |
   | `analytics/change-impact` | + usage listing (a list-only branch) | direct, transitive and dynamic users; consequences, tests, activation, transport collisions |
   | `analytics/data-and-customizing` | new; `field-catalog`, `customizing` as sections | data shape, lineage, values, client-dependent settings |
   | `analytics/authorization-analysis` | new | checks and access controls in code, their scope, the evidence needed to confirm effective access |
   | `analytics/quality-and-readiness` | new | run or read ATC, triage, migration and clean-core readiness |
   | `development/change-activate` | kept, narrowed to its steps | create or change repository objects and tests, check, activate, verify |
   | `development/create-rap` | kept | build, bind (`UpdateClass` for the behavior pool), activate, publish |
   | `development/run-code` | code execution + `run-sequence` | run a class, report, FM or a sequence, with a helper where state is shared |
   | `development/prepare-transport` | new; `transport-keys` as a section | assemble and audit requests and tasks, objects and customizing keys |
   | `support/debug` | kept; takes dump reproduction | stop or attach, stack, values |
   | `support/diagnose-incident` | short-dump analysis + `logs` | dumps, application and job logs, system messages, Gateway errors |
   | `support/trace-profile` | kept | profile a run, hotspots, DB accesses |

3. **Workaround pages stay as guide pages** (the workaround section, its staged scripts) **but are no longer
   profiles.** A task step that uses a workaround links it, and the workaround's tools count in that task's
   profile. `script-generation`, `helper-class`, `texts`, `class-enhancement`, `version-history` remain
   readable pages and script examples.
4. **Known gaps closed by step links** (each checked against the bench calls): `GetClass`, `GetDdl` in
   understand-development; `GetTransport`, `ReadTransportObjects`, `SearchObject`, `GetPackageContents`,
   `GetObjectVersionSource` in change-impact; `UpdateClass` (compact `HandlerLock.CLASS`,
   `HandlerUpdate.CLASS`) in create-rap; `RuntimeGetDumpById` / `HandlerDumpView` in run-code; the background
   run result tools wherever a granted tool can answer a `run_handle`.
5. **Tiny** (my call, correct me): tiny serves the script tools only, so a profile cannot narrow it;
   `--profile` on tiny selects the page's prompts and instructions and says so in the start log. No refusal.
6. **Names:** profiles and use-case ids are new in 26.6.0, so renames need no migration; prompts, `FindTool`'s
   use-case enum, docs and the bench follow the new ids.

## Measured by

The static series (no switching): each task profile on its case, core and compact, claude/codex/agy × 2,
against no profile and arc-1 — tokens, wall, calls, errors, the tools a run reached for that the profile lacked
and the served tools it never used. The new use cases each get a bench case (authorization: RFBILA00 and the
FMs it calls). Dynamic switching waits for this.

## Left to the builder

The step texts of the new and merged pages (method in general guides, tools in use cases); how a step names
a workaround it uses; the order of work.
