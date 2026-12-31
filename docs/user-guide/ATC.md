# ATC: checks, check variants and runs

The ABAP Test Cockpit runs the checks of a **check variant** over objects and records their
findings. The server reads how ATC is set up, runs it, reads the findings, and keeps check variants
of your own. A variant of somebody else is only read, and so are the system's ATC settings.

- [What reads, runs and writes](#what-reads-runs-and-writes)
- [A check with your own variant, step by step](#a-check-with-your-own-variant-step-by-step)
- [Your variants and those of others](#your-variants-and-those-of-others)
- [The library's scripts](#the-librarys-scripts)
- [Not offered, and postponed](#not-offered-and-postponed)

## What reads, runs and writes

| What | Core | Compact |
|---|---|---|
| The default check variant, what an exemption may name | `GetATCCustomizing` | `HandlerTest` `atc_customizing` |
| Check variants by name or pattern | `ListCheckVariants` | `HandlerTest` `atc_variants` |
| The checks a variant can hold, their parameters and defaults | `GetATCChecks` | `HandlerTest` `atc_checks` |
| A variant's checks and values (on premise) | `GetCheckVariant` | `HandlerRead` `CHECK_VARIANT` |
| A run over objects or packages | `RunATC` | `HandlerRun` `atc_run` |
| A run's state, a run's findings | `GetATCRunStatus`, `GetATCFindings` | `HandlerTest` `atc_status`, `atc_findings` |
| Stored results | `ListATCResults`, `GetATCResult` | `HandlerTest` `atc_results`, `atc_result` |
| A variant of your own (on premise, `--set rw`) | `CreateCheckVariant`, `UpdateCheckVariant`, `DeleteCheckVariant` | `HandlerWrite` `CHECK_VARIANT` |

A run checks the **active** version, so activate a change before you run ATC on it (measured on
premise, 2026-12-31).

## A check with your own variant, step by step

With `--set rw`, on core; on compact the same steps are the actions of the table above.

1. Choose the checks. `GetATCChecks` lists them by category; with names it gives each one's
   parameters and default values.

   ```json
   { "check_names": ["<check>"], "detail": "medium" }
   ```

2. Create the variant. It is inactive and empty. In a transportable package it needs
   `transport_request`.

   ```json
   { "check_variant_name": "ZMY_CHECKS", "package_name": "$TMP", "description": "Checks for this task" }
   ```

3. Set its checks with `UpdateCheckVariant`. An update merges: the checks it names are added or get
   the values given, those in `remove_checks` leave, every other check stays.

   ```json
   { "check_variant_name": "ZMY_CHECKS", "checks": [{ "check": "<check>", "parameters": [{ "name": "<parameter>", "value": "<value>" }] }] }
   ```

4. Activate it with `ActivateObjects`: a run takes the active variant.

   ```json
   { "objects": [{ "type": "CHKV/TYP", "name": "ZMY_CHECKS" }] }
   ```

5. Activate the object to check where it has an inactive change, then run ATC with the variant by
   its name. With `wait: true` the call answers when the checks are finished.

   ```json
   { "objects": [{ "name": "ZCL_MY_CLASS", "type": "CLAS/OC" }], "check_variant": "ZMY_CHECKS", "wait": true }
   ```

6. Read the findings by the worklist the run answered, with `GetATCFindings`.

   ```json
   { "worklist_id": "<worklist>" }
   ```

   Correct the code, activate it, and run again from step 5.

7. Delete the variant when the task is done, with `DeleteCheckVariant`.

   ```json
   { "check_variant_name": "ZMY_CHECKS" }
   ```

The library script `create-check-variant` does steps 1 to 4 in one run: from the checks you name, or
with the checks of another variant (`copy_from`). Without `write: true` it writes nothing and answers
the plan.

```json
{
  "script_uri": "mcp-abap://library/development/create-check-variant.js",
  "args": { "name": "ZMY_CHECKS", "package": "$TMP", "description": "Checks for this task", "copy_from": "<variant>", "write": true }
}
```

## Your variants and those of others

A variant belongs to the person its own document names as responsible, else to its creator. An update
or a deletion of somebody else's variant is refused before anything is locked or written, and so is
one whose owner cannot be told. To change its checks, create a copy of your own.

A **classic** variant (Code Inspector) is no repository object. `GetCheckVariant` reads it from SAP's
tables where the server may read them; it is never written. What of its parameters cannot be decoded
is named first, never guessed.

A classic variant may also name a variant of a remote check system: the answer gives it as
`remote_variant`, with a `note`. Checks kept only there are not read here, so the answer then has no
`checks` and no count. That does not mean the variant is without checks.

## What is checked at transport release

`read-atc-setup` says it per configuration in `checked_at_release`. Read that first: a finding can
block a release (`blocks_release`) or be told at it (`informs_at_release`) only for a transport that
is checked at all. SAP decides it by the configuration's release check:

- **C, the ATC's own setting**: the kinds whose flag is set — tasks, requests, transports of copies
  (`release_check_flags`). With no flag set, nothing is checked.
- **G, the Transport Organizer's global setting** decides. The script does not read it and says so in
  `unread`; an administrator sees it in SAP GUI, transaction `SE03`.
- **Any other value**: nothing is checked.

Of a correction transport (request attribute `SAPCORR`) the tasks alone are checked, whatever the
settings.

## The library's scripts

| Script | What it does | Needs |
|---|---|---|
| `development/create-check-variant` | creates and activates a new variant from chosen checks or another variant's | `--set rw` |
| `development/activate-inactive-parts` | activates one object with every inactive part of it, and says what stays inactive | `--set rw` |
| `workaround/read-atc-setup` | reads the system-wide setup: the default variant, which transports are checked at release and which findings block it, changed priorities, the exemption policy | `--allow-workaround`; `--enable-data-tools` for what ADT does not serve |
| `workaround/atc-variant-usage` | reads where a variant is used | `--allow-workaround`, `--enable-data-tools` |

See [Guides and the script library](GUIDES_AND_LIBRARY.md).

## Not offered, and postponed

**Not offered, by design**

- **Changing the system's ATC settings** — the default variant, which transports are checked at
  release and which findings block it, priorities, the exemption policy. They hold for every developer of the system, so no tool
  and no script changes them; `read-atc-setup` reads them. An administrator changes them in SAP GUI,
  transaction `ATC`.
- **Changing somebody else's variant, or a classic one.** Copy its checks into one of your own.
- **Requesting an exemption, and creating a check**: outside the scope agreed for this release. Both
  are done in the ABAP development tools.

**Postponed**

- **A script that tells all about a check in one run**: its parameters, the variants that hold it, and
  its messages with their priorities. `GetATCChecks` answers the main part already. Until then use it
  for the parameters, `GetCheckVariant` to see whether a variant holds the check, and
  `read-atc-setup` for the priorities changed from their defaults. `GetWhereUsed` takes no check:
  the where-used list of the ABAP development tools names every variant that holds one.
- **Check variants on ABAP Cloud**: reading one and writing one. They were not measured there, and the
  ADT client has no call for them there. On ABAP Cloud name an existing variant in a run;
  `ListCheckVariants` finds it.
- **The parameter values when a classic variant is copied.** The two kinds keep their values in
  different forms, and no sure translation was measured. `create-check-variant` copies the checks and
  lists each value it did not take in `not_taken`; set those with `UpdateCheckVariant`.
