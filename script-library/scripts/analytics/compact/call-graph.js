/**
 * @summary Builds the call graph of a corpus: which unit calls which —
 * PERFORM, CALL FUNCTION with a literal name, static method calls and the
 * calls of a class's own methods — read from the code of its units. A call
 * by a name held in a variable is no edge; a call through an instance
 * reference is listed as unresolved.
 * @arg index string The URI of the corpus index the corpus script answered (index_uri).
 * @arg parallel number How many session keys the script uses, keys 0 to parallel - 1 (default 1).
 * @returns { graph_uri, nodes, edges, unresolved }: the URI of the graph resource and its counts. The graph is JSON { corpus, index_uri, nodes, edges, unresolved }; read it with ReadResource.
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

/** The upper-case word at `at`, or undefined for anything else. */
const word = (tokens, at) => (tokens[at]?.word ? tokens[at].v : undefined);

// ---- the graph ----------------------------------------------------------------

const index = JSON.parse(await readText(args.index, 0));
const texts = await inLanes(index.units, async (unit, key) => ({
  unit,
  text: await readText(unit.uri, key),
}));

const nodes = new Map();
/** Methods by `OBJECT|CLASS|METHOD`, forms by `OBJECT|FORM`, function modules by name. */
const methods = new Map();
const forms = new Map();
const functions = new Map();
const objectTypes = new Map();
for (const unit of index.units) {
  nodes.set(unit.unit, {
    id: unit.unit,
    object_type: unit.object_type,
    object_name: unit.object_name,
    level: unit.level,
    part: unit.part,
    uri: unit.uri,
    in_corpus: true,
  });
  if (unit.level === 'method') {
    methods.set(`${unit.object_name}|${unit.class}|${unit.name}`, unit.unit);
  } else if (unit.level === 'form') {
    forms.set(`${unit.object_name}|${unit.name}`, unit.unit);
  } else if (unit.level === 'function') {
    functions.set(unit.name, unit.unit);
  }
}
for (const object of index.objects) objectTypes.set(object.object_name, object.object_type);

/** A node outside the corpus, made once. */
function outside(id, fields) {
  if (!nodes.has(id)) nodes.set(id, { id, ...fields, uri: null, in_corpus: false });
  return id;
}

/** The object a program name means: a program of the corpus, or a function group's SAPL… program. */
function programObject(name) {
  if (objectTypes.has(name)) return name;
  if (name.startsWith('SAPL') && objectTypes.get(name.slice(4)) === 'FUGR/F') {
    return name.slice(4);
  }
  return undefined;
}

/** The node `CLASS=>METHOD` reaches from `object`: a local class first, then a global one. */
function staticMethod(object, owner, method) {
  return (
    methods.get(`${object}|${owner}|${method}`) ??
    methods.get(`${owner}|${owner}|${method}`) ??
    outside(`${owner} / method ${method}`, {
      object_type: null,
      object_name: owner,
      level: 'method',
      part: method,
    })
  );
}

/** Words that open an expression, after which a name with ( is a type, not a call. */
const CONSTRUCTORS = new Set([
  'NEW', 'CAST', 'CONV', 'VALUE', 'REF', 'CORRESPONDING', 'EXACT', 'REDUCE', 'FILTER', 'COND', 'SWITCH',
]);

const edges = new Map();
const unresolved = [];

function edge(from, to, kind, line) {
  const key = `${from}\n${to}\n${kind}`;
  const found = edges.get(key) ?? { from, to, kind, lines: [] };
  found.lines.push(line);
  edges.set(key, found);
}

for (const { unit, text } of texts) {
  const from = unit.unit;
  const object = unit.object_name;
  const ownClass = unit.class;
  const lineOf = (token) => token.line;
  for (const statement of statementsOf(text)) {
    const tokens = statement.tokens;
    const first = word(tokens, 0);
    const second = word(tokens, 1);
    if (first === 'CALL' && second === 'FUNCTION' && tokens[2]?.literal) {
      const name = tokens[2].v.toUpperCase();
      const to =
        functions.get(name) ??
        outside(`function ${name}`, { object_type: null, object_name: null, level: 'function', part: name });
      edge(from, to, 'function', lineOf(tokens[0]));
      continue;
    }
    if (first === 'PERFORM' && second !== undefined) {
      let program;
      if (tokens[2]?.v === '(' && tokens[2].glued && tokens[4]?.v === ')') program = word(tokens, 3);
      for (let at = 2; at < tokens.length; at += 1) {
        if (word(tokens, at) === 'IN' && word(tokens, at + 1) === 'PROGRAM') program = word(tokens, at + 2);
      }
      const owner = program === undefined ? object : programObject(program);
      const to =
        (owner === undefined ? undefined : forms.get(`${owner}|${second}`)) ??
        outside(`${program ?? object} / form ${second}`, {
          object_type: null,
          object_name: program ?? object,
          level: 'form',
          part: second,
        });
      edge(from, to, 'perform', lineOf(tokens[0]));
      continue;
    }
    const explicit = first === 'CALL' && second === 'METHOD';
    for (let at = explicit ? 2 : 0; at < tokens.length; at += 1) {
      const name = word(tokens, at);
      if (name === undefined) continue;
      const arrow = tokens[at + 1]?.v;
      const before = tokens[at - 1]?.v;
      if ((arrow === '=>' || arrow === '->') && tokens[at + 1].glued && before !== '=>' && before !== '->') {
        const method = word(tokens, at + 2);
        if (method === undefined) continue;
        const called = (explicit && at === 2) || (tokens[at + 3]?.v === '(' && tokens[at + 3].glued);
        if (!called) continue;
        if (arrow === '=>') {
          edge(from, staticMethod(object, name, method), 'method', lineOf(tokens[at]));
        } else if (name === 'ME' && ownClass !== undefined) {
          const to = methods.get(`${object}|${ownClass}|${method}`);
          if (to !== undefined) edge(from, to, 'method', lineOf(tokens[at]));
          else unresolved.push({ from, call: `me->${method}`, line: lineOf(tokens[at]), reason: 'not a method of the class in the corpus' });
        } else {
          unresolved.push({ from, call: `${name.toLowerCase()}->${method}`, line: lineOf(tokens[at]), reason: 'an instance reference: its class is known at run time' });
        }
        at += 2;
        continue;
      }
      // A method of the unit's own class, called by its name alone.
      if (ownClass === undefined || before === '=>' || before === '->' || before === '~') continue;
      if (CONSTRUCTORS.has(before ?? '')) continue;
      const bare = (explicit && at === 2) || (tokens[at + 1]?.v === '(' && tokens[at + 1].glued);
      if (!bare) continue;
      const to = methods.get(`${object}|${ownClass}|${name}`);
      if (to !== undefined) edge(from, to, 'method', lineOf(tokens[at]));
    }
  }
}

const graph = {
  corpus: index.corpus,
  index_uri: args.index,
  nodes: [...nodes.values()],
  edges: [...edges.values()],
  unresolved,
};
const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: JSON.stringify(graph),
    description: `${index.corpus} / call graph`,
    mime_type: 'application/json',
  },
  0,
);

return {
  graph_uri: saved.uri,
  nodes: graph.nodes.length,
  edges: graph.edges.length,
  unresolved: unresolved.length,
};
