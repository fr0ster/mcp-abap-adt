# tiny packages — design (26.6.0)

## Why

Bench runs showed the model does best when it works through scripts and resources and does not call the
ADT tools itself. tiny packages give the model only the script and resource tools; scripts reach the whole
core set. The owner needs them over stdio and Streamable HTTP, and as Docker images.

## Packages

| Package | Command | Set | Transport |
|---|---|---|---|
| `@mcp-abap-adt/tiny` | `mcp-abap-adt-tiny` | core (`fullToolSet`) | stdio |
| `@mcp-abap-adt/tiny-ro` | `mcp-abap-adt-tiny-ro` | core-ro (`fullReadOnlyToolSet`) | stdio |
| `@mcp-abap-adt/tiny-http` | `mcp-abap-adt-tiny-http` | core | Streamable HTTP |
| `@mcp-abap-adt/tiny-http-ro` | `mcp-abap-adt-tiny-http-ro` | core-ro | Streamable HTTP |

Each follows `core-ro` / `http-ro`: one launcher over `@mcp-abap-adt/server-runtime`'s `stdio` / `http` main, a
fixed set, this command's name and version, nothing of its own. No SSE (the SDK v2 major drops it).

## Behaviour (owner decisions, 2026-12-11 and 2026-12-12)

- **The model's tools are fixed:** the model ceiling `SCRIPT_MODEL_CEILING` (lib): the script-run tools and the
  resource tools. On Streamable HTTP the ceiling also holds `SessionOpen` / `SessionClose`, since scripts there
  need a long session. **No list reaches a ceiling tool:** allow and deny never add or remove a tool of the model's
  list under a ceiling. This is lib's ceiling rule, so it holds for an embedder's own `modelCeiling` too: the
  exact-deny exception of `RunScripts` under a ceiling (from #486) is removed. A ceiling that names `RunScript`
  still keeps `RunScripts` (and `HandlerScriptRun` keeps `HandlerScriptRuns`), as today.
- **Scripts see the set under allow / deny** (CLI, env, YAML, the usual syntax and precedence): with nothing set,
  every script-eligible tool of the core or core-ro set is open to scripts; deny closes; an exact allow opens even
  under a deny pattern. No script-only preset is used (script-only beats deny, which would make deny powerless).
- **`--script-only-actions` (and its env / YAML forms, YAML `[]` included) is refused at startup on tiny,** in the
  startup configuration reading, with the usual startup diagnostic and exit 1: the model sees only the ceiling, so
  the list has no meaning there. tiny's help and config template do not offer the option.
- "Scripts reach the set" means the script-eligible tools of the configured set: session, debugger and envelope
  controls stay out of scripts, as everywhere; data tools stay opt-in.
- **readOnlyHint:** the existing default applies (the run tools of the read-only sets), so tiny-ro and
  tiny-http-ro hint their run tools. tiny-ro's scripts get the read-only script view: a write from a script is
  refused.

## CI first (owner, 2026-12-12)

Workflows change only on a `ci/*` branch. Before the tiny PR, a `ci/*` PR makes `.github/workflows/ci.yml` read the
list of release packages (pack and per-package lint) from one source in the repository (the list the install
tests use), so a feature branch that adds a package changes no workflow. It is merged to main first.

## Code

- `ToolSet` gains an optional `modelCeiling`. The four tiny sets carry it; no other set does.
- The stdio and HTTP launchers hand it to the server through `restrictedStart`'s `ToolAccessOptions`, refuse a
  script-only list on a set with a ceiling, and the access decision keeps every ceiling tool whatever the lists say.
- The binary inventory gains tiny kinds with stdio and HTTP binaries only (no SSE), and help text of their own
  (the command's name, the model's tools, that scripts reach the set).
- The four packages, each with `bin/`, `src/launcher.ts`, `src/index.ts`, `package.json` (lib, server-runtime and
  the runtime's other dependencies as the matching core package has them), README, LICENSE, tsconfig.
- Repository wiring: the root build and lint lists, the release publish order and version bump scripts, the
  package lists tests pin, `.gitignore`'s manifest exceptions. The new packages start at the repository's current
  version with the same ranges as their templates; the 26.6.0 release step bumps every package and raises the
  floors to the release that carries the ceiling.

## Docker

The four become `VARIANT`s of `docker/Dockerfile` (stdio: `AUTH_BROKER_PATH=/app`, `docker run -i`; HTTP:
`0.0.0.0:3000`, `HEALTHCHECK` on `/mcp/health`), with services in `docker-compose.yml`, and rows in
`docker/README.md` and `docs/deployment/DOCKER.md`.

## Tests

- Unit: each package's `tools/list` (exactly the ceiling, plus SessionOpen/SessionClose on HTTP); a deny naming a
  ceiling tool (`RunScripts`, `RunScript*`, `*`) leaves the model's list unchanged; scripts reach the set; deny
  closes a tool for scripts and a not-denied tool stays open, an exact allow under `deny: *` opens that one tool and
  no other; a script-only list is refused at startup; readOnlyHint on the -ro packages' run tools; a write from a
  tiny-ro script is refused; on tiny-http a session's handle reaches a script and `SessionClose`, and an ADT tool is
  refused as a direct call.
- Live (on premise, test user): `RunScripts` through tiny over stdio and through tiny-http over HTTP.
- Docker: the image checker (`scripts/ci/check-images.mjs`) builds and checks all four from tarballs; for tiny it
  checks the exact model surface and, on HTTP, `SessionOpen` → `RunScripts` with its handle → `SessionClose`.

## Left to the plan

File placement of the ceiling field, the exact package dependency lists, which repo scripts list packages.
