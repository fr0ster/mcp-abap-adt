# Set (ro/rw) and profile: two independent filters — design

Owner-approved 2026-12-19, amended the same day: ro/rw is a parameter of its own, not a profile. For 26.6.0, in the
`feat/guides-library` PR.

## Why

A `-ro` package gives what an alias gives in Linux (owner): the same server with one thing fixed. So does tiny. Both
become parameters. They are two different divisions, so they are two parameters, and any pair works, `tiny` + `ro`
included.

## Decisions (owner)

1. **Four binaries remain**: `mcp-abap-adt` (`core`), `mcp-abap-adt-http` (`http`), `mcp-abap-adt-compact`
   (`compact`), `mcp-abap-adt-compact-http` (`compact-http`). Removed: `core-ro`, `http-ro`, `compact-ro`,
   `compact-http-ro`, `tiny`, `tiny-ro`, `tiny-http`, `tiny-http-ro`. No `-rw` packages.
2. **The set: `--set ro|rw`, default `ro`.** What may change: persistent objects. It bounds the model, its scripts
   and background runs alike. The debugger changes the runtime and is in `ro`, whole; tools that start code (class
   and program runs, unit tests, profiling) are in `rw`.
3. **The profile: `--profile <name>`, default `tiny`.** What the model sees, within the set:
   - `tiny` — work with scripts, guides and resources, switching the profile;
   - `full` — every tool of the set;
   - the twelve task profiles — the tools their steps name.
   A script reaches the whole set under any profile.
4. **The docs warn against `full`**: a long tool list gives the model a choice problem and it uses the server
   inefficiently.

## Calls made here, for the owner to correct

- **The set never changes while the server runs**: `UseProfile` switches profiles only. So `ro` is a guarantee under
  every profile.
- **`UseProfile` and `choose-profile` work under every profile but `full`**, which is there to be exactly the former
  list; they offer `tiny` and the task profiles.
- **A task the set cannot carry out** (`change-activate`, `create-rap`, `run-code`, `trace-profile` on `ro`) stops
  the start with words naming `--set rw`, and `UseProfile` does not offer it.
- **Spelling**: CLI `--set`, env `MCP_SET`, YAML `set:`, beside `--profile`, `MCP_PROFILE`, `profile:`.
- **HTTP** keeps today's rule: `--profile` sets the start, a switch lasts for its long session, with the warning.
- **The eight packages are deprecated on npm**, each naming its replacement. Installed versions keep working.

## Effect on an existing installation

| Before | Now |
|---|---|
| `mcp-abap-adt` (and `-http`, `-compact`, `-compact-http`) | the same with `--set rw --profile full` |
| `…-ro` | the binary without the suffix with `--profile full` |
| `mcp-abap-adt-tiny`, `-tiny-http` | `mcp-abap-adt`, `mcp-abap-adt-http` with `--set rw` |
| `mcp-abap-adt-tiny-ro`, `-tiny-http-ro` | `mcp-abap-adt`, `mcp-abap-adt-http`, no parameter |

First item in MIGRATION, the CHANGELOG and the README. The start log names the set and the profile in force and,
when neither was given, the way back to the former set. The version stays 26.6.0.

## Measured by

The stdio switching series on `core` and `compact`: start with no parameter (`ro`, `tiny`), the model chooses;
compared with the static task profile and with arc-1.

## Non-goals

Several profiles at once; `Mcp-Session-Id` (26.6.1).
