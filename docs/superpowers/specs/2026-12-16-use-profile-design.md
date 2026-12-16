# Switching the model's tool profile at run time — design

Owner-approved 2026-12-16 (chat) for 26.6.0, after the spike on `spike/use-profile` (report `SPIKE-REPORT.md`
there: Claude Code and agy follow a switch, Codex never re-reads the tool list).

## Why

Static profiles (`--profile`) cut the tool list a model carries; a user who starts a server for one task and moves
to another needs another set without a restart. A switch must reach the client, so the server notifies it.

## Design

1. **`UseProfile { name }`** — a tool served beside the session and store tools on every set (core, compact, tiny,
   their `-ro` and HTTP twins). It switches the tools the MODEL is served to a shipped or custom profile, bounded by
   the restrictions alone (and the binary's own set: tiny's ceiling, `-ro`). `--profile` is only the START set, never
   a bound: started small, the model switches up to a bigger profile (owner, 2026-12-16). Scripts are not affected and cannot call it; a script keeps the view the launch gave — the restrictions and the binary's set, never a profile, the start's `--profile` included (owner, 2026-12-16): a start with a profile and a switch to it serve scripts alike.
2. **Where the switch lives:** stdio — the server instance (one instance, one MCP session). HTTP — the long session,
   by its `state_handle`, checked against the caller like every handle; never per connection or per POST. Outside a
   long session on HTTP the tool answers that a switch needs one.
3. **Notification:** a switch sends exactly one `notifications/tools/list_changed` (and `prompts/list_changed` when
   the prompt list changes). On the 2026-07-28 era it goes on the client's `subscriptions/listen` stream, which the
   server now serves (acknowledged, held open, closed on cancel and at shutdown; notifications stamped with the
   subscription id). `server/discover` advertises `listChanged` only where it is delivered.
4. **The answer waits for the re-list, with no timer:** on a client that has a listen stream open, `UseProfile`'s
   answer is released when the client re-reads `tools/list` or sends any other request, whichever comes first.
   Elsewhere it answers at once. The answer lists the tools now served and says what to do when the client did not
   reload its tools: start the server with `--profile <name>` (the only way for a client that never re-reads, e.g.
   Codex).
5. **What follows a switch:** the guide tools' view (`FindTool`, `FindGuide`, `ReadGuide`), the prompts (the profile
   page's prompts, as at start), and compact tools narrowed to values are re-registered with the narrowed schemas.
   The `instructions` are sent once at initialize and stay as they were.
6. **`choose-profile`** — a prompt, no argument, listed where `UseProfile` is served. Its text lists the profiles the
   launch allows by group (analytics, development, support, workaround), each with its page's one-line purpose, and
   tells the agent to work from the conversation: no task yet → ask the group, then offer its profiles; a task
   already given → pick the group itself and offer 2–3 profiles with one line each on why; every offer includes
   "something else — describe it / let's discuss"; switch with `UseProfile` only after the user chose.
7. **Docs:** a section beside the profiles in ACCESS_RESTRICTIONS.md, CLIENT_CONFIGURATION.md (which clients follow a
   switch: Claude Code and agy yes; Codex no — use `--profile`), PROMPTS.md, CHANGELOG, MIGRATION-26.6.

## Measured by

The spike's probe (Claude Code on both eras, agy, Codex) rerun against the product build; matrix 2 notes the arm.

## Left to the builder

How the listen stream is carried on HTTP within the 2026-07-28 wire; file layout; refusal words.
