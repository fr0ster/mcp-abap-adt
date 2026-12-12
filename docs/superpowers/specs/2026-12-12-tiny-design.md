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

## Behaviour (owner decisions, 2026-12-11)

- **The model's tools are fixed:** the model ceiling `SCRIPT_MODEL_CEILING` (lib): the script-run tools and the
  resource tools. On Streamable HTTP the ceiling also holds `SessionOpen` / `SessionClose`, since scripts there
  need a long session.
- **Scripts reach the whole set by default:** the set's preset is script-only `*`.
- **allow / deny decide what scripts may call** (CLI, env, YAML, the same syntax and precedence as everywhere):
  deny closes a tool for scripts, an exact allow opens it. An operator's explicit script-only list replaces the
  preset.
- **readOnlyHint:** the existing default applies (the run tools of the read-only sets), so tiny-ro and
  tiny-http-ro hint their run tools.

## Code

- `ToolSet` gains an optional preset: the model ceiling and the default script-only list (`*`). The four tiny
  sets carry it; no other set does.
- The stdio and HTTP launchers hand the preset to the server: the ceiling as `toolAccess`'s `modelCeiling`, the
  script-only default unless the operator gave a list.
- The four packages, each with `bin/`, `src/launcher.ts`, `src/index.ts`, `package.json` (lib, server-runtime and
  the runtime's other dependencies as the matching core package has them), README, LICENSE, tsconfig.
- Repository wiring: the root build and lint lists, CI static checks, the release publish order and version
  bump scripts, the package lists tests pin.

## Docker

The four become `VARIANT`s of `docker/Dockerfile` (stdio: `AUTH_BROKER_PATH=/app`, `docker run -i`; HTTP:
`0.0.0.0:3000`, `HEALTHCHECK` on `/mcp/health`), with services in `docker-compose.yml`, and rows in
`docker/README.md` and `docs/deployment/DOCKER.md`.

## Tests

- Unit: each package's `tools/list` (exactly the ceiling, plus SessionOpen/SessionClose on HTTP); scripts reach
  the set; deny closes a tool for scripts, exact allow opens it, an explicit script-only list replaces `*`;
  readOnlyHint on the -ro packages' run tools.
- Live (on premise, test user): `RunScripts` through tiny over stdio and through tiny-http over HTTP.
- Docker: build `tiny-http` from tarballs (`PACKAGE_SOURCE=tarballs`) and check `/mcp/health`.

## Left to the plan

File placement of the preset, the exact package dependency lists, which repo scripts list packages.
