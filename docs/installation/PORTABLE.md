# Portable Build

A portable build is one executable per server — the full one (`mcp-abap-adt`) or the compact one
(`mcp-abap-adt-compact`) — with Node.js inside and, beside it, the SAP NW RFC SDK of the machine that
built it. Unpack it anywhere and point an MCP client at it: no Node.js, no npm, no compiler, no
`SAPNWRFC_HOME`.

**It is built, not downloaded.** You build it yourself, from this repository, with the SDK your
organization obtained, and the archive carries that SDK. SAP licenses the SDK through its Support
Portal to that organization, so a portable archive is **never published**: it is shared only inside
the organization that holds the license — a team gets it from the colleague who built it, as it gets
the SDK itself from its SAP administrators. The README inside the archive says so.

| Platform | Connections | Archive |
|---|---|---|
| Windows x64 | HTTP, RFC, SNC | `<server>-<version>-win-x64.zip` |
| macOS arm64 | HTTP, RFC, SNC | `<server>-<version>-macos-arm64.zip` |
| Linux x64 | HTTP, RFC | `<server>-<version>-linux-x64.tar.gz` |

The installed variants — npm, RFC, SNC — are in [Installation variants](INSTALLATION.md#installation-variants).

## What the building machine needs

- the SAP NW RFC SDK of this platform, with `SAPNWRFC_HOME` pointing at it: its runtime libraries go
  into the archive;
- no compiler: the RFC module is the prebuilt binding `@mcp-abap-adt/sap-rfc-lite` carries for these
  three platforms, and installing it compiles nothing (it has no install script);
- Node.js 22 or 24 and a checkout of this repository with its production dependencies:
  `npm ci --omit=dev --ignore-scripts` is enough — the build installs the two tools it runs (esbuild and
  postject, at the versions the repository declares) into its cache, so the linter, the test runner and the
  rest of the development dependencies are not needed. Both of the build's own installs (the tools, and the
  servers it packages) run no install script (`--ignore-scripts`): none is needed;
- on Windows, the system `tar` (`%SystemRoot%\System32\tar.exe`, present since Windows 10) — the build
  calls it by that path, so a GNU tar earlier on the `PATH` (Git Bash) does not get in the way;
- on Linux, `readelf` (binutils) to cross-check the RFC module after its `RUNPATH` is set — without it
  the build says the check was skipped.

Only these machines can build: Linux x64, Windows x64, macOS arm64 (Apple silicon). Another one —
Linux on ARM, an Intel Mac — is refused with that list.

The Node.js 24 runtime that goes inside the executable is downloaded from nodejs.org and its SHA-256
checksum verified. The servers themselves are installed from npm at the repository's version, so a
version not yet published cannot be built: name a published one with `--version`. Every copy of
`@mcp-abap-adt/sap-rfc-lite` they install must be 0.3.0 or later — an older one reads its own
`package.json` at run time, which an executable does not have — so a version whose packages pin an older
range is refused, naming each such copy.

The build takes the RFC module the way the package itself loads it (its own `node-gyp-build`): the
prebuilt one it carries for this platform. That module carries no library search path; the build gives
it its own folder (`$ORIGIN` on Linux, `@loader_path` on macOS), so it finds the SDK beside it. On
Linux the `RUNPATH` takes the place of the module's `SONAME` entry, whose string becomes `$ORIGIN`: the
module is loaded by its path, never by that name. A module that does carry a search path has it
rewritten to the same.

## Building

The command chooses what is built, always for the platform it runs on:

| Command | Builds |
|---|---|
| `npm run portable:build:full` | the full server |
| `npm run portable:build:compact` | the compact server |
| `npm run portable:build` | both |

`--version=<version>` builds another published version — a semver or a dist-tag such as `latest`:
`npm run portable:build -- --version=<version>`.

```text
dist-portable/
  mcp-abap-adt-<version>-<platform>/
    mcp-abap-adt[.exe]        ← the server, Node.js inside
    nwrfcsdk/lib/             ← your SDK's runtime libraries and the RFC module
    README.txt
  mcp-abap-adt-<version>-<platform>.zip | .tar.gz
```

**The build cache.** The servers installed from npm with their RFC module, and the downloaded Node.js,
are kept in `<temp>/mcp-abap-adt-portable/<version>/<platform>/`, the build tools in
`<temp>/mcp-abap-adt-portable/tools/` (`<temp>` is the
system's temporary folder: `/tmp` on Linux, `%TEMP%` on Windows, `$TMPDIR` on macOS). A build reuses it
only for the same version and the same `SAPNWRFC_HOME`, and only when the RFC module is really there; anything else is installed again. The tools are reinstalled when the
repository declares other versions of them. To start from nothing, delete `<temp>/mcp-abap-adt-portable/`.

Then check what was built:

```bash
npm run portable:smoke
```

(`npm run portable:smoke -- <version>` for a build made with `--version`.) For each executable it checks:

- `--version` answers the version built;
- MCP over stdio: started with no destination, in inspection-only mode with `SAP_SYSTEM_TYPE=onprem` — the start connects nothing — it
  answers `initialize` with that version and `tools/list` (the compact server only its `Handler…` tools,
  the full one more than 250);
- the RFC stack: started against an RFC destination whose host does not resolve (`unreachable.invalid`,
  fake credentials — nothing is contacted), it must stop at the RFC logon with a start line naming the
  RFC key, `the RFC logon failed (RFC_COMMUNICATION_FAILURE)`. Since 19.0.0 stdio logs on at its start
  (the check runs without `--deferred-logon`), so this is where the RFC stack runs; the line holds fixed words and the key only, and a module or SDK
  that did not load reads `could not be connected at start: Error` instead — that is the failure the
  check catches.

It runs them without `SAPNWRFC_HOME` and without the `PATH` / `LD_LIBRARY_PATH` / `DYLD_LIBRARY_PATH`
folders that hold an SDK library, so the archive's own SDK is what is checked; without any `SAP_*` or
`MCP_*` variable or `AUTH_BROKER_PATH` of your shell — the server takes `SAP_*` from the environment
before the env file, so a message server or SAProuter set there would route the logon — and with an
empty folder of its own as `--auth-broker-path`, so no session or service key of the machine takes part. On Windows
it warns when `System32` holds `sapnwrfc.dll`, which Windows could load first. It also checks that each
executable carries one copy of `@mcp-abap-adt/lib`: the build's bundle holds one (skipped for a lib
older than 19.2.0, which has no instance registry to count), and the executables run with the build's
staging `node_modules` moved aside (put back afterwards), so nothing outside the executable can be
loaded, and start without the line a second copy stops them with.

## Running it

**No script runs.** A portable build lists no `RunScript` / `HandlerScript` `run` tool: a script runs in a
child process of its own from a runner file and a QuickJS module on disk, which one executable does not
carry. The server says so once on stderr at start. The tools that write or discard a resource
(`WriteResource`, `WriteScript`, `DiscardResource`) are also absent in this build. Install the server from npm to run scripts
([Script runs](../user-guide/SCRIPT_RUNS.md)).

Unpack the archive anywhere and start it as an MCP client would start the npm server:

```bash
mcp-abap-adt --env-path=<your .env> --system-type=<onprem|cloud> --profile full
```

Choose a profile here: `--profile full`, or a kind of work such as `support`. The default, `tiny`, works through scripts,
and without them the model sees only the guides, `ListResources`, `ReadResource` and `UseProfile`, and reaches SAP only
after it switched to another profile. To change development objects, add `--set rw`. See
[Three layers](../user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).

Everything else — destinations, `.env`, authentications, the HTTP transport — is the npm server's: see
[Authentication](../user-guide/AUTHENTICATION.md). SNC also needs the SNC product (SAP Secure Login
Client), as with the npm install.

**Which SDK is used.** `SAPNWRFC_HOME`, when set, wins over `nwrfcsdk/lib`. On a machine where it is set
globally, clear it for the terminal or the MCP client's `env` block to use the archive's folder. The
archive's README shows how, and how to see which folder the SDK was loaded from (process modules on
Windows, `/proc/<pid>/maps` on Linux, `vmmap` on macOS). If the library is missing from the chosen
folder, the first RFC call is refused naming the folder it looked in.

**Signing.** The macOS executable is signed ad hoc. The Windows executable is Node.js's own `node.exe`
with the server injected, which invalidates its Authenticode signature: Windows treats it as unsigned,
and SmartScreen may ask once ("Windows protected your PC" → More info → Run anyway). Where the
organization's policy removes Run anyway, the executable has to be allowed by its IT (an allow rule,
or signing with the organization's code-signing certificate, `signtool sign`); a signature names the
publisher but does not by itself clear SmartScreen. On macOS the ad hoc signature
holds on any Mac, but an archive received through a browser or a messenger carries the quarantine
flag, which Gatekeeper refuses: clear it once with `xattr -dr com.apple.quarantine <the unpacked folder>`.

## Verified

- **Linux x64:** in a clean container with no Node.js, the archive mounted read-only — version, MCP
  `initialize`, `tools/list`, and the RFC stack loading from `nwrfcsdk/lib` (`npm run portable:smoke`).
  Built again from npm at 19.1.0 with `@mcp-abap-adt/sap-rfc-lite` 0.2.4's prebuilt module (2026-10-21):
  `npm run portable:smoke -- 19.1.0` passes for both servers. With `@mcp-abap-adt/sap-rfc-lite`
  0.3.x's prebuilt module, which carries no `RUNPATH` (2026-10-22): the module gets a `RUNPATH` of
  `$ORIGIN` in place of its `SONAME`; without it, `ldd` finds neither `libsapnwrfc.so` nor
  `libsapucum.so` beside it. Built from the 20.0.0 sources before
  their release — the packages packed with `npm pack` and staged together, which resolve one
  sap-rfc-lite, 0.3.2, through `@mcp-abap-adt/connection` 19 — `npm run portable:smoke` passes all 18
  checks for both servers. The published 19.2.0 is refused: it stages sap-rfc-lite 0.2.4. Not yet for the prebuilt module on Windows and macOS.
- **Windows 11 x64:** built with `npm run portable:build` and used with SNC; the RFC module and the SDK
  DLLs load from the archive's `nwrfcsdk/lib`. Rebuilt after the build switched to `System32\\tar.exe` and npm
  without a shell (2026-10-06): builds and works.
- **macOS arm64:** built with `npm run portable:build` on Apple silicon (2026-10-06) — `npm run
  portable:smoke` passes for both servers, the RFC module's only `LC_RPATH` is `@loader_path` and it
  links the SDK libraries beside it; the signed executables start. SNC is not verified on macOS: no SAP
  system was reachable from that Mac.
