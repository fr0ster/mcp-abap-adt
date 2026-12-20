/**
 * @script code-facts
 * @description Extracts the facts a specification is written from out of a corpus's code — the
 * inputs (selection screen fields, parameters of function modules and public methods, files read), the
 * database tables with their access, the messages, the authorization checks, the external calls
 * (RFC, SUBMIT, transactions, update task), every call of a function module, the calls into
 * enhancements (BAdIs, customer functions), the outputs (lists, ALV, files, forms, mail, IDocs),
 * the events in their order with what each calls, the conditions and the screens — and builds one
 * finished table of each: object, unit, include, line number and the statement as written. The
 * script itself collects all the data: it reads every unit of the corpus from this session's
 * resources and takes each statement apart; the index of the corpus is all it needs, and the
 * tables are ready to write from; stores them in session resources, one per table, returns their
 * URIs.
 * @input {
 *   "type": "object",
 *   "description": "The facts of the code a corpus holds, as tables, for a specification or a review: which fields a user fills in, which tables the code reads and writes, which messages it gives, what it checks, calls outside itself and puts out. Each row stands for one statement, or for one part of a chained statement (`PARAMETERS: a, b.` is two rows), with its include and the line there. A keyword inside a literal, a comment or a string template is text and gives no row. What is held in a variable is marked dynamic. Calls of methods are the call graph's (call-graph.js).",
 *   "properties": {
 *     "index": {"type": "string", "description": "The URI of the corpus index the corpus script answered (index_uri)."}
 *   },
 *   "required": ["index"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URIs of the tables, their counts and how far they go (evidence). overview_uri, to read first: each table with its URI, its rows and their kinds, and per object how many rows of each table it has, its database tables by access, authorization objects and message classes. Each table is a resource of its own, { corpus, table, columns, macros, rows }, one row a line, absent where it has no row: inputs, data, messages, authorizations, external_calls, function_calls, enhancement_calls, outputs, flow, conditions, screens. Every row has object, unit, include, line and code, the statement as written (of a chain, its keyword and the one part), in_development: true on a line the development modified in a standard object, then the table's own columns, which `columns` explains; dynamic: true where a name is held in a variable, the name then null; macro where the statement stands in a macro's definition, the places that call the macro under `macros`. facts_uri: the same list of tables with every macro, for a script. gaps_uri, where something is missing: what and why — code the corpus does not hold, a database write whose table the code alone cannot prove, a message without a known class, a BAdI the code does not name. counts: the rows by table. resources lists each resource with a line saying what it holds, and next the steps that read on.",
 *   "properties": {
 *     "evidence": {"type": "string", "description": "What the run established, from its own counts: what is missing first, the code read, the rows found, and where its knowledge ends."},
 *     "overview_uri": {"type": "string"},
 *     "facts_uri": {"type": "string"},
 *     "gaps_uri": {"type": "string"},
 *     "counts": {"type": "object"},
 *     "gaps": {"type": "integer"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["evidence", "overview_uri", "facts_uri", "counts", "gaps", "stored_in", "resources", "next"]
 * }
 * @calls ReadResource
 * @calls WriteResource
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
 * opens with the word `closer`, or where it closes the line `at` is in; the
 * end of `code` without one.
 */
function foreignUpTo(code, at, closer) {
  const own = code.indexOf('\n', at);
  const rest = code.slice(at, own === -1 ? code.length : own).trimEnd();
  if (rest.toUpperCase().endsWith(`${closer}.`)) return at + rest.length - closer.length - 1;
  for (let from = own + 1; from > 0; from = code.indexOf('\n', from) + 1) {
    let to = from;
    while (code[to] === ' ' || code[to] === '\t') to += 1;
    const after = to + closer.length;
    if (code.slice(to, after).toUpperCase() === closer && !isWordChar(code[after] ?? '')) return to;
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
    out.push({ ...token, glued: !spaced });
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
      while (at < code.length && code[at] !== '\n') at += 1;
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

/** A text of an address decoded (`%2f` a slash), lower case; as it is where it is no encoded text. */
function decoded(text) {
  try {
    return decodeURIComponent(text).toLowerCase();
  } catch {
    return text.toLowerCase();
  }
}

/**
 * An include's own name, decoded, lower case: the segment before /source/ of
 * its address, else the last one — a class's local include's kind
 * (…/includes/<kind>) —, a function group's main program SAPL<group>, never
 * the group's or the class's name for an include of it. A text that is no
 * address is the name itself.
 */
function ownName(address) {
  if (!address.startsWith('/sap/bc/adt/')) return address.toLowerCase();
  const parts = address.split('/');
  const source = parts.lastIndexOf('source');
  const at = source === -1 ? parts.length - 1 : source - 1;
  const name = decoded(parts[at]);
  if (source === -1 || parts[at - 1] !== 'groups') return name;
  const cut = name.lastIndexOf('/') + 1;
  return `${name.slice(0, cut)}sapl${name.slice(cut)}`;
}

/** An include's name as a row shows it: its own name in capitals, a class's local include by its kind, a name that is no address as it is. */
const includeName = (address) => {
  const given = String(address);
  return given.startsWith('/sap/bc/adt/') && !given.split('/').includes('source') ? ownName(given) : ownName(given).toUpperCase();
};

const index = JSON.parse(await readText(args.index, 0));
/** The lines of standard sources the development modified, by the include's name: [first, last] each. */
const modifiedLines = new Map();
for (const object of index.objects) {
  for (const block of object.modifications ?? []) {
    for (const { include, first_line, last_line } of block.held_by) {
      const name = includeName(include);
      modifiedLines.set(name, [...(modifiedLines.get(name) ?? []), [first_line, last_line]]);
    }
  }
}
/** Whether line `line` of `include` is the development's in a standard object. */
const isModified = (include, line) => (modifiedLines.get(include) ?? []).some(([first, last]) => first <= line && line <= last);

/** Each object's resource: its outline, its declarations and its units. */
const objectData = await inLanes(index.objects, async (object, key) =>
  JSON.parse(await readText(object.uri, key)),
);
/** Each unit with its object's place in the index and its code. */
const read = await inLanes(
  objectData.flatMap((data, at) => data.units.map((unit) => ({ unit, at }))),
  async ({ unit, at }, key) => ({ unit, at, text: bareCode(await readText(unit.uri, key)) }),
);
const ids = index.objects.map((object) => objectId(object.object_type, object.object_name));
const objectAt = new Map(ids.map((id, at) => [id, at]));

/** What is missing: the corpus's own gaps first, then what this script did not find in the code or cannot prove. */
const gaps = [...(index.gaps ?? [])];

// ---- a statement's tokens ------------------------------------------------------

/**
 * The tokens of a statement as its facts are read from them: a string
 * template's expressions left out, and a name written with `&` — a macro's
 * placeholder (`p_&1`), an include (`BILA&I02`) — as one word, `open` where
 * it has a placeholder.
 */
function factTokens(statement) {
  const out = [];
  for (const token of statement.tokens) {
    if (token.embedded) continue;
    const last = out.at(-1);
    const joins = last !== undefined && token.glued && !last.literal && !token.literal;
    if (joins && last.joining && token.word) {
      const digit = token.v[0] >= '0' && token.v[0] <= '9';
      out[out.length - 1] = { ...last, v: last.v + token.v, raw: last.raw + token.raw, word: true, joining: false, open: last.open || digit };
    } else if (token.v === '&' && !token.literal) {
      if (joins && last.word) out[out.length - 1] = { ...last, v: `${last.v}&`, raw: `${last.raw}&`, joining: true };
      else out.push({ ...token, joining: true });
    } else out.push(token);
  }
  return out;
}

/** Tokens as written, in one line. */
const written = (tokens) => (tokens.length === 0 ? '' : statementOf(tokens).text);

const sign = (token, v) => token !== undefined && !token.literal && token.v === v;

/**
 * Whether the word at `at` is used as a keyword: not a variable assigned
 * (`parameters = …`, `check += 1`), a reference (`message->get( )`) or a
 * method called by its name (`insert( … )`).
 */
function isKeyword(tokens, at = 0) {
  if (tokens[at]?.word !== true) return false;
  const next = tokens[at + 1];
  if (next === undefined || next.literal || next.word) return true;
  if (['=', '=>', '->', '[', '~'].includes(next.v)) return false;
  if (['+', '-', '*', '/', '&'].includes(next.v) && sign(tokens[at + 2], '=')) return false;
  if (next.v === '&' && sign(tokens[at + 2], '&')) return false;
  // `write( x )` has a space after its parenthesis, `WRITE(10) x` has none.
  return !(next.v === '(' && next.glued && tokens[at + 2]?.glued !== true);
}

/** The depth of parentheses each token stands at; a parenthesis at the depth outside it. */
function depthsOf(tokens) {
  let depth = 0;
  return tokens.map((token) => {
    if (sign(token, ')')) depth -= 1;
    const at = depth;
    if (sign(token, '(')) depth += 1;
    return at;
  });
}

/** The place of the first word of `names` outside parentheses, from `from`; -1 for none. */
function find(tokens, depths, names, from = 1) {
  for (let at = from; at < tokens.length; at += 1) {
    if (depths[at] === 0 && tokens[at].word && names.includes(tokens[at].v)) return at;
  }
  return -1;
}

/**
 * The name a statement gives at `at`: { name } for one written in the code, a
 * word or a literal (also `('NAME')`); { name: null, dynamic: true } for one
 * held in a variable, `(name)`, or in a macro's placeholder. `end` is the
 * place after it.
 */
function named(tokens, at, literal = false) {
  const token = tokens[at];
  if (token === undefined) return { name: null, dynamic: true, end: at };
  if (token.literal) return { name: token.v.trim().toUpperCase(), end: at + 1 };
  if (sign(token, '(')) {
    const inner = tokens[at + 1];
    if (inner?.literal) return { name: inner.v.trim().toUpperCase(), end: at + 3 };
    let end = at + 1;
    while (end < tokens.length && !sign(tokens[end], ')')) end += 1;
    return { name: null, dynamic: true, end: end + 1 };
  }
  if (!token.word || token.open || literal) return { name: null, dynamic: true, end: at + 1 };
  return { name: token.v, end: at + 1 };
}

const dynamicMark = (found) => (found.some((each) => each.dynamic) ? { dynamic: true } : {});

// ---- inputs -----------------------------------------------------------------------

/** The additions of PARAMETERS and SELECT-OPTIONS that end a type or a default value. */
const INPUT_ADDITIONS = new Set([
  'DEFAULT', 'OBLIGATORY', 'MEMORY', 'LOWER', 'RADIOBUTTON', 'AS', 'NO-DISPLAY', 'USER-COMMAND', 'MODIF', 'MATCHCODE',
  'VALUE', 'LENGTH', 'DECIMALS', 'VISIBLE', 'NO-EXTENSION', 'NO', 'TYPE', 'LIKE', 'FOR', 'VALUE-REQUEST', 'HELP-REQUEST', 'NO-DATABASE',
]);

function selectionField(tokens) {
  const first = tokens[0].v;
  const options = first === 'SELECT-OPTIONS';
  if (!options && first !== 'PARAMETERS' && first !== 'PARAMETER') return undefined;
  if (tokens.length < 2 || !isKeyword(tokens)) return undefined;
  const depths = depthsOf(tokens);
  const { name, dynamic } = named(tokens, 1);
  const until = (from) => {
    let end = from;
    while (end < tokens.length && !(depths[end] === 0 && tokens[end].word && INPUT_ADDITIONS.has(tokens[end].v))) end += 1;
    return end;
  };
  const after = (at) => written(tokens.slice(at + 1, until(at + 1)));
  const typed = find(tokens, depths, options ? ['FOR'] : ['TYPE', 'LIKE'], 2);
  const initial = find(tokens, depths, ['DEFAULT'], 2);
  const group = find(tokens, depths, ['RADIOBUTTON'], 2);
  const shown = find(tokens, depths, ['CHECKBOX', 'LISTBOX'], 2);
  return {
    kind: options ? 'select-option' : 'parameter',
    name: dynamic ? null : name,
    type: typed === -1 ? null : `${tokens[typed].v} ${after(typed)}`,
    ...(find(tokens, depths, ['OBLIGATORY'], 2) === -1 ? {} : { obligatory: true }),
    ...(initial === -1 ? {} : { default: after(initial) }),
    ...(group !== -1 ? { shown_as: `radio button of group ${tokens[group + 2]?.raw ?? ''}` } : shown !== -1 ? { shown_as: tokens[shown].v.toLowerCase() } : {}),
    ...(find(tokens, depths, ['NO-DISPLAY'], 2) === -1 ? {} : { no_display: true }),
    ...(dynamic ? { dynamic } : {}),
  };
}

const DIRECTIONS = new Set(['IMPORTING', 'EXPORTING', 'CHANGING', 'RETURNING', 'TABLES']);
/** The words that go on with a type after TYPE or LIKE, before its name. */
const TYPE_WORDS = new Set(['REF', 'TO', 'LINE', 'OF', 'STANDARD', 'SORTED', 'HASHED', 'INDEX', 'ANY', 'TABLE', 'RANGE']);

/** The parameters a FUNCTION or METHODS statement declares: each { name, direction, type, optional, default, tokens }. */
function parametersOf(tokens) {
  const found = [];
  let direction;
  let at = 2;
  while (at < tokens.length) {
    const v = word(tokens, at);
    if (v !== undefined && DIRECTIONS.has(v)) {
      direction = v.toLowerCase();
      at += 1;
      continue;
    }
    if (v === 'RAISING' || v === 'EXCEPTIONS') break;
    if (direction === undefined || v === undefined || v === 'PREFERRED') {
      if (v === 'PREFERRED') at += 2;
      at += 1;
      continue;
    }
    const start = at;
    const byValue = (v === 'VALUE' || v === 'REFERENCE') && sign(tokens[at + 1], '(');
    const nameToken = tokens[byValue ? at + 2 : at];
    if (nameToken === undefined) break;
    at += byValue ? 4 : 1;
    let type = null;
    if (['TYPE', 'LIKE', 'STRUCTURE'].includes(word(tokens, at))) {
      const from = at;
      at += 1;
      while (TYPE_WORDS.has(word(tokens, at) ?? '')) at += 1;
      // The name, unless the type is a generic table alone (`TYPE STANDARD TABLE`).
      const alone = word(tokens, at - 1) === 'TABLE' && (tokens[at] === undefined || DIRECTIONS.has(tokens[at].v) || ['OPTIONAL', 'DEFAULT', 'RAISING', 'EXCEPTIONS'].includes(tokens[at].v) || tokens[at + 1]?.word === true);
      if (!alone) {
        at += 1;
        while (sign(tokens[at], '=>') || sign(tokens[at - 1], '=>')) at += 1;
      }
      type = written(tokens.slice(from, at));
    }
    const optional = word(tokens, at) === 'OPTIONAL';
    if (optional) at += 1;
    let initial;
    if (word(tokens, at) === 'DEFAULT') {
      const from = at + 1;
      at += 2;
      while (at < tokens.length && (!tokens[at].word || sign(tokens[at - 1], '=>') || sign(tokens[at - 1], '-'))) at += 1;
      initial = written(tokens.slice(from, at));
    }
    found.push({
      name: nameToken.v.startsWith('!') ? nameToken.v.slice(1) : nameToken.v,
      direction,
      type,
      ...(optional ? { optional } : {}),
      ...(initial === undefined ? {} : { default: initial }),
      tokens: tokens.slice(start, at),
    });
  }
  return found;
}

// ---- data ----------------------------------------------------------------------------

/**
 * The sources of the SELECTs of a statement, subqueries among them: after the
 * FROM of each SELECT, at its own depth, and after every JOIN. An internal
 * table (`@itab`) and a common table expression (`+name`) are no database
 * access.
 */
function sourcesOf(tokens, depths) {
  const found = [];
  const take = (from) => {
    let at = from;
    // `( a JOIN b … )` is a join in parentheses, `(name)` a name in a variable.
    while (sign(tokens[at], '(') && tokens[at + 1]?.glued !== true) at += 1;
    if (sign(tokens[at], '@') || sign(tokens[at], '+') || tokens[at] === undefined) return;
    // `HIERARCHY( SOURCE view … )`: its source is what is read.
    if (tokens[at].word && tokens[at].v.startsWith('HIERARCHY') && sign(tokens[at + 1], '(')) {
      const source = tokens.findIndex((token, place) => place > at && token.word && token.v === 'SOURCE');
      if (source === -1) return;
      at = source + 1;
      if (sign(tokens[at], '+') || sign(tokens[at], '@') || word(tokens, at)?.startsWith('HIERARCHY')) return;
    }
    const { name, dynamic } = named(tokens, at);
    found.push({ table: name, access: 'read', ...(dynamic ? { dynamic } : {}) });
  };
  /** The depths of the SELECTs whose FROM is still to come. */
  const open = new Set();
  let selecting = false;
  tokens.forEach((token, at) => {
    if (!token.word) return;
    const before = tokens[at - 1];
    if (token.v === 'SELECT' && isKeyword(tokens, at) && (at === 0 || sign(before, '(') || sign(before, ')') || ['FOR', 'UNION', 'ALL', 'DISTINCT', 'INTERSECT', 'EXCEPT'].includes(before?.v))) {
      open.add(depths[at]);
      selecting = true;
    } else if (token.v === 'FROM' && open.has(depths[at])) {
      open.delete(depths[at]);
      take(at + 1);
    } else if (token.v === 'JOIN' && selecting) take(at + 1);
  });
  return found;
}

/** The second words of INSERT, MODIFY and DELETE that name something else than a table of the database. */
const NOT_TABLES = new Set([
  'TABLE', 'LINES', 'LINE', 'INITIAL', 'REPORT', 'TEXTPOOL', 'DYNPRO', 'SCREEN', 'CURRENT', 'ADJACENT', 'DATASET', 'VALUE', 'CORRESPONDING', 'CONV', 'NEW', 'REF',
]);

/**
 * The database access of a statement that writes; `proven` false where the
 * same words serve an internal table (`MODIFY x FROM wa`, `DELETE x FROM wa`,
 * `INSERT x`). Undefined for a statement on an internal table.
 */
function writeOf(tokens, depths) {
  const first = tokens[0].v;
  if (!isKeyword(tokens) || tokens.length < 2) return undefined;
  const has = (...names) => find(tokens, depths, names, 2) !== -1;
  const target = (at) => {
    const { name, dynamic, end } = named(tokens, at);
    return { table: name, access: first.toLowerCase(), ...(dynamic ? { dynamic } : {}), end };
  };
  const second = word(tokens, 1);
  if (first === 'UPDATE') return second === undefined && !sign(tokens[1], '(') ? undefined : target(1);
  if (first === 'INSERT' && second === 'INTO') return word(tokens, 2) === 'TABLE' ? undefined : target(2);
  if (first === 'DELETE' && second === 'FROM') {
    if (word(tokens, 2) === 'DATABASE') return { ...target(3), cluster: true };
    return ['MEMORY', 'SHARED'].includes(word(tokens, 2)) ? undefined : target(2);
  }
  if (second !== undefined && NOT_TABLES.has(second)) return undefined;
  if (sign(tokens[1], '(')) return first === 'INSERT' && has('INTO') ? undefined : target(1);
  // A component, a reference, a table body or a field symbol is none of the database's.
  if (second === undefined || second.includes('-') || ['->', '=>', '[', '('].some((v) => sign(tokens[2], v))) return undefined;
  if (first === 'INSERT') {
    if (has('INTO', 'INDEX')) return undefined;
    return { ...target(1), proven: has('FROM', 'CLIENT', 'CONNECTION', 'USING') };
  }
  if (has('INDEX', 'WHERE', 'TRANSPORTING', 'KEY', 'TO', 'STEP')) return undefined;
  const from = find(tokens, depths, ['FROM'], 2);
  const proven = (from !== -1 && (word(tokens, from + 1) === 'TABLE' || sign(tokens[from + 1], '@'))) || has('CLIENT', 'CONNECTION');
  return { ...target(1), proven };
}

/** The table of a data cluster a statement reads or writes: `EXPORT … TO DATABASE t(ar)`, `IMPORT … FROM DATABASE t(ar)`. */
function clusterOf(tokens, depths) {
  const at = find(tokens, depths, ['DATABASE'], 2);
  if (at === -1 || !isKeyword(tokens)) return undefined;
  const exported = tokens[0].v === 'EXPORT';
  if (tokens[at - 1].v !== (exported ? 'TO' : 'FROM')) return undefined;
  const { name, dynamic } = named(tokens, at + 1);
  return { table: name, access: exported ? 'modify' : 'read', cluster: true, ...(dynamic ? { dynamic } : {}) };
}

// ---- messages ----------------------------------------------------------------------------

/** The type and number of a message's short form (`e714`), or undefined for another word. */
function shortMessage(token) {
  if (token?.word !== true || token.v.length !== 4 || !'AEISWX'.includes(token.v[0])) return undefined;
  const number = token.v.slice(1);
  return [...number].every((c) => c >= '0' && c <= '9') ? { type: token.v[0], number } : undefined;
}

/** The message a statement gives with the word MESSAGE at `at`: its class undefined where the statement names none. */
function messageOf(tokens, at) {
  const own = tokens.slice(at);
  if (own.length < 2 || !isKeyword(own)) return undefined;
  const depths = depthsOf(own);
  const value = (place) => (own[place]?.literal ? { name: own[place].v.trim().toUpperCase() } : { name: null, dynamic: true });
  const short = shortMessage(own[1]);
  if (short !== undefined) {
    const inParens = sign(own[2], '(') && own[2].glued;
    return { ...(inParens ? { class: own[3]?.word && !own[3].open ? own[3].v : null } : {}), ...short, ...(inParens && own[3]?.open ? { dynamic: true } : {}) };
  }
  const typeAt = find(own, depths, ['TYPE'], 2);
  const type = typeAt === -1 ? undefined : value(typeAt + 1);
  if (own[1].word && own[1].v === 'ID' && own.length > 2) {
    const numberAt = find(own, depths, ['NUMBER'], 3);
    const numbered = own[numberAt + 1];
    const digits = numberAt !== -1 && numbered?.word && [...numbered.v].every((c) => c >= '0' && c <= '9');
    const number = digits ? { name: numbered.v.padStart(3, '0') } : numberAt === -1 ? { name: null, dynamic: true } : value(numberAt + 1);
    const id = value(2);
    return { class: id.name, type: type?.name ?? null, number: number.name, ...dynamicMark([id, type ?? { dynamic: true }, number]) };
  }
  // A text, or the text of an exception object: no message of a class.
  const placeholder = own[1].open || sign(own[1], '&');
  const end = typeAt === -1 ? own.length : typeAt;
  const symbol = own[1].word && own[1].v.startsWith('TEXT-');
  return {
    class: null,
    type: type?.name ?? null,
    number: null,
    ...(placeholder ? {} : { free_text: written(own.slice(1, end)) }),
    ...((own[1].literal || symbol) && type?.dynamic !== true ? {} : { dynamic: true }),
  };
}

// ---- authorizations ------------------------------------------------------------------------

function authorizationOf(tokens) {
  if (tokens[0].v !== 'AUTHORITY-CHECK' || word(tokens, 1) !== 'OBJECT') return undefined;
  const depths = depthsOf(tokens);
  const object = named(tokens, 2, true);
  const starts = tokens.flatMap((token, at) => (at > 2 && depths[at] === 0 && token.word && token.v === 'ID' && tokens[at - 1].v !== 'FIELD' ? [at] : []));
  const fields = starts.map((start, n) => {
    const part = tokens.slice(start, starts[n + 1] ?? tokens.length);
    const id = part[1]?.literal ? part[1].v.trim().toUpperCase() : null;
    const name = id === null ? { id, written: part[1]?.raw ?? null } : { id };
    return word(part, 2) === 'DUMMY' ? { ...name, dummy: true } : { ...name, field: written(part.slice(3)) };
  });
  const user = find(tokens, depths, ['USER'], 3);
  return {
    authorization_object: object.name,
    ...(user !== -1 && tokens[user - 1].v === 'FOR' ? { for_user: tokens[user + 1]?.raw ?? null } : {}),
    fields,
    ...dynamicMark([object, ...fields.map((field) => ({ dynamic: field.id === null }))]),
  };
}

// ---- calls outside, outputs, screens ---------------------------------------------------------

/** The function modules known to put something out, by what they put out. */
const OUTPUT_FUNCTIONS = new Map(
  Object.entries({
    alv: ['REUSE_ALV_GRID_DISPLAY', 'REUSE_ALV_GRID_DISPLAY_LVC', 'REUSE_ALV_LIST_DISPLAY', 'REUSE_ALV_HIERSEQ_LIST_DISPLAY', 'REUSE_ALV_BLOCK_LIST_DISPLAY'],
    file: ['GUI_DOWNLOAD', 'WS_DOWNLOAD', 'DOWNLOAD', 'WS_EXCEL', 'SAP_CONVERT_TO_XLS_FORMAT', 'EXCEL_OLE_STANDARD_DAT'],
    form: ['OPEN_FORM', 'START_FORM', 'WRITE_FORM', 'WRITE_FORM_LINES', 'END_FORM', 'CLOSE_FORM', 'PRINT_TEXT', 'SSF_FUNCTION_MODULE_NAME', 'SSF_OPEN', 'SSF_CLOSE', 'FP_JOB_OPEN', 'FP_JOB_CLOSE', 'FP_FUNCTION_MODULE_NAME'],
    mail: ['SO_NEW_DOCUMENT_SEND_API1', 'SO_NEW_DOCUMENT_ATT_SEND_API1', 'SO_DOCUMENT_SEND_API1', 'SO_OBJECT_SEND'],
    idoc: ['MASTER_IDOC_DISTRIBUTE', 'COMMUNICATION_IDOC_CREATE', 'EDI_DOCUMENT_OPEN_FOR_CREATE', 'IDOC_INBOUND_ASYNCHRONOUS', 'INBOUND_IDOC_PROCESS'],
    log: ['BAL_DSP_LOG_DISPLAY', 'BAL_DB_SAVE'],
  }).flatMap(([kind, names]) => names.map((name) => [name, kind])),
);
/** The classes known to put something out. */
const OUTPUT_CLASSES = new Map([
  ['CL_SALV_TABLE', 'alv'], ['CL_SALV_HIERSEQ_TABLE', 'alv'], ['CL_SALV_TREE', 'alv'], ['CL_SALV_GUI_TABLE_IDA', 'alv'], ['CL_GUI_ALV_GRID', 'alv'], ['CL_GUI_ALV_TREE', 'alv'],
  ['CL_BCS', 'mail'], ['CL_BCS_MESSAGE', 'mail'],
]);

/** Whether OPEN DATASET opens its file to be read alone: FOR INPUT. */
const opensForInput = (tokens, depths) => {
  const at = find(tokens, depths, ['FOR'], 3);
  return at !== -1 && word(tokens, at + 1) === 'INPUT';
};

/** What a statement puts out: { kind, target }; undefined for none. A list's WRITE, SKIP and ULINE have `list`. */
function outputOf(tokens, depths) {
  const [first, second] = [tokens[0].v, word(tokens, 1)];
  if (isKeyword(tokens)) {
    if (first === 'WRITE') return find(tokens, depths, ['TO']) === -1 ? { kind: 'list', target: null, list: true } : undefined;
    if (first === 'ULINE' || first === 'SKIP') return { kind: 'list', target: null, list: true };
    if (first === 'DELETE' && second === 'DATASET') return { kind: 'file', target: tokens[2]?.raw ?? null };
    if (first === 'OPEN' && second === 'DATASET' && !opensForInput(tokens, depths)) return { kind: 'file', target: tokens[2]?.raw ?? null };
    if (first === 'TRANSFER') {
      const to = find(tokens, depths, ['TO']);
      return to === -1 ? undefined : { kind: 'file', target: tokens[to + 1]?.raw ?? null };
    }
    if (first === 'NEW-PAGE' && find(tokens, depths, ['PRINT']) !== -1) return { kind: 'print', target: null };
  }
  if (first === 'CALL' && second === 'FUNCTION' && tokens[2]?.literal) {
    const name = tokens[2].v.trim().toUpperCase();
    const kind = OUTPUT_FUNCTIONS.get(name);
    return kind === undefined ? undefined : { kind, target: name };
  }
  for (let at = 0; at < tokens.length; at += 1) {
    const name = word(tokens, at);
    if (name === undefined) continue;
    if (name === 'CL_GUI_FRONTEND_SERVICES' && sign(tokens[at + 1], '=>') && word(tokens, at + 2) === 'GUI_DOWNLOAD') return { kind: 'file', target: `${name}=>GUI_DOWNLOAD` };
    const kind = OUTPUT_CLASSES.get(name);
    if (kind === undefined) continue;
    // Its static method called, or an object of it made.
    if (sign(tokens[at + 1], '=>') && sign(tokens[at + 3], '(')) return { kind, target: `${name}=>${tokens[at + 2].v}` };
    if (word(tokens, at - 1) === 'NEW' || (first === 'CREATE' && second === 'OBJECT' && word(tokens, at - 1) === 'TYPE')) return { kind, target: name };
  }
  return undefined;
}

/** The words that begin a call's parameters. */
const CALL_PARAMETERS = new Set(['EXPORTING', 'IMPORTING', 'TABLES', 'CHANGING', 'EXCEPTIONS', 'PARAMETER-TABLE']);

/**
 * The call of a function module: { name, dynamic?, destination?, mode? }; undefined for none.
 * `dynamic` where the name or the destination is held in a variable.
 */
function functionOf(tokens, depths) {
  if (tokens[0].v !== 'CALL' || word(tokens, 1) !== 'FUNCTION' || tokens.length < 3) return undefined;
  let end = 3;
  while (end < tokens.length && !(depths[end] === 0 && tokens[end].word && CALL_PARAMETERS.has(tokens[end].v))) end += 1;
  const head = tokens.slice(0, end);
  const has = (...words) => head.some((_, at) => at > 2 && words.every((each, n) => word(head, at + n) === each));
  const at = head.findIndex((token, place) => place > 2 && token.word && token.v === 'DESTINATION');
  const to = at === -1 ? undefined : head[at + 1];
  /** A destination out of a server group is three words: IN GROUP <group>. */
  const from = at === -1 ? [] : head.slice(at + 1, at + (word(head, at + 1) === 'IN' && word(head, at + 2) === 'GROUP' ? 4 : 2));
  const destination = to?.literal ? to.v.trim() : null;
  const mode = has('IN', 'UPDATE', 'TASK') ? 'in update task' : has('IN', 'BACKGROUND') ? 'in background' : has('STARTING', 'NEW', 'TASK') ? 'starting new task' : undefined;
  const { name, dynamic } = named(tokens, 2, true);
  return {
    name,
    ...(dynamic ? { dynamic } : {}),
    ...(to === undefined ? {} : { destination, ...(destination === null ? { destination_from: written(from), dynamic: true } : {}) }),
    ...(mode === undefined ? {} : { mode }),
  };
}

/** The kind of call outside a function module's mode makes, without a destination and with one. */
const OUTSIDE = new Map([
  ['in update task', ['update task', 'RFC']],
  ['in background', ['background RFC', 'background RFC']],
  ['starting new task', ['new task', 'asynchronous RFC']],
  [undefined, [undefined, 'RFC']],
]);

/** The call outside of a statement: { kind, target, destination? }; undefined for none. */
function externalOf(tokens, depths) {
  const [first, second] = [tokens[0].v, word(tokens, 1)];
  const target = (at, literal = false) => {
    const { name, dynamic } = named(tokens, at, literal);
    return { target: name, ...(dynamic ? { dynamic } : {}) };
  };
  if (first === 'SUBMIT' && isKeyword(tokens) && tokens.length > 1) return { kind: 'submit', ...target(1) };
  if ((first === 'CALL' && second === 'TRANSACTION') || (first === 'LEAVE' && second === 'TO' && word(tokens, 2) === 'TRANSACTION')) {
    return { kind: 'transaction', ...target(first === 'CALL' ? 2 : 3, true) };
  }
  const called = functionOf(tokens, depths);
  if (called === undefined) return undefined;
  const { name, mode, ...columns } = called;
  const kind = OUTSIDE.get(mode)[columns.destination === undefined ? 0 : 1];
  return kind === undefined ? undefined : { kind, target: name, ...columns };
}

function screenOf(tokens) {
  const [first, second, third] = [tokens[0].v, word(tokens, 1), word(tokens, 2)];
  const screen = (kind, at) => {
    const token = tokens[at];
    const known = token?.literal || (token?.word && [...token.v].every((c) => c >= '0' && c <= '9'));
    return { kind, name: known ? token.v.padStart(4, '0') : null, ...(known ? {} : { dynamic: true }) };
  };
  if (first === 'CALL' && second === 'SCREEN') return screen('call screen', 2);
  if (first === 'CALL' && second === 'SELECTION-SCREEN') return screen('call selection screen', 2);
  if (first === 'SET' && second === 'SCREEN') return screen('set screen', 2);
  if (first === 'LEAVE' && second === 'TO' && third === 'SCREEN') return screen('leave to screen', 3);
  if (first === 'MODULE' && second !== undefined && isKeyword(tokens)) return { kind: third === 'OUTPUT' ? 'PBO module' : 'PAI module', name: second };
  return undefined;
}

// ---- the flow -------------------------------------------------------------------------------

/** The second words of a GET that is no event of a logical database. */
const NOT_NODES = new Set(['TIME', 'CURSOR', 'PARAMETER', 'REFERENCE', 'BADI', 'PF-STATUS', 'LOCALE', 'DATASET', 'RUN', 'BIT', 'PROPERTY', 'PERMISSIONS']);
/** The events in the order a report runs through them; those of the shown list last. */
const PHASES = ['LOAD-OF-PROGRAM', 'INITIALIZATION', 'AT SELECTION-SCREEN OUTPUT', 'AT SELECTION-SCREEN', 'START-OF-SELECTION', 'GET', 'END-OF-SELECTION', 'LIST'];
const phaseOf = (event) => {
  const exact = PHASES.indexOf(event);
  if (exact !== -1) return exact;
  if (event.startsWith('AT SELECTION-SCREEN')) return 3;
  return event.startsWith('GET ') ? 5 : 7;
};

/** The event a statement opens, as written in capitals; undefined for none. */
function eventOf(tokens) {
  const [first, second, third] = [tokens[0].v, word(tokens, 1), word(tokens, 2)];
  const all = () => written(tokens).toUpperCase();
  if (tokens.length === 1) return ['LOAD-OF-PROGRAM', 'INITIALIZATION', 'START-OF-SELECTION', 'END-OF-SELECTION', 'TOP-OF-PAGE', 'END-OF-PAGE'].includes(first) ? first : undefined;
  if (first === 'TOP-OF-PAGE' && second === 'DURING') return all();
  if (first === 'AT' && second !== undefined) {
    const key = second.startsWith('PF') && second.length > 2 && [...second.slice(2)].every((c) => c >= '0' && c <= '9');
    return key || ['SELECTION-SCREEN', 'LINE-SELECTION', 'USER-COMMAND'].includes(second) ? all() : undefined;
  }
  if (first === 'GET' && second !== undefined && !NOT_NODES.has(second) && (tokens.length === 2 || third === 'LATE' || third === 'FIELDS')) {
    return `GET ${second}${third === 'LATE' ? ' LATE' : ''}`;
  }
  return undefined;
}

/** The words that open a block of their own, after which no event goes on. */
const BLOCKS = new Set(['FORM', 'MODULE', 'FUNCTION', 'METHOD', 'CLASS', 'INTERFACE']);

/** What a statement calls, as the flow names it: undefined for no call it follows. */
function callOf(tokens, depths) {
  const [first, second] = [tokens[0].v, word(tokens, 1)];
  if (first === 'PERFORM' && tokens.length > 1 && isKeyword(tokens)) {
    const form = named(tokens, 1);
    const inProgram = sign(tokens[2], '(') && tokens[2].glued ? 3 : find(tokens, depths, ['PROGRAM'], 2) + 1;
    const program = inProgram > 0 ? named(tokens, inProgram) : undefined;
    return { call: 'form', name: form.name, ...(program === undefined ? {} : { program: program.name }), ...dynamicMark([form, program ?? {}]) };
  }
  if (first === 'CALL' && second === 'FUNCTION' && tokens.length > 2) {
    const { name, dynamic } = named(tokens, 2, true);
    return { call: 'function', name, ...(dynamic ? { dynamic } : {}) };
  }
  const outside = externalOf(tokens, depths);
  if (outside !== undefined) return { call: outside.kind, name: outside.target, ...(outside.dynamic ? { dynamic: true } : {}) };
  const screen = screenOf(tokens);
  if (screen?.kind.startsWith('call')) return { call: screen.kind.slice(5), name: screen.name, ...(screen.dynamic ? { dynamic: true } : {}) };
  return undefined;
}

// ---- what a program declares ------------------------------------------------------------------

const DECLARING = new Set(['DATA', 'STATICS', 'CLASS-DATA', 'CONSTANTS', 'RANGES', 'SELECT-OPTIONS', 'PARAMETERS', 'PARAMETER', 'LOCAL']);
/** The words after which a FORM, FUNCTION or METHOD names a type, not a parameter. */
const TYPED_BY = new Set(['TYPE', 'LIKE', 'STRUCTURE', 'OF', 'TO', 'REF', 'LINE']);

/**
 * The names a statement shows to be variables of the program, so that a
 * write to one is none to the database: a name it declares (`declared`), or
 * one it uses as only an internal table can be (`used`).
 */
function variablesIn(tokens, depths) {
  const declared = [];
  const used = [];
  const add = (list, at) => {
    const name = word(tokens, at);
    if (name !== undefined) list.push(name);
  };
  const first = tokens[0].v;
  if (DECLARING.has(first) && isKeyword(tokens)) add(declared, word(tokens, 1) === 'BEGIN' ? 3 : 1);
  if (first === 'FORM' || first === 'FUNCTION') {
    for (let at = 2; at < tokens.length; at += 1) if (!TYPED_BY.has(word(tokens, at - 1) ?? '')) add(declared, at);
  }
  tokens.forEach((token, at) => {
    if (['DATA', 'FINAL'].includes(token.v) && sign(tokens[at + 1], '(') && sign(tokens[at + 3], ')')) add(declared, at + 2);
    if (token.word && sign(tokens[at + 1], '[') && tokens[at + 1].glued) add(used, at);
  });
  const [second, third] = [word(tokens, 1), word(tokens, 2)];
  if (first === 'LOOP' && second === 'AT' && third !== 'SCREEN') add(used, 2);
  if (['READ', 'DESCRIBE', 'MODIFY', 'DELETE'].includes(first) && second === 'TABLE') add(used, 2);
  if (first === 'SORT') add(used, 1);
  if (first === 'APPEND' || first === 'COLLECT') {
    const to = find(tokens, depths, ['TO', 'INTO']);
    add(used, to === -1 ? 1 : to + 1);
  }
  if (first === 'INSERT') {
    const into = find(tokens, depths, ['INTO'], 2);
    if (into !== -1) add(used, word(tokens, into + 1) === 'TABLE' ? into + 2 : into + 1);
  }
  if (first === 'SELECT') {
    const into = find(tokens, depths, ['TABLE']);
    if (into !== -1) add(used, sign(tokens[into + 1], '@') ? into + 2 : into + 1);
  }
  return { declared, used };
}

// ---- the calls into enhancements -----------------------------------------------------------------

/** The reference written from `at` on: { path: ['ME', '->', 'MO_EXIT'], end }, `open` where a placeholder or `->(name)` goes on with it. */
function pathAt(tokens, at) {
  const path = [tokens[at].v];
  let end = at + 1;
  while ((sign(tokens[end], '->') || sign(tokens[end], '=>')) && tokens[end].glued && tokens[end + 1]?.word && tokens[end + 1].glued) {
    path.push(tokens[end].v, tokens[end + 1].v);
    end += 2;
  }
  return { path, end, open: tokens.slice(at, end).some((token) => token.open), byName: sign(tokens[end], '->') && sign(tokens[end + 1], '(') };
}

/** The FILTERS of a GET BADI from `at` on, each { filter, value }, the value as written. */
function filtersOf(tokens, depths, at, end) {
  const starts = [];
  for (let place = at; place < end; place += 1) if (depths[place] === 0 && tokens[place].word && sign(tokens[place + 1], '=')) starts.push(place);
  return starts.map((start, n) => ({ filter: tokens[start].v, value: written(tokens.slice(start + 2, starts[n + 1] ?? end)) }));
}

/** The value of the parameter `name` of a call, from `at` on: its tokens, none where it is not given. */
function argumentAt(tokens, at, name) {
  for (let place = at; place < tokens.length; place += 1) if (word(tokens, place) === name && sign(tokens[place + 1], '=')) return place + 2;
  return undefined;
}

/** Whether CL_EXITHANDLER=>GET_INSTANCE, which answers the instance of a classic BAdI, is at `at`. */
const isExitHandler = (tokens, at) => word(tokens, at) === 'CL_EXITHANDLER' && sign(tokens[at + 1], '=>') && word(tokens, at + 2) === 'GET_INSTANCE';

/**
 * The places where a statement hands over to an enhancement, as written:
 * { kind, badi?, dynamic?, handle (a path), method?, … }. `badi` only where
 * the statement itself names it; `handle`, the variable that tells it
 * otherwise. `classic call` is any method call through a reference: one of a
 * classic BAdI where its variable is an instance of one.
 */
function enhancementsIn(tokens, depths) {
  const [first, second] = [tokens[0].v, word(tokens, 1)];
  if (first === 'GET' && second === 'BADI' && tokens[2]?.word) {
    const { path, end, open } = pathAt(tokens, 2);
    const at = (...names) => find(tokens, depths, names, end);
    const type = at('TYPE');
    const filters = at('FILTERS');
    const table = at('FILTER-TABLE');
    const context = at('CONTEXT');
    const given = type === -1 ? (open ? { name: null, dynamic: true } : undefined) : named(tokens, type + 1);
    return [
      {
        kind: 'get badi',
        handle: path,
        ...(given === undefined ? {} : { badi: given.name, ...(given.dynamic ? { dynamic: true } : {}) }),
        ...(filters === -1 ? {} : { filters: filtersOf(tokens, depths, filters + 1, context === -1 ? tokens.length : context) }),
        ...(table === -1 ? {} : { filter_table: tokens[table + 1]?.raw ?? null }),
        ...(context === -1 ? {} : { context: written(tokens.slice(context + 1)) }),
      },
    ];
  }
  if (first === 'CALL' && second === 'BADI' && tokens[2]?.word) {
    const { path, byName, open } = pathAt(tokens, 2);
    const method = byName ? { method: null, dynamic: true } : { method: path.at(-1) };
    return [{ kind: 'call badi', handle: byName ? path : path.slice(0, -2), ...method, ...(open ? { badi: null, dynamic: true } : {}) }];
  }
  if (first === 'CALL' && second === 'CUSTOMER-FUNCTION') {
    const { name, dynamic } = named(tokens, 2, true);
    return [{ kind: 'customer function', number: name, ...(dynamic ? { dynamic } : {}) }];
  }
  const found = [];
  for (let at = 0; at < tokens.length; at += 1) {
    if (!tokens[at].word || (tokens[at].glued && ['->', '=>'].includes(tokens[at - 1]?.v))) continue;
    if (isExitHandler(tokens, at)) {
      const exit = argumentAt(tokens, at, 'EXIT_NAME');
      const instance = argumentAt(tokens, at, 'INSTANCE');
      const { name, dynamic } = exit === undefined ? {} : named(tokens, exit, true);
      found.push({
        kind: 'classic badi',
        handle: tokens[instance]?.word ? pathAt(tokens, instance).path : undefined,
        ...(exit === undefined ? {} : { badi: name, ...(dynamic ? { dynamic, badi_from: tokens[exit]?.raw ?? null } : {}) }),
      });
      continue;
    }
    const { path, end, byName } = pathAt(tokens, at);
    const called = (first === 'CALL' && second === 'METHOD' && at === 2) || (sign(tokens[end], '(') && tokens[end].glued);
    if (byName && first === 'CALL' && at === 2) found.push({ kind: 'classic call', handle: path, method: null, dynamic: true });
    else if (called && path.at(-2) === '->') found.push({ kind: 'classic call', handle: path.slice(0, -2), method: path.at(-1) });
  }
  return found;
}

/** The variables and parameters a declaring statement types, each { name, type }: the name after TYPE REF TO, null for another type. */
function typedIn(tokens) {
  const first = tokens[0].v;
  const refersTo = (at) =>
    word(tokens, at) === 'TYPE' && word(tokens, at + 1) === 'REF' && word(tokens, at + 2) === 'TO' && tokens[at + 3]?.word && !tokens[at + 3].open && !sign(tokens[at + 4], '=>')
      ? tokens[at + 3].v
      : null;
  if (DECLARING.has(first) && first !== 'LOCAL' && isKeyword(tokens)) {
    if (tokens[1]?.word !== true) return [];
    const at = word(tokens, 2) === 'OF' && word(tokens, 1) === 'BEGIN' ? 3 : 1;
    return tokens[at]?.word ? [{ name: tokens[at].v, type: at === 3 ? null : refersTo(2) }] : [];
  }
  if (!['FORM', 'FUNCTION', 'METHODS', 'CLASS-METHODS'].includes(first)) return [];
  return tokens.flatMap((token, at) => {
    const type = at < 2 ? null : refersTo(at + 1) ?? (sign(tokens[at + 1], ')') ? refersTo(at + 2) : null);
    return type === null || !token.word ? [] : [{ name: token.v.startsWith('!') ? token.v.slice(1) : token.v, type }];
  });
}

// ---- the walk over the code ---------------------------------------------------------------------

const TABLES = ['inputs', 'data', 'messages', 'authorizations', 'external_calls', 'function_calls', 'enhancement_calls', 'outputs', 'flow', 'conditions', 'screens'];
const rowsOf = Object.fromEntries(TABLES.map((table) => [table, []]));

/** What is known of each object while its units are read, by its place in the index. */
const facts = index.objects.map(() => ({
  /** Its includes, in the order its code names them. */
  includes: [],
  /** The class its REPORT (FUNCTION-POOL, PROGRAM) names for messages; `opened` where that statement was read. */
  messageClass: undefined,
  opened: false,
  macros: new Map(),
  /** Names shown to be variables: of the whole object, and of one unit. */
  variables: new Set(),
  local: new Map(),
  used: [],
  /** The work areas TABLES declares: each is named as its table of the database. */
  workAreas: new Set(),
  /** The lines read of each include, as [first, last]. */
  covered: new Map(),
  seen: new Set(),
  /** The variables declared, by scope (`global`, `unit …`, `class …`, `method …`) and name; its classes, each with the one it inherits from. */
  scopes: new Map(),
  classes: new Map(),
}));

/** The part of a unit's id after its object: with the object, the id excerpt.js takes. */
const unitPart = (unit) => unit.unit.slice(unit.unit.indexOf(' / ') + 3);

/** Every statement of every unit with its place: what the passes below go over. */
const statements = [];
for (const { unit, at, text } of read) {
  const fact = facts[at];
  for (const { include, first_line, last_line } of unit.segments) {
    if (include === undefined || include === null || first_line === null) continue;
    const name = includeName(include);
    if (!fact.includes.includes(name)) fact.includes.push(name);
    fact.covered.set(name, [...(fact.covered.get(name) ?? []), [first_line, last_line]]);
  }
  let macro;
  /** How often the same text came on the same line of this unit, so that code read twice gives its rows once. */
  const repeated = new Map();
  for (const statement of statementsOf(text)) {
    const tokens = factTokens(statement);
    if (tokens.length === 0) continue;
    const place = placeOf(unit.segments, statement.line);
    const where = {
      object: ids[at],
      unit: unitPart(unit),
      include: place.include === undefined ? null : includeName(place.include),
      line: place.include_line ?? null,
      ...(unit.level === 'enhancement' ? { enhancement: unit.object_name } : {}),
    };
    const lineOf = (line) => placeOf(unit.segments, line).include_line ?? null;
    const base = { at, unit, tokens, depths: depthsOf(tokens), text: statement.text, where, lineOf };
    const closer = foreignEnd(tokens);
    const native = closer === 'ENDEXEC';
    const procedure = closer === 'ENDMETHOD';
    const spot = `${where.include}\n${where.line}\n${statement.text}`;
    const count = (repeated.get(spot) ?? 0) + 1;
    repeated.set(spot, count);
    const key = where.line === null ? `${unit.unit}\n${statement.line}\n${spot}\n${count}` : `${spot}\n${count}`;
    const again = facts[at].seen.has(key);
    facts[at].seen.add(key);
    if (word(tokens, 0) === 'DEFINE' && tokens.length === 2) {
      macro = tokens[1].v;
      if (!fact.macros.has(macro)) fact.macros.set(macro, { object: ids[at], macro, include: where.include, line: where.line, called_at: [] });
      continue;
    }
    if (word(tokens, 0) === 'END-OF-DEFINITION') {
      macro = undefined;
      continue;
    }
    statements.push({ ...base, again, macro, ...(native ? { native } : {}), ...(procedure ? { procedure } : {}) });
  }
}

// First what the whole object says: its message class, its variables, the calls of its macros.
for (const { at, unit, tokens, depths, where, again, macro } of statements) {
  const fact = facts[at];
  const first = word(tokens, 0);
  if (first === undefined) continue;
  if (['REPORT', 'PROGRAM', 'FUNCTION-POOL', 'CLASS-POOL'].includes(first) && isKeyword(tokens)) {
    fact.opened = true;
    const id = find(tokens, depths, ['MESSAGE-ID']);
    if (id !== -1) fact.messageClass = tokens[id + 1]?.v;
  }
  const { declared, used } = variablesIn(tokens, depths);
  const global = unit.level === 'declarations' || unit.level === 'event' || unit.level === 'module';
  const own = fact.local.get(unit.unit) ?? new Set();
  fact.local.set(unit.unit, own);
  for (const name of declared) (global ? fact.variables : own).add(name);
  for (const name of used) fact.used.push({ name, unit: unit.unit });
  if (first === 'TABLES' && word(tokens, 1) !== undefined) fact.workAreas.add(word(tokens, 1));
  if (!again && fact.macros.has(first) && isKeyword(tokens)) {
    fact.macros.get(first).called_at.push({ unit: where.unit, include: where.include, line: where.line, ...(macro === undefined ? {} : { macro }) });
  }
}

// A name used as an internal table is one of its unit where the unit declares it, else of the whole object.
for (const { variables, local, used } of facts) {
  for (const { name, unit } of used) if (!local.get(unit).has(name)) variables.add(name);
}

/** What is known of the object a source code plug-in stands in, whose variables and message class are its own too; undefined for any other unit. */
const hostOf = (unit) => {
  const host = unit.hooks?.[0]?.object;
  return host === undefined ? undefined : facts[objectAt.get(objectId(host.slice(0, host.indexOf(' ')), host.slice(host.indexOf(' ') + 1)))];
};
/** Whether `name` is a variable for the code of `unit`. */
const isVariableOf = (at, unit, name) =>
  facts[at].variables.has(name) || facts[at].local.get(unit.unit).has(name) || hostOf(unit)?.variables.has(name) === true;

/** Adds a row to `table`: the place, the code, the table's own columns, and the macro its statement stands in. */
function row(table, { where, text, macro }, columns, place = {}) {
  const made = { ...where, code: text, ...place, ...columns, ...(macro === undefined ? {} : { macro }) };
  if (!made.object.startsWith('CLAS') && isModified(made.include, made.line)) made.in_development = true;
  rowsOf[table].push(made);
  return made;
}

/** The gap a row stands for: its place and why. */
const gapAt = ({ where, text }, code, message) => gaps.push({ ...where, statement: text, code, message });

// ---- whose variable a name is ----------------------------------------------------------------------

/** The class a method's unit belongs to, and the method: its part `CLASS=>METHOD`, or `METHOD` of the object's own class. */
function methodOf(unit) {
  const cut = unit.part.indexOf('=>');
  return cut === -1 ? { owner: unit.object_name, method: unit.part.toUpperCase() } : { owner: unit.part.slice(0, cut).toUpperCase(), method: unit.part.slice(cut + 2).toUpperCase() };
}

/** The variable `name` of a scope, made once: { types }, every type it is declared with there, null for one that is no reference by name. */
function declare(fact, scopeKey, name, type) {
  if (!fact.scopes.has(scopeKey)) fact.scopes.set(scopeKey, new Map());
  const names = fact.scopes.get(scopeKey);
  if (!names.has(name)) names.set(name, { types: new Set() });
  names.get(name).types.add(type);
}

let declaringUnit;
let declaringClass;
/** The structure a BEGIN OF opened: its components are named behind it. */
let structure = [];
for (const { at, unit, tokens, depths } of statements) {
  if (unit !== declaringUnit) {
    declaringUnit = unit;
    declaringClass = undefined;
    structure = [];
  }
  const fact = facts[at];
  const [first, second, third] = [word(tokens, 0), word(tokens, 1), word(tokens, 2)];
  if ((first === 'CLASS' && third === 'DEFINITION' && !['DEFERRED', 'LOAD', 'LOCAL'].includes(word(tokens, 3))) || (first === 'INTERFACE' && !['DEFERRED', 'LOAD', 'LOCAL'].includes(third))) {
    declaringClass = second;
    const from = find(tokens, depths, ['INHERITING']);
    fact.classes.set(second, from === -1 ? {} : { parent: word(tokens, from + 2) });
  } else if (first === 'ENDCLASS' || first === 'ENDINTERFACE') declaringClass = undefined;
  if (first === undefined) continue;
  const shared = ['declarations', 'event', 'module'].includes(unit.level);
  const own = declaringClass !== undefined ? `class ${declaringClass}` : shared ? 'global' : `unit ${unit.unit}`;
  const typed = typedIn(tokens);
  if (first === 'METHODS' || first === 'CLASS-METHODS') {
    for (const { name, type } of typed) declare(fact, `method ${declaringClass}=>${second}`, name, type);
    for (const { name } of parametersOf(tokens)) if (!typed.some((each) => each.name === name)) declare(fact, `method ${declaringClass}=>${second}`, name, null);
    continue;
  }
  if (DECLARING.has(first) && second === 'END' && third === 'OF') {
    structure.pop();
    continue;
  }
  const prefix = structure.map((name) => `${name}-`).join('');
  for (const { name, type } of typed) declare(fact, own, prefix + name, type);
  if (DECLARING.has(first) && second === 'BEGIN' && third === 'OF' && word(tokens, 3) !== undefined) structure.push(word(tokens, 3));
  if (DECLARING.has(first) && isKeyword(tokens)) continue;
  for (const name of variablesIn(tokens, depths).declared) if (!typed.some((each) => each.name === name)) declare(fact, own, name, null);
}

/**
 * The variable `name` as a class of the object `at` declares it, or a class
 * it inherits from; `known` false where the corpus does not hold the
 * definition of one of them.
 */
function attributeOf(at, className, name) {
  const passed = new Set();
  let [place, owner] = [at, className];
  while (owner !== undefined && !passed.has(owner)) {
    passed.add(owner);
    if (!facts[place].classes.has(owner)) place = objectAt.get(`CLAS ${owner}`);
    const declared = place === undefined ? undefined : facts[place].classes.get(owner);
    if (declared === undefined) return { known: false };
    const variable = facts[place].scopes.get(`class ${owner}`)?.get(name);
    if (variable !== undefined) return { known: true, variable };
    owner = declared.parent;
  }
  return { known: true };
}

/** The variable the reference `path` of `unit` is, by the rules of its scope: local, of the class, of the program. Undefined where the code read does not tell. */
function variableOf(at, unit, path) {
  if (path === undefined) return undefined;
  const { scopes } = facts[at];
  const method = unit.level === 'method' ? methodOf(unit) : undefined;
  if (path.length === 3) {
    const owner = path[1] === '=>' ? path[0] : path[0] === 'ME' ? method?.owner : undefined;
    return owner === undefined ? undefined : attributeOf(at, owner, path[2]).variable;
  }
  if (path.length !== 1) return undefined;
  const [name] = path;
  const local = scopes.get(`unit ${unit.unit}`)?.get(name);
  if (local !== undefined) return local;
  if (method !== undefined) {
    const parameter = scopes.get(`method ${method.owner}=>${method.method}`)?.get(name);
    if (parameter !== undefined) return parameter;
    const { known, variable } = attributeOf(at, method.owner, name);
    if (variable !== undefined || !known) return variable;
  }
  return scopes.get('global')?.get(name) ?? hostOf(unit)?.scopes.get('global')?.get(name);
}

/** The one type a variable is declared with as a reference, undefined where there is none or more than one. */
const typeOf = (variable) => (variable?.types.size === 1 ? ([...variable.types][0] ?? undefined) : undefined);

/** The calls of CL_EXITHANDLER that fill a variable: what makes a method call through it one of a classic BAdI. */
for (const { at, unit, tokens, depths, again } of statements) {
  if (again || word(tokens, 0) === undefined) continue;
  for (const { kind, handle, badi, dynamic } of enhancementsIn(tokens, depths)) {
    const variable = kind === 'classic badi' ? variableOf(at, unit, handle) : undefined;
    if (variable !== undefined) variable.exits = [...(variable.exits ?? []), { badi: badi ?? null, dynamic }];
  }
}

/** The rows of a statement's calls into enhancements: each BAdI by its name where the code proves it, else a gap. */
function enhancementRows(statement) {
  const { at, unit, tokens, depths } = statement;
  for (const { kind, handle, badi, dynamic, ...columns } of enhancementsIn(tokens, depths)) {
    if (kind === 'customer function') {
      row('enhancement_calls', statement, { kind, ...columns, ...(dynamic ? { dynamic } : {}) });
      continue;
    }
    const variable = variableOf(at, unit, handle);
    const type = typeOf(variable);
    const shown = { handle: handle?.join('') ?? null };
    let name = badi;
    let unnamed = dynamic === true && badi === null;
    let why;
    if (kind === 'classic call') {
      if (variable?.exits === undefined) continue;
      const names = new Set(variable.exits.map((exit) => exit.badi));
      name = names.size === 1 ? [...names][0] : null;
      unnamed = name === null && variable.exits.every((exit) => exit.dynamic);
      why = 'the code gives its instance for no BAdI by name, or for more than one';
    } else if (kind === 'classic badi') why = 'EXIT_NAME is not given: the system finds the BAdI by the interface of the instance';
    else if (name === undefined) {
      name = type === 'CL_BADI_BASE' ? null : (type ?? null);
      why = type === undefined ? `${shown.handle} is not declared once as TYPE REF TO a BAdI in the code read` : `${shown.handle} is a reference to any BAdI`;
    }
    const classic = kind.startsWith('classic');
    row('enhancement_calls', statement, {
      kind: kind === 'classic call' ? 'classic badi call' : kind,
      badi: name ?? null,
      ...(classic ? { interface: type ?? null } : {}),
      ...shown,
      ...columns,
      ...(dynamic || unnamed ? { dynamic: true } : {}),
    });
    if ((name ?? null) === null && !unnamed) gapAt(statement, 'badi_unknown', `the BAdI is not known: ${why}`);
  }
}

let event;
let unitNow;
/** The row of each unit's list output: a WRITE is one line of a list, the unit writes the list. */
const lists = new Map();
/** The classes whose public methods the code read declares, and the section a declaration stands in. */
const scope = { name: undefined, section: undefined };

/** The parameters a METHODS statement declares, as inputs, where the method is public or its section is not known. */
function methodInputs(statement, owner, section) {
  const { tokens, where, lineOf, macro } = statement;
  const method = word(tokens, 1);
  if (method === undefined || !isKeyword(tokens) || section === 'PROTECTED' || section === 'PRIVATE') return;
  const name = owner === undefined ? method : `${owner}=>${method}`;
  for (const { tokens: own, ...parameter } of parametersOf(tokens)) {
    row('inputs', { where: { ...where, line: lineOf(own[0].line) ?? where.line }, text: written(own), macro }, {
      kind: 'method parameter',
      of: name,
      ...parameter,
      visibility: section === undefined ? null : 'public',
    });
  }
}

/** Follows CLASS, INTERFACE and the sections in `statement`; true where it is a METHODS statement inside `scope`. */
function declares({ tokens }) {
  const [first, second] = [word(tokens, 0), word(tokens, 1)];
  if (first === 'CLASS' && word(tokens, 2) === 'DEFINITION' && !['DEFERRED', 'LOAD', 'LOCAL'].includes(word(tokens, 3))) {
    scope.name = second;
    scope.section = undefined;
  } else if (first === 'INTERFACE' && second !== undefined && !['DEFERRED', 'LOAD', 'LOCAL'].includes(word(tokens, 2))) {
    scope.name = second;
    scope.section = 'PUBLIC';
  } else if (second === 'SECTION') scope.section = first;
  else if (first === 'ENDCLASS' || first === 'ENDINTERFACE') scope.name = undefined;
  return (first === 'METHODS' || first === 'CLASS-METHODS') && scope.name !== undefined;
}

for (const statement of statements) {
  const { at, unit, tokens, depths, text, where, lineOf, macro } = statement;
  if (unit !== unitNow) {
    unitNow = unit;
    event = undefined;
    scope.name = undefined;
  }
  if (statement.again) continue;
  const first = word(tokens, 0);
  const fact = facts[at];

  // The flow: an event opened, what it calls; nothing of a macro's definition.
  if (macro === undefined) {
    const opened = first === undefined ? undefined : eventOf(tokens);
    if (opened !== undefined) event = row('flow', statement, { event: opened, calls: [] });
    else if (first !== undefined && BLOCKS.has(first) && isKeyword(tokens)) event = undefined;
    else if (event !== undefined && first !== undefined) {
      const called = fact.macros.has(first) && isKeyword(tokens) ? { call: 'macro', name: first } : callOf(tokens, depths);
      if (called !== undefined) event.calls.push({ ...called, ...(where.include === event.include ? {} : { include: where.include }), line: where.line });
    }
  }

  // The parameters of the methods a class declares.
  if (declares(statement)) methodInputs(statement, ids[at] === `CLAS ${scope.name}` || ids[at] === `INTF ${scope.name}` ? undefined : scope.name, scope.section ?? 'PUBLIC');

  if (statement.native || statement.procedure) {
    row('data', statement, { table: null, access: 'native SQL', dynamic: true });
    gapAt(statement, 'native_sql', statement.native ? 'its native SQL up to ENDEXEC is not taken apart: the tables it uses are not known' : 'its body is written in the language of the database and is not taken apart: the tables after USING are in the code of the row');
    continue;
  }
  for (const source of sourcesOf(tokens, depths)) row('data', statement, source);
  if (first === undefined) continue;

  const field = selectionField(tokens);
  if (field !== undefined) row('inputs', statement, field);
  if (first === 'OPEN' && word(tokens, 1) === 'DATASET' && isKeyword(tokens) && opensForInput(tokens, depths)) row('inputs', statement, { kind: 'file', name: tokens[2]?.raw ?? null });
  if (first === 'FUNCTION' && word(tokens, 1) !== undefined && isKeyword(tokens)) {
    for (const { tokens: own, ...parameter } of parametersOf(tokens)) {
      row('inputs', { ...statement, text: written(own) }, { kind: 'function parameter', of: word(tokens, 1), ...parameter }, { line: lineOf(own[0].line) });
    }
  }

  const write = ['INSERT', 'UPDATE', 'MODIFY', 'DELETE'].includes(first)
    ? writeOf(tokens, depths)
    : first === 'EXPORT' || first === 'IMPORT'
      ? clusterOf(tokens, depths)
      : undefined;
  if (write !== undefined) {
    const { end: _end, proven = true, ...columns } = write;
    if (['ENTITY', 'ENTITIES'].includes(columns.table) && first === 'MODIFY') {
      gapAt(statement, 'entity_write', 'it writes through a business object: the tables behind it are not in the statement');
    } else if (proven) row('data', statement, columns);
    else {
      const isVariable = isVariableOf(at, unit, columns.table);
      if (!isVariable) {
        const isTable = fact.workAreas.has(columns.table) || hostOf(unit)?.workAreas.has(columns.table) === true;
        row('data', statement, { ...columns, ...(isTable ? {} : { unproven: true }) });
        if (!isTable) gapAt(statement, 'write_unproven', `${columns.table} is not declared as a variable in the code read: a table of the database, or an internal table declared where the corpus has no code`);
      }
    }
  }

  const messageAt = first === 'MESSAGE' ? 0 : first === 'RAISE' ? find(tokens, depths, ['MESSAGE']) : -1;
  const message = messageAt === -1 ? undefined : messageOf(tokens, messageAt);
  if (message !== undefined) {
    if (message.class !== undefined) row('messages', statement, message);
    else {
      const program = hostOf(unit) ?? fact;
      row('messages', statement, { class: program.messageClass ?? null, ...message, class_from: program.messageClass === undefined ? null : 'MESSAGE-ID of the program' });
      if (program.messageClass === undefined) {
        gapAt(statement, 'message_class_unknown', program.opened ? 'it names no class, and neither does the program' : 'it names no class; the statement that opens the program (REPORT … MESSAGE-ID) is not in the corpus');
      }
    }
  }

  const authorization = authorizationOf(tokens);
  if (authorization !== undefined) row('authorizations', statement, authorization);
  const external = externalOf(tokens, depths);
  if (external !== undefined) row('external_calls', statement, external);
  const called = functionOf(tokens, depths);
  if (called !== undefined) row('function_calls', statement, called);
  enhancementRows(statement);
  const screen = screenOf(tokens);
  if (screen !== undefined) row('screens', statement, screen);
  if (['IF', 'ELSEIF', 'CASE', 'CHECK'].includes(first) && isKeyword(tokens)) row('conditions', statement, { kind: first });

  const output = outputOf(tokens, depths);
  if (output !== undefined) {
    const { list, ...columns } = output;
    const key = `${unit.unit}\n${where.include}\n${macro}`;
    if (list && lists.has(key)) lists.get(key).lines.push(where.line);
    else {
      const made = row('outputs', statement, { ...columns, ...(list ? { lines: [where.line] } : {}) });
      if (list) lists.set(key, made);
    }
  }
}

// The declarations an outline holds beside the units: the signatures of the methods.
const withoutSection = new Set();
objectData.forEach((data, at) => {
  const isClass = index.objects[at].object_type.startsWith('CLAS');
  const isInterface = index.objects[at].object_type.startsWith('INTF');
  // An object one step outside the development is an outline only: its interface is not the corpus's.
  if (index.objects[at].boundary) return;
  for (const { include, first_line, text } of data.declarations ?? []) {
    // One whose line a unit holds gave its rows there.
    const held = include === undefined || include === null ? [] : (facts[at].covered.get(includeName(include)) ?? []);
    if (first_line !== null && held.some(([first, last]) => first <= first_line && first_line <= last)) continue;
    scope.name = undefined;
    for (const statement of statementsOf(text)) {
      const tokens = factTokens(statement);
      if (tokens.length === 0) continue;
      const lineOf = (line) => (first_line === null ? null : first_line + line - 1);
      const inside = declares({ tokens });
      const alone = scope.name === undefined && ['METHODS', 'CLASS-METHODS'].includes(word(tokens, 0));
      if (!inside && !alone) continue;
      const where = { object: ids[at], unit: null, include: include === undefined || include === null ? null : includeName(include), line: lineOf(statement.line) };
      if (!facts[at].includes.includes(where.include)) facts[at].includes.push(where.include);
      const key = `${where.include}\n${where.line}\n${statement.text}\n1`;
      if (facts[at].seen.has(key)) continue;
      facts[at].seen.add(key);
      const made = { tokens, where, lineOf };
      if (inside) methodInputs(made, isClass && scope.name === index.objects[at].object_name ? undefined : scope.name, scope.section ?? 'PUBLIC');
      else {
        const before = rowsOf.inputs.length;
        methodInputs(made, undefined, isInterface ? 'PUBLIC' : undefined);
        if (!isInterface && rowsOf.inputs.length > before) withoutSection.add(ids[at]);
      }
    }
  }
});

// ---- what the corpus does not hold -----------------------------------------------------------------

/** The stretches of an include no unit holds, before and between those read: each `first-last`. */
function missingLines(ranges) {
  const missing = [];
  let next = 1;
  for (const [first, last] of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (first > next) missing.push(first - 1 === next ? String(next) : `${next}-${first - 1}`);
    next = Math.max(next, last + 1);
  }
  return missing;
}

objectData.forEach((data, at) => {
  const object = index.objects[at];
  const coded = object.object_type.startsWith('PROG') || object.object_type.startsWith('FUGR');
  if (!coded || object.boundary || object.kind !== undefined) return;
  const fact = facts[at];
  const lines = [...fact.covered].flatMap(([include, ranges]) => {
    const lines = data.sources?.find((source) => source.name === include)?.lines;
    const missing = missingLines(lines === undefined ? ranges : [...ranges, [lines + 1, lines + 1]]);
    return missing.length === 0 ? [] : [{ include, lines: missing }];
  });
  // An include read with no line has no unit; a function module's include is its unit.
  const known = new Set([...fact.covered.keys(), ...(data.sources ?? []).map((source) => source.name), ...(data.module_includes ?? [])]);
  const unread = (data.elements ?? []).map((element) => ({ type: element.type, name: element.name.toUpperCase() })).filter(({ type, name }) => type.endsWith('/I') && !known.has(name)).map(({ name }) => name);
  if (lines.length === 0 && unread.length === 0 && (data.units.length > 0 || (data.elements ?? []).length === 0)) return;
  gaps.push({
    object_type: object.object_type,
    object_name: object.object_name,
    code: 'code_outside_units',
    message: 'the corpus does not hold these lines and includes: selection screens, global declarations, macros and the opening statement with its MESSAGE-ID in them gave no row',
    lines_not_held: lines,
    ...(unread.length === 0 ? {} : { includes_without_a_unit: unread }),
  });
});
if (withoutSection.size > 0) {
  gaps.push({
    code: 'visibility_unknown',
    message: 'the corpus does not hold the definition of these classes, so not the section a method is declared in: the parameters of every method are in the inputs, visibility null',
    objects: [...withoutSection],
  });
}
for (const { unit, at, text } of read) {
  if (unit.level !== 'function' || rowsOf.inputs.some((each) => each.object === ids[at] && each.of === unit.name)) continue;
  const commented = text.split('\n').some((line) => line.startsWith('*"') && [...DIRECTIONS].some((word) => line.slice(2).trim().toUpperCase().startsWith(word)));
  if (commented) {
    gaps.push({ object: ids[at], unit: unitPart(unit), code: 'signature_in_comments', message: 'its parameters are in the comments of the source only: read the interface of the function module' });
  }
}

// ---- the tables, in order -----------------------------------------------------------------------------

/** The columns of every table, and of each its own. */
const COLUMNS = {
  all: 'object, then unit (object + " / " + unit is the id excerpt.js takes, unit null where the corpus has none with the line), include and line there; in_development: true where the line is one the development modified in a standard object; code: the statement as written, of a chain its keyword and the one part; dynamic: true where a name is held in a variable, the name null; macro: the macro whose definition holds the statement, its calls under macros; enhancement: the enhancement whose source code plug-in holds the statement, its include and line those of the plug-in',
  inputs: 'kind (parameter, select-option, function parameter, method parameter, file: one opened to be read); name, of a file the expression as written; type as written; obligatory, default, shown_as, no_display of a selection field; of, direction, optional, default of a parameter; visibility of the method of a parameter: public, or null where its section is not known',
  data: 'table; access (read, insert, update, modify, delete, native SQL); cluster: a data cluster in that table; unproven: the code alone does not prove the name is a table of the database',
  messages: 'class, type, number; class_from where the statement names no class; free_text for a text given in place of a message',
  authorizations: 'authorization_object; fields, each { id, field } with the value as written or { id, dummy }; for_user',
  external_calls: 'kind (RFC, asynchronous RFC, background RFC, new task, update task, submit, transaction); target; destination, or destination_from the variable that holds it',
  function_calls: 'name; destination, or destination_from the variable that holds it; mode (in update task, starting new task, in background); a call with a destination or a mode is also in external_calls',
  enhancement_calls: 'kind (get badi, call badi, classic badi: CL_EXITHANDLER=>GET_INSTANCE, classic badi call: a method called through such an instance, customer function); badi: the name of the BAdI, null where the code does not prove it; handle: its variable; method; filters, each { filter, value }, filter_table, context of GET BADI; badi_from: the variable that holds the name; interface: the one the variable of a classic BAdI refers to; number of a customer function',
  outputs: 'kind (list, alv, file, form, mail, idoc, log, print); target; a list has one row per unit and include, at its first WRITE, ULINE or SKIP, lines naming them all',
  flow: 'event, in the order a report runs through its events; calls: what the event calls by itself, each { call, name, program, line }, include where it is another',
  conditions: 'kind (IF, ELSEIF, CASE, CHECK)',
  screens: 'kind (call screen, call selection screen, set screen, leave to screen, PBO module, PAI module); name: the number of the screen or the name of the module',
};

/** A table's rows object by object, include by include, line by line; the flow by the order of its events. */
for (const table of TABLES) {
  const order = new Map(
    rowsOf[table].map((each) => {
      const at = objectAt.get(each.object);
      return [each, [at, table === 'flow' ? phaseOf(each.event) : 0, facts[at].includes.indexOf(each.include), each.line ?? 0]];
    }),
  );
  rowsOf[table].sort((a, b) => {
    const [one, other] = [order.get(a), order.get(b)];
    const at = one.findIndex((value, n) => value !== other[n]);
    return at === -1 ? 0 : one[at] - other[at];
  });
}

/** The macros of the corpus, and those a list of rows names. */
const macros = facts.flatMap((fact) => [...fact.macros.values()]);
const macrosIn = (rows) => {
  const names = new Set(rows.filter((each) => each.macro !== undefined).map((each) => `${each.object}\n${each.macro}`));
  return macros.filter((each) => names.has(`${each.object}\n${each.macro}`));
};

const some = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

async function store(text, description, key) {
  return (await call('WriteResource', { kind: 'transfer', text, description, mime_type: 'application/json' }, key)).uri;
}

const counts = Object.fromEntries(TABLES.map((table) => [table, rowsOf[table].length]));
const filled = TABLES.filter((table) => counts[table] > 0);
const refused = [];
const uris = await inLanes(filled, async (table, key) => {
  const rows = rowsOf[table];
  const called = macrosIn(rows);
  const head = JSON.stringify({ corpus: index.corpus, index_uri: args.index, table, columns: `${COLUMNS.all}. Of this table: ${COLUMNS[table]}`, ...(called.length === 0 ? {} : { macros: called }) });
  try {
    return await store(`${head.slice(0, -1)},"rows":[\n${rows.map((each) => JSON.stringify(each)).join(',\n')}\n]}`, `${index.corpus} / facts: ${table}`, key);
  } catch (error) {
    refused.push({ table, code: 'table_not_stored', message: String(error?.message ?? error) });
    return undefined;
  }
});
// In the order of the tables, not the order their writes ended in.
gaps.push(...filled.flatMap((table) => refused.filter((each) => each.table === table)));

/** The rows of a list by the value of `column`, the most frequent first. */
function tally(rows, column) {
  const found = new Map();
  for (const each of rows) {
    const value = each[column] ?? 'dynamic';
    found.set(value, (found.get(value) ?? 0) + 1);
  }
  return Object.fromEntries([...found].sort((a, b) => b[1] - a[1]));
}

/** What a table holds, in a line. */
const HOLDS = {
  inputs: 'the fields of the selection screens, the parameters of function modules and public methods, and the files opened to be read',
  data: 'the tables and views of the database, each access a row',
  messages: 'the messages with class, type and number',
  authorizations: 'the authorization checks with object, fields and values',
  external_calls: 'the calls outside: RFC, SUBMIT, transactions, update task',
  function_calls: 'every call of a function module, from any unit',
  enhancement_calls: 'the places where code of others can change what the program does: BAdIs, new and classic, and customer functions',
  outputs: 'what is put out: lists, ALV, files, forms, mail, IDocs',
  flow: 'the events in their order, each with what it calls',
  conditions: 'every IF, ELSEIF, CASE and CHECK: where a business rule may be',
  screens: 'the screens called and the PBO and PAI modules',
};
const KIND = { data: 'access', function_calls: 'name', messages: 'class', authorizations: 'authorization_object', flow: undefined };
const stored = filled.map((table, at) => ({
  table,
  holds: HOLDS[table],
  rows: counts[table],
  ...(uris[at] === undefined ? { not_stored: true } : { uri: uris[at] }),
  ...(table === 'flow' ? {} : { by: tally(rowsOf[table], KIND[table] ?? 'kind') }),
}));
const tables = stored.filter((each) => each.uri !== undefined);

const gapsUri = gaps.length === 0 ? undefined : await store(JSON.stringify({ corpus: index.corpus, index_uri: args.index, gaps }), `${index.corpus} / facts: the gaps, what is missing and why`, 0);

const factsUri = await store(
  JSON.stringify({
    corpus: index.corpus,
    index_uri: args.index,
    ...(gapsUri === undefined ? {} : { gaps_uri: gapsUri }),
    tables: Object.fromEntries(stored.map(({ table, uri, rows }) => [table, { uri: uri ?? null, rows, columns: COLUMNS[table] }])),
    columns: COLUMNS.all,
    macros,
  }),
  `${index.corpus} / facts: every table with its URI and columns, and the macros`,
  0,
);

const perObject = ids.flatMap((id) => {
  const own = Object.fromEntries(TABLES.map((table) => [table, rowsOf[table].filter((each) => each.object === id)]));
  const has = filled.filter((table) => own[table].length > 0);
  if (has.length === 0) return [];
  const accesses = {};
  for (const { table, access, dynamic, unproven } of own.data) {
    const name = `${table ?? (dynamic ? 'dynamic' : 'not known')}${unproven ? ' (unproven)' : ''}`;
    accesses[access] = [...new Set([...(accesses[access] ?? []), name])].sort();
  }
  return [
    {
      object: id,
      rows: Object.fromEntries(has.map((table) => [table, own[table].length])),
      ...(own.data.length === 0 ? {} : { tables: accesses }),
      ...(own.authorizations.length === 0 ? {} : { authorization_objects: Object.keys(tally(own.authorizations, 'authorization_object')) }),
      ...(own.external_calls.length === 0 ? {} : { external: [...new Set(own.external_calls.map((each) => `${each.kind} ${each.target ?? 'dynamic'}`))] }),
    },
  ];
});
const overviewUri = await store(
  JSON.stringify({
    corpus: index.corpus,
    index_uri: args.index,
    facts_uri: factsUri,
    ...(gapsUri === undefined ? {} : { gaps_uri: gapsUri }),
    tables: stored,
    no_row: TABLES.filter((table) => counts[table] === 0),
    objects: perObject,
  }),
  `${index.corpus} / facts overview: each table with its URI, each object with its counts`,
  0,
);

/** The evidence: what the run established, in sentences made from its counts, and where its knowledge ends. */
function evidenceOf() {
  const said = [];
  const missing = [];
  const coded = (code) => gaps.filter((gap) => gap.code === code);
  const outside = coded('code_outside_units');
  if (outside.length > 0) missing.push(`the corpus holds no code outside the units of ${some(outside.length, 'object')} (${outside.map((gap) => gap.object_name).join(', ')}), so selection screens, macros and the program's message class there are not in the tables`);
  if (refused.length > 0) missing.push(`the store refused the ${refused.length === 1 ? 'table' : 'tables'} ${refused.map((each) => each.table).join(', ')}`);
  const before = (index.gaps ?? []).length;
  if (before > 0) missing.push(`the corpus itself has ${some(before, 'gap')}`);
  const unproven = coded('write_unproven').length;
  if (unproven > 0) missing.push(`${some(unproven, 'write names', 'writes name')} a table the code alone does not prove to be one of the database`);
  const unclassed = coded('message_class_unknown').length;
  if (unclassed > 0) missing.push(`${some(unclassed, 'message has', 'messages have')} no known class`);
  const foreign = coded('native_sql').length + coded('entity_write').length;
  if (foreign > 0) missing.push(`${some(foreign, 'statement')} in native SQL or through a business object ${foreign === 1 ? 'is' : 'are'} not taken apart`);
  const commented = coded('signature_in_comments').length;
  if (commented > 0) missing.push(`${some(commented, 'function module has its', 'function modules have their')} parameters in comments only`);
  if (withoutSection.size > 0) missing.push(`the section of the methods of ${some(withoutSection.size, 'class', 'classes')} is not known`);
  if (missing.length > 0) said.push(`Partial: ${missing.join('; ')}.`);
  const lines = read.reduce((sum, each) => sum + (each.text === '' ? 0 : each.text.split('\n').length), 0);
  said.push(`The code of ${some(read.length, 'unit')} of ${some(new Set(read.map((each) => each.at)).size, 'object')} was read from the corpus: ${some(lines, 'line')}, ${some(statements.length, 'statement')}.`);
  said.push(`The tables hold ${some(TABLES.reduce((sum, table) => sum + counts[table], 0), 'row')}: ${TABLES.map((table) => `${counts[table]} ${table}`).join(', ')}.`);
  const outlines = index.objects.filter((object) => object.boundary && object.kind === undefined).length;
  if (outlines > 0) said.push(`${some(outlines, 'object')} outside the development ${outlines === 1 ? 'is' : 'are'} in the corpus as an outline only and gave no row.`);
  const dynamic = TABLES.reduce((sum, table) => sum + rowsOf[table].filter((each) => each.dynamic).length, 0);
  if (dynamic > 0) said.push(`${some(dynamic, 'row names', 'rows name')} something held in a variable.`);
  said.push('An output is found by its statement or by a known function module or class of SAP: another one is not recognised.');
  return said.join(' ');
}

// The answer names what is stored and how to read it (README, "What a script answers").
const overviewHolds = `the overview: ${some(tables.length, 'table')} of facts, each with its URI and its rows by kind, and the ${some(perObject.length, 'object')} with their counts, database tables and authorization objects`;
const factsHolds = `for a script: the same tables with their URIs and columns, and ${some(macros.length, 'macro')} with the places that call each`;
const gapsHolds = `the ${some(gaps.length, 'gap')}: what is missing and why`;
return {
  evidence: evidenceOf(),
  overview_uri: overviewUri,
  facts_uri: factsUri,
  ...(gapsUri === undefined ? {} : { gaps_uri: gapsUri }),
  counts,
  gaps: gaps.length,
  stored_in: `Stored in ${tables.length + 2 + (gapsUri === undefined ? 0 : 1)} resources of this session; read ${overviewUri} first.`,
  resources: [
    { uri: overviewUri, holds: overviewHolds },
    ...tables.map(({ table, uri, rows }) => ({ uri, holds: `${table}, ${some(rows, 'row')}: ${HOLDS[table]}` })),
    ...(gapsUri === undefined ? [] : [{ uri: gapsUri, holds: gapsHolds }]),
    { uri: factsUri, holds: factsHolds },
  ],
  next: [
    { read: overviewUri, for: 'which facts there are and where: read it, then the tables you need; each row has the statement with its include and line, so the code is not read again' },
    ...(gapsUri === undefined ? [] : [{ read: gapsUri, for: 'what the tables lack and why: the lines of code the corpus does not hold are read from SAP by their include' }]),
    {
      run: `${LIBRARY}excerpt.js`,
      args: { index: args.index, take: [{ include: '<the include of a row>', from: '<a line>', to: '<a line>' }], format: 'lines' },
      for: 'the code around a row, where its statement alone does not say enough',
    },
    { run: `${LIBRARY}call-graph.js`, args: { index: args.index }, for: 'which unit calls which, methods among them' },
  ],
};
