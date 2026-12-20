# Security

## The rule

**mcp-abap-adt is never more secure than the machine it runs on and the
network between it and its client.** It reaches an SAP system with real
credentials and holds live SAP sessions. Whoever controls the process, its
files, its environment or the traffic to it can do whatever those credentials
allow. The server does not pretend otherwise and promises nothing that only
the deployment can provide.

## Access restrictions narrow; SAP's authorization decides

The start-time access restrictions (tool and action rules, allowed packages and requests, denied or
allowed tables; [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md)) are **formal**:
they read a call's own arguments — the tool, its value, the package, request and table it
names — and nothing else. They do not analyse code or document text: a class written to read
what is denied, or to create objects elsewhere, passes them. SAP's authorization of the user
the server logs on as remains the boundary; the restrictions narrow what the model is offered
and asks for, never what that user may do.

## Who may call the server

**The server does not authenticate its MCP clients.** It has no user list,
API key or client login of its own. Whoever can reach it is served:

- **stdio:** the client that started the process. Nothing is exposed on a
  network.
- **HTTP:** anyone who can open a connection to the port. Each request
  is served with the SAP credentials that request carries (`x-sap-*` headers),
  or with a configured destination's.

Access is therefore controlled where the server is reached:
- **Bind address.** The default is `127.0.0.1`, which serves this machine only. `--host=0.0.0.0` opens all interfaces; do that only behind the measures below.
- **Host and Origin allowlists** with DNS-rebinding protection: `--http-enable-dns-protection` with `--http-allowed-hosts` / `--http-allowed-origins` (and their YAML forms; see `docs/user-guide/CLI_OPTIONS.md`). These check the `Host` and `Origin` headers; they are not authentication.
- **A firewall, a reverse proxy with authentication, or a private network**, chosen by the deployer.

**A destination is the operator's grant.** Over HTTP, anyone who can reach a
destination-backed server acts as that destination's SAP user. Expose such a
server only to the people entitled to that user.

## HTTPS between the client and the server

Credentials (`x-sap-*` headers) and state handles travel in every request, so
**anything beyond `127.0.0.1` must be HTTPS.**

The server serves HTTPS when it is given a certificate and its key:

```bash
mcp-abap-adt-http --host=0.0.0.0 --port=3000 --system-type=<onprem|cloud> \
  --tls-cert=/path/server.crt --tls-key=/path/server.key [--tls-ca=/path/ca.crt]
```

```yaml
http:
  tls:
    cert: /path/server.crt
    key: /path/server.key
    ca: /path/ca.crt   # optional
```

- Both files are PEM, and both are required: the server refuses a cert
  without a key and the other way round, and a missing file stops the start.
- `ca` adds the CA chain the server presents. It does **not** turn on client
  certificates: the server does not request one, so there is no mutual TLS.
  Authenticate clients in front of the server if you need it.
- Plain HTTP is served when no certificate is configured. On `127.0.0.1` that
  is acceptable for a single user; beyond it, it exposes credentials.

## TLS between the server and SAP

- The SAP system's certificate is verified by default.
- `TLS_REJECT_UNAUTHORIZED=0` (or Node's `NODE_TLS_REJECT_UNAUTHORIZED=0`)
  turns verification off. Use it only against a test system you trust, never
  in production.
- To trust a private CA, give Node the CA (`NODE_EXTRA_CA_CERTS=/path/ca.pem`)
  rather than turning verification off.

## Credentials, sessions and state handles

- **Destination credentials** live on the machine: a destination's `.env` or
  service key, and the session files the broker writes. Protect them with file
  permissions, and with read-only mounts in a container.
- **`x-sap-*` credentials** arrive with each request. The server keeps none of
  them.
- **SAP sessions** are held in the server process. Their cookies never reach
  the model, an answer or a log line. On stdio one copy leaves the process on
  purpose: the **runtime files** in `<config dir>/runtime/`, one per SAP
  session the server holds, so that a killed process's session can be taken up
  by the next stdio process of the same destination at its start, or logged
  off later by their user (the leftover-session tools). Each file is
  deleted only once its session's logoff completed (written, and SAP answered
  it or its connection failed); a forced close exits before that, so its
  sessions keep their files. An HTTP server writes
  none and serves no leftover-session tool: it holds the sessions of many users.
  - **A runtime file is a bearer secret.** Its cookies act as that SAP user for
    as long as the session lives, locks included. On Linux and macOS the
    directory is created `0700` and each file `0600`, owner-only. On Windows
    Node cannot set these modes (`chmod` changes only the read-only flag): the
    files get the ACL the directory inherits, so keep it in your own profile
    (the default `Documents\mcp-abap-adt`) and do not move it to a folder
    other accounts can read. Everywhere: keep the directory out of backups,
    synchronised folders and images, and do not share it between OS users.
  - A file holds the writing process (pid, start time), the role, the
    destination's name and where it points (URL, client, system kind), the
    SAP user the destination states (none for a token credential), the
    system information the session was looked up with (on ABAP Cloud the
    session user and the system id) and the session's cookies — no password,
    token or other credential.
  - The tools act only on files of the destination the process serves (its
    name, pointing where it points): on stdio the user and the credential
    are fixed for the process, so whoever controls the computer controls
    them. They ask SAP nothing to decide it; any other handle is answered as
    unknown.
- **State handles.** State that outlives one call — a lock, a debug session,
  a read envelope, a session resource, a script or background run — is created
  only inside a long session and belongs to it: on stdio the process, over
  Streamable HTTP the session `SessionOpen`
  opens, whose `state_handle` later calls send back (a call that would create
  state without one is refused, nothing sent). The handle identifies an LLM
  session's state; ownership is the long session, never the SAP user, so two
  sessions of one technical user see nothing of each other's.
  - **A handle is a bearer secret.** Whoever holds it acts with the SAP
    session behind it, like a session cookie: the server does not check who
    sends it. Keeping it safe is the deployer's job.
  - It travels in tool arguments, so it ends up in the model's context, chat
    transcripts and logs. Protect it like a session cookie: HTTPS for anything
    beyond `127.0.0.1`, callers isolated from one another, and no wire trace
    on a shared machine.
- **Task ids** (MCP 2026-07-28, a script run started as a task) are the run's
  handle. Over Streamable HTTP a task exists only inside a long session, and
  its id reaches its run as `state_handle` reaches its session: the server
  routes the id to that long session and checks nothing about who sends it —
  no `x-sap-*` header, no state handle, no SAP call. **A task id is a bearer
  secret**: whoever holds it reads the run's result and can cancel the run
  while its session lives. Keeping it safe is the deployer's job, as for the
  state handle: HTTPS beyond `127.0.0.1`, callers isolated from one another.
  An unknown task id and one of an ended session answer the same.
- **The read buffer** (`--read-buffer`, on by default) holds, in the server
  process's memory only, the source text and class outlines the partial reads
  fetched, per server instance (the stdio process, a kept
  Streamable HTTP instance, an embedder's instance): every call of that
  instance reads the same kept texts. A kept text is used only after SAP
  answered `304 Not Modified` to the conditional request on that read. It is
  never written to disk and ends with its instance. Without
  `--read-buffer-mb` it has no bound (since 26.5.1): size the host's memory,
  or set the bound. `--read-buffer=false` turns it off.
- **Envelope handles** (`CreateReadEnvelope`, the core binaries) are checked
  against the long session that created them, unlike `state_handle`: the
  long session alone decides (since 26.5.1). A call of the same session with
  other destination or credential headers reaches the envelope; 26.5.0's
  digest of those headers is gone, so whoever holds the session's
  `state_handle` reaches its envelopes. An unknown handle and another
  session's answer the same. Nothing is read from SAP to decide it.
- **Resources** (`WriteResource`, `WriteScript`, `ReadResource`,
  `ListResources`, `DiscardResource`) are kept on the MCP host. A session resource lives in
  memory and belongs to its long session. A global resource — a script,
  checkpoint, guide, tool profile or prompt when `MCP_RESOURCE_DIR` is set — lives on disk and is read,
  listed and discarded by **every caller who can reach the server**: naming
  `MCP_RESOURCE_DIR` shares its contents, and the authority to discard them,
  with all of them. A global prompt is shown to every one of them in their
  client, and a global guide is found by every model. Who can reach the server is its configuration — stdio one
  user, a local HTTP server the machine's users, a published one
  whoever it admits. Set it for stdio or a single-user container only, not
  for an HTTP server reachable by several users (a recommendation: the
  server accepts it on every transport). Records are opened only as regular
  files of the directory's five subdirectories (`scripts/`, `checkpoints/`,
  `guides/`, `profiles/`, `prompts/`), never through a link, and no
  larger than the store writes. One residual is accepted: a subdirectory
  swapped for a link and back between two path lookups inside one operation
  is not seen; it needs write permission in the configured directory, as its
  owner and mode allow, and the files reached are that user's own. Keep the
  directory owner-only (the server creates it `0700`, its files `0600`).

## Logs

The wire trace (`DEBUG_HTTP_WIRE`) redacts header values by name. Failures are
logged by class where a message could quote a file. Logs still carry object
names, URLs and state handles: treat them as internal, and do not enable the
wire trace on a shared machine.

Without `--auth-debug` no line holds a secret, and the startup summary shows one
by its presence only (`Password: set`). `--auth-debug` (the stdio binaries, the
command line or YAML only — no environment variable turns it on) routes the auth
chain's lines to stderr and names each secret a refused token request carried by
its first and last four characters: use it on your own machine only, and keep
that stderr out of shared logs.

## Deployment checklist

- **stdio:** protect the machine and the destination's files.
- **HTTP on one machine:** keep `127.0.0.1`.
- **HTTP reachable from elsewhere:**
  - HTTPS (`--tls-cert`/`--tls-key`);
  - DNS-rebinding protection with allowlists;
  - access restricted by a firewall or an authenticating proxy;
  - each caller sends its own credential in the `x-sap-*` headers: the server
    holds no destination to share.
- **Isolation:** a container, a dedicated OS user, and read-only key mounts are
  the deployer's choice and responsibility.
- **Runtime files (stdio):** keep `<config dir>/runtime/` owner-only and off
  shared or backed-up storage.
- **`MCP_RESOURCE_DIR`:** stdio or a single-user container only; an owner-only
  directory not shared with other users.
- **SAP TLS verification:** keep it on.

## Reporting a vulnerability

Open a [GitHub security advisory](https://github.com/fr0ster/mcp-abap-adt/security/advisories/new)
rather than a public issue.
