# Terminology

This project uses a few terms in specific ways. If a term below is used differently in other tools, prefer the definitions here.

## Destination

A **destination** is a name for one SAP system and how to log on to it. Two kinds:

- **Named** (`--mcp=TRIAL`; destinations are served only by `mcp-abap-adt`, over stdio): read field by field from `sessions/TRIAL.env` (wins) and `service-keys/TRIAL.json`, in the platform directories (`~/.config/mcp-abap-adt/` on Linux/macOS).
- **An env file** (`--env`, `--env-path`, `MCP_ENV_PATH`): one file that states everything. Nothing is looked up in the working directory; a `.env` there is read only when named (`--env-path=./.env`).

`mcp-abap-adt` (stdio) supports three authentications for a destination: basic, SNC, JWT with browser login; a JWT you hold goes in the `x-sap-jwt-token` header of `mcp-abap-adt-http`. See [Authentication & Destinations](AUTHENTICATION.md).

## Envelope, ADT envelope

An **ADT envelope** is one `multipart/mixed` request to SAP's batch endpoint carrying several
inner requests. A **read envelope** (an *envelope*, in the core binaries) is the model's
collection of read calls, created by `CreateReadEnvelope` and named by its `envelope_handle`; its
execution sends one ADT envelope, or several under `--batch-parts-per-envelope`. See
[Envelopes in the core binaries](BATCH_MODE.md#envelopes-in-the-core-binaries).

## Service Key

A JSON file downloaded from SAP BTP. The file name becomes the destination name. Two shapes are read: an **ABAP service key** (it carries the system's URL and a `uaa` object) and an **XSUAA key** (`url`, `clientid`, `clientsecret` at the root: the UAA, not the system). An XSUAA key needs `XSUAA_MCP_URL` in `sessions/<destination>.env` to say where the ABAP system is.

## Auth Broker

The component (`@mcp-abap-adt/auth-broker` 5) that builds the credential a destination states, keeps its token current and stores it. `mcp-abap-adt` (stdio) creates one for its destination at the start, and connects then, before the MCP transport opens. The HTTP binaries have none: the credential is the request's headers.

## Session

The secret part of a destination: the token and its refresh token (or cookies), with its expiry. Named destinations keep it in memory unless `--unsafe` is used; an env file you name is written back with a renewed token.

## SNC

Secure Network Communications: passwordless logon over RFC with the credential of an installed SNC product. The `.env` carries no user and no password; the ABAP user is found by the SNC name.

## Transport

The protocol used between MCP client and server. Each binary is its transport (there is no `--transport` option):

- stdio — local process stdio: `mcp-abap-adt`, `mcp-abap-adt-compact`
- Streamable HTTP — HTTP POST JSON endpoint: `mcp-abap-adt-http`, `mcp-abap-adt-compact-http`

## Set

Whether the server may change development objects: `--set ro` (the default) or `--set rw`. It holds for the model and its scripts, and nothing changes it while the server runs. See [Three layers](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).

## Profile

The tools the model sees within the set: `--profile tiny` (the default), `full`, a kind of work (`read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`) or [one of your own](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile). `UseProfile` switches it at run time. Scripts are not limited by it.

## Restrictions

The administrator's lists, set at the start: which tools, values, packages, requests and tables are taken away from the set.

## Headers vs .env

For HTTP, SAP connection can be provided per request using headers (`x-sap-url` with `x-sap-jwt-token`, or with `x-sap-login` and `x-sap-password`). For stdio, use `.env` or `--mcp` destinations.

