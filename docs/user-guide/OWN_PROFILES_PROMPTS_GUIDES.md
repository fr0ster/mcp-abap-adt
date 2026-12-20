# Your own profiles, prompts and guides

New in 26.6.0. Beside what the server ships you can keep documents of your own in it:

| Document | What it does | Format | Who uses it |
|---|---|---|---|
| **Tool profile** | states which tools the model sees for one kind of work | YAML | `--profile`, `UseProfile`, `choose-profile` |
| **Prompt** | states a goal you ask for again and again, with the values that change | Markdown with a YAML frontmatter | you, in the prompts of your client |
| **Guide** | says how a kind of work is done at your place | one `SKILL.md`: Markdown with a YAML frontmatter | the model, through `FindGuide` and `ReadGuide` |

Scripts are kept the same way: [Resources for scripts](SCRIPT_RUNS.md#resources-for-scripts). A tool profile can also
stand in the config file: [Tool profiles](ACCESS_RESTRICTIONS.md#tool-profiles).

None of them opens anything. The tools are still those of `--set` and of the administrator's lists.

## Let the model write one

Four prompts have a document written and stored. They state the format, the call and an example in your server's tools:
`tiny-write-profile`, `tiny-write-prompt`, `tiny-write-guide` and `tiny-write-script`. `request` says in your words what
the document is for. `uri` names a stored one to change. See [MCP Prompts](PROMPTS.md#your-own-work).

The rest of this page is for writing one yourself, or for reading what the model wrote.

## Store it

A document is stored with the tool `WriteResource`: its `kind` (`profile`, `prompt` or `guide`), its `text`, and where
it is kept (`scope`):

```json
{ "kind": "profile", "scope": "global", "text": "<the document>" }
```

The answer gives its `uri`. There is no file to edit by hand: the server keeps a record of its own.

| Scope | Where it is kept | Who reaches it |
|---|---|---|
| `session` | in memory, until its long session ends | that session alone |
| `global` | in the directory `MCP_RESOURCE_DIR` names, across restarts | every caller who can reach the server |

`global` is offered only where the operator set `MCP_RESOURCE_DIR`, and is then the default for the three. Read
[Scopes](SCRIPT_RUNS.md#resources-for-scripts) before you set it on a server of several users. Over Streamable HTTP a
write needs a long session (`SessionOpen`, compact `HandlerSession`).

Where no script runs are served (Node 22.0 to 22.12, a portable build) the tools that write are missing too. The
documents a configured directory already holds are used all the same.

Core and compact have different tools, so a profile says in `tools` which family it is for, and a prompt may. One
directory can serve servers of both: each leaves the documents of the other family aside.

## A tool profile

| Key | | What it states |
|---|---|---|
| `name` | required | the name `--profile` and `UseProfile` take; not empty, no white space around it |
| `purpose` | optional | one line on what it is for, shown where a profile is chosen |
| `tools` | required | `core` or `compact` |
| `allow-actions` | required | what it shows, each entry a `Tool` or a `Tool.value` |

No other key is taken. The profile shows exactly what it lists, and `UseProfile` beside it, so list the script, guide
and resource tools the model should have.

For core:

```yaml
name: class-review
purpose: Find who uses a class and read the code that does.
tools: core
allow-actions:
  - SearchObject
  - GetWhereUsed
  - GetClass
  - RunScript # with it RunScripts
  - GetScriptRun
  - StopScript
  - FindGuide
  - ReadGuide
  - FindTool
  - ListResources
  - ReadResource
```

For compact:

```yaml
name: class-review
purpose: Find who uses a class and read the code that does.
tools: compact
allow-actions:
  - HandlerSystem.search_object
  - HandlerSystem.where_used
  - HandlerGet.CLASS
  - HandlerScriptRun # with it HandlerScriptRuns
  - HandlerScriptGet
  - HandlerScriptStop
  - FindGuide
  - ReadGuide
  - FindTool
  - ListResources
  - ReadResource
```

**Use it.** Ask the model to switch to it (`UseProfile` with `name: class-review`), or pick the prompt `choose-profile`,
which lists it with its purpose. One of scope `global` is also taken at the start:

```bash
mcp-abap-adt --profile class-review --mcp=<destination> --system-type=<onprem|cloud>
```

A profile of your session wins over a global one of the same name, for that session. The stored text is read at each
switch, so naming the profile in use again applies its new text.

## A guide

A guide is one `SKILL.md`. Its frontmatter has two keys the server reads; others are kept and not looked at.

| Key | | What it states |
|---|---|---|
| `name` | required | 1 to 64 characters: `a` to `z`, `0` to `9` and single hyphens, none at either end |
| `description` | required | 1 to 1024 characters: what the guide covers and when to read it |

For core:

```markdown
---
name: class-change-rules
description: How a change of a public class method is examined here. Read it before such a method is changed.
---
1. Find the users of the class with GetWhereUsed.
2. Read the code of each with GetClass, and look for the parameters that change.
3. Name the users the change breaks, the ones outside the package first.
```

For compact:

```markdown
---
name: class-change-rules
description: How a change of a public class method is examined here. Read it before such a method is changed.
---
1. Find the users of the class with HandlerSystem (where_used).
2. Read the code of each with HandlerGet, and look for the parameters that change.
3. Name the users the change breaks, the ones outside the package first.
```

**Use it.** The model finds it with `FindGuide`, by the words of its name and description and not by its text, after the
guides the server ships, with `kind` `own`. It reads it with `ReadGuide` by its URI. A prompt that names the guide has it read
before the work. With `--guides off` neither tool is served; `ReadResource` still reads it.

## A prompt

The frontmatter states how the prompt is listed and what it needs. Below it stands your text.

| Key | | What it states |
|---|---|---|
| `name` | needed to be listed | the name your client shows |
| `description` | optional | what it does |
| `tools` | optional | `core` or `compact`; without it the prompt is listed by both |
| `arguments` | optional | a list, each with `name` and, where wanted, `description` and `required` |
| `profile` | optional | the tool profile it is done with: a shipped one, one of the config file or a stored one |
| `guides` | optional | a list of the URIs of guides to read first, the server's or your own |

No other key is taken. Without `tools` the prompt can name a shipped profile only, since no other is sure to be there on both.

This one names the profile above, so store that first. For core:

```markdown
---
name: check-class-change
description: Who is affected by a change of a class.
tools: core
profile: class-review
guides:
  - mcp-abap://guide/tools/class-interface
arguments:
  - name: class
    description: The class to be changed.
    required: true
  - name: change
    description: The change, in your own words.
---
Find the users of the class and read the code of each.
Say which of them the change breaks, and why. Name those outside its package first.
```

For compact:

```markdown
---
name: check-class-change
description: Who is affected by a change of a class.
tools: compact
profile: class-review
guides:
  - mcp-abap://guide/tools/class-interface
arguments:
  - name: class
    description: The class to be changed.
    required: true
  - name: change
    description: The change, in your own words.
---
Find the users of the class and read the code of each.
Say which of them the change breaks, and why. Name those outside its package first.
```

To name a guide of your own, put the `uri` its write answered into `guides`.

**Use it.** Your client lists it after the server's prompts. With `class` given as `ZCL_DEMO`, and another profile in
use, the model gets:

```
First call UseProfile with the profile in <profile>: it gives you the tools the goal needs. Read the guides in <guides> before you start. Reach the goal in <goal> with the tools of this server.

<goal>
Find the users of the class and read the code of each.
Say which of them the change breaks, and why. Name those outside its package first.
</goal>

<arguments>
<argument name="class">ZCL_DEMO</argument>
</arguments>

<profile>
class-review
</profile>

<guides>
<guide>mcp-abap://guide/tools/class-interface</guide>
</guides>
```

Getting a prompt changes nothing on the server. The switch is left out where the profile is in use already, and under
`--profile full`, which serves every tool. A value left blank counts as not given, and a required one that is not given
is refused by its name. Over Streamable HTTP a client lists a session's own prompts only with that session's
`x-mcp-state-handle`; without it, the global ones.

A prompt is listed only where its work can be done: where the profile it names is in use, or `UseProfile` can switch to it.

## What is checked, and when

| | When it is written | At the start | When it is used |
|---|---|---|---|
| Profile | the whole document | every global one of the server's family, selected or not | the one named |
| Prompt | the frontmatter | the same | a faulty one is not listed; getting it answers its faults |
| Guide | the frontmatter | not checked | a faulty one is not found by `FindGuide`; `ReadGuide` still reads it |

**A faulty document is not stored.** The answer (`resource_content_invalid`) names every fault and the format:

```
the profile was not stored: "deny-actions" is no key of a profile; allow-actions names nothing among the core tools: "GetClas". A profile is a YAML mapping of name, purpose (optional, one line), tools (core or compact) and allow-actions (a list of what it shows, each Tool or Tool.value), and no other key.
```

**A faulty global profile or prompt stops the start.** A document can become faulty while it is stored, for example when
a release no longer has a tool it lists. One message names all faults, together with those of the
config file's profiles and the action lists, each with its URI and its file:

```
[MCP] Tool profile "class-review" (<uri>, <file>): allow-actions names nothing among the core tools: "GetClas"; the server did not start
```

To get past it, move the file named out of the directory, start, and store a corrected copy. A resource directory that
cannot be read stops the start as well.

A tool that this start does not serve, such as `UpdateClass` under `--set ro`, is no fault: the profile shows the rest.
A profile that has no tool left is not offered, and `--profile` with it stops the start.

**The text is yours.** The server never judges, changes or warns about the text below a frontmatter. Whether a prompt
asks for the right thing, names tools the model has, or can do harm is its author's to answer for. Whoever can reach the
server can store a `global` prompt that all others are shown: that is one more reason to keep `MCP_RESOURCE_DIR` to a
server of one user. A text without a frontmatter, or without `name` in it, is stored as a prompt and not listed.

## Names that are taken

- Profiles: `tiny`, `full`, `analysis`, `development`, `support`, and those of the config file.
- Prompts: every prompt the server ships ([MCP Prompts](PROMPTS.md)), `choose-profile` and the nine operation prompts,
  also where this start does not list them.
- A name another stored document of the same kind has, where one server would show both.

A guide takes no name from another: it is known by its URI.

## Change or remove one

A stored document is never changed in place. `ReadResource` gives its text; write the changed text as a new copy, with a
URI of its own, and remove the old one with `DiscardResource`.

- **A profile or a prompt** keeps its name taken as long as it is stored. To keep the name, discard the old one first.
- **A guide or a profile that a stored prompt names** is not discarded: the answer is `resource_in_use` and names the
  prompt. Write that prompt again without it, or with the new URI or name, and then discard the old document.
- **A global prompt** names only what every session reaches: a guide or a profile kept in a session is refused.

## In a server of your own

What a server built from `@mcp-abap-adt/lib` gives for these documents, and what its resource store has to do:
[the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md#own-guides-tool-profiles-and-prompts-2660).
