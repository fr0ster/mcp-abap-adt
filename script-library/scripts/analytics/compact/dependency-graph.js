/**
 * @summary Builds the dependency graph of a corpus: which object uses which,
 * read from the code of its units and the declarations of its outlines —
 * static method calls and attributes, NEW, CAST, CREATE OBJECT … TYPE,
 * TYPE REF TO, CALL FUNCTION with a literal name, SUBMIT, PERFORM … IN
 * PROGRAM, INCLUDE, INHERITING FROM and INTERFACES. A call by a name held in
 * a variable is no edge.
 * @arg index string The URI of the corpus index the corpus script answered (index_uri).
 * @arg parallel number How many session keys the script uses, keys 0 to parallel - 1 (default 1).
 * @returns { graph_uri, nodes, edges }: the URI of the graph resource and its counts. The graph is JSON { corpus, index_uri, nodes, edges }; read it with ReadResource.
 * @calls ReadResource
 * @calls WriteResource
 * @set compact
 * @group analytics
 */

const parallel = args.parallel ?? 1;
if (!Number.isInteger(parallel) || parallel < 1) {
  throw new Error('parallel must be a whole number of at least 1');
}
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
  return (await call('ReadResource', { uri }, key)).text;
}

/** Runs `work(item, key)` over `items` on keys 0..parallel-1; results in order. */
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

function isWordChar(c) {
  return (
    (c >= 'a' && c <= 'z') ||
    (c >= 'A' && c <= 'Z') ||
    (c >= '0' && c <= '9') ||
    c === '_' ||
    c === '$' ||
    c === '%' ||
    c === '~' ||
    c === '!'
  );
}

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

/**
 * The statements of `code`: each its tokens ({ v: upper-case value, raw,
 * line, glued: no space before it, word, literal }), its first line and its
 * text, the tokens as written. Comments are dropped.
 */
function statementsOf(code) {
  const statements = [];
  let tokens = [];
  let at = 0;
  let line = 1;
  let lineStart = 0;
  let spaced = true;
  const push = (token) => {
    tokens.push({ ...token, glued: !spaced && tokens.length > 0 });
    spaced = false;
  };
  const end = () => {
    if (tokens.length > 0) {
      const text = tokens
        .map((token, i) => (i === 0 || token.glued ? '' : ' ') + token.raw)
        .join('');
      statements.push({ tokens, line: tokens[0].line, text });
    }
    tokens = [];
  };
  const linesIn = (from, to) => {
    for (let i = from; i < to; i += 1) if (code[i] === '\n') line += 1;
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
      while (at < code.length && code[at] !== '\n') at += 1;
      spaced = true;
    } else if (c === "'" || c === '`') {
      const first = line;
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
      linesIn(at, to);
      push({ v: value, raw: code.slice(at, to + 1), line: first, literal: true });
      at = to + 1;
    } else if (c === '|') {
      const first = line;
      const to = templateEnd(code, at);
      linesIn(at, to);
      push({ v: '', raw: code.slice(at, to), line: first, literal: true });
      at = to;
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
    } else if (c === '.') {
      at += 1;
      end();
      spaced = true;
    } else {
      push({ v: c, raw: c, line });
      at += 1;
    }
  }
  end();
  return statements;
}

// ---- what a statement uses ------------------------------------------------

/** Names that are never another object. */
const NOT_OBJECTS = new Set(['ME', 'SUPER', 'DATA', 'OBJECT']);

const word = (tokens, at) => (tokens[at]?.word ? tokens[at].v : undefined);

/**
 * The objects a statement names, each { kind, name, line }: only names
 * written in the code, never one held in a variable.
 */
function usesOf(tokens) {
  const uses = [];
  const use = (kind, at) => {
    const name = word(tokens, at);
    if (name !== undefined) uses.push({ kind, name, line: tokens[at].line });
  };
  const [first, second] = [word(tokens, 0), word(tokens, 1)];
  if (first === 'CALL' && second === 'FUNCTION' && tokens[2]?.literal) {
    uses.push({ kind: 'function', name: tokens[2].v.toUpperCase(), line: tokens[2].line });
  }
  if (first === 'SUBMIT') use('submit', 1);
  if (first === 'INCLUDE' && !['TYPE', 'STRUCTURE'].includes(second)) use('include', 1);
  if (first === 'PERFORM' && second !== undefined) {
    if (tokens[2]?.v === '(' && tokens[2].glued && tokens[4]?.v === ')') use('perform', 3);
    for (let at = 2; at < tokens.length; at += 1) {
      if (word(tokens, at) === 'IN' && word(tokens, at + 1) === 'PROGRAM') use('perform', at + 2);
    }
  }
  if (first === 'INTERFACES') {
    use('interface', tokens[1]?.v === ':' ? 2 : 1);
    if (tokens[1]?.v === ':') {
      for (let at = 2; at < tokens.length; at += 1) {
        if (tokens[at].v === ',') use('interface', at + 1);
      }
    }
  }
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
    if (v !== undefined && tokens[at + 1]?.v === '=>' && tokens[at + 1].glued) {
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

/** The main type a use's kind names, where the kind alone tells it. */
const KIND_TYPES = {
  function: 'FUNC',
  submit: 'PROG',
  perform: 'PROG',
  include: 'PROG',
  inherits: 'CLAS',
  interface: 'INTF',
};

// ---- the graph ----------------------------------------------------------------

const index = JSON.parse(await readText(args.index, 0));

const nodes = new Map();
const corpusObjects = new Map();
for (const object of index.objects) {
  const main = object.object_type.slice(0, 4);
  const id = `${main} ${object.object_name}`;
  const node = { id, type: main, name: object.object_name, in_corpus: true };
  nodes.set(id, node);
  corpusObjects.set(object.object_name, node);
}
/** A function module of the corpus → its function group's node. */
const functionOwners = new Map();
for (const unit of index.units) {
  if (unit.level === 'function') {
    functionOwners.set(unit.part, corpusObjects.get(unit.object_name));
  }
}

const outlines = await inLanes(index.objects, async (object, key) => ({
  object,
  outline: JSON.parse(await readText(object.outline_uri, key)),
}));
const texts = await inLanes(index.units, async (unit, key) => ({
  unit,
  text: await readText(unit.uri, key),
}));

/** The names local to each object: its local classes, interfaces and the like. */
const localNames = new Map();
for (const { object, outline } of outlines) {
  const names = new Set();
  for (const element of outline.elements) {
    for (const scope of element.scope) names.add(scope.toUpperCase());
  }
  names.delete(object.object_name);
  localNames.set(object.object_name, names);
}

/** The node a use of `name` by `kind` reaches. */
function target(kind, name) {
  if (kind === 'function') {
    const owner = functionOwners.get(name);
    if (owner !== undefined) return owner;
  } else if (kind === 'submit' || kind === 'perform') {
    const program = corpusObjects.get(name);
    if (program !== undefined) return program;
    if (name.startsWith('SAPL')) {
      const group = corpusObjects.get(name.slice(4));
      if (group !== undefined && group.type === 'FUGR') return group;
    }
  } else {
    const object = corpusObjects.get(name);
    if (object !== undefined) return object;
  }
  const type = KIND_TYPES[kind] ?? null;
  const id = type === null ? name : `${type} ${name}`;
  if (!nodes.has(id)) nodes.set(id, { id, type, name, in_corpus: false });
  return nodes.get(id);
}

const edges = new Map();
function addUses(objectName, site, text, firstLine) {
  const from = corpusObjects.get(objectName);
  const local = localNames.get(objectName) ?? new Set();
  for (const statement of statementsOf(text)) {
    for (const used of usesOf(statement.tokens)) {
      if (NOT_OBJECTS.has(used.name) || local.has(used.name)) continue;
      const to = target(used.kind, used.name);
      if (to === from) continue;
      const key = `${from.id}\n${to.id}`;
      const edge = edges.get(key) ?? { from: from.id, to: to.id, kinds: [], sites: [] };
      if (!edge.kinds.includes(used.kind)) edge.kinds.push(used.kind);
      edge.sites.push({
        unit: site,
        line: used.line,
        ...(firstLine === null ? {} : { include_line: firstLine + used.line - 1 }),
      });
      edges.set(key, edge);
    }
  }
}

for (const { object, outline } of outlines) {
  const site = `${object.object_type.slice(0, 4)} ${object.object_name} / declarations`;
  for (const declaration of outline.declarations) {
    addUses(object.object_name, site, declaration.text, declaration.first_line);
  }
}
for (const { unit, text } of texts) {
  addUses(unit.object_name, unit.unit, text, unit.first_line);
}

const graph = {
  corpus: index.corpus,
  index_uri: args.index,
  nodes: [...nodes.values()],
  edges: [...edges.values()],
};
const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: JSON.stringify(graph),
    description: `${index.corpus} / dependency graph`,
    mime_type: 'application/json',
  },
  0,
);

return { graph_uri: saved.uri, nodes: graph.nodes.length, edges: graph.edges.length };
