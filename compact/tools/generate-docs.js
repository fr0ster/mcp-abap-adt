#!/usr/bin/env node
/**
 * The compact facade's tool page, generated from the BUILT packages.
 *
 * `lib`'s generator used to write this page by parsing
 * `src/handlers/compact/high` with regexes. The tools live in two packages now, and
 * regex-parsing source is what produced four defects in PR #244 alone — a Zod
 * getter it could not see, a concatenation it cut, an interpolation it printed
 * verbatim, and a stale build it trusted. So this reads the ENTRIES the packages
 * export: the same objects a client receives over MCP.
 *
 * It refuses a stale build for the same reason `lib`'s generator does: documenting
 * text nobody ships looks exactly like documenting text they do.
 */
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');

const REPO = path.join(__dirname, '..', '..');

/**
 * Resolve the family's package names to this tree's builds.
 *
 * In a checkout `@mcp-abap-adt/lib` is the repository root, not something under
 * `node_modules`, so requiring it by name fails — the same gap `server/tsconfig.json`
 * closes for TYPES with `paths`. This closes it for the runtime, for this script
 * only: an installed copy resolves the real packages and never reaches here.
 */
const LOCAL = {
  '@mcp-abap-adt/lib': path.join(REPO, 'dist', 'index.js'),
  '@mcp-abap-adt/lib/handlers': path.join(
    REPO,
    'dist',
    'lib',
    'handlers',
    'index.js',
  ),
  '@mcp-abap-adt/lib/handlers/read': path.join(
    REPO,
    'dist',
    'lib',
    'handlers',
    'read.js',
  ),
  '@mcp-abap-adt/lib/handlers/write': path.join(
    REPO,
    'dist',
    'lib',
    'handlers',
    'write.js',
  ),
  '@mcp-abap-adt/lib/compact-shared': path.join(
    REPO,
    'dist',
    'lib',
    'compact',
    'index.js',
  ),
  '@mcp-abap-adt/lib/utils': path.join(REPO, 'dist', 'lib', 'utils.js'),
  '@mcp-abap-adt/lib/debugger': path.join(
    REPO,
    'dist',
    'lib',
    'debugger',
    'index.js',
  ),
  '@mcp-abap-adt/lib/state': path.join(
    REPO,
    'dist',
    'lib',
    'state',
    'index.js',
  ),
  '@mcp-abap-adt/lib/config': path.join(
    REPO,
    'dist',
    'lib',
    'config',
    'index.js',
  ),
  '@mcp-abap-adt/compact-readonly-entries': path.join(
    REPO,
    'compact-readonly-entries',
    'dist',
    'index.js',
  ),
  '@mcp-abap-adt/compact-modify': path.join(
    REPO,
    'compact-modify',
    'dist',
    'index.js',
  ),
};
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function patched(request, ...rest) {
  if (LOCAL[request]) return LOCAL[request];
  return resolveFilename.call(this, request, ...rest);
};
const OUT = path.join(__dirname, '..', 'docs', 'AVAILABLE_TOOLS.md');

function requireFresh(pkg, file = 'index.js') {
  const dist = path.join(REPO, pkg, 'dist', file);
  if (!fs.existsSync(dist)) {
    throw new Error(
      `${pkg}/dist is missing. Run \`npm run build\` in ${pkg} first.`,
    );
  }
  const newest = (dir, ext) => {
    let newestMs = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) newestMs = Math.max(newestMs, newest(full, ext));
      else if (entry.name.endsWith(ext))
        newestMs = Math.max(newestMs, fs.statSync(full).mtimeMs);
    }
    return newestMs;
  };
  const source = newest(path.join(REPO, pkg, 'src'), '.ts');
  const built = newest(path.join(REPO, pkg, 'dist'), '.js');
  if (source > built) {
    throw new Error(
      `${pkg}/dist is ${Math.round((source - built) / 1000)}s behind its src, so this page would not be the tools that ship. Build it first.`,
    );
  }
  return require(dist);
}

/** `name*` for required, `name` for optional — the same rendering the fixture uses. */
function parametersOf(schema) {
  const { z } = require('zod');
  // Required as the schema states it: neither optional nor a default over
  // an optional field; the words as the server lists them.
  const listed = z.toJSONSchema(schema, { io: 'input' }).properties || {};
  return Object.entries(schema.shape).map(([name, field]) => ({
    name,
    required: !(
      field instanceof z.ZodOptional ||
      (field instanceof z.ZodDefault && field.unwrap() instanceof z.ZodOptional)
    ),
    description: (listed[name] && listed[name].description) || '',
  }));
}

const HTTP_HEADING = 'Streamable HTTP Binaries';

/** The system kinds a tool's variants are shown for, as the page names them. */
const VARIANT_KINDS = [
  ['cloud', 'On ABAP Cloud (`cloud`)'],
  ['onprem', 'On premise (`onprem`)'],
];

/**
 * A kind-specific variant that differs from the entry shown (its
 * description or its parameters): its own description and parameters, so
 * the page shows every call shape and action a tool takes.
 */
function variantLines(tool) {
  let md = '';
  for (const [kind, title] of VARIANT_KINDS) {
    const variant = tool.variants?.[kind];
    if (variant === undefined) continue;
    const shown = JSON.stringify(parametersOf(tool.inputSchema));
    const own = JSON.stringify(parametersOf(variant.inputSchema));
    if (variant.description === tool.description && own === shown) continue;
    md += `**${title}:** ${variant.description}\n\n`;
    md += parameterLines(variant.inputSchema, `**Parameters (\`${kind}\`):**`);
  }
  return md;
}

/** `- name (required) — description` per parameter, under `heading`. */
function parameterLines(schema, heading = '**Parameters:**') {
  const parameters = parametersOf(schema);
  if (parameters.length === 0) return `${heading} none\n\n`;
  let md = `${heading}\n\n`;
  for (const parameter of parameters) {
    md += `- \`${parameter.name}\`${parameter.required ? ' (required)' : ''} — ${parameter.description}\n`;
  }
  return `${md}\n`;
}

/**
 * The page's Streamable HTTP section: what `-compact-http` serves beside
 * compact's two stdio sets — taken from lib's
 * `streamableHttpSurface`, the registration the HTTP server uses. One
 * section for both sets: they add the same tools (checked).
 */
function httpSection(surfaces) {
  const names = (surface) =>
    surface.sessionTools.map((tool) => tool.name).join(',');
  for (const surface of surfaces) {
    if (names(surface) !== names(surfaces[0])) {
      throw new Error(
        `${surface.binaries.http} adds other session tools than ${surfaces[0].binaries.http}`,
      );
    }
  }
  const [first] = surfaces;
  const list = (values) => values.map((value) => `\`${value}\``).join(', ');
  const stdioOnly = [
    ...new Set(surfaces.flatMap((surface) => surface.stdioOnly)),
  ];
  let md = `## ${HTTP_HEADING}\n\n`;
  md += `\`${first.binaries.http}\` (Streamable HTTP) serves the tools of \`${first.binaries.stdio}\`${stdioOnly.length === 0 ? '' : ` without ${list(stdioOnly)}, which are stdio's only`}, and beside them:\n\n`;
  md += `- **The \`state_handle\` argument.** Every tool it serves declares one more, optional argument, \`state_handle\` (string): "${first.stateHandleWords}" A tool whose own schema declares \`state_handle\` (the debugger tools) keeps its own declaration, required where it is required. No stdio binary declares it; the parameters listed per tool above are the stdio ones, without it.\n`;
  md += `- **The long session:** ${list(first.sessionTools.map((tool) => tool.name))}, served by no stdio binary in this form. Its parameters below are the ones this binary registers, \`state_handle\` included.\n\n`;
  for (const tool of first.sessionTools) {
    md += `### ${tool.name} (Streamable HTTP)\n\n`;
    md += `**Description:** ${tool.description}\n\n`;
    md += parameterLines(tool.inputSchema);
  }
  return md;
}

function page(entries, surfaces) {
  const context = () => ({});
  let md = '# Compact Tools — MCP ABAP ADT\n\n';
  md +=
    'Generated from the built packages, not from source text: these are the tool\n';
  md += 'definitions a client receives.\n\n';
  md += `- Tools: ${entries.length}\n`;
  md += '- Read-only half: `@mcp-abap-adt/compact-readonly-entries`\n';
  md += '- Modifying half: `@mcp-abap-adt/compact-modify`\n';
  md +=
    '- Debugger verbs: `@mcp-abap-adt/compact`, served under `--set ro` and `--set rw` alike\n';
  md +=
    "- `HandlerSession`: `@mcp-abap-adt/lib`, in every compact binary with its transport's actions: on stdio (`mcp-abap-adt-compact`) `leftover_list` and `leftover_logoff`, the leftover sessions, in both sets; on `-compact-http` `open` and `close`, the long session\n";
  md +=
    '- `HandlerScript`: `@mcp-abap-adt/lib`, in every compact binary: its `run`, `stop`, `get` and `list` run and follow script runs where the host gave an owner of them, and its `run_get`, `run_list` and `run_discard` read the long reads called with `background: true` (without it a long read answers its result in the call), and a `HandlerProfileRun` called with `background: true`\n';
  md +=
    "- Batch mode: `HandlerBatch` of `@mcp-abap-adt/lib`, in every compact binary, on every transport. Every other tool's description, as the server lists it, ends with one sentence saying how a call of it behaves in batch mode: recordable, recordable for the arguments it names, or run outside batch mode; the descriptions on this page are the tools' own, without it ([Batch Mode](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/BATCH_MODE.md))\n";
  md +=
    '- Command: `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with `--set rw` serves every tool under Tools; with `--set ro` (the default) those that change no development object: the read-only half, the runs (`HandlerUnitTestRun`, `HandlerProfileSchedule`, `HandlerProfileRun`), the debugger, `HandlerBatch`, `HandlerScript` and `HandlerSession` (its `leftover_list` and `leftover_logoff`). The profile `full` shows the model all of them, `tiny` (the default) its scripts. `mcp-abap-adt-compact-http` serves the same without the leftover-session actions, with what [Streamable HTTP Binaries](#streamable-http-binaries) adds\n\n';
  md += '## How it works\n\n';
  md +=
    'One tool per OPERATION, with the object in `object_type`: `HandlerCreate` with\n';
  md += `\`object_type: "CLASS"\` rather than a \`CreateClass\` tool. ${entries.length} schemas instead of\n`;
  md +=
    "the object-oriented surface's hundreds, for a host that cannot select tools\n";
  md += 'per request.\n\n';
  md += '## Tools\n\n';
  for (const { half, entry } of entries) {
    const tool = entry.toolDefinition;
    md += `### ${tool.name}\n\n`;
    md +=
      half === 'debug'
        ? '**Half:** debugger tools of `@mcp-abap-adt/compact` (both sets)\n\n'
        : half === 'background'
          ? '**Half:** script runs and background runs of `@mcp-abap-adt/lib` (both sets)\n\n'
          : half === 'session'
            ? '**Half:** `HandlerSession` of `@mcp-abap-adt/lib`, as the stdio binaries serve it (the leftover sessions, in both sets); `-compact-http` serves its long session instead\n\n'
            : half === 'batch'
              ? '**Half:** batch mode of `@mcp-abap-adt/lib`, in every compact binary\n\n'
              : half === 'abapgit'
                ? '**Half:** abapGit tools of `@mcp-abap-adt/lib` (`HandlerAbapGitGet` in every compact binary, `HandlerAbapGit` under `--set rw` alone), always listed; a call on a system whose discovery does not list abapGit is refused `abapgit_not_served`\n\n'
                : half === 'readonly'
                  ? '**Half:** `@mcp-abap-adt/compact-readonly-entries`\n\n'
                  : half === 'data'
                    ? "**Half:** `@mcp-abap-adt/compact-readonly-entries` (`compactDataEntries`). **Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.\n\n"
                    : `**Half:** \`@mcp-abap-adt/compact-${half}\`\n\n`;
    md += `**Description:** ${tool.description}\n\n`;
    const available = tool.available_in
      ? [...tool.available_in].sort().join(', ')
      : 'all';
    md += `**Available in:** ${available}\n\n`;
    const parameters = parametersOf(tool.inputSchema);
    if (parameters.length === 0) {
      md += '**Parameters:** none\n\n';
      continue;
    }
    md += '**Parameters:**\n\n';
    for (const parameter of parameters) {
      md += `- \`${parameter.name}\`${parameter.required ? ' (required)' : ''} — ${parameter.description}\n`;
    }
    md += '\n';
    md += variantLines(tool);
  }
  void context;
  md += httpSection(surfaces);
  return md;
}

/**
 * The page for the compact tools the given modules export: the same entries
 * and surfaces whatever loaded them — the built packages here, the sources
 * in the test that pins this page (`httpToolDocs.test.ts`).
 */
function compactPage(modules) {
  const {
    readOnly,
    modify,
    debug,
    background,
    session,
    batch,
    abapGit,
    toolSet,
  } = modules;
  const context = () => ({});
  const entries = [
    ...readOnly
      .compactReadOnlyEntries(context)
      .map((entry) => ({ half: 'readonly', entry })),
    // The data tool (HandlerGetData), opt-in: documented, served only with
    // --enable-data-tools.
    ...readOnly.compactDataEntries().map((entry) => ({ half: 'data', entry })),
    ...modify
      .compactModifyEntries(context)
      .map((entry) => ({ half: 'modify', entry })),
    // The debugger tools live in lib (`src/lib/compact/debug`), served by
    // both compact sets.
    ...debug.compactDebugEntries().map((entry) => ({ half: 'debug', entry })),
    // The debugger batch beside them (`HandlerDebugBatch`).
    ...debug
      .compactDebugBatchEntries()
      .map((entry) => ({ half: 'debug', entry })),
    // HandlerScript lives in lib (`src/lib/compact/scriptRuns`), served by
    // both compact sets: the script runs and the background runs.
    ...background
      .compactScriptEntries('all')
      .map((entry) => ({ half: 'background', entry })),
    // HandlerSession lives in lib (`src/lib/compact/session`): its stdio
    // actions here, its HTTP ones in the Streamable HTTP section.
    ...session
      .compactSessionEntries(['leftover_list', 'leftover_logoff'])
      .map((entry) => ({ half: 'session', entry })),
    // Batch mode lives in lib (`src/lib/compact/batch`), served by every
    // compact binary.
    ...batch.compactBatchEntries().map((entry) => ({ half: 'batch', entry })),
    // abapGit lives in lib (`src/lib/compact/abapGit`): HandlerAbapGitGet in
    // every compact binary, HandlerAbapGit under --set rw; listed
    // where the system's discovery serves abapGit.
    ...abapGit
      .compactAbapGitEntries('all')
      .map((entry) => ({ half: 'abapgit', entry })),
  ];
  // The Streamable HTTP surface of both compact sets, from the registration
  // the HTTP server uses (lib's `streamableHttpSurface`).
  const { compactToolSetOf, compactReadOnlyToolSetOf, streamableHttpSurface } =
    toolSet;
  // Documented with the data tool served, as the pages list it.
  const documented = { dataTools: true };
  const surfaces = [
    streamableHttpSurface(
      compactToolSetOf({
        readOnly: readOnly.compactReadOnlyEntries,
        data: readOnly.compactDataEntries,
        modify: modify.compactModifyEntries,
      }),
      documented,
    ),
    streamableHttpSurface(
      compactReadOnlyToolSetOf({
        readOnly: readOnly.compactReadOnlyEntries,
        data: readOnly.compactDataEntries,
        run: modify.compactRunEntries,
      }),
      documented,
    ),
  ];
  return { count: entries.length, text: page(entries, surfaces) };
}

function main() {
  const debug = requireFresh(
    '.',
    path.join('lib', 'compact', 'debug', 'group.js'),
  );
  const { count, text } = compactPage({
    readOnly: requireFresh('compact-readonly-entries'),
    modify: requireFresh('compact-modify'),
    debug,
    background: requireFresh(
      '.',
      path.join('lib', 'compact', 'scriptRuns', 'group.js'),
    ),
    session: requireFresh(
      '.',
      path.join('lib', 'compact', 'session', 'group.js'),
    ),
    batch: requireFresh('.', path.join('lib', 'compact', 'batch', 'group.js')),
    abapGit: requireFresh(
      '.',
      path.join('lib', 'compact', 'abapGit', 'group.js'),
    ),
    toolSet: requireFresh('.', path.join('lib', 'toolSet.js')),
  });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text, 'utf8');
  console.log(`✅ ${count} compact tools documented: ${OUT}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`❌  ${error.message}`);
    process.exit(1);
  }
}

module.exports = { page, compactPage, parametersOf, httpSection };
