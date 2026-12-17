# Named tool profiles — design

Owner-approved 2026-12-16 (chat), for 26.6.0, in the `feat/guides-library` PR.

## Why

Matrix 2 (2026-12-16, `rfbila00-discovery`, tools-only arms) showed our servers cost more than arc-1 mainly
because of the tool list every request carries: `tools/list` is 537 KB on core, 251 KB on compact, 46 KB on
arc-1. A library-script run, which keeps the model away from the full tool list's use, cost 11 k fresh input
tokens against 237 k for tools-only core. A server started with only the tools a use case needs carries a
fraction of that list. The owner planned per-use-case tool sets for exactly this; they move into 26.6.0.

## Goals

- Shipped profiles, one per use-case page and per workaround page of the guides, **on every set: core, compact,
  tiny** (owner: «Для компакта теж треба бити на сети, по юзкейсам»).
- Custom profiles in the YAML launch configuration.
- One launch parameter selects one profile.

## Non-goals

- No change to how `restrictions` work; a profile is built from the same grants.
- No per-call or per-session switching: a profile is fixed at launch, as the tool set is.
- No profile composition (one profile at a time).

## Design

1. **A profile** is a name plus `allow-actions` and `deny-actions` in the grammar `restrictions` already
   accepts (`Tool`, `Tool.value`, prefixes as each list allows). **A profile decides the model's tool list
   alone** (owner, 2026-12-16), at a start with `--profile` and after `UseProfile` alike: a script's view is
   the launch's bound — `restrictions` and the binary's set (its `-ro` set; tiny's scripts the whole core set
   behind the model ceiling) — never the profile. So a profile has no `script-only-actions`: that list is
   `restrictions`'.
2. **Shipped profiles are derived, never hand-listed.** For each page in `guides/src/useCases.ts` and
   `guides/src/workarounds.ts` (names `<group>/<page>`, e.g. `analytics/explain-report`,
   `workaround/class-enhancement`), the profile for a set is:
   - the tools the page names on that set (`pageTools.ts` links: core names; on compact the tool plus its
     `compactValue` as a `Tool.value` grant, so `HandlerGet.PROG` rather than all of `HandlerGet`);
   - the guide and resource tools (`ReadGuide`, `ListResources`, `ReadResource`, and their compact names);
   - the script-run tools (`RunScript`/`GetScriptRun`/`StopScript` and compact equivalents) when the page has
     a scripts route on that set; on tiny, the script tools alone (the model ceiling; the page's tools are its
     scripts', which the launch serves them).
   A test proves each shipped profile on each set equals this derivation and names only tools that set serves.
3. **Custom profiles:** YAML `profiles: { <name>: { allow-actions: [...], deny-actions: [...] } }`; a
   `script-only-actions` key is refused (it is `restrictions`'). A custom name may not shadow a shipped one.
4. **Selection:** CLI `--profile <name>`, env `MCP_PROFILE`, YAML `profile: <name>`, and the lib option on
   HandlerExporter for embedders. Each has its YAML row (`yamlConfigRows.test.ts`).
5. **With `restrictions`:** the profile only narrows the model's list. A tool denied by `restrictions` stays
   denied to the model and to scripts; packages, requests and tables rules still apply. Exact semantics: the
   model is served (set ∩ profile) under the ordinary `restrictions` evaluation, a script the set under it.
6. **Prompts:** under a profile, only the prompts of its page are listed (both subgroups, as the set allows);
   the single-tool operations prompts follow `--tool-prompts` as usual.
7. **Refusals at start:** an unknown profile name, or a profile that leaves the set no tool (e.g. a page with
   no tool on tiny), stops the start with words naming the profile and the reason. No fallback.
8. **Docs:** a profiles section in ACCESS_RESTRICTIONS.md, CLI_OPTIONS.md, YAML_CONFIG.md, the list of shipped
   profiles generated or checked against the guides, CHANGELOG, MIGRATION-26.6 (new, nothing to migrate).

## Measured by

Matrix 2 gets an arm "use-case profile": core and compact started with the case's profile
(`analytics/explain-report` for `rfbila00-discovery`, `workaround/class-enhancement` for `enhancement-graph`),
plain prompt, compared with arc-1 and with the tools-only arm.

## Left to the builder

File layout of the profile table and its derivation; the exact words of refusals; whether the shipped list in
the docs is generated or checked by a test.
