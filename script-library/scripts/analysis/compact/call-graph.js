/**
 * @script call-graph
 * @description Builds the call graph of a corpus: which unit calls which;
 * stores it in session resources and returns the URIs of the graph and its
 * overview, with counts.
 * @input {
 *   "type": "object",
 *   "description": "Builds the call graph of a corpus: which unit calls which — PERFORM, CALL FUNCTION with a literal name, static method calls and the calls of a class's own methods — read from the code of its units — and a report's GET <node> event fed by its logical database's PUT_<node> form. A target held in a variable (a dynamic call) is no edge; a call through an instance reference is listed as unresolved. PERFORM counts in the same program or IN PROGRAM; static method calls as ZCL_X=>M( ) and CALL METHOD; a class's own methods as M( ) and me->M( ) — in each member of a chain and each expression inside a string template. The GET <node> edge has the kind logical-database, to the program the corpus read from the report's metadata. A call through an instance reference (lo_x->M( )) is unresolved, as its class is known at run time alone; the dynamic part of a call, a name held in a variable ((lv_name)), stays outside the edges, the statement's other calls are edges. A chain member's call is at the member's own line. A static method a class inherits is the one of the nearest superclass in the corpus that has it; where the superclasses lead out of the corpus first, the node has implementation null and searched_to, the class the search ended at, so its implementer stays open. Use it to follow a flow through the code, or to find what reaches a unit.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "The URI of the corpus index the corpus script answered (index_uri)."},
 *     "development": {"type": "string", "dataKind": "development", "description": "The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark."}
 *   },
 *   "required": ["index"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { calls }: each unit that calls others, { unit, calls: [<unit>, …] }; the place of each call and the unresolved ones are in the graph. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The URIs of the graph and of its overview, and counts; not_stored where the store refused the graph whole for its bound of one resource (graph_not_stored, its words): graph_uri is then absent and the overview and the slices hold the graph, each object's part. The overview is small: each object of the corpus with its units, calls and callers counted and the URI of its slice, gaps the number of its parts not read; unread, the objects it calls that the corpus could not read, each with its slice and its gaps; and outside_uri, the objects it calls outside the corpus, each with its slice (`<corpus> / call graph of <TYPE> <OBJECT>`: JSON { object, units, calls, called_by, unread?, gaps? }, its calls and the calls to it, unresolved ones and those to an unread target marked, gaps what was not read of it and of what it calls) — read it first, then one slice. The graph is JSON { corpus, index_uri, nodes, edges, unresolved, incomplete_units, gaps }, whole: each edge { from, to, kind, sites } with the line, the include and the line there of each call, in_development true on one in lines the development modified in a standard object, a node with implementation null for an inherited method whose class is not in the corpus, and gaps what the corpus could not read, as its index lists it: a target named there is a node with unread true, not one outside; read it with HandlerResource read. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready. A slice also holds nodes, its units as the graph records them (implementation, searched_to and the other members of a node); every object with a unit has its slice, one whose units call nothing and have zero callers too. Who calls X is one read of X's slice. A slice the store refuses whole is stored in pieces (as where-used's record in pieces). A node is a unit, { id, object_type, object_name, level, part, uri, in_corpus, complete }, its id the unit's description up to the colon (CLAS ZCL_X / method RUN); a target outside the corpus is a node with in_corpus false and an empty URI; one the corpus failed to read, an object or a unit its gaps name, has unread true too. Each site is { line, include, include_line }: the line of the unit, the include it is in and the line there; an unresolved call carries the same. A site in lines the development modified in a standard object has in_development true, as its edge, while the node of the unit that holds it stays outside.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "graph_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "not_stored": {"type": "array"},
 *         "nodes": {"type": "integer"},
 *         "edges": {"type": "integer"},
 *         "unresolved": {"type": "integer"},
 *         "gaps": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["overview_uri", "nodes", "edges", "unresolved", "gaps", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"calls": {"type": "array"}}, "required": ["calls"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Builds the call graph of a corpus: which method, event block, FORM and function module calls which.
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @route library
 * @set compact
 * @group analysis
 */

/** The analysis library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analysis/';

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

// ---- the graph ----------------------------------------------------------------

const texts = await inLanes(units, async (unit, key) => ({
  unit,
  text: bareCode(await readText(unit.uri, key)),
}));

const nodes = new Map();
/** Methods by `OBJECT ID|CLASS|METHOD`, forms by `OBJECT ID|FORM`, function modules by name. */
const methods = new Map();
const forms = new Map();
const functions = new Map();
const objectIds = new Set(index.objects.map((object) => objectId(object.object_type, object.object_name)));
/** Whether each object of the corpus is inside the development, by its id: a standard one it modifies is not. */
const insideIds = new Map(
  index.objects.filter((object) => object.kind !== 'modification').map((object) => [objectId(object.object_type, object.object_name), object.in_development === undefined ? true : object.in_development]),
);
for (const unit of units) {
  const owner = objectId(unit.object_type, unit.object_name);
  nodes.set(unit.unit, {
    id: unit.unit,
    object_type: unit.object_type,
    object_name: unit.object_name,
    level: unit.level,
    part: unit.part,
    uri: unit.uri,
    in_corpus: true,
    in_development: unit.in_development === true || (insideIds.has(owner) ? insideIds.get(owner) : true),
    boundary: false,
    complete: unit.complete,
  });
  if (unit.level === 'method') {
    methods.set(`${owner}|${unit.class}|${unit.name}`, unit.unit);
  } else if (unit.level === 'form') {
    forms.set(`${owner}|${unit.name}`, unit.unit);
  } else if (unit.level === 'function') {
    functions.set(unit.name, unit.unit);
  }
}

/** Whether the corpus wanted the object `id` and could not read it: no object outside. */
const isUnread = (id) => !objectIds.has(id) && gapsOf.has(id);

/** The gap of each node the corpus could not read, by its id. */
const unreadNodes = new Map();

/** The levels of the units of an outline, by the part of the element's type after the slash, as the corpus names them. */
const UNIT_LEVELS = { OM: 'method', PLM: 'method', OLD: 'method', PU: 'form', FF: 'function' };
/** The units of the corpus's objects its gaps name, by id: found by a call as the units read are, their nodes made when one is called. */
const unreadUnits = new Map();
index.objects.forEach((object, at) => {
  const owner = objectId(object.object_type, object.object_name);
  for (const gap of gapsOf.get(owner) ?? []) {
    for (const element of objectData[at].elements ?? []) {
      if (element.name !== gap.part) continue;
      const level = UNIT_LEVELS[element.type.slice(element.type.indexOf('/') + 1)];
      if (level === undefined) continue;
      const name = element.name.toUpperCase();
      const ownClass = (element.scope.at(-1) ?? object.object_name).toUpperCase();
      const part = level === 'method' && ownClass !== object.object_name ? `${ownClass}=>${element.name}` : element.name;
      const [known, key] =
        level === 'method' ? [methods, `${owner}|${ownClass}|${name}`] : level === 'form' ? [forms, `${owner}|${name}`] : [functions, name];
      if (known.has(key)) continue;
      const id = `${owner} / ${level} ${part}`;
      known.set(key, id);
      unreadUnits.set(id, { gap, fields: { object_type: object.object_type, object_name: object.object_name, level, part } });
    }
  }
});

/** The objects one step outside the development: their units are not read, their names are. */
const boundaryIds = new Set(
  index.objects.filter((object) => object.boundary).map((object) => objectId(object.object_type, object.object_name)),
);
/** A boundary function group's function modules, by name → the group's id. */
const boundaryFunctions = new Map();
index.objects.forEach((object, at) => {
  if (!object.boundary || object.object_type !== 'FUGR/F') return;
  for (const element of objectData[at].elements ?? []) {
    if (element.type.endsWith('/FF')) {
      boundaryFunctions.set(element.name.toUpperCase(), objectId(object.object_type, object.object_name));
    }
  }
});

/** A node on the development's boundary: what the edge reaches, its own calls not followed. */
function boundaryNode(owner, level, part) {
  const id = `${owner} / ${level} ${part}`;
  if (!nodes.has(id)) {
    nodes.set(id, {
      id,
      object_type: null,
      object_name: owner.slice(owner.indexOf(' ') + 1),
      level,
      part,
      uri: null,
      in_corpus: false,
      boundary: true,
    });
  }
  return id;
}

/** A node of what the corpus could not read, `gap` why, made once. */
function unreadNode(id, fields, gap) {
  if (!nodes.has(id)) {
    nodes.set(id, { id, ...fields, uri: null, in_corpus: false, unread: true });
    unreadNodes.set(id, gap);
  }
  return id;
}

/** The node of a unit of the object `owner`, which the corpus could not read. */
function unreadUnit(owner, level, part) {
  const [gap] = gapsOf.get(owner);
  return unreadNode(`${owner} / ${level} ${part}`, { object_type: gap.object_type, object_name: gap.object_name, level, part }, gap);
}

/** A node outside the corpus, made once; unread where the corpus looked for the class or function module by its name and got no answer. */
function outside(id, fields) {
  const gap = fields.level === 'method' ? unresolvedNames.get(fields.object_name) : fields.level === 'function' ? unresolvedNames.get(fields.part) : undefined;
  if (gap !== undefined) return unreadNode(id, fields, gap);
  if (!nodes.has(id)) nodes.set(id, { id, ...fields, uri: null, in_corpus: false });
  return id;
}

/** The function group whose main program `name` is — SAPL<group>, /NS/SAPL<group> in a namespace —, or undefined for another program. */
function groupOfProgram(name) {
  const cut = name.lastIndexOf('/') + 1;
  const own = name.slice(cut);
  return own.startsWith('SAPL') && own.length > 4 ? name.slice(0, cut) + own.slice(4) : undefined;
}

/** The object id a program name means: a program of the corpus or one it could not read, or a function group's SAPL… program. */
function programObject(name) {
  const group = groupOfProgram(name);
  const ids = [`PROG ${name}`, ...(group === undefined ? [] : [`FUGR ${group}`])];
  return ids.find((id) => objectIds.has(id)) ?? ids.find(isUnread);
}

/**
 * The superclass of each class the corpus holds the definition of, by
 * `OBJECT ID|CLASS`: { owner, name }, null for a class with none.
 */
const superclasses = new Map();
for (const { unit, text } of texts) {
  const owner = objectId(unit.object_type, unit.object_name);
  if (!text.toUpperCase().includes('DEFINITION')) continue;
  for (const { tokens } of statementsOf(text)) {
    if (word(tokens, 0) !== 'CLASS' || word(tokens, 2) !== 'DEFINITION') continue;
    if (tokens.some((_token, at) => word(tokens, at) === 'DEFERRED' || word(tokens, at) === 'LOAD')) continue;
    const from = tokens.findIndex((_token, at) => word(tokens, at) === 'INHERITING' && word(tokens, at + 1) === 'FROM');
    superclasses.set(`${owner}|${word(tokens, 1)}`, from === -1 ? null : word(tokens, from + 2));
  }
}
/** The methods each boundary class's outline names, by its id. */
const boundaryMethods = new Map(
  index.objects.flatMap((object, at) =>
    object.boundary && object.object_type === 'CLAS/OC'
      ? [[objectId(object.object_type, object.object_name), new Set((objectData[at].elements ?? []).filter((element) => element.type === 'CLAS/OM').map((element) => element.name.toUpperCase()))]]
      : [],
  ),
);

/**
 * The method `CLASS=>METHOD` as the class inherits it, called from the object
 * `owner`: { node } the implementation, in the class or the nearest
 * superclass the corpus holds; { ends } the class the chain ends at with the
 * method not found, where the corpus holds the called class's definition;
 * neither where it does not.
 */
function inherited(owner, className, method) {
  const seen = new Set();
  let at = className;
  let from = owner;
  for (;;) {
    const local = superclasses.has(`${from}|${at}`) || methods.has(`${from}|${at}|${method}`) ? from : `CLAS ${at}`;
    const id = `${local}|${at}`;
    const known = methods.get(`${id}|${method}`);
    if (known !== undefined) return { node: known };
    const outlined = boundaryMethods.get(local);
    if (outlined?.has(method)) return { node: boundaryNode(local, 'method', method) };
    const above = superclasses.get(id);
    if (seen.has(id) || above === undefined || above === null) return seen.size === 0 && above === undefined && outlined === undefined ? {} : { ends: at };
    seen.add(id);
    at = above;
    from = local;
  }
}

/**
 * The node `CLASS=>METHOD` reaches from the object `owner`: a local class
 * first, then a global one; an inherited method is its superclass's. Where the
 * chain of superclasses leaves the corpus, or ends, without the method the
 * node has `implementation: null` and `searched_to`, the class it ends at.
 */
function staticMethod(owner, className, method) {
  const { node, ends } = inherited(owner, className, method);
  if (node !== undefined) return node;
  if (ends !== undefined) {
    const id = boundaryIds.has(`CLAS ${className}`)
      ? boundaryNode(`CLAS ${className}`, 'method', method)
      : outside(`${className} / method ${method}`, { object_type: null, object_name: className, level: 'method', part: method });
    Object.assign(nodes.get(id), { implementation: null, searched_to: ends });
    return id;
  }
  for (const kind of ['CLAS', 'INTF']) {
    if (boundaryIds.has(`${kind} ${className}`)) return boundaryNode(`${kind} ${className}`, 'method', method);
  }
  for (const kind of ['CLAS', 'INTF']) {
    if (isUnread(`${kind} ${className}`)) return unreadUnit(`${kind} ${className}`, 'method', method);
  }
  return (
    outside(`${className} / method ${method}`, {
      object_type: null,
      object_name: className,
      level: 'method',
      part: method,
    })
  );
}

/** Whether the word at `at` is joined to a macro's placeholder (`cl_&1`): no name of anything. */
const isOpen = (tokens, at) =>
  (tokens[at - 1]?.v === '&' && tokens[at].glued) || (tokens[at + 1]?.v === '&' && tokens[at + 1].glued);

/** Words that open an expression, after which a name with ( is a type, not a call. */
const CONSTRUCTORS = new Set([
  'NEW', 'CAST', 'CONV', 'VALUE', 'REF', 'CORRESPONDING', 'EXACT', 'REDUCE', 'FILTER', 'COND', 'SWITCH',
]);

const edges = new Map();
const unresolved = [];

/** An edge's call site: the line of the unit `unit`, its include and the line there; `in_development` where the development modified that line of a standard object. */
const siteOf = (unit, line) => {
  const place = placeOf(unit.segments, line);
  return { line, ...place, ...(isModified(place.include, place.include_line) ? { in_development: true } : {}) };
};

function edge(unit, to, kind, line) {
  const from = unit.unit;
  const unread = unreadUnits.get(to);
  if (unread !== undefined) unreadNode(to, unread.fields, unread.gap);
  const key = `${from}\n${to}\n${kind}`;
  const found = edges.get(key) ?? { from, to, kind, sites: [] };
  const site = siteOf(unit, line);
  found.sites.push(site);
  if (site.in_development) found.in_development = true;
  edges.set(key, found);
}

/** The object whose code the source code plug-in `unit` is part of, by its id: where it runs; undefined for any other unit. */
const hostOf = (unit) => {
  const host = unit.hooks?.[0]?.object;
  return host === undefined ? undefined : objectId(host.slice(0, host.indexOf(' ')), host.slice(host.indexOf(' ') + 1));
};

for (const { unit, text } of texts) {
  const from = unit.unit;
  // A plug-in calls the forms and the local classes of the code it stands in.
  const host = hostOf(unit);
  const owner = host ?? objectId(unit.object_type, unit.object_name);
  const ownName = host === undefined ? unit.object_name : host.slice(host.indexOf(' ') + 1);
  const ownClass = unit.class;
  for (const statement of statementsOf(text)) {
    const tokens = statement.tokens;
    const first = word(tokens, 0);
    const second = word(tokens, 1);
    const callsFunction = first === 'CALL' && second === 'FUNCTION';
    if (callsFunction && tokens[2]?.literal && !tokens[2].v.includes('&')) {
      const name = tokens[2].v.toUpperCase();
      const group = boundaryFunctions.get(name);
      const to =
        functions.get(name) ??
        (group === undefined ? undefined : boundaryNode(group, 'function', name)) ??
        outside(`function ${name}`, { object_type: null, object_name: null, level: 'function', part: name });
      edge(unit, to, 'function', tokens[2].line);
    }
    const performs = first === 'PERFORM' && second !== undefined && !isOpen(tokens, 1);
    if (performs) {
      let program;
      let named = true;
      if (tokens[2]?.v === '(' && tokens[2].glued) {
        program = word(tokens, 3);
        named = program !== undefined;
      }
      for (let at = 2; at < tokens.length; at += 1) {
        if (word(tokens, at) === 'IN' && word(tokens, at + 1) === 'PROGRAM') {
          program = word(tokens, at + 2);
          named = program !== undefined;
        }
      }
      if (named) {
        const target = program === undefined ? owner : programObject(program);
        const to =
          (target === undefined ? undefined : forms.get(`${target}|${second}`)) ??
          (target !== undefined && boundaryIds.has(target) ? boundaryNode(target, 'form', second) : undefined) ??
          (target !== undefined && isUnread(target) ? unreadUnit(target, 'form', second) : undefined) ??
          outside(`${program ?? ownName} / form ${second}`, {
            object_type: null,
            object_name: program ?? ownName,
            level: 'form',
            part: second,
          });
        edge(unit, to, 'perform', tokens[1].line);
      }
    }
    const explicit = first === 'CALL' && second === 'METHOD';
    // The method calls of the statement, its arguments' too.
    const firstAt = explicit ? 2 : callsFunction ? 3 : performs ? 2 : 0;
    for (let at = firstAt; at < tokens.length; at += 1) {
      const name = word(tokens, at);
      if (name === undefined || isOpen(tokens, at)) continue;
      const arrow = tokens[at + 1]?.v;
      const before = tokens[at - 1]?.v;
      if ((arrow === '=>' || arrow === '->') && tokens[at + 1].glued && before !== '=>' && before !== '->') {
        const method = word(tokens, at + 2);
        if (method === undefined) continue;
        const called = (explicit && at === 2) || (tokens[at + 3]?.v === '(' && tokens[at + 3].glued);
        if (!called) continue;
        const line = tokens[at].line;
        if (arrow === '=>') {
          edge(unit, staticMethod(owner, name, method), 'method', line);
        } else if (name === 'ME' && ownClass !== undefined) {
          const to = methods.get(`${owner}|${ownClass}|${method}`);
          if (to !== undefined) edge(unit, to, 'method', line);
          else unresolved.push({ from, call: `me->${method.toLowerCase()}`, ...siteOf(unit, line), reason: 'not a method of the class in the corpus' });
        } else {
          unresolved.push({ from, call: `${name.toLowerCase()}->${method.toLowerCase()}`, ...siteOf(unit, line), reason: 'an instance reference: its class is known at run time' });
        }
        at += 2;
        continue;
      }
      // A method of the unit's own class, called by its name alone.
      if (ownClass === undefined || before === '=>' || before === '->' || before === '~') continue;
      if (CONSTRUCTORS.has(before ?? '')) continue;
      const bare = (explicit && at === 2) || (tokens[at + 1]?.v === '(' && tokens[at + 1].glued);
      if (!bare) continue;
      const to = methods.get(`${owner}|${ownClass}|${name}`);
      if (to !== undefined) edge(unit, to, 'method', tokens[at].line);
    }
  }
}

// A report's GET <node> event is fed by its logical database's PUT_<node>
// form: the edge from the event to that form.
const databaseOf = new Map(
  index.objects
    .filter((object) => object.logical_database_program)
    .map((object) => [objectId(object.object_type, object.object_name), object.logical_database_program]),
);
for (const unit of units) {
  if (unit.level !== 'event' || !unit.name.startsWith('GET ')) continue;
  const program = databaseOf.get(objectId(unit.object_type, unit.object_name));
  if (program === undefined) continue;
  const node = unit.name.slice(4).trim().split(' ')[0];
  const form = `PUT_${node}`;
  const to =
    forms.get(`PROG ${program}|${form}`) ??
    (boundaryIds.has(`PROG ${program}`) ? boundaryNode(`PROG ${program}`, 'form', form) : undefined) ??
    (isUnread(`PROG ${program}`) ? unreadUnit(`PROG ${program}`, 'form', form) : undefined) ??
    outside(`${program} / form ${form}`, { object_type: null, object_name: program, level: 'form', part: form });
  edge(unit, to, 'logical-database', 1);
}

const graph = {
  corpus: index.corpus,
  index_uri: args.index,
  ...(graphDevelopment === undefined ? {} : { development: graphDevelopment }),
  nodes: [...nodes.values()],
  edges: [...edges.values()],
  unresolved,
  incomplete_units: incompleteUnits,
  gaps,
};
const saved = await storedAs(JSON.stringify(graph), `${index.corpus} / call graph`, 0);
/** Where the graph is stored whole: its URI, for each resource that names it. */
const whole = saved.uri === undefined ? {} : { graph_uri: saved.uri };
/** The gaps of a graph not stored whole, and of each piece of a slice the store refused alone. */
const notStored = saved.refused === undefined ? [] : [notStoredGap('call graph', saved.refused, 'its overview and its slices, each object with its own,')];

// The overview-first navigation: one small resource per object — the
// calls from its units and the calls to them — and an overview listing
// each object with its counts and the URI of its slice, so "who calls X"
// is one read of a known URI, not a read of the whole graph.
const objectOfUnit = (id) => (id.includes(' / ') ? id.slice(0, id.indexOf(' / ')) : id);
const slices = new Map();
const sliceOf = (object) => {
  if (!slices.has(object)) slices.set(object, { object, in_corpus: false, units: 0, nodes: [], calls: [], called_by: [] });
  return slices.get(object);
};
/** The gaps a slice shows: its object's, and those of the targets its units call. */
const sliceGaps = new Map();
const addGap = (object, gap) => sliceGaps.set(object, (sliceGaps.get(object) ?? new Set()).add(gap));
for (const node of graph.nodes) {
  const object = objectOfUnit(node.id);
  const slice = sliceOf(object);
  slice.units += 1;
  slice.nodes.push(node);
  if (node.in_corpus !== false || objectIds.has(object)) slice.in_corpus = true;
  else if (node.unread) slice.unread = true;
  if (node.unread) addGap(object, unreadNodes.get(node.id));
  for (const gap of gapsOf.get(object) ?? []) addGap(object, gap);
}
for (const edge of graph.edges) {
  const gap = unreadNodes.get(edge.to);
  if (gap !== undefined) addGap(objectOfUnit(edge.from), gap);
  sliceOf(objectOfUnit(edge.from)).calls.push(gap === undefined ? edge : { ...edge, unread: true });
  sliceOf(objectOfUnit(edge.to)).called_by.push(edge);
}
for (const each of unresolved) sliceOf(objectOfUnit(each.from)).calls.push({ ...each, unresolved: true });
// Each object's slice keeps its units (nodes) whole, those with no call
// among them too; a slice the store refuses whole is stored in pieces.
const sliceList = [...slices.values()];
const sliceUris = await inLanes(sliceList, async (slice, key) => {
  const { nodes: sliceNodes, calls, called_by, ...rest } = slice;
  const saved = await storedRecord({
    head: { corpus: index.corpus, ...whole, ...rest, ...(sliceGaps.has(slice.object) ? { gaps: gaps.filter((gap) => sliceGaps.get(slice.object).has(gap)) } : {}) },
    lists: [['nodes', sliceNodes], ['calls', calls], ['called_by', called_by]],
    description: `${index.corpus} / call graph of ${slice.object}: its units, its calls and its callers`,
    key,
  });
  notStored.push(...saved.gaps);
  return saved.uri;
});
const entries = sliceList.map((slice, at) => ({
  object: slice.object,
  units: slice.units,
  calls: slice.calls.length,
  called_by: slice.called_by.length,
  uri: sliceUris[at],
  in_corpus: slice.in_corpus,
  unread: slice.unread === true,
}));
/** The objects the corpus could not read though its units call them: each with its callers and why. */
const unreadEntries = entries
  .filter((entry) => entry.unread)
  .map(({ object, called_by, uri }) => ({ object, called_by, uri, gaps: gaps.filter((gap) => sliceGaps.get(object).has(gap)) }));
const outsideEntries = entries.filter((entry) => !entry.in_corpus && !entry.unread);
// What the corpus calls outside it: listed apart, so the overview stays the
// corpus's own objects and those it could not read.
const outsideList = await call(
  'HandlerResource',
  {
    action: 'write',
    kind: 'transfer',
    text: JSON.stringify({
      corpus: index.corpus,
      ...whole,
      objects: outsideEntries.map(({ in_corpus, unread, units, calls, ...entry }) => entry),
    }),
    description: `${index.corpus} / call graph outside the corpus: each object called, with the URI of its callers`,
    mime_type: 'application/json',
  },
  0,
);
const overview = await call(
  'HandlerResource',
  {
    action: 'write',
    kind: 'transfer',
    text: JSON.stringify({
      corpus: index.corpus,
      ...whole,
      ...(notStored.length === 0 ? {} : { not_stored: notStored }),
      outside_uri: outsideList.uri,
      objects: entries
        .filter((entry) => entry.in_corpus)
        .map(({ in_corpus, unread, ...entry }) => ({
          ...entry,
          ...(gapsOf.has(entry.object) ? { gaps: gapsOf.get(entry.object).length } : {}),
        })),
      unread: unreadEntries,
    }),
    description: `${index.corpus} / call graph overview: each object with the URI of its calls and callers`,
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

/** The calls, short: each unit with the units it calls. */
const callees = new Map();
for (const { from, to } of graph.edges) callees.set(from, (callees.get(from) ?? new Set()).add(to));
const callsOfUnits = [...callees].map(([unit, called]) => ({ unit, calls: [...called] }));

// The answer: what was not read first, then the facts and where the parts are, beside the data (README, "What a script answers").
const unread = unreadInAnswer(gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    ...whole,
    overview_uri: overview.uri,
    ...(notStored.length === 0 ? {} : { not_stored: notStored }),
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    unresolved: unresolved.length,
    gaps: gaps.length,
    routes: ['library'],
    resources: [
      {
        uri: overview.uri,
        holds: `the call graph overview, small: the ${entries.filter((entry) => entry.in_corpus).length} objects of the corpus, each with its units, calls and callers counted and the URI of its slice — its calls and the calls to it${unreadEntries.length === 0 ? '' : `; and the ${unreadEntries.length} objects they call that the corpus could not read`}`,
      },
      {
        uri: outsideList.uri,
        holds: `the ${outsideEntries.length} objects the corpus calls outside it, each with its callers counted and the URI of its slice`,
      },
      ...(saved.uri === undefined ? [] : [{
        uri: saved.uri,
        holds: `the call graph, whole: ${graph.nodes.length} units, ${graph.edges.length} calls between them, ${unresolved.length} calls through an instance reference not resolved, and the ${gaps.length} gaps of the corpus, code it could not read`,
      }]),
    ],
    next: [
      { read: overview.uri, for: 'which object calls which: read it, then the slice of the one object you need (who calls it, what it calls), not the whole graph' },
      {
        run: `${LIBRARY}excerpt.js`,
        args: { index: args.index, take: [{ unit: '<a unit id it names>' }], format: 'lines' },
        for: 'the lines of a unit it names, each with its include and line, from the corpus — instead of reading the code again',
      },
    ],
  },
  data: { calls: callsOfUnits },
};
