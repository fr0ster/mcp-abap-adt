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
the document is for. `uri` names a stored one to change.

They are part of the server's guides: `--guides off` takes them away. Each is listed where its document can be written,
in the profile in use or after a switch to `tiny`, which its text then asks for. `uri` is there only where
`ReadResource` and `DiscardResource` are served too. See [MCP Prompts](PROMPTS.md#your-own-work).

The rest of this page is for writing one yourself, or for reading what the model wrote.

## Store it

A document is stored with the tool `WriteResource`: its `kind` (`profile`, `prompt` or `guide`) and its `text`. `scope`
may say where it is kept; without it the server chooses:

```json
{ "kind": "profile", "text": "<the document>" }
```

The answer gives its `uri` and its `scope`. There is no file to edit by hand: the server keeps a record of its own.

| Scope | Where it is kept | Who reaches it |
|---|---|---|
| `session` | in memory, until its long session ends | that session alone |
| `global` | in the directory `MCP_RESOURCE_DIR` names, across restarts | every caller who can reach the server |

`global` is offered only where the operator set `MCP_RESOURCE_DIR` (`--resource-dir`, YAML `resources.dir`), and is then what the server chooses for the three;
elsewhere it chooses `session` and refuses `global`. Read
[Scopes](SCRIPT_RUNS.md#resources-for-scripts) before you set it on a server of several users. Over Streamable HTTP a
write needs a long session (`SessionOpen`, compact `HandlerSession`).

Where no script runs are served (Node 22.0 to 22.12, a portable build) the tools that write are missing too. The
profiles and prompts a configured directory already holds are used all the same. Its guides cannot be read there.

Core and compact have different tools, so a profile says in `tools` which family it is for, and a prompt may. One
directory can serve servers of both: each leaves the documents of the other family aside.

## A tool profile

| Key | | What it states |
|---|---|---|
| `name` | required | the name `--profile` and `UseProfile` take; not empty, no white space around it |
| `purpose` | optional | one line on what it is for, shown where a profile is chosen |
| `tools` | required | `core` or `compact` |
| `allow-actions` | required | what it shows, at least one entry, each a `Tool` or a `Tool.value`: a list, or one text with commas between them |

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
  - HandlerSearch.search_object
  - HandlerSearch.where_used
  - HandlerRead.CLASS
  - HandlerScript.run
  - HandlerScript.get
  - HandlerScript.list
  - HandlerScript.stop
  - HandlerHelp.find_guide
  - HandlerHelp.read_guide
  - HandlerHelp.find_tool
  - HandlerResource.list
  - HandlerResource.read
```

On compact the guide tools are `HandlerHelp`'s actions (`find_guide`, `read_guide`, `find_tool`), the resources
`HandlerResource`'s (`list`, `read`, `write`, `discard`), and its switch is
`HandlerHelp`'s `use_profile`, served beside every profile but `full`.

**Use it.** Ask the model to switch to it (`UseProfile` with `name: class-review`; on compact `HandlerHelp` with
`action: use_profile`), or pick the prompt `choose-profile`,
which lists it with its purpose. One kept as `global` is also taken at the start; one of a session
never is:

```bash
mcp-abap-adt --profile class-review --mcp=<destination> --system-type=<onprem|cloud>
```

Over Streamable HTTP `choose-profile` lists a session's own profiles only where the request carries that session's
`x-mcp-state-handle`.

A new profile cannot take a name a profile you can see has already. Where a global one of the same name comes later, from
another session, the one of your session is used in it. The stored text is read at each switch, so naming the profile in
use again applies its new text.

## A guide

A guide is one `SKILL.md`. Its frontmatter stands between two lines `---`, the first of them the first line of the
document. It has two keys the server reads; others are kept and not looked at.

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
1. Find the users of the class with HandlerSearch (where_used).
2. Read the code of each with HandlerRead, and look for the parameters that change.
3. Name the users the change breaks, the ones outside the package first.
```

**Use it.** The model finds it with `FindGuide`, by the words of its name and description and not by its text, after the
guides the server ships, with `kind` `own`. It reads it with `ReadGuide` by its URI. A prompt that names the guide has it read
before the work. With `--guides off` neither tool is served; `ReadResource` still reads it, and a prompt still names it.

## A prompt

The frontmatter, between two lines `---` from the first line on, states how the prompt is listed and what it needs.
Below it stands your text.

| Key | | What it states |
|---|---|---|
| `name` | needed to be listed | the name your client shows |
| `description` | optional | what it does |
| `tools` | optional | `core` or `compact`; without it the prompt is listed by both |
| `arguments` | optional | a list, each with `name` and, where wanted, `description` and `required` (`true` or `false`, `false` when not given). A name stands once, on one line, with no white space around it and no `"` in it |
| `profile` | optional | the tool profile it is done with: `tiny`, `read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`, one of the config file or a stored one |
| `guides` | optional | a list of the URIs of guides to read first, the server's or your own |

No other key is taken. Without `tools` the prompt can name one of the four shipped profiles only, since no other is sure to be there on both.
`full` cannot be named: no switch leads to it.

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

A prompt that names a profile is listed where that profile is in use or `UseProfile` can switch to it. One that names
none is always listed, and under `--profile full` every one is. The server does not look whether the tools your text needs
are served.

## What is checked, and when

| | When it is written | At the start | When it is used |
|---|---|---|---|
| Profile | the whole document | every global one of the server's family, selected or not | the one named |
| Prompt | the frontmatter | the same | a faulty one is not listed; getting it answers its faults |
| Guide | the frontmatter | not checked | `FindGuide` finds one whose `name` and `description` can be read, even where they break the rules above; `ReadGuide` reads any |

**A faulty document is not stored.** The answer (`resource_content_invalid`) names every fault and the format:

```
the profile was not stored: "deny-actions" is no key of a profile; allow-actions names nothing among the core tools: "GetClas". A profile is a YAML mapping of name, purpose (optional, one line), tools (core or compact) and allow-actions (a list of what it shows, each Tool or Tool.value), and no other key.
```

**A faulty global profile or prompt stops the start.** A document can become faulty while it is stored, for example when
a release no longer has a tool it lists. One message names all faults, together with those of the
config file's profiles and the action lists, each with its URI and its file (a file that is no whole record has no URI to
name):

```
[MCP] Tool profile "class-review" (<uri>, <file>): allow-actions names nothing among the core tools: "GetClas"; the server did not start
```

To get past a faulty profile:

1. Move the file named out of the directory.
2. Start with a profile that is there, for example `--profile tiny`.
3. If the start now names a global prompt that needs the missing profile, move the file of that prompt out too, and start
   again.
4. Store the corrected profile under its former name.
5. Move the files of the prompts back.

For a faulty prompt the first step is enough: start, and store it corrected. A resource directory that cannot be read
stops the start as well.

A tool that this start does not serve, such as `UpdateClass` under `--set ro`, is no fault: the profile shows the rest.
What becomes of a profile with no tool left: [Tool profiles](ACCESS_RESTRICTIONS.md#a-profile-with-no-tool-left).

**The text is yours.** The server never judges, changes or warns about the text below a frontmatter. Whether a prompt
asks for the right thing, names tools the model has, or can do harm is its author's to answer for. Whoever can reach the
server can store a `global` prompt that all others are shown: that is one more reason to keep `MCP_RESOURCE_DIR` to a
server of one user. A text without a frontmatter is stored as a prompt as it is and not listed. One whose frontmatter has no
`name` is not listed either, but the rest of the frontmatter is checked.

## Names that are taken

- Profiles: `tiny`, `full`, `read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`, and those of the config file.
- Prompts: every prompt the server ships ([MCP Prompts](PROMPTS.md)), `choose-profile` and the nine operation prompts,
  also where this start does not list them.
- A name another stored document of the same kind has, where one server would show both.

A guide takes no name from another: it is known by its URI.

## Change or remove one

A stored document is never changed in place. `ReadResource` gives its text; write the changed text as a new copy, with a
URI of its own, and remove the old one with `DiscardResource`. Name the `scope` of the old one, or the new copy
goes where the server chooses.

A name stays taken as long as the old document is stored, and a guide or a profile is not discarded while a stored prompt
you can see needs it: the answer is `resource_in_use` and names the prompt. So the order matters.

**A prompt**, a script that keeps its `@script` name, or a profile no prompt names: discard the old one, then write the
changed one.

**A guide, or a profile that gets a new name**, where prompts name it:

1. Write the changed document. The answer gives its new URI.
2. Read each prompt that names the old one, and discard that prompt.
3. Write each prompt again with the new URI or the new name.
4. Discard the old document.

**A profile that keeps its name**, where prompts name it:

1. Read each prompt that names it, and discard that prompt.
2. Discard the old profile.
3. Write the changed profile.
4. Write each prompt again as it was.

Only what you can see is looked at. A prompt of another session does not keep a global guide or profile from being
discarded; it is no longer listed then. A profile is also let go where another one of the same name remains.

A global prompt names only what every session reaches: a guide or a profile kept in a session is refused.

## In a server of your own

What a server built from `@mcp-abap-adt/lib` gives for these documents, and what its resource store has to do:
[the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md#own-guides-tool-profiles-and-prompts-2660).
