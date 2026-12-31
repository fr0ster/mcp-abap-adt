/**
 * @script dependency-graph
 * @description Builds the dependency graph of a corpus: which object uses
 * which; stores it in a session resource and returns its URI, with counts.
 * @input {
 *   "type": "object",
 *   "description": "Builds the dependency graph of a corpus: which object uses which, read from the code of its units and the declarations of its outlines — static method calls and attributes, NEW, CAST, CREATE OBJECT … TYPE, TYPE REF TO, CALL FUNCTION with a literal name, SUBMIT, PERFORM … IN PROGRAM, INCLUDE, INHERITING FROM and INTERFACES. Each member of a chain (CALL FUNCTION: a, b.) and each expression inside a string template counts. A static method call or attribute is written ZCL_X=>. INCLUDE counts outside the includes SAP writes for a group's function modules. A target held in a variable (a dynamic call, (lv_name)) and a name standing in any other string literal stay outside the edges; the statement's other names are edges. A reference to a built-in type (TYPE REF TO i) adds zero edges. A name reaches only an object of a type its statement allows (SUBMIT a program, INTERFACES an interface, ZCL_X=> a class or an interface). A local class's name adds zero class edges and hides a program or function of that name from zero edges. An enhancement implementation has an edge enhancement to what it changes, and a BAdI implementation an edge implementation to each of its classes; where it also uses that object by name, the one edge has both kinds and the sites. A function group's main program (SAPL…, /NS/SAPL… in a namespace) stands for its group, and a function module for the group whose outline names it, read whole or not. Use it for impact and order: what a change of an object may touch, what to read or transport together.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "The URI of the corpus index the corpus script answered (index_uri)."},
 *     "development": {"type": "string", "dataKind": "development", "description": "The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark."}
 *   },
 *   "required": ["index"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { uses }: each object that uses others, { object, uses: [{ object, kinds }] }; the sites of each use are in the graph. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The URIs of the graph and of its overview, and counts; not_in_edges the names the graph leaves out: those in string literals. The overview is JSON { corpus, index_uri, development?, not_in_edges, objects, incomplete_units, gaps }: each node of the graph with slice { uri, uses, used_by }, the URI of its slice and its edges counted; a slice (`<corpus> / dependency graph of <TYPE> <OBJECT>`) is JSON { object, node, uses, used_by, gaps? }, the edges from it and to it, each with at, its place among the graph's edges, gaps what the corpus could not read of it. Read the overview first, then the slice of the one object you need. not_stored where the store refused the graph whole for its bound of one resource (graph_not_stored, its words): graph_uri is then absent, the overview and the slices hold it all. The graph is JSON { corpus, index_uri, nodes, edges, incomplete_units, gaps }, an edge and its site in_development true in lines the development modified in a standard object, gaps what the corpus could not read, as its index lists it: an object named there is a node with unread true, not one outside; read it with HandlerResource read. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready. In the overview a node with zero uses and zero users has slice null; the overview and the slices hold the whole graph, so a reader reads the slices it needs. A slice the store refuses whole is stored in pieces (as where-used's record in pieces). In the graph a node read whole has its units by kind, counted, and a class or an interface its definition: { superclass, interfaces, public_methods }; incomplete_units the units the corpus read only in part, read as far as they go. A node is { id, type, name, in_corpus, unread? } (unread true for an object the corpus failed to read; id <TYPE> <NAME>, or the name alone where the code leaves a class and an interface apart untold); an edge is { from, to, kinds, sites }, each site a unit and its line; a site in lines the development modified in a standard object has in_development true, as its edge, while the object's node stays outside. Where the store refuses the whole graph, the run goes on and the overview says so too.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "graph_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "not_in_edges": {"type": "string"},
 *         "not_stored": {"type": "array"},
 *         "nodes": {"type": "integer"},
 *         "edges": {"type": "integer"},
 *         "gaps": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["overview_uri", "nodes", "edges", "gaps", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"uses": {"type": "array"}}, "required": ["uses"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Builds the dependency graph of a corpus: which object uses which, from the code of its units and their declarations.
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @route library
 * @set compact
 * @group analysis
 */

/** The analysis library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analysis/';

/** The uses the graph does not hold, said first in the answer and in the overview. */
const NOT_IN_EDGES = "a name that stands in a string literal is no edge, but for the module of a CALL FUNCTION 'NAME': a search of the source for the name finds those uses";

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
if (typeof args.index !== 'string') {
  throw new Error('index: the URI of a corpus index is required');
}

// ---- calls and resources -------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer as JSON. Throws on an error. */
async function call(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  return JSON.parse(textOf(answer));
}

async function readText(uri, key) {
  return (await call('HandlerResource', { action: 'read', uri }, key)).text;
}

/** Runs `work(item, key)` over `items` on keys 0..parallel-1; results in order. */
/**
 * Writes `text` as a session resource described `description` on `key`:
 * { uri }, or { refused } with the store's words where the store refuses it
 * for its bound of one resource (`resource_too_large`, the server operator's
 * to raise). Any other refusal is an error.
 */
async function storedAs(text, description, key) {
  const answer = await mcp.call('HandlerResource', { action: 'write', kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = textOf(answer);
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`HandlerResource write: ${words}`);
}

/** The gap of a whole graph the store refused: `held` names the resources that hold it instead. */
const notStoredGap = (what, refused, held) => ({
  code: 'graph_not_stored',
  message: `the ${what}, whole, is not stored: ${refused}; ${held} hold all of it`,
});

/** The gap of a piece of a record the store refused alone: it is left out. */
const pieceGap = (what, refused) => ({ code: 'piece_not_stored', message: `${what} is not stored: ${refused}; it is left out` });

/**
 * Stores `items`, the list `name` of a record, in pieces the store takes:
 * each `head` with `first` and `last` (places in the list, from 1) and its
 * items, as `textOf` writes it, halved where the store refuses it. Answers
 * { uris, gaps }: the pieces' URIs in order, and a gap for each item the
 * store refuses alone.
 */
async function storedPieces({ head, name, items, description, words = name, key, textOf = JSON.stringify }, first = 0) {
  const last = first + items.length;
  const written = await storedAs(textOf({ ...head, first: first + 1, last, [name]: items }), `${description}, ${words} ${first + 1} to ${last}`, key);
  if (written.uri !== undefined) return { uris: [written.uri], gaps: [] };
  if (items.length < 2) return { uris: [], gaps: [pieceGap(items.length === 0 ? description : `${description}, ${words} ${first + 1}`, written.refused)] };
  const half = Math.ceil(items.length / 2);
  const before = await storedPieces({ head, name, items: items.slice(0, half), description, words, key, textOf }, first);
  const after = await storedPieces({ head, name, items: items.slice(half), description, words, key, textOf }, first + half);
  return { uris: [...before.uris, ...after.uris], gaps: [...before.gaps, ...after.gaps] };
}

/**
 * Stores a record — `head` with each of `lists` ([name, items]) — whole, as
 * `text` (else as `textOf` writes it), where the store takes it; else each
 * list in pieces (`storedPieces`) and, in the record's place, the list of
 * its parts to read in order ({ description, parts, not_stored? }). Answers
 * { uri, gaps }: the gaps of what the store refused alone. Where it refuses
 * the list of parts too, the first part stands in its place, with a gap.
 */
async function storedRecord({ head, lists, description, key, textOf = JSON.stringify, text = textOf({ ...head, ...Object.fromEntries(lists) }) }) {
  const written = await storedAs(text, description, key);
  if (written.uri !== undefined) return { uri: written.uri, gaps: [] };
  const pieced = lists.filter(([, items]) => items.length > 0);
  const parts = [];
  const gaps = [];
  for (const [name, items] of pieced.length === 0 ? lists.slice(0, 1) : pieced) {
    const pieces = await storedPieces({ head, name, items, description, key, textOf });
    parts.push(...pieces.uris);
    gaps.push(...pieces.gaps);
  }
  const index = await storedAs(JSON.stringify({ description, parts, ...(gaps.length === 0 ? {} : { not_stored: gaps }) }), `${description}: its parts, read in order`, key);
  if (index.uri !== undefined) return { uri: index.uri, gaps };
  return { uri: parts[0], gaps: [...gaps, pieceGap(`the list of the parts of ${description}`, index.refused)] };
}

async function inLanes(items, work) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async (key) => {
    while (next < items.length) {
      const at = next;
      next += 1;
      results[at] = await work(items[at], key);
    }
  };
  const lanes = [];
  for (let key = 0; key < Math.min(parallel, items.length); key += 1) {
    lanes.push(lane(key));
  }
  await Promise.all(lanes);
  return results;
}

// ---- ABAP statements, read by plain code -------------------------------

const WORD_CHARS = new Set('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$%~!');
const isWordChar = (c) => WORD_CHARS.has(c);

/** The end of the string template opened at `start` (`|…|`, with `{ }` inside). */
function templateEnd(code, start) {
  let at = start + 1;
  let depth = 0;
  while (at < code.length) {
    const c = code[at];
    if (depth === 0) {
      if (c === '\\') at += 2;
      else if (c === '|') return at + 1;
      else {
        if (c === '{') depth += 1;
        at += 1;
      }
      continue;
    }
    if (c === '}') depth -= 1;
    else if (c === '{') depth += 1;
    else if (c === '|') {
      at = templateEnd(code, at);
      continue;
    } else if (c === "'" || c === '`') {
      at += 1;
      while (at < code.length && code[at] !== c) at += 1;
    }
    at += 1;
  }
  return code.length;
}

/** The ranges of the expressions a string template embeds (`{ … }`), from `start` to `end`. */
function embeddedRanges(code, start, end) {
  const ranges = [];
  let at = start + 1;
  while (at < end - 1) {
    const c = code[at];
    if (c === '\\') {
      at += 2;
    } else if (c === '{') {
      let depth = 1;
      let to = at + 1;
      while (to < end && depth > 0) {
        const d = code[to];
        if (d === '{') depth += 1;
        else if (d === '}') depth -= 1;
        else if (d === '|') {
          to = templateEnd(code, to);
          continue;
        } else if (d === "'" || d === '`') {
          to += 1;
          while (to < end && code[to] !== d) to += 1;
        }
        if (depth > 0) to += 1;
      }
      ranges.push([at + 1, to]);
      at = to + 1;
    } else {
      at += 1;
    }
  }
  return ranges;
}

/**
 * The word that ends the code after the statement `tokens` where that code is
 * no ABAP: native SQL, and the body of a method written in the language of
 * the database; undefined for any other statement.
 */
function foreignEnd(tokens) {
  const is = (at, v) => tokens[at]?.word === true && tokens[at].v === v;
  if (is(0, 'EXEC') && is(1, 'SQL')) return 'ENDEXEC';
  return is(0, 'METHOD') && tokens.some((_token, at) => is(at, 'BY') && is(at + 1, 'DATABASE')) ? 'ENDMETHOD' : undefined;
}

/**
 * Where the code from `at` on that is no ABAP ends: at the first line that
 * opens with the word `closer` outside a comment, a literal or a quoted name
 * of that code, or where it closes the line `at` is in; the end of `code`
 * without one.
 */
function foreignUpTo(code, at, closer) {
  const own = code.indexOf('\n', at);
  const rest = code.slice(at, own === -1 ? code.length : own).trimEnd();
  if (rest.toUpperCase().endsWith(`${closer}.`)) return at + rest.length - closer.length - 1;
  if (own === -1) return code.length;
  /** Where the text from `from` on runs until the first `end` (with it): the end of `code` without one. */
  const past = (from, end) => {
    const found = code.indexOf(end, from);
    return found === -1 ? code.length : found + end.length;
  };
  // From the next line on: a line opening with `closer` ends it, outside a
  // comment (`--` to the line's end, `/* … */`), a literal or a quoted name
  // (a doubled quote stays inside).
  let lineStart = true;
  let to = own + 1;
  while (to < code.length) {
    const c = code[to];
    if (c === '\n') {
      lineStart = true;
      to += 1;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      to += 1;
      continue;
    }
    if (lineStart) {
      const after = to + closer.length;
      if (code.slice(to, after).toUpperCase() === closer && !isWordChar(code[after] ?? '')) return to;
    }
    lineStart = false;
    if (c === '-' && code[to + 1] === '-') to = past(to, '\n') - 1;
    else if (c === '/' && code[to + 1] === '*') to = past(to + 2, '*/');
    else if (c === "'" || c === '"') {
      to += 1;
      while (to < code.length && (code[to] !== c || code[to + 1] === c)) to += code[to] === c ? 2 : 1;
      to += 1;
    } else to += 1;
  }
  return code.length;
}

/**
 * The tokens of `code`, whose first line is `firstLine`: each { v (the
 * upper-case value), raw, line, glued (no space before it), word?,
 * literal?, embedded? }; a period is a token `.`. Comments are dropped; a
 * string template is one literal, followed by the tokens of the expressions
 * it embeds, each marked embedded. Code that is no ABAP (`foreignEnd`) gives
 * none: the statement that ends it comes next.
 */
function tokensOf(code, firstLine) {
  const out = [];
  let at = 0;
  let line = firstLine;
  let lineStart = 0;
  let spaced = true;
  /** Where the tokens of the statement now read begin. */
  let opened = 0;
  const push = (token) => {
    token.glued = !spaced;
    out.push(token);
    spaced = false;
  };
  const linesIn = (from, to) => {
    let count = 0;
    for (let i = from; i < to; i += 1) if (code[i] === '\n') count += 1;
    return count;
  };
  while (at < code.length) {
    const c = code[at];
    if (c === '\n') {
      line += 1;
      at += 1;
      lineStart = at;
      spaced = true;
    } else if (c <= ' ') {
      at += 1;
      spaced = true;
    } else if (c === '"' || (c === '*' && at === lineStart)) {
      const end = code.indexOf('\n', at);
      at = end === -1 ? code.length : end;
      spaced = true;
    } else if (c === "'" || c === '`') {
      let to = at + 1;
      let value = '';
      while (to < code.length) {
        if (code[to] === c) {
          if (code[to + 1] !== c) break;
          to += 1;
        }
        value += code[to];
        to += 1;
      }
      push({ v: value, raw: code.slice(at, to + 1), line, literal: true });
      line += linesIn(at, to);
      at = to + 1;
    } else if (c === '|') {
      const to = templateEnd(code, at);
      push({ v: '', raw: code.slice(at, to), line, literal: true });
      for (const [from, end] of embeddedRanges(code, at, to)) {
        for (const token of tokensOf(code.slice(from, end), line + linesIn(at, from))) {
          out.push({ ...token, embedded: true });
        }
      }
      line += linesIn(at, to);
      at = to;
      spaced = true;
    } else if (isWordChar(c) || (c === '/' && isWordChar(code[at + 1] ?? ''))) {
      let to = at + 1;
      while (to < code.length) {
        const d = code[to];
        if (isWordChar(d) || d === '/') to += 1;
        else if (d === '-' && isWordChar(code[to + 1] ?? '')) to += 1;
        else break;
      }
      const raw = code.slice(at, to);
      push({ v: raw.toUpperCase(), raw, line, word: true });
      at = to;
    } else if ((c === '=' || c === '-') && code[at + 1] === '>') {
      push({ v: `${c}>`, raw: `${c}>`, line });
      at += 2;
    } else {
      push({ v: c, raw: c, line });
      at += 1;
      if (c !== '.') continue;
      const closer = foreignEnd(out.slice(opened));
      opened = out.length;
      if (closer === undefined) continue;
      const to = foreignUpTo(code, at, closer);
      line += linesIn(at, to);
      at = to;
      spaced = true;
    }
  }
  return out;
}

/**
 * A statement of `tokens`: its tokens, the line of its first token and its
 * text as written — a template's expressions once, inside the template.
 */
function statementOf(tokens) {
  const text = tokens
    .filter((token) => !token.embedded)
    .map((token, i) => (i === 0 || token.glued ? '' : ' ') + token.raw)
    .join('');
  return { tokens, line: tokens[0].line, text };
}

/**
 * The statements of `code`, one per period; a chain (`A: b, c.`) gives one
 * statement per member, each the prefix and the member (`A b`, `A c`), on
 * the member's line.
 */
function statementsOf(code) {
  const statements = [];
  let tokens = [];
  const end = () => {
    if (tokens.length === 0) return;
    const colon = tokens.findIndex((token) => !token.literal && token.v === ':');
    if (colon === -1) {
      statements.push(statementOf(tokens));
    } else {
      const prefix = tokens.slice(0, colon);
      let member = [];
      let depth = 0;
      const close = () => {
        if (member.length > 0) {
          const [first, ...rest] = member;
          statements.push({
            ...statementOf([...prefix, { ...first, glued: false }, ...rest]),
            line: first.line,
          });
        }
        member = [];
      };
      for (const token of tokens.slice(colon + 1)) {
        if (!token.literal && token.v === '(') depth += 1;
        if (!token.literal && token.v === ')') depth -= 1;
        if (depth === 0 && !token.literal && token.v === ',') close();
        else member.push(token);
      }
      close();
    }
    tokens = [];
  };
  for (const token of tokensOf(code, 1)) {
    if (!token.literal && !token.word && token.v === '.') end();
    else tokens.push(token);
  }
  end();
  return statements;
}

// ---- the corpus ---------------------------------------------------------------

/** The upper-case word at `at`, or undefined for anything else. */
const word = (tokens, at) => (tokens[at]?.word ? tokens[at].v : undefined);

/** An object's node id: its main type and name. */
const objectId = (type, name) => `${type.slice(0, 4)} ${name}`;

/**
 * The bare code of a unit's resource: its lines without their numbers
 * (`196: code`) and without the lines that name an include (`## <include>`).
 * Where a line of it stands, the unit's `segments` tell (`placeOf`).
 */
function bareCode(stored) {
  return stored
    .split('\n')
    .filter((line) => !line.startsWith('## '))
    .map((line) => line.slice(line.indexOf(': ') + 2))
    .join('\n');
}

/** Where line `line` of a unit stands: its include and the line there. */
function placeOf(segments, line) {
  for (const segment of segments) {
    const offset = line - segment.unit_line;
    if (offset >= 0 && segment.first_line !== null && segment.first_line + offset <= segment.last_line) {
      return { include: segment.include, include_line: segment.first_line + offset };
    }
  }
  return {};
}

const index = JSON.parse(await readText(args.index, 0));
/** With development: the development the nodes are judged by, as its resource keeps it. */
let graphDevelopment;
if (args.development !== undefined) {
  const read = JSON.parse(await readText(String(args.development), 0));
  graphDevelopment = read.development;
  if (graphDevelopment === undefined || graphDevelopment === null) {
    throw new Error(`${args.development}: this resource names no development`);
  }
  const packages = new Set(graphDevelopment.packages);
  const requested = new Set(graphDevelopment.requested);
  const namespace = graphDevelopment.namespace ?? undefined;
  for (const object of index.objects) {
    // A modification or an enhancement is the development's change: its mark stays.
    if (object.kind !== undefined) continue;
    object.in_development =
      (typeof object.package === 'string' && packages.has(object.package.toUpperCase())) ||
      (namespace !== undefined &&
        object.object_name.startsWith(namespace) &&
        requested.has(`${object.object_type} ${object.object_name}`));
  }
}
/** The lines of standard sources the development modified, by the include as the units name it: [first, last] each. */
const modifiedLines = new Map();
for (const object of index.objects) {
  for (const block of object.modifications ?? []) {
    for (const { include, first_line, last_line } of block.held_by) modifiedLines.set(include, [...(modifiedLines.get(include) ?? []), [first_line, last_line]]);
  }
}
/** Whether line `line` of `include` is the development's in a standard object. */
const isModified = (include, line) => (modifiedLines.get(include) ?? []).some(([first, last]) => first <= line && line <= last);

/** Each object's resource: its outline, its declarations and its units. */
const objectData = await inLanes(index.objects, async (object, key) =>
  JSON.parse(await readText(object.uri, key)),
);
/** Every unit of the corpus, each with its resource's URI. */
const units = objectData.flatMap((data) => data.units);
/** The units the corpus could not read whole: analysed as read, and listed. */
const incompleteUnits = units.filter((unit) => !unit.complete).map((unit) => unit.unit);
/** What the corpus could not read, as its index lists it: a target among them is no object outside. */
const gaps = index.gaps ?? [];
/**
 * What the corpus could not read, by the node id of the object a gap names:
 * one not read at all, or parts of one that was. An object the corpus
 * looked up by name alone and did not get is in `unresolvedNames`.
 */
const gapsOf = new Map();
const unresolvedNames = new Map();
for (const gap of gaps) {
  if (typeof gap.object_type === 'string' && typeof gap.object_name === 'string') {
    const id = objectId(gap.object_type, gap.object_name);
    gapsOf.set(id, [...(gapsOf.get(id) ?? []), gap]);
  } else if (typeof gap.name === 'string') {
    unresolvedNames.set(gap.name, gap);
  }
}

// ---- what a statement uses ------------------------------------------------

/** Names that are never another object. */
const NOT_OBJECTS = new Set(['ME', 'SUPER', 'DATA', 'OBJECT']);

/** The include an INCLUDE statement names, whole (`BILA&I01`, `/NS/X`, `<ICON>`); undefined for any other statement. */
function includedIn(tokens) {
  if (word(tokens, 0) !== 'INCLUDE' || ['TYPE', 'STRUCTURE'].includes(word(tokens, 1))) return undefined;
  if (word(tokens, 1) === undefined && tokens[1]?.v !== '<') return undefined;
  let name = tokens[1].raw;
  for (let at = 2; tokens[at]?.glued; at += 1) name += tokens[at].raw;
  return name.toUpperCase();
}

/**
 * The names `text` declares of its own: its classes and interfaces, and the
 * types of TYPES (not a structure's components). One declared elsewhere
 * (LOAD, DEFERRED PUBLIC) is none.
 */
function declaredIn(text) {
  const names = [];
  let depth = 0;
  for (const { tokens } of statementsOf(text)) {
    const [first, second] = [word(tokens, 0), word(tokens, 1)];
    if (second === undefined) continue;
    const has = (wanted) => tokens.some((_token, at) => at > 1 && word(tokens, at) === wanted);
    if ((first === 'CLASS' && word(tokens, 2) === 'DEFINITION') || first === 'INTERFACE') {
      if (!has('LOAD') && !(has('DEFERRED') && has('PUBLIC'))) names.push(second);
    } else if (first === 'TYPES') {
      const part = word(tokens, 2) === 'OF' ? second : undefined;
      if (part === 'END') depth -= 1;
      else if (depth === 0) names.push(part === 'BEGIN' ? (word(tokens, 3) ?? second) : second);
      if (part === 'BEGIN') depth += 1;
    }
  }
  return names;
}

/**
 * What the definition of the class or interface `name` in `text` states of
 * it: its superclass, its interfaces and its public methods — an
 * interface's are all public —; undefined where `text` holds none.
 */
function definitionIn(text, name) {
  let found;
  let shown = false;
  for (const { tokens } of statementsOf(text)) {
    const [first, second, third] = [word(tokens, 0), word(tokens, 1), word(tokens, 2)];
    const has = (wanted) => tokens.some((_token, at) => word(tokens, at) === wanted);
    if (second === name && !has('LOAD') && !has('DEFERRED') && ((first === 'CLASS' && third === 'DEFINITION') || first === 'INTERFACE')) {
      const from = tokens.findIndex((_token, at) => word(tokens, at) === 'INHERITING');
      found = { superclass: from === -1 ? null : (word(tokens, from + 2) ?? null), interfaces: [], public_methods: [] };
      shown = first === 'INTERFACE';
    } else if (found === undefined) continue;
    else if (second === 'SECTION') shown = first === 'PUBLIC';
    else if (first === 'INTERFACES' && second !== undefined) found.interfaces.push(second);
    else if ((first === 'METHODS' || first === 'CLASS-METHODS') && second !== undefined && shown) found.public_methods.push(second);
  }
  return found;
}

/** Whether the word at `at` is joined to a macro's placeholder (`cl_&1`): no name of anything. */
const isOpen = (tokens, at) =>
  (tokens[at - 1]?.v === '&' && tokens[at].glued) || (tokens[at + 1]?.v === '&' && tokens[at + 1].glued);

/**
 * The objects a statement names, each { kind, name, line }: only names
 * written in the code. A name held in a variable — the dynamic part of a
 * dynamic call, `(lv_name)` — is none; the statement's other names are.
 */
function usesOf(tokens) {
  const uses = [];
  const use = (kind, at) => {
    const name = word(tokens, at);
    if (name !== undefined && !isOpen(tokens, at)) uses.push({ kind, name, line: tokens[at].line });
  };
  const [first, second] = [word(tokens, 0), word(tokens, 1)];
  if (first === 'CALL' && second === 'FUNCTION' && tokens[2]?.literal && !tokens[2].v.includes('&')) {
    uses.push({ kind: 'function', name: tokens[2].v.toUpperCase(), line: tokens[2].line });
  }
  if (first === 'SUBMIT') use('submit', 1);
  const included = includedIn(tokens);
  if (included !== undefined) uses.push({ kind: 'include', name: included, line: tokens[1].line });
  if (first === 'PERFORM' && second !== undefined) {
    if (tokens[2]?.v === '(' && tokens[2].glued && tokens[4]?.v === ')') use('perform', 3);
    for (let at = 2; at < tokens.length; at += 1) {
      if (word(tokens, at) === 'IN' && word(tokens, at + 1) === 'PROGRAM') use('perform', at + 2);
    }
  }
  if (first === 'INTERFACES') use('interface', 1);
  if (first === 'CREATE' && second === 'OBJECT') {
    for (let at = 3; at < tokens.length; at += 1) {
      if (word(tokens, at) === 'TYPE') {
        use('create-object', at + 1);
        break;
      }
    }
  }
  for (let at = 0; at < tokens.length; at += 1) {
    const v = word(tokens, at);
    if (v !== undefined && tokens[at + 1]?.v === '=>' && tokens[at + 1].glued && word(tokens, at + 2) !== undefined) {
      const before = tokens[at - 1]?.v;
      if (before !== '=>' && before !== '->') use('static', at);
    }
    if ((v === 'NEW' || v === 'CAST') && tokens[at + 2]?.v === '(' && tokens[at + 2].glued) {
      use(v === 'NEW' ? 'new' : 'cast', at + 1);
    }
    if (v === 'TYPE' && word(tokens, at + 1) === 'REF' && word(tokens, at + 2) === 'TO') {
      use('type-ref', at + 3);
    }
    if (v === 'INHERITING' && word(tokens, at + 1) === 'FROM') use('inherits', at + 2);
  }
  return uses;
}

/** The kinds of use a local class or interface of the object may answer: never a program or a function. */
const CLASS_KINDS = new Set(['static', 'new', 'cast', 'type-ref', 'create-object', 'inherits', 'interface']);
/** The built-in types: what a reference or NEW names with one is a data reference, no class. */
const BUILT_IN_TYPES = new Set([
  'ANY', 'B', 'C', 'CLIKE', 'CSEQUENCE', 'D', 'DATA', 'DECFLOAT', 'DECFLOAT16', 'DECFLOAT34', 'F', 'I', 'INT8', 'N', 'NUMERIC',
  'P', 'S', 'SIMPLE', 'STRING', 'T', 'TABLE', 'UTCLONG', 'X', 'XSEQUENCE', 'XSTRING',
]);

/** The main types a use of each kind may reach, in order; the first names an object outside the corpus. */
const KIND_TYPES = {
  function: ['FUNC'],
  submit: ['PROG'],
  perform: ['PROG'],
  include: ['PROG'],
  inherits: ['CLAS'],
  interface: ['INTF'],
};
const CLASS_OR_INTERFACE = ['CLAS', 'INTF'];

// ---- the graph ----------------------------------------------------------------

const nodes = new Map();
for (const object of index.objects) {
  const id = objectId(object.object_type, object.object_name);
  // A standard object the development modifies is outside it: the lines it modified are marked on the edges.
  const modified = object.kind === 'modification';
  if (modified && nodes.has(id)) continue;
  nodes.set(id, {
    id,
    type: object.object_type.slice(0, 4),
    name: object.object_name,
    in_corpus: true,
    in_development: modified ? false : object.in_development === undefined ? true : object.in_development,
    boundary: object.boundary === true,
  });
}
/** A function module → its function group's node: the outline of each group of the corpus names its modules, one whose code was not read too. */
const functionOwners = new Map();
index.objects.forEach((object, at) => {
  if (object.object_type !== 'FUGR/F') return;
  for (const element of objectData[at].elements) {
    if (element.type.endsWith('/FF')) {
      functionOwners.set(element.name.toUpperCase(), nodes.get(objectId(object.object_type, object.object_name)));
    }
  }
});

const outlines = index.objects.map((object, at) => ({ object, outline: objectData[at] }));
const texts = await inLanes(units, async (unit, key) => ({
  unit,
  text: bareCode(await readText(unit.uri, key)),
}));

/** The names local to each object (its local classes, interfaces and the like), by object id. */
const localNames = new Map();
for (const { object, outline } of outlines) {
  const names = new Set();
  for (const element of outline.elements) {
    for (const scope of element.scope) names.add(scope.toUpperCase());
  }
  const id = objectId(object.object_type, object.object_name);
  for (const { unit, text } of texts) {
    if (objectId(unit.object_type, unit.object_name) !== id) continue;
    for (const name of declaredIn(text)) names.add(name);
  }
  names.delete(object.object_name);
  localNames.set(id, names);
}

/** The includes that hold the function modules of each group, by object id. */
const moduleIncludes = new Map(
  outlines.map(({ object, outline }) => [objectId(object.object_type, object.object_name), new Set(outline.module_includes ?? [])]),
);

/** The function group whose main program `name` is — SAPL<group>, /NS/SAPL<group> in a namespace —, or undefined for another program. */
function groupOfProgram(name) {
  const cut = name.lastIndexOf('/') + 1;
  const own = name.slice(cut);
  return own.startsWith('SAPL') && own.length > 4 ? name.slice(0, cut) + own.slice(4) : undefined;
}

/** Whether the corpus wanted the object `id` and could not read it: no object outside. */
const isUnread = (id) => nodes.get(id)?.in_corpus !== true && gapsOf.has(id);

/** The node `id` of an object not in the corpus, made once; `unread` where the corpus could not read it. */
function notInCorpus(id, fields, unread) {
  if (!nodes.has(id)) nodes.set(id, { id, ...fields, in_corpus: false, ...(unread ? { unread: true } : {}) });
  return nodes.get(id);
}

/** The node a use of `name` by `kind` reaches: an object of a type the use permits. */
function target(kind, name) {
  if (kind === 'function') {
    const owner = functionOwners.get(name);
    if (owner !== undefined) return owner;
  }
  if (kind === 'perform') {
    const group = nodes.get(`FUGR ${groupOfProgram(name)}`);
    if (group?.in_corpus) return group;
  }
  const types = KIND_TYPES[kind] ?? CLASS_OR_INTERFACE;
  for (const type of types) {
    const found = nodes.get(`${type} ${name}`);
    if (found?.in_corpus) return found;
  }
  for (const type of types) {
    if (isUnread(`${type} ${name}`)) return notInCorpus(`${type} ${name}`, { type, name }, true);
  }
  const group = kind === 'perform' ? groupOfProgram(name) : undefined;
  if (group !== undefined && isUnread(`FUGR ${group}`)) return notInCorpus(`FUGR ${group}`, { type: 'FUGR', name: group }, true);
  const type = KIND_TYPES[kind]?.[0] ?? null;
  // A class, an interface and a function module the corpus looked for by name.
  const looked = types !== KIND_TYPES.submit && types !== KIND_TYPES.perform && types !== KIND_TYPES.include;
  return notInCorpus(type === null ? name : `${type} ${name}`, { type, name }, looked && unresolvedNames.has(name));
}

const edges = new Map();
/** The edge between two nodes, made once, `kind` among its kinds: an object may use another in more than one way. */
function edgeOf(from, to, kind) {
  const key = `${from}\n${to}`;
  const edge = edges.get(key) ?? { from, to, kinds: [], sites: [] };
  if (!edge.kinds.includes(kind)) edge.kinds.push(kind);
  edges.set(key, edge);
  return edge;
}

/** The object whose code the source code plug-in `unit` is part of, by its id: where it runs; undefined for any other unit. */
const hostOf = (unit) => {
  const host = unit.hooks?.[0]?.object;
  return host === undefined ? undefined : objectId(host.slice(0, host.indexOf(' ')), host.slice(host.indexOf(' ') + 1));
};

function addUses(fromId, site, text, segments, hostId = undefined) {
  const from = nodes.get(fromId);
  // A plug-in sees the local classes and types of the code it stands in.
  const local = new Set([...(localNames.get(fromId) ?? []), ...(localNames.get(hostId) ?? [])]);
  for (const statement of statementsOf(text)) {
    for (const used of usesOf(statement.tokens)) {
      if (NOT_OBJECTS.has(used.name)) continue;
      if (CLASS_KINDS.has(used.kind) && (local.has(used.name) || BUILT_IN_TYPES.has(used.name))) continue;
      // The includes SAP writes for a group's function modules are its own code, the modules.
      if (used.kind === 'include' && moduleIncludes.get(fromId)?.has(used.name)) continue;
      const to = target(used.kind, used.name);
      if (to === from) continue;
      const place = placeOf(segments, used.line);
      const own = isModified(place.include, place.include_line) ? { in_development: true } : {};
      Object.assign(edgeOf(from.id, to.id, used.kind), own).sites.push({ unit: site, line: used.line, ...place, ...own });
    }
  }
}

for (const { object, outline } of outlines) {
  // An object outside the development is an edge's end: its own uses are not followed.
  if (object.boundary) continue;
  const id = objectId(object.object_type, object.object_name);
  // One a declarations unit holds is read there.
  const held = outline.units.filter((unit) => unit.level === 'declarations').flatMap((unit) => unit.segments);
  const isHeld = ({ include, first_line }) =>
    held.some((segment) => segment.include === include && segment.first_line <= first_line && first_line <= segment.last_line);
  for (const declaration of outline.declarations) {
    if (declaration.first_line !== null && isHeld(declaration)) continue;
    addUses(id, `${id} / declarations`, declaration.text, [
      {
        include: declaration.include,
        first_line: declaration.first_line,
        last_line: declaration.first_line === null ? null : declaration.first_line + declaration.text.split('\n').length - 1,
        unit_line: 1,
      },
    ]);
  }
}
for (const { unit, text } of texts) {
  const node = nodes.get(objectId(unit.object_type, unit.object_name));
  node.units ??= {};
  node.units[unit.level] = (node.units[unit.level] ?? 0) + 1;
  // A class's and an interface's own definition is in the code outside its units.
  if (unit.level === 'declarations' && (node.type === 'CLAS' || node.type === 'INTF')) {
    const definition = definitionIn(text, node.name);
    if (definition !== undefined) node.definition = definition;
  }
  addUses(objectId(unit.object_type, unit.object_name), unit.unit, text, unit.segments, hostOf(unit));
}

// A class's methods of its interfaces are public too, as its units name them.
for (const unit of units) {
  const definition = unit.level === 'method' ? nodes.get(objectId(unit.object_type, unit.object_name)).definition : undefined;
  if (definition === undefined || unit.class !== unit.object_name || !unit.name.includes('~')) continue;
  if (!definition.public_methods.includes(unit.name)) definition.public_methods.push(unit.name);
}

// An enhancement implementation hooks a standard object: the edge between them.
for (const object of index.objects) {
  if (object.kind !== 'enhancement' || typeof object.changes !== 'string') continue;
  const cut = object.changes.indexOf(' ');
  const type = object.changes.slice(0, cut);
  const name = object.changes.slice(cut + 1);
  const to = objectId(type, name);
  notInCorpus(to, { type: type.slice(0, 4), name, in_development: false, boundary: true }, isUnread(to));
  const from = objectId(object.object_type, object.object_name);
  edgeOf(from, to, 'enhancement');
}
// A BAdI implementation is implemented by its classes: the edge to each.
for (const object of index.objects) {
  if (object.kind !== 'enhancement' || !Array.isArray(object.implementation)) continue;
  const from = objectId(object.object_type, object.object_name);
  for (const implementation of object.implementation) {
    const cut = implementation.indexOf(' ');
    const to = objectId(implementation.slice(0, cut), implementation.slice(cut + 1));
    notInCorpus(to, { type: to.slice(0, 4), name: implementation.slice(cut + 1), in_development: true, boundary: false }, isUnread(to));
    edgeOf(from, to, 'implementation');
  }
}

const graph = {
  corpus: index.corpus,
  index_uri: args.index,
  ...(graphDevelopment === undefined ? {} : { development: graphDevelopment }),
  nodes: [...nodes.values()],
  edges: [...edges.values()],
  incomplete_units: incompleteUnits,
  gaps,
};
const saved = await storedAs(JSON.stringify(graph), `${index.corpus} / dependency graph`, 0);
/** Where the graph is stored whole: its URI, for each resource that names it. */
const whole = saved.uri === undefined ? {} : { graph_uri: saved.uri };
/** The gaps of a graph not stored whole, and of each piece of a slice the store refused alone. */
const notStored = saved.refused === undefined ? [] : [notStoredGap('dependency graph', saved.refused, 'its overview and its slices, each object with its own,')];

// The overview-first navigation: one resource per object — the edges from
// it and to it — and an overview of every node with the URI of its slice,
// so no reader needs the graph whole.
const slices = new Map(graph.nodes.map((node) => [node.id, { object: node.id, node, uses: [], used_by: [] }]));
graph.edges.forEach((edge, at) => {
  slices.get(edge.from).uses.push({ at, ...edge });
  slices.get(edge.to).used_by.push({ at, ...edge });
});
const sliceList = [...slices.values()].filter((slice) => slice.uses.length + slice.used_by.length > 0);
// A slice the store refuses whole is stored in pieces.
const sliceUris = await inLanes(sliceList, async (slice, key) => {
  const own = gapsOf.has(slice.object) ? { gaps: gapsOf.get(slice.object) } : {};
  const { uses, used_by, ...rest } = slice;
  const saved = await storedRecord({
    head: { corpus: index.corpus, ...whole, ...rest, ...own },
    lists: [['uses', uses], ['used_by', used_by]],
    text: JSON.stringify({ corpus: index.corpus, ...whole, ...slice, ...own }),
    description: `${index.corpus} / dependency graph of ${slice.object}: what it uses and what uses it`,
    key,
  });
  notStored.push(...saved.gaps);
  return saved.uri;
});
const sliceAt = new Map(sliceList.map((slice, at) => [slice.object, { uri: sliceUris[at], uses: slice.uses.length, used_by: slice.used_by.length }]));
const overview = await call(
  'HandlerResource',
  {
    action: 'write',
    kind: 'transfer',
    text: JSON.stringify({
      corpus: index.corpus,
      index_uri: args.index,
      ...(graphDevelopment === undefined ? {} : { development: graphDevelopment }),
      ...whole,
      ...(notStored.length === 0 ? {} : { not_stored: notStored }),
      not_in_edges: NOT_IN_EDGES,
      objects: graph.nodes.map((node) => ({ ...node, slice: sliceAt.get(node.id) ?? null })),
      incomplete_units: incompleteUnits,
      gaps: gaps.length,
    }),
    description: `${index.corpus} / dependency graph overview: each object with the URI of what it uses and what uses it`,
    mime_type: 'application/json',
  },
  0,
);

/**
 * What was not read, for the head of the answer: each kind of gap once,
 * `{ what, why }`, `what` naming all it concerns; where one kind has several
 * reasons `why` is the first, and the gaps stored with the result hold each.
 */
function unreadInAnswer(gaps) {
  const kinds = new Map();
  for (const gap of gaps) {
    if (!kinds.has(gap.code)) kinds.set(gap.code, { of: new Set(), reasons: new Set() });
    const { of, reasons } = kinds.get(gap.code);
    const name = gap.object_name ?? gap.name ?? (gap.package === undefined ? gap.transport : `package ${gap.package}`);
    const named = gap.target ?? gap.object ?? [gap.object_type, name].filter((each) => each !== undefined && each !== null).join(' ');
    if (named !== '') of.add([named, gap.user ?? gap.part].filter((each) => each !== undefined && each !== null).join(' / '));
    reasons.add(gap.message);
  }
  return [...kinds].map(([code, { of, reasons }]) => ({
    what: `not read or not known: ${of.size === 0 ? code.split('_').join(' ') : [...of].join(', ')}`,
    why: `${[...reasons][0]}${reasons.size === 1 ? '' : ` (the first of ${reasons.size} reasons)`}`,
  }));
}

/** The uses, short: each object with what it uses and how. */
const usesBy = new Map();
for (const { from, to, kinds } of graph.edges) usesBy.set(from, [...(usesBy.get(from) ?? []), { object: to, kinds }]);
const usesOfObjects = [...usesBy].map(([object, uses]) => ({ object, uses }));

// The answer: what was not read first, then the facts and where the parts are, beside the data (README, "What a script answers").
const unread = unreadInAnswer(gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    not_in_edges: NOT_IN_EDGES,
    ...whole,
    overview_uri: overview.uri,
    ...(notStored.length === 0 ? {} : { not_stored: notStored }),
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    gaps: gaps.length,
    routes: ['library'],
    resources: [
      {
        uri: overview.uri,
        holds: `the dependency graph overview: its ${graph.nodes.length} objects, each with its uses and users counted and the URI of its slice — the uses from it and to it, with their kinds and sites`,
      },
      ...(saved.uri === undefined
        ? []
        : [
            {
              uri: saved.uri,
              holds: `the dependency graph, whole: ${graph.nodes.length} objects, ${graph.edges.length} uses between them, each with its kinds and sites, and the ${gaps.length} gaps of the corpus, code it could not read`,
            },
          ]),
    ],
    next: [
      { read: overview.uri, for: 'which object uses which: read it, then the slice of the one object you need (what it uses, what uses it), not the whole graph' },
      {
        run: `${LIBRARY}excerpt.js`,
        args: { index: args.index, take: [{ unit: '<a unit id it names>' }] },
        for: 'the lines of a unit it names, each with its include and line, from the corpus — instead of reading the code again',
      },
    ],
  },
  data: { uses: usesOfObjects },
};
