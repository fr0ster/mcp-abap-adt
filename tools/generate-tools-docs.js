#!/usr/bin/env node

/**
 * Generate AVAILABLE_TOOLS.md from the tool definitions the server builds.
 *
 * Rules:
 * - Read the build only: the tool sets' handler groups (`dist/lib/toolSet.js`)
 *   and the built handler modules that hold each definition — never source text
 * - Hierarchy in output: Group(level) -> Object(folder) -> Tools
 */

const fs = require('node:fs');
const path = require('node:path');

const DIST_ROOT = path.join(__dirname, '..', 'dist');
const DIST_HANDLERS = path.join(DIST_ROOT, 'handlers');
const OUTPUT_PATHS = {
  all: path.join(__dirname, '../docs/user-guide/AVAILABLE_TOOLS.md'),
  readonly: path.join(
    __dirname,
    '../docs/user-guide/AVAILABLE_TOOLS_READONLY.md',
  ),
  high: path.join(__dirname, '../docs/user-guide/AVAILABLE_TOOLS_HIGH.md'),
  legacy: path.join(__dirname, '../docs/user-guide/AVAILABLE_TOOLS_LEGACY.md'),
  prompts: path.join(__dirname, '../docs/user-guide/PROMPTS.md'),
};
/** The prompts every binary lists, per binary and kind: a committed fixture. */
const LISTED_PROMPTS_PATH = path.join(
  __dirname,
  '../tests/fixtures/tools/listed-prompts.json',
);
// `low` left in 19.0.0: the low set is not served by the full binaries,
// and the low handler files that remain serve compact and high only.
// `batch` left in 24.0.0: batch mode is the compact sets' (`HandlerBatch`).
const LEVELS = ['readonly', 'high', 'debug', 'session'];

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`
Usage: node tools/generate-tools-docs.js

Reads the built tool sets (dist; run npm run build first) and generates:
  docs/user-guide/AVAILABLE_TOOLS.md
  docs/user-guide/AVAILABLE_TOOLS_READONLY.md
  docs/user-guide/AVAILABLE_TOOLS_HIGH.md
  docs/user-guide/AVAILABLE_TOOLS_LEGACY.md   (only when a tool declares legacy)
  docs/user-guide/PROMPTS.md                  (from tests/fixtures/tools/listed-prompts.json)

Output hierarchy:
  1) Group (level)
  2) Object (the folder under src/handlers of the module that holds the definition)
  3) Tools (the definition's name)
`);
  process.exit(0);
}

function titleCaseFolder(folder) {
  return folder
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Lower case; letters, digits and '-' kept; each run of white space one '-'. */
function slug(value) {
  const kept = [];
  for (const ch of value.toLowerCase()) {
    const letterOrDigit = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (letterOrDigit || ch === '-') kept.push(ch);
    else if (ch.trim() === '') kept.push(' ');
  }
  const words = kept.join('').trim().split(' ');
  return words.filter((word, i) => word !== '' || i === 0).join('-');
}

function anchorFromHeading(heading) {
  // GitHub-style links are derived from heading text.
  return slug(heading);
}

/**
 * The text the model actually receives, taken from the BUILT definitions.
 *
 * **Why from `dist` and not from the source.** Three reviewer findings on PR #244
 * were the same defect wearing different clothes: a Zod `.description` is a
 * prototype getter and was invisible to `Object.entries`; a description built as
 * `'…' + '…'` was cut at the first literal; a template literal printed
 * `${commonObjectTypeSchema.description}` verbatim, because no regex evaluates an
 * interpolation. Source text and shipped text are not the same thing, and the docs
 * must show the shipped one — the string a consumer's RAG indexes and a model reads.
 *
 * **Which is exactly why a stale `dist` may not be used silently.** A fourth
 * finding: the reviewer edited `DeleteClass`'s description, ran `docs:tools`, and
 * the generator answered success while documenting the previous text, because
 * `docs:tools` did not build. Reading `dist` is only correct when `dist` is newer
 * than every source file, so that is a precondition now and not an assumption: it
 * is checked, and a stale or absent build stops the run with what to do about it.
 * `npm run docs:tools` builds first, so the ordinary path needs no thought.
 */
function newestMtime(dir, extensions) {
  let newest = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!extensions.some((extension) => entry.name.endsWith(extension)))
        continue;
      const { mtimeMs } = fs.statSync(full);
      if (mtimeMs > newest) newest = mtimeMs;
    }
  }
  return newest;
}

/**
 * Stops the run rather than documenting text nobody ships.
 *
 * Throws instead of calling `process.exit`, because this module is also required
 * by a unit test and a generator that kills the process from inside a test run is
 * its own kind of defect. The CLI at the bottom turns it into an exit code.
 */
function requireFreshBuild(distEntry) {
  const advice =
    'Run `npm run build` first — or `npm run docs:tools`, which builds.';
  if (!fs.existsSync(distEntry)) {
    throw new Error(`${distEntry} is missing. ${advice}`);
  }
  const sourceRoot = path.join(__dirname, '..', 'src');
  const distRoot = path.join(__dirname, '..', 'dist');
  const source = newestMtime(sourceRoot, ['.ts']);
  const built = newestMtime(distRoot, ['.js']);
  if (source > built) {
    const behind = Math.round((source - built) / 1000);
    throw new Error(
      `dist is ${behind}s behind src, so the documented descriptions would not be the ones this tree ships. ${advice}`,
    );
  }
}

/**
 * The level a tool is listed under when the folder of its module names none
 * (a `low` module served by the high group) and its tool carries no
 * `[read-only]` tag (a tagged one is a read): its handler group's.
 */
const GROUP_LEVELS = {
  ReadOnlyHandlersGroup: 'readonly',
  SearchHandlersGroup: 'readonly',
  SystemHandlersGroup: 'readonly',
  DataHandlersGroup: 'readonly',
  BackgroundRunHandlersGroup: 'readonly',
  // A script run's tools: RunScript, whose program writes in the full set,
  // is high; its stop and its read carry [read-only] and are placed by it.
  ScriptRunHandlersGroup: 'high',
  HighLevelHandlersGroup: 'high',
  RuntimeRunHandlersGroup: 'high',
  UnitTestRunHandlersGroup: 'high',
  // abapGit's reads sit under readonly/, its writes under high/: the folder decides.
  AbapGitHandlersGroup: 'high',
  DebugHandlersGroup: 'debug',
  DebugBatchHandlersGroup: 'debug',
  EnvelopeHandlersGroup: 'readonly',
  LeftoverSessionHandlersGroup: 'session',
  LeftoverSessionListHandlersGroup: 'session',
};

/** Every built handler module, `dist/handlers/<object>/<level>/<file>.js`. */
function builtHandlerModules() {
  const modules = [];
  const stack = [DIST_HANDLERS];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name.endsWith('.js')) modules.push(full);
    }
  }
  return modules.sort();
}

function isDefinition(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.name === 'string' &&
    value.inputSchema !== undefined
  );
}

/**
 * Where each definition lives: the built module that exports it — the same
 * object, or (a group's copy with its own name or words) the same
 * `inputSchema` object — or whose exported `build…Tools()` factory makes a
 * tool of that name.
 */
function moduleIndex() {
  const byDefinition = new Map();
  const bySchema = new Map();
  const byName = new Map();
  for (const file of builtHandlerModules()) {
    const exported = require(file);
    for (const [key, value] of Object.entries(exported)) {
      if (isDefinition(value)) {
        if (!byDefinition.has(value)) byDefinition.set(value, file);
        if (
          typeof value.inputSchema === 'object' &&
          !bySchema.has(value.inputSchema)
        )
          bySchema.set(value.inputSchema, file);
      } else if (
        typeof value === 'function' &&
        key.startsWith('build') &&
        key.endsWith('Tools') &&
        value.length === 0
      ) {
        for (const entry of value()) {
          const name = entry.toolDefinition.name;
          if (!byName.has(name)) byName.set(name, file);
        }
      }
    }
  }
  return (definition) =>
    byDefinition.get(definition) ??
    bySchema.get(definition.inputSchema) ??
    byName.get(definition.name);
}

/** A definition's input as JSON Schema, as the MCP SDK lists it (input side). */
function jsonSchemaOf(inputSchema) {
  const { z } = require('zod');
  return z.toJSONSchema(inputSchema, { io: 'input' });
}

/**
 * The arguments a definition requires: its zod schema's fields that are
 * neither optional nor a default over an optional field, as its JSON Schema
 * stated them before it moved to zod.
 */
function requiredOf(inputSchema) {
  const { z } = require('zod');
  return Object.entries(inputSchema.shape)
    .filter(
      ([, field]) =>
        !(
          field instanceof z.ZodOptional ||
          (field instanceof z.ZodDefault &&
            field.unwrap() instanceof z.ZodOptional)
        ),
    )
    .map(([name]) => name);
}

/** A built JSON-Schema property as the page lists it: type, default, enum, words. */
function listedProperty(stated) {
  const type = Array.isArray(stated.type)
    ? stated.type.join(' | ')
    : typeof stated.type === 'string'
      ? stated.type
      : 'any';
  return {
    type,
    description:
      typeof stated.description === 'string' ? stated.description : '',
    default: stated.default === undefined ? undefined : String(stated.default),
    enum: Array.isArray(stated.enum) ? stated.enum.map(String) : undefined,
  };
}

/** The page's entry for one served definition, filed by the module that holds it. */
function documentedTool(definition, groupName, moduleOf) {
  const file = moduleOf(definition);
  if (file === undefined) {
    throw new Error(
      `${definition.name} (${groupName}) is held by no built handler module`,
    );
  }
  const [objectFolder, folderLevel] = path
    .relative(DIST_HANDLERS, file)
    .split(path.sep);
  // The folder decides; where it names no level, the tool's own tag does
  // (a `[read-only]` tool is a read), else its group's level.
  const level = LEVELS.includes(folderLevel)
    ? folderLevel
    : String(definition.description).startsWith('[read-only] ')
      ? 'readonly'
      : GROUP_LEVELS[groupName];
  if (level === undefined) {
    throw new Error(`${groupName} has no level on the page`);
  }
  // The core sets serve their tools beside the read envelopes: the same
  // builder registration uses gives the description and schema served.
  const served = envelopeSurface().envelopeSurfaceOf(definition);
  const schema = jsonSchemaOf(served.inputSchema);
  const properties = {};
  for (const [key, stated] of Object.entries(schema.properties || {}))
    properties[key] = listedProperty(stated);
  const variants = {};
  for (const [kind, given] of Object.entries(definition.variants || {})) {
    const variant = {
      ...given,
      ...envelopeSurface().envelopeSurfaceOf({
        name: definition.name,
        description:
          typeof given.description === 'string' ? given.description : '',
        inputSchema: given.inputSchema,
      }),
    };
    const stated = jsonSchemaOf(variant.inputSchema);
    const variantProperties = {};
    for (const [key, each] of Object.entries(stated.properties || {}))
      variantProperties[key] = listedProperty(each);
    variants[kind] = {
      description:
        typeof variant.description === 'string' ? variant.description : '',
      inputSchema: {
        properties: variantProperties,
        required: requiredOf(variant.inputSchema),
      },
    };
  }
  return {
    variants,
    hasStructuredOutput: definition.outputSchema !== undefined,
    name: definition.name,
    description:
      typeof served.description === 'string' ? served.description : '',
    inputSchema: {
      properties,
      required: requiredOf(served.inputSchema),
    },
    availableIn: Array.isArray(definition.available_in)
      ? [...definition.available_in]
      : [],
    objectFolder,
    objectTitle: titleCaseFolder(objectFolder),
    level,
    filePath: path
      .join('src', path.relative(DIST_ROOT, file))
      .split(path.sep)
      .join('/')
      .slice(0, -'.js'.length)
      .concat('.ts'),
  };
}

/**
 * What the pages document: every set with the data tools served, so the
 * opt-in tools are on the pages (and marked there as opt-in).
 */
const DOCUMENTED = { dataTools: true };

/** The data tools: on the pages, marked opt-in. */
const DATA_TOOLS = new Set(['GetSqlQuery', 'GetTableContents']);
const OPT_IN_LINE =
  "**Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.\n\n";
const optIn = (tool) => (DATA_TOOLS.has(tool.name) ? OPT_IN_LINE : '');

/** The served definitions of a tool set on stdio, each with its group's name. */
function servedEntries(toolSet) {
  return toolSet
    .groups({ connection: null }, 'stdio', DOCUMENTED)
    .flatMap((group) =>
      group.getHandlers().map((entry) => ({
        definition: entry.toolDefinition,
        group: group.constructor.name,
      })),
    );
}

/** The built envelope surface builder (`src/lib/batch/envelopeSurface.ts`). */
function envelopeSurface() {
  return require(path.join(DIST_ROOT, 'lib', 'batch', 'envelopeSurface.js'));
}

function builtToolSets() {
  const distEntry = path.join(DIST_ROOT, 'lib', 'toolSet.js');
  requireFreshBuild(distEntry);
  return require(distEntry);
}

function byPageOrder(a, b) {
  if (a.level !== b.level)
    return LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);
  if (a.objectTitle !== b.objectTitle)
    return a.objectTitle.localeCompare(b.objectTitle);
  return a.name.localeCompare(b.name);
}

/**
 * Every tool the full stdio binary serves (`fullToolSet`), and a read-only
 * copy of each tool the read-only group serves whose module sits under
 * another level (the set lists such a tool once, from the high group).
 */
function loadToolsFromHandlers() {
  const { fullToolSet } = builtToolSets();
  const moduleOf = moduleIndex();
  const tools = servedEntries(fullToolSet).map(({ definition, group }) =>
    documentedTool(definition, group, moduleOf),
  );
  const placed = new Set(
    tools.filter((t) => t.level === 'readonly').map((t) => t.name),
  );
  // The read-only group as it stands alone: within the full set it lists
  // only what the high group does not.
  const { ReadOnlyHandlersGroup } = require(
    path.join(
      DIST_ROOT,
      'lib',
      'handlers',
      'groups',
      'ReadOnlyHandlersGroup.js',
    ),
  );
  for (const entry of new ReadOnlyHandlersGroup({
    connection: null,
  }).getHandlers()) {
    const name = entry.toolDefinition.name;
    if (placed.has(name)) continue;
    const source = tools.find((t) => t.name === name);
    if (source) tools.push({ ...source, level: 'readonly' });
  }
  return tools.sort(byPageOrder);
}

/**
 * The tools `mcp-abap-adt` and `-http` serve with `--set ro`:
 * `fullReadOnlyToolSet` of the build on stdio, in the set's
 * order, each with the parameters it takes there, filed under the
 * read-only level.
 */
function readOnlySetTools() {
  const { fullReadOnlyToolSet } = builtToolSets();
  const moduleOf = moduleIndex();
  return servedEntries(fullReadOnlyToolSet).map(({ definition, group }) => ({
    ...documentedTool(definition, group, moduleOf),
    level: 'readonly',
  }));
}

function levelTitle(level) {
  if (level === 'readonly') return 'Read-Only';
  if (level === 'high') return 'High-Level';
  if (level === 'low') return 'Low-Level';
  if (level === 'debug') return 'Debug';
  if (level === 'session') return 'Session';
  return level;
}

function groupByLevelAndObject(tools) {
  const grouped = {};
  for (const level of LEVELS) grouped[level] = {};

  for (const tool of tools) {
    if (!grouped[tool.level][tool.objectFolder]) {
      grouped[tool.level][tool.objectFolder] = {
        objectTitle: tool.objectTitle,
        tools: [],
      };
    }
    grouped[tool.level][tool.objectFolder].tools.push(tool);
  }

  return grouped;
}

/** The listed prompts fixture: { listings, prompts }. */
function loadListedPrompts() {
  return require(LISTED_PROMPTS_PATH);
}

/**
 * Tool name -> the prompts whose steps call it: the fixture's `tools`, read
 * from the prompts' instruction data, never from a description.
 */
function promptsOfTools(listed) {
  const byTool = new Map();
  for (const [promptName, entries] of Object.entries(listed.prompts)) {
    for (const entry of entries) {
      for (const tool of entry.value.tools) {
        const names = byTool.get(tool) || new Set();
        names.add(promptName);
        byTool.set(tool, names);
      }
    }
  }
  return byTool;
}

/**
 * What a tool's answer holds, for the tools whose answer a consumer reads
 * by its columns: written on the tool's entry, after its source.
 */
const ANSWER_NOTES = {
  GetWhereUsed: [
    '**Answer:** `terse` (default) is TSV: a `# total N` line, the object count lines, then the tab-separated header `type name element uri usage` and one row per usage, grouped under `# package P` lines. Read the columns by the header, never by position: `element` (and, with `in_object`, `code`) were added in 24.2.1, and a column may be added again.',
    "- The object count lines (26.5.11) are exactly the numbers of the structured `totals`, computed by the same counting function: `# objects N` (distinct using objects, told apart by their URI: a class used from three methods is one object, two components' `MAIN` views are two), `# unidentified N` (usage rows without a URI, never counted as objects), one `# by_type TYPE objects N usage_rows N unidentified N` line per object type in type-code order, and `# untyped objects N usage_rows N unidentified N` when a usage has no type. With `objects`, each object has its own lines after its `# total`.",
    "- A usage inside a method or a section of a class (SAP lists it with no type, the class only as its `parentUri`) is written under a `# in TYPE NAME` line that names the class by its type (`CLAS/OC`) and name, once per class, after the plain rows of its package; each row under it carries the method or section in `element` and its `usage`. The line holds until the next `# in` or `# package` line. The class is the node of the same answer at that `parentUri`, by the type SAP lists it with; a reference SAP leaves unresolved keeps its plain row. A program's usage names the program: SAP names no FORM.",
    "- **`not_answered`** (26.6.0) opens the answer — the first line at `terse`, the first field at `medium` and `full` and in the structured query — where SAP keeps no where-used list for the object: a module of a customer-exit function group (`EXIT_<program>_<number>` among them), and the group itself. SAP answers those with a 0 like an object nobody uses, so the count says nothing about its users; the type SAP gives the object in its answer (`FUGS/…`, where any other module is `FUGR/FF`) tells the two apart. `next` then names what reads a module's callers from SAP's cross-reference index, by what the caller is served: the library script `workaround/read-callers.js`, else the SQL read; nothing where it has neither. A 0 without `not_answered` is SAP's count: no static use.",
    '- `uri` is filled only for a reference SAP lists without a name, or without a type and with no node of the answer at its `parentUri`: such a row is answered as SAP gave it, its type empty, its URI telling where it is.',
    "- **`in_object`** (type and name of one using object, as the answer names it) answers that object's usages only, each with the source line it is on in a `code` column, trimmed (`DATA: lv_test TYPE <data_element>.`), one row per line, after a `# in_object TYPE NAME: N usage(s)` line (`0 usage(s)` when it uses nothing, no error). The lines are read with one `usageSnippets` request over exactly that object's usages, as Eclipse reads them for the node opened (a usage that came without a line from a request of several is asked once more, alone); where a line's position names a method and the usage names none, that method is its `element`; a usage not in code has no line; a usage SAP's answer leaves out is counted on a `# no_snippet_sent N usage(s)` line (`snippets_absent: true` at medium and full). The type and the name may not be blank. Call it once per using object whose code is wanted; it is taken with one object, not with `objects`, and is not recorded in batch mode. A refused or unreadable `usageSnippets` read is the call's failure (step `read where-used code lines`).",
    "- **`object_identifiers`** (the `object_identifier` of each usage wanted, as `full` gives it) answers the source lines of those usages and reads nothing else: no list, no scope, no metadata. Taken alone, not with an object, `objects`, `in_object` or a type filter. `terse` writes `# usages N`, then under a `# usage IDENTIFIER` line each line's `uri` (its position) and `code`; `full` answers `references`, each `object_identifier` with its `snippets`, empty for a usage SAP answered with no line, or `snippets_absent: true` for one SAP left out. A usage that came without a line from a call of several is asked once more, alone; a refused request is not asked again. For the lines of many using objects, read the list once at `full` and ask its identifiers here, four to a call (the fastest measured).",
    "- `medium` is JSON, one object per row: an element usage carries the class's `type` and `name` with `element` beside them, every row `package_name`, `responsible`, `usage_information` (and with `in_object` its `code`), and `uri` only where terse shows it. `full` keeps SAP's fields as they came (`name`, `type`, `uri`, …) and adds `parent_uri`, `object_identifier`, for an element usage `parent_type`, `parent_name`, `parent_package` and `element`, and with `in_object` SAP's `snippets` (each line's `uri` with its position, `content` as SAP sent it, `matches`).",
  ].join('\n'),
};

/** Shared semantics of the structured channel, independent of text detail. */
const STRUCTURED_ANSWER_GUIDE = [
  '## Structured answers',
  'The tools marked **Structured answer** below have a public Zod output schema. Direct handler calls and scripts always receive their structured value alongside the legacy `content`. For MCP clients, opt in at server start with `--structured-content` (`MCP_STRUCTURED_CONTENT=true`, YAML `structured-content: true`). Default false: no `structuredContent` is sent over MCP. When enabled, the covered tools send it with every answer. `tools/list` carries no `outputSchema`, on core or compact, on or off (since 26.6.0: it was 96 KB of core\'s 237 KB analysis listing): the shape of each answer is described here, and an embedder converts a definition\'s Zod schema with `outputJsonSchema`. See [SCRIPT_RUNS.md](SCRIPT_RUNS.md) and [CLI_OPTIONS.md](CLI_OPTIONS.md).',
  'Read `structuredContent.answer`. `detail` selects its shape as it selects the text\'s: at `detail: "terse"` (the default) the answer is `kind: "answer"`, `detail: "terse"` and `data.text`, the terse text exactly as `content` carries it and nothing more; at `medium` it is `kind: "answer"`, `detail: "medium"` and `data`, the medium text\'s answer as `content` carries it (its JSON value) and nothing more; at `full` `kind: "answer"` has typed `data`, the whole reading (for `GetWhereUsed`, compact `where_used` and the standard `GetObjectOutline` larger than the full text by design: their records carry the resolved using objects and counts, and each element\'s record, which no text level carries as JSON); `kind: "error"` has `errors` and the call fails as before. Partial failures stay in the data\'s `errors` (with per-target indices where applicable). SDK protocol failures may be content-only. Where supported, `kind: "raw"` carries the original `data.document` or ordered `data.responses` (status and body), not normalized records. Background and recording acknowledgments have their own kinds; the completed result retains its data.',
  'Listing records have `object_type` (the returned ADT code, not a search alias), `object_name`, `package` (containing package), `parent` (immediate known enclosing identity), `role` and optional `uri` and `tech_name`. Unknown identity fields are null, not guessed. Compare type, name, package and parent, using URI/technical name where needed; prefer resolved URI. Occurrences may repeat an identity. `role: "result"` identifies an actual returned item; `role: "container"` identifies a grouping or unloaded node, not another result. A package found in a search is a result. Node IDs are not object names.',
  "`totals.items` counts emitted result records, not distinct objects; `totals.containers` counts emitted container records. Optional totals are absent when unknown/not applicable: `references_sap` is SAP's reported count; `references_returned` counts selected references before snippet expansion; `usage_rows` counts emitted result records (for where-used, one per usage row); `snippets_absent` counts requested references omitted by SAP; `not_loaded` counts unloaded nodes, not objects; `elements` counts selected outline elements before paging. Keep totals per query/package.",
  "**Distinct objects (26.5.11):** `GetWhereUsed`, `SearchObject` and `GetPackageContents` (and their compact routes) count the distinct objects of their result records (typed `data` at `full`); quote these counts rather than counting the records. `totals.objects` counts distinct objects, told apart by the record's `uri` alone, never by name or package (one name in two components is two objects; one object with many rows is one); `totals.unidentified` counts result records without a `uri`, never in `objects`; `totals.by_type` maps each ADT type code (`object_type`) to `{ objects, usage_rows, unidentified }` for its records; `totals.untyped` holds the same for records whose `object_type` is null and is absent when there is none. The groups add up: the `by_type` entries plus `untyped` give `objects`, `usage_rows` and `unidentified`. A failed read or walk counts nothing. Their terse text carries the same numbers (`# objects`, `# unidentified`, `# by_type`, `# untyped` lines), computed by the same counting function; outlines and node listings carry no object counts. A reader of that text skips the `#` lines before the column header: `SearchObject` and `GetPackageContents` now open with them, and a search that found nothing answers them alone, not an empty text.",
  '**Compact parity:** `HandlerSearch.search_object` / `where_used`, `package_tree` with `flat`, `HandlerRead` TABLE/CLASS `source`, `metadata`, `size`, and its parts `outline` and `elements` (`targets` / `kinds` / `parts` / `index`) expose equivalent structured data for the corresponding reads. The inner answer adds an `operation` identifying the dispatched route (such as `TABLE.source`). Every other route answers its text alone, with no `structuredContent` (never a stub in place of the text). Because they serve such routes beside the structured ones, `HandlerRead` and `HandlerSearch` declare no output schema (MCP requires structured content on every success of a tool that declares one).',
].join('\n\n');

const STRUCTURED_ANSWER_NOTES = {
  GetWhereUsed:
    '`data.queries` preserves requested target order with items, totals, errors and scope filters per query. Usage rows carry the resolved using object and separate `element`, original reference fields and `usage_information` where supplied (an empty value still marks a usage). Full preserves one record per reference with snippets; medium and terse answer their text. SAP reference counts are not object counts.',
  GetPackageContents:
    '`data.packages` preserves requested package order; each listing carries actual containing packages, parent identities, descriptions when requested and unloaded nodes marked as containers. Walks do not invent objects for traversal-only packages.',
  SearchObject:
    '`data.query`, `items`, `totals` and `errors` describe returned hits, including package hits. That is `full`; medium answers its text (the whole parsed document), terse its terse text, and raw retains the original document.',
  GetObjectsByType:
    'It answers its terse list alone, so its structured answer is that text (`detail: "terse"`, `data.text`); both formats answer the same.',
  GetTable:
    '`data.object`, `table_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.',
  GetClass:
    '`data.object`, `class_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.',
  GetObjectOutline:
    '`data.object`, `version`, `view`, totals and errors identify the outline. Standard items carry element type/name, enclosing scope, parent and source positions; lines are one-based, columns zero-based, end positions exclusive. That is `full` (medium answers its text, terse its terse text). The `kinds` view counts types and includes; `parts` returns elements (type, name, scope — no record identity beside them) and interface entries; `index` returns the paged window as its text lists it: the includes once, each element naming its include by index, with offsets. Readable elements can supply the exact `ref` and/or `address` for GetSourcePart; keep scope, include, side and occurrence intact. Interface statements without the whole include have a null source hash.',
  GetSourcePart:
    "At `detail: full`: `data.object`, `version`, `parts` and `errors` retain the root and per-target results (at the default terse, the text: a head line per part, then its lines). Pass an outline's exact ref or address (one per target); each entry carries `target_index` (zero-based) and a `kind`. A `part` entry has address, `include`, inclusive one-based absolute bounds, `text`, `line_count` (the element's lines, not the include's), `source_hash` (SHA-256), `shares`, optional `etag` and optional `header`. An `expanded` entry has `address`, `header`, `complete` and `segments`. Relative `start_line`/`end_line` are separate from absolute bounds. Per-target errors preserve indices; failures do not produce synthetic parts. An `expanded` entry is a handler crossing `INCLUDE`, read on the active version with no line range; each segment is of kind `source` or `gap`.",
};

/** The answer note of `tool`'s entry, or nothing. */
function answerNote(tool) {
  const note = ANSWER_NOTES[tool.name];
  const structured = tool.hasStructuredOutput
    ? STRUCTURED_ANSWER_NOTES[tool.name]
    : undefined;
  return (
    (note === undefined ? '' : `${note}\n\n`) +
    (structured === undefined ? '' : `**Structured answer:** ${structured}\n\n`)
  );
}

/** The line a tool's entry carries when a prompt asks the model to call it. */
function promptPointer(tool, byTool) {
  const names = byTool.get(tool.name);
  if (names === undefined) return '';
  const shown = [...names].sort().map((name) => `\`${name}\``);
  const noun = shown.length === 1 ? 'prompt' : 'prompts';
  return `**Prompt:** the ${shown.join(', ')} ${noun} ask${shown.length === 1 ? 's' : ''} the model to call this tool ([PROMPTS.md](PROMPTS.md)).\n\n`;
}

const PROMPT_KINDS = [
  ['onprem', 'On-premise system (`onprem`)'],
  ['cloud', 'Cloud system (`cloud`)'],
  [
    'none',
    'No system kind stated (stdio inspection mode, an embedder that states none)',
  ],
  ['legacy', 'Legacy system (`legacy`)'],
];

/** One argument's completion values, as the page lists them. */
function completionWords(completions) {
  return Object.entries(completions)
    .map(
      ([argument, values]) =>
        `\`${argument}\`: ${values.map((v) => `\`${v}\``).join(', ')}`,
    )
    .join('; ');
}

/** What one binary lists on one kind: prompt name -> its completions. */
function listingOf(listed, kind, binary) {
  const names = listed.listings[`${kind} ${binary}`] || [];
  const shown = {};
  for (const name of names) {
    const entry = listed.prompts[name].find((candidate) =>
      candidate.listedBy.includes(`${kind} ${binary}`),
    );
    shown[name] = entry.value.completions;
  }
  return shown;
}

/** What each \`client\` value changes in a scripts prompt's text: its launch paragraph alone. */
const PROMPT_CLIENT_WORDS = [
  [
    'claude',
    "the run call is made once and waits until the run ends, bounded by Claude Code's per-tool time limit; work that may take longer is split into runs that each fit, and the model reads what the run stored and reports",
  ],
  [
    'codex',
    'the run call is handed to a subagent, which makes the one waiting call, does the reading it was asked to do and returns the run\'s answer as it came (the index URI, each stored resource with its URI and one-line description, \`next\`), and the model goes on; Codex needs \`[agents] enabled = true\` and the server\'s \`tool_timeout_sec\` above the run time',
  ],
  [
    'antigravity',
    'the run call is handed to a subagent (\`invoke_subagent\`), which makes the one waiting call, does the reading it was asked to do and returns the run\'s answer as it came (the index URI, each stored resource with its URI and one-line description, \`next\`); the server\'s \`timeoutSeconds\` must be above the run time',
  ],
  [
    'other',
    "the run call is one waiting call, bounded by the client's per-tool time limit; work that may take longer is split into smaller runs that each fit",
  ],
];

/** The `choose-profile` prompt (lib, served beside `UseProfile`): its own section, hand-written. */
const CHOOSE_PROFILE_SECTION =
  `## \`choose-profile\`

New in 26.6.0. No argument. Listed only where [\`UseProfile\`](ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile)
is served. Its text lists exactly the profiles \`UseProfile\` takes on this start — the ones the restrictions leave a tool,
and the one it started with —, the three kinds of work, \`tiny\`, the config file's own and
[those kept in the server](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile), each with its one-line purpose where it states one, and the profile served at the
start. It tells the agent to work from the conversation: no task yet → ask which profile fits the work; a task
already given → offer the one or two profiles that fit it best, each with one line on why; every offer ends with "something else — describe it, or let's discuss"; it switches with \`UseProfile\` only after the user
chose. Its last line says what to do when the client did not reload its tools after the switch: call them inside a
script with \`mcp.call\` (only where the model is served the run tool), or start the server with \`--profile <name>\`;
and that \`FindTool\` follows the switch.

`;

/** lib's operation prompts: every other listed prompt is the guides' catalog. */
const OPERATION_PROMPTS = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
  'unit_test',
  'where_used',
  'transport',
];

/** One catalog prompt as `key` lists it: its heading, description and arguments. */
function catalogPrompt(listed, key, name) {
  const entry = listed.prompts[name].find((candidate) =>
    candidate.listedBy.includes(key),
  );
  const prompt = entry.value.prompt;
  let md = `#### \`${name}\`\n\n${prompt.description}\n\n`;
  for (const argument of prompt.arguments || []) {
    md += `- \`${argument.name}\`${argument.required ? ' (required)' : ''}: ${argument.description}\n`;
  }
  return `${md}\n`;
}

/**
 * The prompt catalog: its subgroups, as the core stdio binary lists them on
 * \`onprem\` with \`--allow-workaround\` — where every library script's
 * route is given, so every catalog prompt is described —, and the four
 * \`client\` values.
 */
function catalogSection(listed) {
  const key =
    'onprem mcp-abap-adt --set rw --profile full --allow-workaround';
  const names = (listed.listings[key] || []).filter(
    (name) => !OPERATION_PROMPTS.includes(name),
  );
  // A workaround's tools prompt says it is taken step by step; a prompt that
  // launches a run takes the client it launches it on; every other states a
  // goal.
  const tools = (name) =>
    name.startsWith('workaround-') && !name.endsWith('-script');
  const scripts = (name) =>
    !tools(name) &&
    (listed.prompts[name] || []).some((entry) =>
      (entry.value.prompt.arguments || []).some(
        (argument) => argument.name === 'client',
      ),
    );
  let md = `## The prompt catalog\n\n`;
  md += `Beside the operation prompts, the guides provider offers a prompt per use case of the shipped profiles and per use case of your own work, per workaround and per library script. [Your own prompts](OWN_PROFILES_PROMPTS_GUIDES.md#a-prompt) follow them. Without the guides (\`--guides off\`, a plain registration, an embedder without the guides provider) no catalog prompt is listed: the operation prompts with \`--tool-prompts=on\`, your own, and \`choose-profile\` where \`UseProfile\` is served.\n\n`;
  md += `- **Use cases** — \`<profile>-<use case>\` (\`analysis-explain-development\`, \`support-analyze-dump\`): the goal, the values you give, each passed on as you wrote it, and the profile whose tools reach the goal, in the sections \`<goal>\`, \`<arguments>\` and \`<profile>\`. What you want to know (\`purpose\`) or ask for (\`request\`) is stated with the goal. Where another profile is in use the text asks for the switch with \`UseProfile\` first; under \`--profile full\` it names no profile. Getting a prompt changes nothing on the server. A required argument that is blank, or none of those of which one is needed, is refused by name (\`<prompt>: give a or b.\`). Listed on every set, where a tool its goal needs is served: on \`--set ro\` none that creates, changes or deletes; and, where \`UseProfile\` is not served, only those of the profile in use. The text does not say which tools to call or in which order: it says what a good answer holds, and the profile and the guides give the means. Where the task reads many objects or much code, the section \`<guides>\` names the guide on [reading much](GUIDES_AND_LIBRARY.md#the-guides), where that guide is served.\n`;
  md += `- **Your own work** — \`tiny-write-script\`, \`tiny-write-prompt\`, \`tiny-write-guide\`, \`tiny-write-profile\`: a document of your own written and stored, a new one or, with \`uri\`, a change of a stored one (\`uri\` only where \`ReadResource\` and \`DiscardResource\` are served too). The goal states the format, the call that writes it, the scopes this server keeps it in, how a stored one is changed (a copy in the scope of the old one, and nothing is discarded where the store does not take that kind there; a prompt or a profile written for the other family's tools is left alone, since this server could not write it again) and an example. The example names only calls that this server serves to scripts: who uses each of the objects given, in parallel, the lists stored and their counts and URIs answered, or, where that is not served (\`legacy\`, a denied call), the stored texts; where those are denied too there is none. Listed under every profile, where the writing call is served there or after a switch to \`tiny\` and the server keeps the kind; the text asks for \`--profile tiny\`'s tools with \`UseProfile\` only where the profile in use lacks one it needs.\n`;
  md += `- **Workarounds, with tools** — \`workaround-<name>\` (\`workaround-logs\`): the steps of the guide \`mcp-abap://guide/workaround/<name>\` the model takes with the tools it calls itself, every tool named one the model is served (a tool only scripts may call is left out, and so is a step that needs one) and no script at all — a step the page words as work inside a script (\`In one script: …\`) is left out; listed only where one of its steps can be taken. Listed on core and compact, not on tiny (whose model calls no such tool), and there under \`--profile full\` alone. Its arguments are the subject the page starts from, in its own words.\n`;
  md += `- **Scripts** — \`<group>-<name>-script\` (\`analysis-examine-change-script\`, \`workaround-logs-script\`): the script route alone: one run of a library script, by its URI (\`RunScript\`, compact \`HandlerScript\` \`run\`), what the run does, what follows it (the composing analysis scripts: the excerpt script on the corpus index the run answered) and the read notes — never the steps of the workaround, which the script takes. On tiny, whose model calls no ABAP tool, the workaround's steps that need a tool are kept, worded as calls inside a script of the model's own, where a script may call that tool. \`analysis-explain-development-script\` and \`analysis-examine-change-script\` run a composing script and are listed only where a script may run a script; \`analysis-write-specification-script\` runs one that runs a composing script and is listed only where the nesting depth is at least 2; the workarounds with a script run it, each listed only where one of its script's ways of reading is given ([What a run does here](GUIDES_AND_LIBRARY.md#the-script-library)). Beside them, the eight per-script prompts \`analysis-<script>\`, one run of each analysis script. Listed on core, compact and tiny, under \`tiny\` and \`full\`, and under \`analysis\` its three composing ones and under \`support\` \`support-script-generation-script\`, under no other profile; and only where the model can run a script by its URI and code runs on the system (not on \`legacy\`, where nothing runs code through ADT: no scripts prompt and no library script is listed there).\n\n`;
  md += `Nothing switched off is shown: a prompt is listed only where what it needs is served — its tools after the [tool policy](ACCESS_RESTRICTIONS.md), its script (\`--script-library\`), the system kind (the workarounds that call function modules checked on premise only are not listed on \`cloud\` or with no kind stated). A scripts prompt's arguments are \`client\` first (so a client passing arguments by position reaches it), then its script's \`@input\` members, the required ones before the optional ones (an argument whose type is not a string is written as JSON, e.g. \`["ZCL_A","ZCL_B"]\`; one that is not JSON is refused \`<prompt>: <argument> is written as JSON.\`). Every text asks the model to say why it takes each step. A long run is launched as the client runs one ([Long script runs](CLIENT_CONFIGURATION.md#long-script-runs)); \`client\` picks that paragraph, and the four texts of a prompt differ in it alone; after the run, whoever needs what it stored reads it from the run's index with \`ListResources\` and \`ReadResource\`, so a scripts prompt is listed only where the model calls both. A subagent calls from the main agent's session: on stdio through the same server connection; over Streamable HTTP it is handed the long session's \`state_handle\` (or the \`x-mcp-state-handle\` header), so the run and the resources it stores live in that session. The four \`client\` values:\n\n`;
  for (const [value, words] of PROMPT_CLIENT_WORDS) {
    md += `- \`${value}\`: ${words}.\n`;
  }
  md += `\nAny other value is refused \`<prompt>: client is one of claude, codex, antigravity, other.\`\n\n`;
  const goals = names.filter((each) => !scripts(each) && !tools(each));
  const own = (name) => name.startsWith('tiny-');
  for (const [title, listedHere] of [
    ['Goals', goals.filter((name) => !own(name))],
    ['Your own work', goals.filter(own)],
  ]) {
    md += `### ${title}\n\n`;
    for (const name of listedHere) md += catalogPrompt(listed, key, name);
  }
  md += `### Workarounds, with tools\n\n`;
  for (const name of names.filter(tools)) {
    md += catalogPrompt(listed, key, name);
  }
  md += `### Scripts prompts\n\n`;
  for (const name of names.filter(scripts)) {
    md += catalogPrompt(listed, key, name);
  }
  return md;
}

function generatePromptsMarkdown(listed) {
  const binaries = [
    ...new Set(
      Object.keys(listed.listings).map((key) => key.slice(key.indexOf(' ') + 1)),
    ),
  ];
  let md = `# MCP Prompts - MCP ABAP ADT Server\n\n`;
  md += `Generated from the prompts every binary lists under each set and profile (\`tests/fixtures/tools/listed-prompts.json\`, by \`npm run docs:tools\`), not from docs.\n\n`;
  md += `## What a prompt is\n\n`;
  md += `A prompt is a ready-made request the MCP client offers the user. Claude Code, in [its own words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "lists each MCP prompt as \`/servername:promptname (MCP)\`. Typing \`/mcp__servername__promptname\` also runs it." For a server named \`abap\`, \`get\` is listed as \`/abap:get (MCP)\`, and \`/mcp__abap__get class ZCL_DEMO\` runs it. Other clients show prompts in their own pickers. The server answers with an instruction that names the tools to call, in order, with the arguments filled from the values the user gave. The model follows the instruction with the tools the same binary serves.\n\n`;
  md += `Nine operation prompts: \`create\`, \`get\`, \`update\`, \`delete\`, \`activate\`, \`check\`, \`unit_test\`, \`where_used\`, \`transport\`. They are listed only with \`--tool-prompts=on\` (\`MCP_TOOL_PROMPTS=true\`, YAML \`tool-prompts.enabled: true\`; lib: \`BaseMcpServer\`'s \`toolPrompts: true\`): off by default since 26.6.0, a binary lists only the prompts that run a script or state a goal — the prompt catalog — and \`prompts/get\` answers an operation prompt as an unknown prompt. The listings below show them as \`--tool-prompts=on\` lists them. The object prompts take \`object_type\` and \`name\` (a function module also takes \`function_group\`, except in \`unit_test\`, whose run names the module alone and covers the ABAP Unit tests of its whole function group); \`object_type\`, \`transport\`'s \`action\` and \`where_used\`'s \`container\` complete in lower case and are accepted in any case. Each binary lists the prompts its tools serve, and the \`object_type\` values its tools serve on the system kind. The guides' prompt catalog follows them ([The prompt catalog](#the-prompt-catalog)).\n\n`;
  md += `## Autocompletion\n\n`;
  md += `A client that supports MCP completion (\`completion/complete\`) completes a prompt's closed arguments with exactly what this binary serves, matching what the user typed without regard to case:\n\n`;
  md += `- \`object_type\` (every object prompt, \`unit_test\`, \`where_used\`): the values this binary's tools serve on the system kind, after applying the tool policy, in lower case.\n`;
  md += `- \`transport\` \`action\`: the actions this binary serves.\n`;
  md += `- \`transport\` \`object_type\`: the transport object types, when the action given takes one (or no action is given yet).\n`;
  md += `- \`where_used\` \`container\`: the values the where-used tool lists, while the \`object_type\` given so far is \`text_elements\` or none is given yet.\n`;
  md += `- \`unit_test\` \`include_subpackages\`: \`true\`, \`false\`.\n`;
  md += `- \`client\` (every scripts prompt) takes \`claude\`, \`codex\`, \`antigravity\`, or \`other\`.\n\n`;
  md += `A client without completion reads the same values in the argument's description: each closed argument's description is a short sentence followed by exactly the values its completion offers, from the one list both are built from, e.g. \`What to do with transport requests: create, create_task, list, …\`. The \`transport\` \`object_type\` description names the actions that read it. A prompt's own description states what it does; the tools it asks the model to call are named in its instruction and on the tool pages.\n\n`;
  md += `The lists per binary and kind below are these completions.\n\n`;
  md += `## Refusal\n\n`;
  md += `\`object_type\` (every object prompt, \`unit_test\`, \`where_used\`) and the \`transport\` \`action\` are optional, so a client that checks required arguments itself (Claude Code's slash command, whose hint shows argument names only) still sends the call. When every other required argument is given (\`name\` on the object prompts, \`unit_test\` and \`where_used\`), a \`prompts/get\` without one, or with a value the binary does not serve (unknown, not served on the system kind, or denied), is answered with no error and no call: one line naming the argument and listing the values it takes — the same list as its completion and its description — and telling the model to ask the user, e.g. \`No action was given. The transport prompt takes: create, create_task, list, get, objects, log, add_object, remove_object, move_objects, sort_compress. Ask the user which one they want, then call it again.\` or \`The object_type "<value>" is not served by this server. The <prompt> prompt takes: <list>. Ask the user which one they want, then call it again.\`\n\n`;
  md += `Every other refusal is the protocol's invalid-params error, with no instruction. A required argument that is absent (\`name\` included, so \`get\` with \`{}\` or with only an unserved \`object_type\`) is refused by the MCP SDK's argument check before the prompt runs; one that is blank: \`<prompt>: <argument> is required.\` A \`transport\` \`object_type\` the transport object types do not hold: \`transport: object_type "<value>" is not served by this server; it serves <list>.\` A \`function_group\` given for an \`object_type\` whose steps read none: \`<prompt>: function_group is read with object_type function_module only.\`.\n\n`;
  md += `A prompt lists only the \`object_type\` values supported by tools available under the [tool policy](ACCESS_RESTRICTIONS.md). A prompt with no supported values is omitted.\n\n`;
  md += CHOOSE_PROFILE_SECTION;
  md += catalogSection(listed);
  md += `\`prompts: false\` on \`BaseMcpServer\` lists none; \`registerAbapPrompts(server, registry)\` adds the operation prompts to a plain registration ([HANDLER_EXPORTER.md](../architecture/HANDLER_EXPORTER.md)).\n\n`;
  for (const [kind, title] of PROMPT_KINDS) {
    md += `## ${title}\n\n`;
    const groups = new Map();
    for (const binary of binaries) {
      const shown = listingOf(listed, kind, binary);
      const signature = JSON.stringify(shown);
      const group = groups.get(signature) || { binaries: [], shown };
      group.binaries.push(binary);
      groups.set(signature, group);
    }
    for (const group of groups.values()) {
      const heading = group.binaries.map((b) => `\`${b}\``).join(', ');
      md += `### ${heading}\n\n`;
      const names = Object.keys(group.shown);
      if (names.length === 0) {
        md += `No prompt is listed.\n\n`;
        continue;
      }
      for (const name of names) {
        const words = completionWords(group.shown[name]);
        md += `- \`${name}\`${words === '' ? '' : ` - ${words}`}\n`;
      }
      md += `\n`;
    }
  }
  return md;
}

/** The system kinds a tool's variants are shown for, as the page names them. */
const VARIANT_KINDS = [
  ['cloud', 'On ABAP Cloud (`cloud`)'],
  ['onprem', 'On premise (`onprem`)'],
];

/**
 * A kind-specific variant that differs from the entry shown (its description
 * or its parameters): its own description and parameters, so the page shows
 * every call shape a tool takes.
 */
function variantMarkdown(tool) {
  let md = '';
  for (const [kind, title] of VARIANT_KINDS) {
    const variant = tool.variants?.[kind];
    if (variant === undefined) continue;
    const same =
      variant.description === tool.description &&
      JSON.stringify(variant.inputSchema) === JSON.stringify(tool.inputSchema);
    if (same) continue;
    md += `\n**${title}:** ${variant.description || 'No description'}\n\n`;
    md += `**Parameters (\`${kind}\`):**\n`;
    md += renderParams(variant);
  }
  return md;
}

function renderParams(tool) {
  const { z } = require('zod');
  const schema =
    tool.inputSchema instanceof z.ZodObject
      ? jsonSchemaOf(tool.inputSchema)
      : tool.inputSchema;
  const props = schema?.properties || {};
  const keys = Object.keys(props);
  if (keys.length === 0) return '- None\n';

  const required = new Set(
    tool.inputSchema instanceof z.ZodObject
      ? requiredOf(tool.inputSchema)
      : schema?.required || [],
  );
  let out = '';
  for (const key of keys.sort((a, b) => a.localeCompare(b))) {
    const p = props[key];
    const req = required.has(key) ? 'required' : 'optional';
    const def = p.default !== undefined ? ` (default: ${p.default})` : '';
    const values = p.enum
      ? `, one of: ${p.enum.map((v) => `\`${v}\``).join(', ')}`
      : '';
    const words = p.description ? ` - ${p.description}` : '';
    out += `- \`${key}\` (${p.type}, ${req}${def}${values})${words}\n`;
  }
  return out;
}

const HTTP_HEADING = 'Streamable HTTP Binaries';

/**
 * The `state_handle` rule of a Streamable HTTP binary, said once: every tool
 * it serves declares the optional argument, with the words the server
 * registers (`streamableHttpSurface` of the build).
 */
function stateHandleRule(surface) {
  return `On \`${surface.binaries.http}\` (Streamable HTTP) every tool declares one more, optional argument, \`state_handle\` (string): "${surface.stateHandleWords}" A tool whose own schema declares \`state_handle\` (the debugger tools) keeps its own declaration, required where it is required. No stdio binary declares it; the parameters listed per tool on this page are the stdio ones, without it.`;
}

/**
 * The Streamable HTTP section of a page: what the set's HTTP binary serves
 * beside its stdio set — taken from `streamableHttpSurface` of the build,
 * the registration the HTTP server uses. `choice`: what the page's set is
 * chosen with, said after each command (` --set ro`).
 */
function httpSectionMarkdown(surface, choice = '') {
  const stdio = `${surface.binaries.stdio}${choice}`;
  const http = `${surface.binaries.http}${choice}`;
  const without =
    surface.stdioOnly.length === 0
      ? ''
      : ` without ${surface.stdioOnly.map((name) => `\`${name}\``).join(', ')}, which are stdio's only`;
  let md = `<a id="${anchorFromHeading(HTTP_HEADING)}"></a>\n`;
  md += `## ${HTTP_HEADING}\n\n`;
  md += `\`${http}\` (Streamable HTTP) serves the tools of \`${stdio}\`${without}, and beside them:\n\n`;
  md += `- **The \`state_handle\` argument.** ${stateHandleRule(surface)}\n`;
  md += `- **The long session:** ${surface.sessionTools.map((tool) => `\`${tool.name}\``).join(', ')}, served by no stdio binary. Their parameters below are the ones \`${http}\` registers, \`state_handle\` included.\n\n`;
  for (const tool of surface.sessionTools) {
    md += `<a id="${anchorFromHeading(`${tool.name} (Streamable HTTP)`)}"></a>\n`;
    md += `### ${tool.name} (Streamable HTTP)\n`;
    md += `**Description:** ${tool.description || 'No description'}\n\n`;
    md += `**Parameters:**\n`;
    md += renderParams(tool);
    md += `\n---\n\n`;
  }
  return md;
}

/**
 * The Streamable HTTP section's entry in a page's navigation: the section,
 * and each long-session tool under it (`httpSectionMarkdown` anchors them).
 */
function httpNavigationMarkdown(surface) {
  let md = `- [${HTTP_HEADING}](#${anchorFromHeading(HTTP_HEADING)})\n`;
  for (const tool of surface?.sessionTools ?? []) {
    md += `  - [${tool.name}](#${anchorFromHeading(`${tool.name} (Streamable HTTP)`)})\n`;
  }
  return md;
}

/** Each HTTP surface of the build: the full set's and the read-only one's. */
function httpSurfaces() {
  const { fullToolSet, fullReadOnlyToolSet, streamableHttpSurface } =
    builtToolSets();
  return {
    all: streamableHttpSurface(fullToolSet, DOCUMENTED),
    readonly: streamableHttpSurface(fullReadOnlyToolSet, DOCUMENTED),
  };
}

function generateMarkdown(tools, surface, listedPrompts) {
  const byTool = promptsOfTools(listedPrompts);
  const grouped = groupByLevelAndObject(tools);
  const summary = {
    total: tools.length,
    readonly: tools.filter((t) => t.level === 'readonly').length,
    high: tools.filter((t) => t.level === 'high').length,
    debug: tools.filter((t) => t.level === 'debug').length,
    session: tools.filter((t) => t.level === 'session').length,
  };

  let md = `# Available Tools Reference - MCP ABAP ADT Server\n\n`;
  md += `Generated from the tool definitions the server builds (not from docs).\n\n`;
  md += `## Summary\n\n`;
  md += `- Total tools: ${summary.total}\n`;
  md += `- Read-only tools: ${summary.readonly}\n`;
  md += `- High-level tools: ${summary.high}\n`;
  md += `- Debug tools: ${summary.debug}\n`;
  md += `- Session tools: ${summary.session}\n\n`;

  md += `## Handler Sets\n\n`;
  md += `\`--set\` (\`ro\`, the default, or \`rw\`) chooses the tools served, \`--profile\` (\`tiny\`, the default, or \`full\`) what the model sees of them. There is no \`--exposition\` (19.0.0).\n\n`;
  md += `- \`readonly\` -> [Read-Only Group](#read-only-group): \`mcp-abap-adt\` (and \`-http\`), under \`--set ro\` and \`--set rw\`. The set \`ro\` is listed exactly in [AVAILABLE_TOOLS_READONLY.md](AVAILABLE_TOOLS_READONLY.md): this group, the system and search tools, the debugger, the class, program and unit-test runs, profiling, the background-run tools, and on stdio the leftover-session list and logoff; nothing that creates, changes, activates, deletes or transports a development object\n`;
  md += `- \`high\` -> [High-Level Group](#high-level-group): \`mcp-abap-adt\`, \`-http\`, under \`--set rw\`\n`;
  md += `- \`debug\` -> [Debug Group](#debug-group): \`mcp-abap-adt\`, \`-http\`, under \`--set ro\` and \`--set rw\` alike\n`;
  md += `- every stdio binary -> [Session Group](#session-group) (leftover SAP sessions of an ended process: list and logoff). No http binary serves them: such a server holds the sessions of many users and writes no session file\n`;
  md += `- every Streamable HTTP binary (\`mcp-abap-adt-http\`) -> [${HTTP_HEADING}](#${anchorFromHeading(HTTP_HEADING)}): the optional \`state_handle\` argument on every tool, and the long session (${surface.sessionTools.map((tool) => `\`${tool.name}\``).join(', ')}). No stdio binary serves these\n`;
  md += `- read envelopes (collect independent read calls under an \`envelope_handle\`, send them together, get every result by its number; see [BATCH_MODE.md](BATCH_MODE.md#envelopes-in-the-core-binaries)): \`CreateReadEnvelope\`, \`ExecuteReadEnvelope\`, \`DiscardReadEnvelope\` and \`ListReadEnvelopes\`, in every binary on this page; each read an envelope admits declares the optional \`envelope_handle\` and its description ends with one sentence about it. Compact batch mode (\`HandlerBatch\`) is the compact binaries'. The debugger batch of the full binaries is in the [Debug Group](#debug-group): \`DebugBatchBegin\`, \`DebugBatchEnd\`, and \`DebugBatchAnswers\`, which reads its answers\n`;
  md += `- compact -> [the compact package](../../compact/README.md): \`mcp-abap-adt-compact\` (and \`-compact-http\`)\n\n`;

  if (tools.some((tool) => tool.hasStructuredOutput))
    md += `${STRUCTURED_ANSWER_GUIDE}\n\n`;
  md += `## Navigation\n\n`;
  for (const level of LEVELS) {
    const objects = Object.values(grouped[level]).sort((a, b) =>
      a.objectTitle.localeCompare(b.objectTitle),
    );
    if (objects.length === 0) continue;

    const levelHeading = `${levelTitle(level)} Group`;
    const levelAnchor = anchorFromHeading(levelHeading);
    md += `- [${levelTitle(level)} Group](#${levelAnchor})\n`;
    for (const obj of objects) {
      const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
      const objAnchor = anchorFromHeading(objectHeading);
      md += `  - [${obj.objectTitle}](#${objAnchor})\n`;
      for (const tool of obj.tools) {
        const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
        const toolAnchor = anchorFromHeading(toolHeading);
        md += `    - [${tool.name}](#${toolAnchor})\n`;
      }
    }
  }
  md += httpNavigationMarkdown(surface);

  md += `\n---\n\n`;

  for (const level of LEVELS) {
    const objects = Object.values(grouped[level]).sort((a, b) =>
      a.objectTitle.localeCompare(b.objectTitle),
    );
    if (objects.length === 0) continue;

    const levelHeading = `${levelTitle(level)} Group`;
    const levelAnchor = anchorFromHeading(levelHeading);
    md += `<a id="${levelAnchor}"></a>\n`;
    md += `## ${levelHeading}\n\n`;

    for (const obj of objects) {
      const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
      const objectAnchor = anchorFromHeading(objectHeading);
      md += `<a id="${objectAnchor}"></a>\n`;
      md += `### ${objectHeading}\n\n`;

      for (const tool of obj.tools) {
        const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
        const toolAnchor = anchorFromHeading(toolHeading);
        md += `<a id="${toolAnchor}"></a>\n`;
        md += `#### ${toolHeading}\n`;
        md += `**Description:** ${tool.description || 'No description'}\n\n`;
        md += `**Source:** \`${tool.filePath}\`\n\n`;
        md += promptPointer(tool, byTool);
        md += answerNote(tool);
        md += optIn(tool);
        md += `**Parameters:**\n`;
        md += renderParams(tool);
        md += variantMarkdown(tool);
        md += `\n---\n\n`;
      }
    }
  }

  md += httpSectionMarkdown(surface);

  md += `*Last updated: ${new Date().toISOString().slice(0, 10)}*\n`;
  return md;
}

function generateLevelMarkdown(
  tools,
  level,
  intro,
  appendix,
  appendixNavigation,
  listedPrompts,
) {
  const byTool = promptsOfTools(listedPrompts);
  const levelTools = tools.filter((t) => t.level === level);
  const grouped = groupByLevelAndObject(levelTools);
  const objects = Object.values(grouped[level]).sort((a, b) =>
    a.objectTitle.localeCompare(b.objectTitle),
  );

  let md = `# ${levelTitle(level)} Tools - MCP ABAP ADT Server\n\n`;
  md += `Generated from the tool definitions the server builds (not from docs).\n\n`;
  if (intro) md += `${intro}\n\n`;
  md += `- Level: ${levelTitle(level)}\n`;
  md += `- Total tools: ${levelTools.length}\n\n`;

  if (levelTools.some((tool) => tool.hasStructuredOutput))
    md += `${STRUCTURED_ANSWER_GUIDE}\n\n`;
  md += `## Navigation\n\n`;
  const levelHeading = `${levelTitle(level)} Group`;
  md += `- [${levelHeading}](#${anchorFromHeading(levelHeading)})\n`;
  for (const obj of objects) {
    const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
    md += `  - [${obj.objectTitle}](#${anchorFromHeading(objectHeading)})\n`;
    for (const tool of obj.tools) {
      const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
      md += `    - [${tool.name}](#${anchorFromHeading(toolHeading)})\n`;
    }
  }
  if (appendixNavigation) md += appendixNavigation;

  md += `\n---\n\n`;
  md += `<a id="${anchorFromHeading(levelHeading)}"></a>\n`;
  md += `## ${levelHeading}\n\n`;

  for (const obj of objects) {
    const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
    md += `<a id="${anchorFromHeading(objectHeading)}"></a>\n`;
    md += `### ${objectHeading}\n\n`;

    for (const tool of obj.tools) {
      const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
      md += `<a id="${anchorFromHeading(toolHeading)}"></a>\n`;
      md += `#### ${toolHeading}\n`;
      md += `**Description:** ${tool.description || 'No description'}\n\n`;
      md += `**Source:** \`${tool.filePath}\`\n\n`;
      md += promptPointer(tool, byTool);
      md += answerNote(tool);
      md += optIn(tool);
      md += `**Parameters:**\n`;
      md += renderParams(tool);
      md += variantMarkdown(tool);
      md += `\n---\n\n`;
    }
  }

  if (appendix) md += appendix;

  md += `*Last updated: ${new Date().toISOString().slice(0, 10)}*\n`;
  return md;
}

function generateEnvironmentMarkdown(tools, envName, envLabel, envDescription) {
  const envTools = tools.filter(
    (t) => t.availableIn && t.availableIn.includes(envName),
  );
  const grouped = groupByLevelAndObject(envTools);

  let md = `# ${envLabel} Tools - MCP ABAP ADT Server\n\n`;
  md += `Generated from the tool definitions the server builds (not from docs).\n\n`;
  md += `${envDescription}\n\n`;
  md += `- Total tools: ${envTools.length}\n`;
  for (const level of LEVELS) {
    const count = envTools.filter((t) => t.level === level).length;
    if (count > 0) md += `- ${levelTitle(level)}: ${count}\n`;
  }
  md += `\n`;

  md += `## Navigation\n\n`;
  for (const level of LEVELS) {
    const objects = Object.values(grouped[level]).sort((a, b) =>
      a.objectTitle.localeCompare(b.objectTitle),
    );
    if (objects.length === 0) continue;

    const levelHeading = `${levelTitle(level)} Group`;
    md += `- [${levelTitle(level)} Group](#${anchorFromHeading(levelHeading)})\n`;
    for (const obj of objects) {
      const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
      md += `  - [${obj.objectTitle}](#${anchorFromHeading(objectHeading)})\n`;
      for (const tool of obj.tools) {
        const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
        md += `    - [${tool.name}](#${anchorFromHeading(toolHeading)})\n`;
      }
    }
  }

  md += `\n---\n\n`;

  for (const level of LEVELS) {
    const objects = Object.values(grouped[level]).sort((a, b) =>
      a.objectTitle.localeCompare(b.objectTitle),
    );
    if (objects.length === 0) continue;

    const levelHeading = `${levelTitle(level)} Group`;
    md += `<a id="${anchorFromHeading(levelHeading)}"></a>\n`;
    md += `## ${levelHeading}\n\n`;

    for (const obj of objects) {
      const objectHeading = `${levelTitle(level)} / ${obj.objectTitle}`;
      md += `<a id="${anchorFromHeading(objectHeading)}"></a>\n`;
      md += `### ${objectHeading}\n\n`;

      for (const tool of obj.tools) {
        const toolHeading = `${tool.name} (${levelTitle(level)} / ${obj.objectTitle})`;
        md += `<a id="${anchorFromHeading(toolHeading)}"></a>\n`;
        md += `#### ${toolHeading}\n`;
        md += `**Description:** ${tool.description || 'No description'}\n\n`;
        md += `**Source:** \`${tool.filePath}\`\n\n`;
        md += `**Available in:** \`${tool.availableIn.join('`, `')}\`\n\n`;
        md += answerNote(tool);
        md += optIn(tool);
        md += `**Parameters:**\n`;
        md += renderParams(tool);
        md += variantMarkdown(tool);
        md += `\n---\n\n`;
      }
    }
  }

  md += `*Last updated: ${new Date().toISOString().slice(0, 10)}*\n`;
  return md;
}

/** What the read-only page's set is chosen with. */
const READ_ONLY_CHOICE = ' --set ro';

/** What the read-only page lists, said on the page. */
const READ_ONLY_PAGE_INTRO =
  "Exactly the tools `mcp-abap-adt --set ro` serves, with the parameters they take there — taken from `fullReadOnlyToolSet`, the set itself; the profile `full` shows the model all of them, `tiny` its scripts. `mcp-abap-adt-http --set ro` serves them without `ListLeftoverSessions` and `LogoffLeftoverSession`, which are stdio's only, with what its [Streamable HTTP section](#streamable-http-binaries) adds. Nothing here creates, changes, activates, deletes or transports a development object; the class, program and unit-test runs, profiling and the debugger are here, and what a program writes when it runs is the program's, under the SAP user's authorizations. The leftover-session logoff only tells SAP to end a session, and SAP frees its locks. No resume tool; the background-run tools serve the long tools called with `background: true`; without it a long tool answers its result in the call. The read envelopes are served here (`CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope`, `ListReadEnvelopes`, [BATCH_MODE.md](BATCH_MODE.md#envelopes-in-the-core-binaries)); compact batch mode (`HandlerBatch`) is the compact binaries'. `mcp-abap-adt --set rw` serves these and more: [all tools](AVAILABLE_TOOLS.md).";

/** What the high-level page says beside its tools. */
const HIGH_PAGE_INTRO =
  'The high-level tools of `mcp-abap-adt` and `-http`, served with `--set rw`.';

function main() {
  console.log('🔍 Reading the built tool sets...');
  const tools = loadToolsFromHandlers();

  if (tools.length === 0) {
    console.error('❌ The built tool set serves no tool');
    process.exit(1);
  }

  console.log(`✅ Found ${tools.length} tools`);
  const surfaces = httpSurfaces();
  const listedPrompts = loadListedPrompts();
  const markdownAll = generateMarkdown(tools, surfaces.all, listedPrompts);
  fs.writeFileSync(OUTPUT_PATHS.all, markdownAll, 'utf8');
  fs.writeFileSync(
    OUTPUT_PATHS.readonly,
    generateLevelMarkdown(
      readOnlySetTools(),
      'readonly',
      READ_ONLY_PAGE_INTRO,
      httpSectionMarkdown(surfaces.readonly, READ_ONLY_CHOICE),
      httpNavigationMarkdown(surfaces.readonly),
      listedPrompts,
    ),
    'utf8',
  );
  fs.writeFileSync(
    OUTPUT_PATHS.high,
    generateLevelMarkdown(
      tools,
      'high',
      HIGH_PAGE_INTRO,
      `<a id="${anchorFromHeading(HTTP_HEADING)}"></a>\n## ${HTTP_HEADING}\n\n${stateHandleRule(surfaces.all)}\n\n`,
      httpNavigationMarkdown(undefined),
      listedPrompts,
    ),
    'utf8',
  );
  fs.writeFileSync(
    OUTPUT_PATHS.prompts,
    generatePromptsMarkdown(listedPrompts),
    'utf8',
  );
  // The legacy page writes itself back when there is something to put on it.
  //
  // Support for legacy systems (BASIS < 7.50) is parked on
  // `parked/legacy-support` until it can be tried against a live system, and
  // no tool declares that environment today — so this would otherwise
  // generate a page listing nothing. Deleting the branch instead would mean
  // the page had to be reconstructed by hand when legacy comes back, which
  // is the one cost worth avoiding here: the text is generated, the code that
  // generates it is what would have been lost.
  const declaresLegacy = tools.some((tool) =>
    (tool.availableIn || []).includes('legacy'),
  );
  if (declaresLegacy) {
    fs.writeFileSync(
      OUTPUT_PATHS.legacy,
      generateEnvironmentMarkdown(
        tools,
        'legacy',
        'Legacy System',
        'Tools available on legacy SAP systems (BASIS < 7.50).',
      ),
      'utf8',
    );
  }

  console.log(`✅ Documentation generated: ${OUTPUT_PATHS.all}`);
  console.log(`✅ Documentation generated: ${OUTPUT_PATHS.readonly}`);
  console.log(`✅ Documentation generated: ${OUTPUT_PATHS.high}`);
  console.log(`✅ Documentation generated: ${OUTPUT_PATHS.prompts}`);
  console.log(
    declaresLegacy
      ? `✅ Documentation generated: ${OUTPUT_PATHS.legacy}`
      : 'ℹ️  Skipped AVAILABLE_TOOLS_LEGACY.md — no tool declares legacy',
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\u274c  ${error.message}`);
    process.exit(1);
  }
}

module.exports = {
  GROUP_LEVELS,
  servedEntries,
  readOnlySetTools,
  renderParams,
  variantMarkdown,
  loadToolsFromHandlers,
  generateMarkdown,
  generateLevelMarkdown,
  generatePromptsMarkdown,
  httpSectionMarkdown,
  httpNavigationMarkdown,
  stateHandleRule,
};
