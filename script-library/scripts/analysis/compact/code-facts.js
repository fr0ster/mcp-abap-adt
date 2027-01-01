/**
 * @script code-facts
 * @description Extracts from a corpus's code what it does, statement by statement — the
 * inputs (selection screen fields with their texts, parameters of function modules and public
 * methods, files read), the database tables with their access, the fields named of them with
 * description, data element, type and key, the messages with their texts, the authorization checks,
 * the external calls (RFC, SUBMIT, transactions, update task), every call of a function module, the calls into
 * enhancements (BAdIs, customer functions), the outputs, each with its kind and the calls
 * that lead to it from the root,
 * the events in their order with what each calls, the conditions and the screens — and builds one
 * finished table of each: object, unit, include, line number and the statement as written. The
 * script itself collects all the data: it reads every unit of the corpus from this session's
 * resources and takes each statement apart, and reads from SAP the text elements, the message
 * classes, the fields of the tables and the superclasses the rows need, each once; the index of the corpus is all it
 * needs, and the tables are ready to write from; stores them in session resources, one per table, returns their
 * URIs.
 * @input {
 *   "type": "object",
 *   "description": "The facts of the code a corpus holds, as tables: which fields a user fills in, which tables the code reads and writes, which messages it gives, what it checks, calls outside itself and puts out. Each row stands for one statement, or for one part of a chained statement (`PARAMETERS: a, b.` is two rows), with its include and the line there. A keyword inside a literal, a comment or a string template is text and gives no row. What is held in a variable is marked dynamic. Calls of methods are the call graph's (call-graph.js). Use it in place of reading the code for these facts. From SAP it reads the texts, the dictionary and the superclasses, each object once and only what the rows need: the text elements of the objects with a selection field or a text symbol, in one call each with the parts the rows need, the message classes their messages name, the fields of the tables a field is named of, the superclasses of the classes objects are made of, and the macros the logical database of a report with a selection screen gives it. A statement in a source code plug-in gives rows like any other, enhancement naming the plug-in, include and line those of its own source. The tables and their own columns: inputs — PARAMETERS and SELECT-OPTIONS; the parameters of function modules and public methods (of the method or module, direction); the files opened to be read (OPEN DATASET … FOR INPUT, kind file): kind, name, type, obligatory, default; text, the selection text of a field, with text_from dictionary where it is the dictionary's; screen and block, what a field stands in. data — each table or view with its access: read (after FROM and every JOIN, subqueries too), insert, update, modify, delete; cluster for a data cluster; a statement on an internal table stays outside; unproven marks a write whose words serve both (MODIFY x FROM wa) and whose name the code read leaves undeclared: each such name is asked of the dictionary once, with the fields, and the mark stays, as the statement may write an internal table of that name; its gap says what the dictionary has: a database table of that name (TABL/DT) is evidence, short of proof, and the fields the code names of it are listed; anything else is outside the database tables; a failed read is told in SAP's words, with zero fields listed. fields — a row is a field the code names of those tables: table, field, description, data_element, type, length, decimals, key as the dictionary has them, and places, each with its object, unit, include, line and clause (SELECT, ON, WHERE, SET, GROUP BY, HAVING, ORDER BY, or by name for TABLE-FIELD); SELECT * is a row with all_fields true, a list or a condition in a variable one with dynamic true, each leaving the table's fields unlisted; a name without its table that two tables of a join have is a row of each, or naming the other; a component of a variable typed as a table stays unfollowed. messages — class, type, number, text as the message class has it; a message whose class is unnamed takes the program's MESSAGE-ID (class_from); free_text for a text in place of a message. authorizations — authorization_object and its fields, each { id, field } or { id, dummy: true }. external_calls — RFC with its destination, background and new tasks, update task, SUBMIT, transactions. function_calls — every CALL FUNCTION, from any unit: name, destination where given, mode (in update task, starting new task, in background); one with either is in external_calls too. enhancement_calls — where code of others can change what the program does: GET BADI, CALL BADI, CL_EXITHANDLER=>GET_INSTANCE and the methods called through its instance, CALL CUSTOMER-FUNCTION: badi where the code proves the name (the declaration of the handle, a literal EXIT_NAME), else null and a gap; handle, method, filters, interface of a classic BAdI, number of a customer function. outputs — what is put out, with its kind: found by the statement, an object by the superclasses of its class as the system has them, a function module by what its code puts out; a list is one row per unit, lines naming each WRITE; field_catalog, the structure an ALV's field catalog is made from and where; through, with a corpus read from a root, the calls that lead from the root to the output, and steps, how many they are, the nearest output first (a corpus of depth 0 holds the root alone: what it calls is said first as not followed, with the number of unread modules that only unreached code calls). flow — the events in the order a report runs through them, calls what each calls by itself. conditions — each IF, ELSEIF, CASE and CHECK: where a business rule may be. screens — each CALL SCREEN, SET SCREEN and LEAVE TO SCREEN, and the PBO and PAI modules. selection_screen — the layout of the selection screens: screens, blocks, tabs, buttons and comments, each with its title, one held in a variable with the texts the code gives it; a call of a macro of the report's logical database has the row of the statement it stands for (stands_for). A row whose statement names a text symbol (TEXT-001, 'a text'(001), one in a string template too) has its text in text_symbols; a list row of several lines has them of all its lines, and text_symbol_lines the lines that name each. <object> / <unit> is the unit's id excerpt takes; unit is null for a declaration of the outline outside every unit.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "The URI of the corpus index the corpus script answered (index_uri)."}
 *   },
 *   "required": ["index"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: the rows of each table that has any, by the table's name. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The URIs of the tables, their counts and how far they go (evidence). overview_uri, to read first: each table with its URI, its rows and their kinds, and per object how many rows of each table it has, its database tables by access, authorization objects and message classes. Each table is a resource of its own, absent where it has no row, as text to read: how many rows it has, of each kind, then its columns and a line a row under a heading that names the unit and the include; enhancement_calls, which read-enhancements takes, as JSON { corpus, table, columns, macros, rows }: inputs, data, fields, messages, authorizations, external_calls, function_calls, enhancement_calls, outputs, flow, conditions, screens, selection_screen. Every row has object, unit, include, line and code, the statement as written (of a chain, its keyword and the one part), in_development: true on a line the development modified in a standard object, then the table's own columns, which its head explains; dynamic: true where a name is held in a variable, the name then null; macro where the statement stands in a macro's definition, the places that call the macro under `macros`. A row of fields is a field of a table the code names, with what the dictionary says of it and every place that names it. facts_uri: the same list of tables with every macro, for a script. gaps_uri, where something is missing: what and why — code the corpus does not hold, a database write whose table the code alone cannot prove, a message without a known class, a BAdI the code does not name, a text, message class or table SAP did not answer, with SAP's message. counts: the rows by table. resources lists each resource with a line saying what it holds, and next the steps that read on. The corpus holds every line of the sources it read, the code outside events, FORMs, modules, function modules and methods as units of level declarations; where a source went unread, its selection screen, macros or REPORT statement with its MESSAGE-ID give zero rows, and the gap code_outside_units names the lines and the includes left out. The other gaps: a write that is unproven, a message whose class is unknown, native SQL, a class whose definition is outside the corpus (the parameters of its methods have visibility null, those of a public method public), and the corpus's own. Where SAP refuses a read, leaves it unserved or lacks such a text, message or field, the row stays, its text or description null, and the gap (texts_unread, text_missing, fields_unread, field_unknown) has SAP's message and the places named_at; a CDS view's fields are among what SAP leaves unserved.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "evidence": {"type": "string", "description": "What the run established, from its own counts: what is missing first, the code read, the rows found, and where its knowledge ends."},
 *         "overview_uri": {"type": "string"},
 *         "facts_uri": {"type": "string"},
 *         "gaps_uri": {"type": "string"},
 *         "counts": {"type": "object"},
 *         "gaps": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["adt", "library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["evidence", "overview_uri", "facts_uri", "counts", "gaps", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Determines from a corpus's code what it asks for, reads, writes, checks, calls and puts out: one table of each, everything with its place.
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @calls [HandlerRead]
 * @calls [HandlerBatch]
 * @route adt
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

// ---- what SAP is read for: texts and the dictionary --------------------------

/** A text of XML without its escapes: the five named ones and the numbered. */
function unescaped(text) {
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text
    .split('&')
    .map((part, at) => {
      const end = part.indexOf(';');
      if (at === 0 || end === -1) return at === 0 ? part : `&${part}`;
      const name = part.slice(0, end);
      const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : name.startsWith('#') ? Number.parseInt(name.slice(1), 10) : Number.NaN;
      const sign = NAMED[name] ?? (Number.isNaN(code) ? `&${name};` : String.fromCodePoint(code));
      return sign + part.slice(end + 1);
    })
    .join('');
}

/** The message in SAP's exception document `xml`, undefined where the text holds none. */
function messageIn(xml) {
  for (const name of ['localizedMessage', 'message']) {
    const start = xml.indexOf(`<${name}`);
    const open = start === -1 ? -1 : xml.indexOf('>', start);
    const end = open === -1 ? -1 : xml.indexOf(`</${name}>`, open);
    if (end !== -1 && xml.slice(open + 1, end).trim() !== '') return unescaped(xml.slice(open + 1, end)).trim();
  }
  return undefined;
}

/**
 * Why something was not read, as a sentence: what `text` says before a tool's
 * failure, then SAP's own message out of it, in place of the failure's JSON
 * or SAP's exception document.
 */
function sapWords(text) {
  const brace = text.indexOf('{');
  const at = brace === -1 ? text.indexOf('<') : brace;
  if (at === -1) return text;
  const own = text.slice(at).split('\n')[0];
  let failure;
  try {
    failure = JSON.parse(own);
  } catch {
    const said = messageIn(text.slice(at));
    return said === undefined ? text : text.slice(0, at) + said;
  }
  const plain = (each) => (typeof each === 'string' && each !== '' ? (messageIn(each) ?? (each.startsWith('<') ? undefined : each)) : undefined);
  const said = (failure.messages ?? []).map((each) => plain(each.text)).filter((each) => each !== undefined);
  const words = said.length > 0 ? said.join('; ') : (messageIn(String(failure.raw_body ?? '')) ?? plain(failure.message) ?? (failure.status === undefined ? undefined : `SAP answered ${failure.status}`));
  return words === undefined ? text : text.slice(0, at) + words;
}

/** The data of `tool`'s answer: the structured data, else its text as JSON. Throws on an error. */
function dataOf(tool, answer) {
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') {
      throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    }
    return structured.data;
  }
  return JSON.parse(textOf(answer));
}

/**
 * `items` in `count` groups, in order, each a run of neighbours, their sizes
 * differing by one at most (the first ones the larger).
 */
function balancedGroups(items, count) {
  const groups = [];
  const size = Math.floor(items.length / count);
  const larger = items.length % count;
  let start = 0;
  for (let group = 0; group < count; group += 1) {
    const end = start + size + (group < larger ? 1 : 0);
    groups.push(items.slice(start, end));
    start = end;
  }
  return groups;
}

/**
 * `answers` with the numbered answers of `sent` in the `places` (number →
 * index) of the reads recorded: each with its structured part, which `sent`
 * carries beside the texts — of a single answer as its own. A read with no
 * answer has an error; one refused with the whole request it was in
 * (`envelope_refused`), not by itself, stays undefined.
 */
function placed(answers, places, sent) {
  const refusal = (error) => ({ isError: true, content: [{ type: 'text', text: typeof error === 'string' ? error : JSON.stringify(error) }] });
  const entries = JSON.parse(textOf(sent));
  const beside = sent.structuredContent;
  const structured = new Map(
    entries.length === 1
      ? [[entries[0].number, beside]]
      : (beside?.answers ?? []).map((each) => [each.number, each.structuredContent]),
  );
  for (const at of places.values()) answers[at] = refusal('no answer');
  for (const { number, error, envelope_refused, ...answer } of entries) {
    if (envelope_refused === true) answers[places.get(number)] = undefined;
    else answers[places.get(number)] = error === undefined ? { ...answer, structuredContent: structured.get(number) } : refusal(error);
  }
  return answers;
}

/**
 * The answers of `reads` ({ tool, input }), in order, read together on
 * `key`: recorded in that key's batch, which is sent once. A read refused as
 * it was recorded has its refusal; undefined where the batch itself was
 * refused.
 */
async function readTogether(reads, key) {
  const batch = (input) => mcp.call('HandlerBatch', input, { session: key });
  if ((await batch({ action: 'begin' })).isError) return undefined;
  const answers = [];
  const places = new Map();
  for (const { tool, input } of reads) {
    const answer = await mcp.call(tool, input, { session: key });
    // A recorded call is numbered in its order, from 1; a refused one is not recorded.
    if (!answer.isError) places.set(places.size + 1, answers.length);
    answers.push(answer);
  }
  const ended = await batch({ action: 'end' });
  if (places.size === 0) return answers;
  if (ended.isError) return undefined;
  const sent = await batch({ action: 'answers', numbers: [...places.keys()] });
  return sent.isError ? undefined : placed(answers, places, sent);
}

/** The answers of `reads` on `key`, in order: together in one request; by themselves where there is one, and those whose request was refused whole. */
async function readOn(reads, key) {
  const answers = (reads.length > 1 ? await readTogether(reads, key) : undefined) ?? reads.map(() => undefined);
  for (const [at, { tool, input }] of reads.entries()) {
    answers[at] ??= await mcp.call(tool, input, { session: key });
  }
  return answers;
}

/**
 * What each of `reads` ({ tool, input, together? }) answered, in order:
 * { read }, its data, or { failed }, why it has none. Those that go together
 * are divided evenly over the keys, every other one is a request of its own.
 */
async function readAll(reads) {
  const shared = reads.filter((each) => each.together);
  const groups = shared.length === 0 ? [] : balancedGroups(shared, Math.min(parallel, shared.length));
  const tasks = [...groups, ...reads.filter((each) => !each.together).map((each) => [each])];
  const answered = new Map();
  await inLanes(tasks, async (task, key) => {
    const answers = await readOn(task, key);
    task.forEach((each, at) => answered.set(each, settled(each.tool, answers[at])));
  });
  return reads.map((each) => answered.get(each));
}

/** What a read of `tool` answered: { read }, its data, or { failed }, why it has none, as a sentence. */
function settled(tool, answer) {
  if (answer.isError) return { failed: sapWords(textOf(answer)) };
  try {
    return { read: dataOf(tool, answer) };
  } catch (error) {
    return { failed: sapWords(String(error?.message ?? error)) };
  }
}

/** The object type of an object's text elements, by its kind. */
const TEXT_ELEMENTS = {
  program: 'PROGRAM_TEXT_ELEMENTS',
  function_group: 'FUNCTION_GROUP_TEXT_ELEMENTS',
  class: 'CLASS_TEXT_ELEMENTS',
};
/** The reads of SAP's texts and dictionary; `together`: one a batch takes. */
const READS = {
  texts: (kind, name, parts) => {
    const object_type = TEXT_ELEMENTS[kind];
    return { tool: 'HandlerRead', input: { object_type, object_name: name, part: 'source', parts }, together: kind === 'class' };
  },
  messages: (name) => ({ tool: 'HandlerRead', input: { object_type: 'MESSAGE_CLASS', object_name: name, part: 'metadata' }, together: true }),
  fields: (name) => ({ tool: 'HandlerRead', input: { object_type: 'TABLE', object_name: name, part: 'fields' }, together: true }),
  opening: (name, lines) => ({ tool: 'HandlerRead', input: { object_type: 'CLASS', object_name: name, ...lines }, together: true }),
  include: (name) => ({ tool: 'HandlerRead', input: { object_type: 'INCLUDE', object_name: name } }),
};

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
const gaps = (index.gaps ?? []).map((gap) => (typeof gap.message === 'string' ? { ...gap, message: sapWords(gap.message) } : gap));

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

// ---- text symbols ------------------------------------------------------------------------

/** The text symbols a statement names, each by its key: `TEXT-001`, and `'a text'(001)` with the text it has in the code. */
function symbolsIn(tokens) {
  return tokens.flatMap((token, at) => {
    if (token.word && !token.open && token.v.startsWith('TEXT-') && token.v.length === 8 && !(token.glued && ['->', '=>'].includes(tokens[at - 1]?.v))) return [{ key: token.v.slice(5) }];
    const numbered = token.literal && token.raw.startsWith("'") && sign(tokens[at + 1], '(') && tokens[at + 1].glued;
    const key = numbered ? word(tokens, at + 2) : undefined;
    return key?.length === 3 && tokens[at + 2].glued && sign(tokens[at + 3], ')') ? [{ key, literal: token.v }] : [];
  });
}

/** What a title or an assigned text is: the symbol it names, the literal, or the variable that holds it; undefined for anything else. */
function shownText(tokens, at) {
  const token = tokens[at];
  if (token === undefined) return undefined;
  const [symbol] = symbolsIn(tokens.slice(at, at + 4));
  if (symbol !== undefined && (token.literal || token.v === `TEXT-${symbol.key}`)) return symbol;
  if (token.literal) return { literal: token.v };
  return token.word ? { variable: token.v } : undefined;
}

/**
 * What a SELECTION-SCREEN statement puts on the screen: { columns, title },
 * `title` as shownText has it. A screen, a block, a tab, a button, a comment;
 * undefined for one that only places what follows (LINE, SKIP, POSITION, END).
 */
function layoutOf(tokens, depths) {
  if (tokens[0].v !== 'SELECTION-SCREEN') return undefined;
  const second = word(tokens, 1);
  const after = (name) => {
    const at = find(tokens, depths, [name], 2);
    return at === -1 ? undefined : at + 1;
  };
  const at = (name) => (after(name) === undefined ? undefined : tokens[after(name)]?.v);
  const titled = (name) => (after(name) === undefined ? undefined : shownText(tokens, after(name)));
  const number = (name) => at(name)?.padStart(4, '0');
  if (second === 'BEGIN' && word(tokens, 2) === 'OF') {
    if (at('SCREEN') !== undefined) {
      const as = at('AS');
      return { columns: { kind: 'screen', name: number('SCREEN'), ...(as === undefined ? {} : { shown_as: as.toLowerCase() }) }, title: titled('TITLE') };
    }
    if (at('BLOCK') === undefined) return undefined;
    return { columns: { kind: at('TABBED') === undefined ? 'block' : 'tabbed block', name: at('BLOCK') }, title: titled('TITLE') };
  }
  if (second === 'FUNCTION') return { columns: { kind: 'function key', name: tokens[3]?.v ?? null } };
  if (second === 'INCLUDE') return { columns: { kind: 'include', name: written(tokens.slice(2)) } };
  if (!['TAB', 'PUSHBUTTON', 'COMMENT'].includes(second)) return undefined;
  const length = tokens.findIndex((token) => sign(token, ')'));
  const shown = length === -1 || (word(tokens, length + 1) === 'FOR' && word(tokens, length + 2) === 'FIELD') ? undefined : shownText(tokens, length + 1);
  const command = at('USER-COMMAND') === undefined ? {} : { user_command: at('USER-COMMAND') };
  if (second === 'COMMENT') return { columns: { kind: 'comment', name: at('FIELD') ?? null }, title: shown };
  const opens = number('SCREEN');
  return { columns: { kind: second === 'TAB' ? 'tab' : 'button', name: shown?.variable ?? null, ...command, ...(opens === undefined ? {} : { opens_screen: opens }) }, title: shown };
}

/** The variable a statement gives a text of the code, `v = TEXT-001`, `v = 'a text'`, MOVE … TO v: { name, text }; undefined for any other. */
function textGiven(tokens) {
  const moved = tokens[0].v === 'MOVE' && !tokens[0].literal;
  const to = moved ? tokens.findIndex((token) => token.word && token.v === 'TO') : 0;
  if (moved ? to < 2 : !sign(tokens[1], '=')) return undefined;
  const [from, end] = moved ? [1, to] : [2, tokens.length];
  const text = shownText(tokens.slice(0, end), from);
  const taken = text?.key !== undefined && text.literal !== undefined ? 4 : 1;
  const name = word(tokens, moved ? to + 1 : 0);
  return name === undefined || text === undefined || text.variable !== undefined || end - from !== taken ? undefined : { name, text };
}

// ---- the fields of the tables ----------------------------------------------------------------

/** The words of SQL that are no column, where a column may stand. */
const SQL_WORDS = new Set([
  'SELECT', 'SINGLE', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AND', 'OR', 'NOT', 'IS', 'NULL', 'INITIAL', 'IN', 'LIKE', 'BETWEEN', 'ESCAPE', 'EXISTS',
  'ANY', 'SOME', 'ALL', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'OVER', 'PARTITION', 'BY', 'ORDER', 'PRIMARY', 'KEY', 'ASCENDING', 'DESCENDING', 'NULLS', 'FIRST', 'LAST',
  'ROWS', 'UNBOUNDED', 'PRECEDING', 'FOLLOWING', 'CURRENT', 'ROW',
]);
/** The words after which a condition begins. */
const BEFORE_CONDITION = new Set(['WHERE', 'HAVING', 'ON', 'AND', 'OR', 'NOT']);

/**
 * The clause the word at `at` opens, at the depth of its statement: the name
 * a place of the table has it by, null for a clause that names no column of
 * the database; undefined for a word that opens none. `late`: FROM is read.
 */
function clauseAt(tokens, at, late) {
  const next = word(tokens, at + 1);
  switch (word(tokens, at)) {
    case 'FIELDS':
      return late ? 'SELECT' : undefined;
    case 'FROM':
      return 'FROM';
    case 'WHERE':
    case 'HAVING':
      return tokens[at].v;
    case 'SET':
      return late ? 'SET' : undefined;
    case 'GROUP':
    case 'ORDER':
      return next === 'BY' ? `${tokens[at].v} BY` : undefined;
    case 'INTO':
    case 'APPENDING':
      return null;
    case 'UP':
      return next === 'TO' ? null : undefined;
    case 'PACKAGE':
      return next === 'SIZE' ? null : undefined;
    case 'BYPASSING':
      return next === 'BUFFER' ? null : undefined;
    case 'CLIENT':
      return next === 'SPECIFIED' ? null : undefined;
    case 'FOR':
      return next === 'ALL' || next === 'UPDATE' ? null : undefined;
    case 'USING':
    case 'CONNECTION':
    case 'OFFSET':
    case 'PRIVILEGED':
    case '%_HINTS':
      return late ? null : undefined;
    default:
      return undefined;
  }
}

/** The place after the parenthesis that closes the one at `at`. */
function closedAt(tokens, depths, at) {
  let end = at + 1;
  while (end < tokens.length && depths[end] > depths[at]) end += 1;
  return end + 1;
}

/** The place after the host variable or expression an `@` at `at` begins. */
function afterHost(tokens, depths, at) {
  let end = at + 1;
  if (sign(tokens[end], '(')) return closedAt(tokens, depths, end);
  end += 1;
  while (end < tokens.length && tokens[end].glued) {
    if (sign(tokens[end], '->') || sign(tokens[end], '=>')) end += 2;
    else if (sign(tokens[end], '(')) end = closedAt(tokens, depths, end);
    else if (sign(tokens[end], '[')) {
      while (end < tokens.length && !sign(tokens[end], ']')) end += 1;
      end += 1;
    } else if (sign(tokens[end], '-')) end += 2;
    else break;
  }
  return end;
}

/**
 * The columns the SQL of a statement names, as written: each { name, clause,
 * at } with the sources it may belong to in `scopes`, the innermost first,
 * each scope { sources: [{ table, alias }], aliases } — `table` undefined for
 * a source that is no table by name —, `of` where a `~` names its source;
 * `all` for `*`, `dynamic` for columns held in a variable. `written` is the
 * table a statement writes to, undefined for a query.
 */
function columnsIn(tokens, depths, writes) {
  const found = [];
  const open = [];
  if (writes !== undefined) open.push({ depth: 0, sources: [{ table: writes, alias: writes }], aliases: new Set(), clause: null, late: true });
  /** In the strict syntax a variable has its `@`, so that a word without one is a column wherever it stands. */
  const strict = tokens.some((token, at) => sign(token, '@') || (sign(token, ',') && depths[at] === 0));
  const begins = (at) => word(tokens, at) === 'SELECT' && isKeyword(tokens, at) && (at === 0 || sign(tokens[at - 1], '(') || sign(tokens[at - 1], ')') || ['FOR', 'UNION', 'ALL', 'DISTINCT', 'INTERSECT', 'EXCEPT'].includes(tokens[at - 1].v));
  /** The source written from `at` on: the place after it. */
  const source = (query, from) => {
    let at = from;
    while (sign(tokens[at], '(') && tokens[at + 1]?.glued !== true) at += 1;
    if (begins(at)) return at;
    let table;
    let end;
    if (sign(tokens[at], '@') || sign(tokens[at], '+')) end = afterHost(tokens, depths, at);
    else {
      const given = named(tokens, at);
      end = given.end;
      table = given.name ?? undefined;
      if (table?.startsWith('HIERARCHY')) table = undefined;
    }
    if (sign(tokens[end], '(')) end = closedAt(tokens, depths, end);
    const alias = word(tokens, end) === 'AS' ? word(tokens, end + 1) : table;
    query.sources.push({ table, alias });
    return word(tokens, end) === 'AS' ? end + 2 : end;
  };
  let at = 0;
  while (at < tokens.length) {
    while (open.length > 0 && depths[at] < open.at(-1).depth) open.pop();
    if (begins(at)) {
      if (open.at(-1)?.depth === depths[at] && writes === undefined) open.pop();
      open.push({ depth: depths[at], sources: [], aliases: new Set(), clause: 'SELECT', late: false });
      at += 1;
      if (word(tokens, at) === 'SINGLE') at += 1;
      if (word(tokens, at) === 'FOR' && word(tokens, at + 1) === 'UPDATE') at += 2;
      if (word(tokens, at) === 'DISTINCT') at += 1;
      continue;
    }
    const query = open.at(-1);
    if (query === undefined) {
      at += 1;
      continue;
    }
    const clause = depths[at] === query.depth ? clauseAt(tokens, at, query.late) : undefined;
    if (clause !== undefined) {
      query.clause = clause;
      if (clause === 'FROM' && !query.late) {
        query.late = true;
        at = source(query, at + 1);
      } else at += 1;
      continue;
    }
    if (query.clause === null || (query.clause === 'FROM' && word(tokens, at) !== 'JOIN' && word(tokens, at) !== 'ON')) {
      at += 1;
      continue;
    }
    const token = tokens[at];
    if (query.clause === 'FROM') {
      at = token.v === 'JOIN' ? source(query, at + 1) : at + 1;
      if (token.v === 'ON') query.clause = 'ON';
      continue;
    }
    if (query.clause === 'ON' && ['JOIN', 'INNER', 'LEFT', 'RIGHT', 'CROSS'].includes(word(tokens, at)) && !sign(tokens[at + 1], '(')) {
      query.clause = 'FROM';
      continue;
    }
    const before = tokens[at - 1];
    const add = (more) => found.push({ name: null, clause: query.clause, at, scopes: [...open].reverse().map(({ sources, aliases }) => ({ sources, aliases })), ...more });
    if (sign(token, '@')) at = afterHost(tokens, depths, at);
    else if (sign(token, '*') && query.clause === 'SELECT' && (before.v === 'FIELDS' || ['SELECT', 'SINGLE', 'DISTINCT', 'UPDATE'].includes(before.v) || sign(before, ','))) {
      add({ all: true });
      at += 1;
    } else if (sign(token, '(') && tokens[at + 1]?.glued && sign(tokens[at + 2], ')') && before.v !== 'IN' && !(token.glued && before.word)) {
      // `(name)`: the columns or the condition are held in a variable, or in a literal.
      const inner = tokens[at + 1];
      if (inner.literal && query.clause === 'SELECT') for (const name of inner.v.toUpperCase().split(' ')) if (name !== '') add({ name });
      if (!inner.literal) add({ dynamic: true });
      at += 3;
    } else if (!token.word || token.open || sign(before, '\\') || (token.v[0] >= '0' && token.v[0] <= '9')) at += 1;
    else if (token.v === 'AS') {
      if (word(tokens, at + 1) !== undefined) query.aliases.add(tokens[at + 1].v);
      at += 2;
    } else if (token.v === 'BETWEEN' && !strict) {
      // Its AND begins no condition.
      at += 1;
      const depth = depths[at];
      while (at < tokens.length && !(depths[at] === depth && word(tokens, at) === 'AND') && depths[at] >= query.depth) at += 1;
      at += 2;
    } else if (token.v.includes('~')) {
      const [of, name] = token.v.split('~');
      if (!sign(before, '+')) {
        if (name !== '') add({ of, name });
        else if (sign(tokens[at + 1], '*')) add({ of, all: true });
        else if (sign(tokens[at + 1], '(')) add({ of, dynamic: true });
      }
      if (name !== '') at += 1;
      else at = sign(tokens[at + 1], '(') ? closedAt(tokens, depths, at + 1) : at + 2;
    } else {
      const condition = ['ON', 'WHERE', 'HAVING'].includes(query.clause);
      const starts = BEFORE_CONDITION.has(before.v) || (sign(before, '(') && word(tokens, at - 2) !== 'IN');
      const place = query.clause === 'SET' ? sign(tokens[at + 1], '=') || strict : condition ? strict || starts : true;
      const called = sign(tokens[at + 1], '(') && tokens[at + 1].glued;
      if (place && !called && !token.v.includes('-') && !SQL_WORDS.has(token.v)) add({ name: token.v });
      at += 1;
    }
  }
  return found;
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

/**
 * SAP's own function modules that put something out by a way no ABAP code
 * shows: the frontend's file transfer, the text engine, generated form
 * modules, SAPoffice, the IDoc interface, the application log's tables, and
 * the ALV's call interface. Any other module is known by its code: what it
 * puts out where the corpus holds it, named as not followed where not.
 */
const OUTPUT_FUNCTIONS = new Map(
  Object.entries({
    alv: ['REUSE_ALV_GRID_DISPLAY', 'REUSE_ALV_GRID_DISPLAY_LVC', 'REUSE_ALV_LIST_DISPLAY', 'REUSE_ALV_HIERSEQ_LIST_DISPLAY', 'REUSE_ALV_BLOCK_LIST_DISPLAY'],
    file: ['GUI_DOWNLOAD'],
    form: ['OPEN_FORM', 'START_FORM', 'WRITE_FORM', 'WRITE_FORM_LINES', 'END_FORM', 'CLOSE_FORM', 'SSF_FUNCTION_MODULE_NAME', 'SSF_OPEN', 'SSF_CLOSE', 'FP_JOB_OPEN', 'FP_JOB_CLOSE', 'FP_FUNCTION_MODULE_NAME'],
    mail: ['SO_DOCUMENT_SEND_API1', 'SO_OBJECT_SEND'],
    idoc: ['EDI_DOCUMENT_OPEN_FOR_CREATE'],
    log: ['BAL_DB_SAVE'],
  }).flatMap(([kind, names]) => names.map((name) => [name, kind])),
);
/**
 * What an object on the screen is, by the first of these its superclasses
 * reach: an ALV, any other control, or null for one that shows nothing of its
 * own (a container holds other controls, a timer has no picture).
 */
const SCREEN_CLASSES = new Map([['CL_GUI_ALV_GRID', 'alv'], ['CL_ALV_TREE_BASE', 'alv'], ['CL_GUI_CONTAINER', null], ['CL_GUI_TIMER', null], ['CL_GUI_CONTROL', 'control']]);
/** The classes that put something out and are no control, which no superclass tells: { kind, by }, the method that does it. */
const OUTPUT_CLASSES = new Map([
  ...['CL_SALV_TABLE', 'CL_SALV_HIERSEQ_TABLE', 'CL_SALV_TREE', 'CL_SALV_GUI_TABLE_IDA'].map((name) => [name, { kind: 'alv', by: 'DISPLAY' }]),
  ...['CL_BCS', 'CL_BCS_MESSAGE'].map((name) => [name, { kind: 'mail', by: 'SEND' }]),
]);

/** Whether OPEN DATASET opens its file to be read alone: FOR INPUT. */
const opensForInput = (tokens, depths) => {
  const at = find(tokens, depths, ['FOR'], 3);
  return at !== -1 && word(tokens, at + 1) === 'INPUT';
};

/** The function modules that make the field catalog of an ALV out of a structure, and the parameter that names it. */
const CATALOG_FUNCTIONS = new Map([['REUSE_ALV_FIELDCATALOG_MERGE', 'I_STRUCTURE_NAME'], ['LVC_FIELDCATALOG_MERGE', 'I_STRUCTURE_NAME'], ['K_KKB_FIELDCAT_MERGE', 'I_STRUCNAME']]);
/** The parameters a display takes its field catalog by, and those that name its structure themselves. */
const CATALOG_PARAMETERS = ['IT_FIELDCAT', 'IT_FIELDCAT_LVC', 'IT_FIELDCATALOG'];
const STRUCTURE_PARAMETERS = ['I_STRUCTURE_NAME', 'I_STRUCTURE_NAME_HEADER', 'I_STRUCTURE_NAME_ITEM'];
/** The reference that ends before the arrow at `at`, as `pathAt` gives one; undefined for a call's answer. */
function pathBefore(tokens, at) {
  if (tokens[at - 1]?.word !== true) return undefined;
  const path = [tokens[at - 1].v];
  for (let arrow = at - 2; (sign(tokens[arrow], '->') || sign(tokens[arrow], '=>')) && tokens[arrow - 1]?.word; arrow -= 2) path.unshift(tokens[arrow - 1].v, tokens[arrow].v);
  return path;
}

/**
 * What a statement puts out: { kind, target }; undefined for none. A list's
 * WRITE, SKIP and ULINE have `list`. `shownAs(name)`: what an object of the
 * class `name` shows, { kind, inherits }, undefined for nothing;
 * `classAt(path)`: the class a reference is declared with.
 */
function outputOf(tokens, depths, shownAs, classAt) {
  const object = (name) => {
    const shown = name === undefined ? undefined : shownAs(name);
    return shown === undefined ? undefined : { kind: shown.kind, target: name, inherits: shown.inherits };
  };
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
  /** An object made without its class: of the class its variable is declared with. */
  const made = first === 'CREATE' && second === 'OBJECT' && tokens[2]?.word && find(tokens, depths, ['TYPE'], 3) === -1 ? 2 : tokens[0].word && sign(tokens[1], '=') && word(tokens, 2) === 'NEW' && sign(tokens[3], '#') ? 0 : -1;
  if (made !== -1) {
    const output = object(classAt(pathAt(tokens, made).path));
    if (output !== undefined) return output;
  }
  for (let at = 0; at < tokens.length; at += 1) {
    const name = word(tokens, at);
    if (name === undefined) continue;
    if (name === 'CL_GUI_FRONTEND_SERVICES' && sign(tokens[at + 1], '=>') && word(tokens, at + 2) === 'GUI_DOWNLOAD') return { kind: 'file', target: `${name}=>GUI_DOWNLOAD` };
    const called = (sign(tokens[at + 1], '(') && tokens[at + 1].glued) || (first === 'CALL' && second === 'METHOD');
    if (called && name === 'SET_TABLE_FOR_FIRST_DISPLAY') {
      const owner = sign(tokens[at - 1], '->') ? classAt(pathBefore(tokens, at - 1)) : undefined;
      return { ...object(owner), kind: 'alv', target: `${owner ?? ''}->${name}` };
    }
    if (called && sign(tokens[at - 1], '->')) {
      const owner = classAt(pathBefore(tokens, at - 1));
      const own = OUTPUT_CLASSES.get(owner);
      if (own?.by === name) return { kind: own.kind, target: `${owner}->${name}` };
    }
    // Its static method called, or an object of a class made. An ALV class is also asked things (`is_offline( )`): only what makes an ALV puts one out.
    const own = OUTPUT_CLASSES.get(name)?.kind;
    if (own !== undefined && sign(tokens[at + 1], '=>') && sign(tokens[at + 3], '(')) {
      const method = tokens[at + 2].v;
      if (own !== 'alv' || method.startsWith('FACTORY') || method.startsWith('CREATE')) return { kind: own, target: `${name}=>${method}` };
    }
    const output = (word(tokens, at - 1) === 'NEW' && sign(tokens[at + 1], '(') && tokens[at + 1].glued) || (first === 'CREATE' && second === 'OBJECT' && word(tokens, at - 1) === 'TYPE') ? object(name) : undefined;
    if (output !== undefined) return output;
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

const TABLES = ['inputs', 'data', 'fields', 'messages', 'authorizations', 'external_calls', 'function_calls', 'enhancement_calls', 'outputs', 'flow', 'conditions', 'screens', 'selection_screen'];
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
    // The text symbols are read from every token, a string template's expressions among them.
    const base = { at, unit, tokens, symbolTokens: statement.tokens, depths: depthsOf(tokens), text: statement.text, where, lineOf };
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
/** How deep each unit is inside BEGIN OF … END OF: a name declared there is a component, not a variable. */
const structureDepth = new Map();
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
  const nesting = `${at}\n${unit.unit}`;
  const depth = structureDepth.get(nesting) ?? 0;
  const opens = DECLARING.has(first) && isKeyword(tokens) && word(tokens, 1) === 'BEGIN' && word(tokens, 2) === 'OF';
  const closes = DECLARING.has(first) && isKeyword(tokens) && word(tokens, 1) === 'END' && word(tokens, 2) === 'OF';
  if (depth === 0) for (const name of declared) (global ? fact.variables : own).add(name);
  if (opens) structureDepth.set(nesting, depth + 1);
  if (closes) structureDepth.set(nesting, Math.max(0, depth - 1));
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

/** The rows with a text of the object's text elements: { made, part, key, literal?, line? }, the selection field's name or the symbol's key, `line` the one naming a symbol. */
const textRows = [];

/** The titles held in a variable, { made, name }, and the texts the code gives variables, by object: name → { made, text } each. */
const heldTitles = [];
const textsGiven = index.objects.map(() => new Map());
/** The screens and blocks open where a statement stands, by its unit and include. */
const openOn = new Map();

/** Adds `title` to the row `made`: a literal at once, a symbol with the texts, a variable once every statement is read. */
function titleOf(made, title, at, unit) {
  made.title = title.literal ?? null;
  if (title.key !== undefined && !isVariableOf(at, unit, 'TEXT')) textRows.push({ made, part: 'symbols', ...title, title: true });
  if (title.variable !== undefined) heldTitles.push({ at, made, name: title.variable });
}

/** The selection screen and the block a statement stands in, as its own include opens them; kept up to date with what it opens or ends. */
function placeOnScreen({ unit, where, tokens }, opened) {
  const key = `${unit.unit}\n${where.include}`;
  const open = openOn.get(key) ?? [];
  openOn.set(key, open);
  const inside = Object.fromEntries(open.map(({ kind, name }) => [kind === 'screen' ? 'screen' : 'block', name]));
  if (opened !== undefined && ['screen', 'block', 'tabbed block'].includes(opened.kind)) open.push(opened);
  if (tokens[0].v === 'SELECTION-SCREEN' && word(tokens, 1) === 'END' && ['SCREEN', 'BLOCK'].includes(word(tokens, 3))) {
    const name = tokens[4]?.v;
    const from = open.findLastIndex((each) => (each.kind === 'screen') === (word(tokens, 3) === 'SCREEN') && [name, name?.padStart(4, '0')].includes(each.name));
    if (from !== -1) open.length = from;
  }
  return inside;
}

/** Adds the text symbols `tokens` name to the row `made`, from line `line`. */
function symbolRows(made, at, unit, tokens, line) {
  for (const symbol of symbolsIn(tokens)) if (!isVariableOf(at, unit, 'TEXT')) textRows.push({ made, part: 'symbols', ...symbol, line });
}

/** Adds a row to `table`: the place, the code, the table's own columns, and the macro its statement stands in. */
function row(table, { at, unit, where, text, macro, tokens = [], symbolTokens = tokens }, columns, place = {}) {
  const made = { ...where, code: text, ...place, ...columns, ...(macro === undefined ? {} : { macro }) };
  if (!made.object.startsWith('CLAS') && isModified(made.include, made.line)) made.in_development = true;
  rowsOf[table].push(made);
  symbolRows(made, at, unit, symbolTokens, made.line);
  return made;
}

/** The gap a row stands for: its place and why. */
const gapAt = ({ where, text }, code, message) => gaps.push({ ...where, statement: text, code, message });

/** The writes the code alone cannot prove to be of the database: { made, gap }, the row and its gap. The dictionary is asked. */
const unprovenWrites = [];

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

/** The superclass of each class the corpus does not hold, as SAP's source of it says: { parent }, or { failed } why it is not known. */
const superclasses = new Map();

/**
 * The superclasses of the class `name` of the object `at`, nearest first, up
 * to one of SCREEN_CLASSES: { inherits, end }, `end` that one; `open`, the
 * first class of them whose superclass is not known yet.
 */
function ancestry(at, name) {
  const inherits = [];
  const passed = new Set();
  let place = at;
  for (let owner = name; owner !== undefined && !passed.has(owner); ) {
    if (owner !== name) inherits.push(owner);
    if (SCREEN_CLASSES.has(owner)) return { inherits, end: owner };
    passed.add(owner);
    if (!facts[place]?.classes.has(owner)) place = objectAt.get(`CLAS ${owner}`);
    const declared = facts[place]?.classes.get(owner) ?? superclasses.get(owner);
    if (declared === undefined) return { inherits, open: owner };
    owner = declared.parent;
  }
  return { inherits };
}

/** What an object of the class `name` of the object `at` shows on the screen: { kind, inherits? }; undefined for nothing, or not known. */
function shownAs(at, name) {
  const { inherits, end } = ancestry(at, name);
  const kind = SCREEN_CLASSES.get(end) ?? undefined;
  return kind === undefined ? undefined : { kind, ...(inherits.length === 0 ? {} : { inherits }) };
}

/** The class a reference `path` of a statement is declared with. */
const classFor = ({ at, unit }) => (path) => typeOf(variableOf(at, unit, path));

/** The lines read of a class for its CLASS statement; it is read whole where that statement does not end in them, and where SAP's source is shorter than they are. */
const OPENING = { start_line: 1, end_line: 30 };

/** The class `name` inherits from by the CLASS statement in `text`: { parent? }; undefined where the statement is not whole there. */
function superclassIn(text, name) {
  const own = statementsOf(text);
  for (const [place, { tokens }] of own.entries()) {
    if (word(tokens, 0) !== 'CLASS' || word(tokens, 1) !== name || word(tokens, 2) !== 'DEFINITION' || ['DEFERRED', 'LOAD', 'LOCAL'].includes(word(tokens, 3))) continue;
    const from = tokens.findIndex((_, at) => word(tokens, at) === 'INHERITING' && word(tokens, at + 1) === 'FROM');
    const parent = word(tokens, from + 2);
    if (from !== -1 && parent !== undefined) return { parent };
    // Another statement behind it: it is whole, and names none.
    return place < own.length - 1 ? {} : undefined;
  }
  return undefined;
}

/** The superclasses of `names` read from SAP in one round of requests. */
async function readSuperclasses(names) {
  let wanted = names;
  for (const lines of [OPENING, {}]) {
    const answers = await readAll(wanted.map((name) => READS.opening(name, lines)));
    const again = [];
    for (const [at, name] of wanted.entries()) {
      const { read: source, failed } = answers[at];
      const found = failed === undefined ? superclassIn(source.source_part?.text ?? '', name) : { failed };
      if (lines === OPENING && (found === undefined || failed !== undefined)) again.push(name);
      else superclasses.set(name, found ?? { failed: 'its source has no CLASS statement of this name' });
    }
    wanted = again;
  }
}

/** The statements that make an object, each with the class it is made of: what is asked for is the superclasses of those alone. */
const creations = [];
for (const statement of statements) {
  const { at, tokens, depths, again } = statement;
  if (again || !tokens.some((token) => token.word && (token.v === 'NEW' || token.v === 'OBJECT'))) continue;
  outputOf(tokens, depths, (name) => {
    creations.push({ at, name, statement });
    return undefined;
  }, classFor(statement));
}
// Every class still open in one round, then the superclasses these name: as many rounds as there are levels.
for (let open = creations; open.length > 0; ) {
  const names = [...new Set(open.map(({ at, name }) => ancestry(at, name).open).filter((name) => name !== undefined))];
  if (names.length > 0) await readSuperclasses(names);
  open = names.length === 0 ? [] : open.filter(({ at, name }) => ancestry(at, name).open !== undefined);
}
/** The classes objects are made of whose superclasses are not all known, each with the places. */
const unclassified = new Map();
for (const { at, name, statement } of creations) {
  const last = ancestry(at, name).inherits.at(-1) ?? name;
  const { failed } = superclasses.get(last) ?? {};
  if (failed === undefined) continue;
  if (!unclassified.has(name)) unclassified.set(name, { target: `class ${name}`, code: 'superclass_unknown', message: `whether its objects are shown on the screen is not known: the superclass of ${last} is not read: ${failed}`, named_at: [] });
  const { unit, where } = statement;
  unclassified.get(name).named_at.push({ object: ids[at], unit: unitPart(unit), include: where.include, line: where.line });
}
gaps.push(...unclassified.values());

// ---- the macros a report's logical database gives it ---------------------------------------------------

/** The include of a logical database with its selection screen, DB<name>SEL, which SAP puts before the report's code. */
const selectionInclude = (database) => {
  const cut = database.lastIndexOf('/') + 1;
  return `${database.slice(0, cut)}DB${database.slice(cut)}SEL`;
};

/** The includes read of logical databases, by name: { text } or { failed }. */
const databaseIncludes = new Map();

/** The names `include` and the includes in it have, each once; those not read yet are in `open`. */
function includesIn(include, open = []) {
  const names = [include];
  for (const name of names) {
    const found = databaseIncludes.get(name);
    if (found === undefined) open.push(name);
    for (const { tokens } of statementsOf(found?.text ?? '')) {
      if (word(tokens, 0) === 'INCLUDE' && !['TYPE', 'STRUCTURE'].includes(word(tokens, 1)) && tokens[1] !== undefined && !names.includes(tokens[1].v)) names.push(tokens[1].v);
    }
  }
  return names;
}

/** Of each object with a selection field or screen, the include of its logical database. */
const databaseOf = new Map();
for (const { at, tokens } of statements) {
  const database = index.objects[at].logical_database;
  if (typeof database === 'string' && !databaseOf.has(at) && ['SELECTION-SCREEN', 'PARAMETERS', 'SELECT-OPTIONS'].includes(word(tokens, 0))) databaseOf.set(at, selectionInclude(database));
}
for (let wanted = [...new Set(databaseOf.values())]; wanted.length > 0; ) {
  const answers = await readAll(wanted.map((name) => READS.include(name)));
  wanted.forEach((name, place) => {
    const { read: source, failed } = answers[place];
    databaseIncludes.set(name, typeof source?.source === 'string' ? { text: source.source } : { failed: failed ?? 'the answer holds no source' });
  });
  const open = [];
  for (const include of databaseOf.values()) includesIn(include, open);
  wanted = [...new Set(open)];
}
/** The macros each such include defines, with those in it: name → the statements of its definition, as written. */
const databaseMacros = new Map([...new Set(databaseOf.values())].map((include) => {
  const defined = new Map();
  for (const name of includesIn(include)) {
    let body;
    for (const { tokens, text } of statementsOf(databaseIncludes.get(name).text ?? '')) {
      if (word(tokens, 0) === 'DEFINE' && tokens.length === 2) {
        body = [];
        if (!defined.has(tokens[1].v)) defined.set(tokens[1].v, body);
      } else if (word(tokens, 0) === 'END-OF-DEFINITION') body = undefined;
      else body?.push(text);
    }
  }
  return [include, defined];
}));
for (const [at, include] of databaseOf) {
  for (const name of includesIn(include)) {
    const { failed } = databaseIncludes.get(name);
    if (failed !== undefined) gaps.push({ object: ids[at], target: `include ${name}`, code: 'macros_unread', message: `the macros the logical database gives the report are not known: ${failed}` });
  }
}

/** The words behind the first of `text`, each up to a blank outside a literal: what a macro is called with. */
function macroArguments(text) {
  const found = [];
  let now = '';
  let quoted = false;
  for (const c of `${text} `) {
    if (c === "'") quoted = !quoted;
    if (c !== ' ' || quoted) now += c;
    else if (now !== '') {
      found.push(now);
      now = '';
    }
  }
  return found.slice(1);
}

/** The statements a call of a macro of the logical database stands for; none where `statement` is no such call. */
function writtenByMacro({ at, tokens, text }) {
  const body = isKeyword(tokens) ? databaseMacros.get(databaseOf.get(at))?.get(word(tokens, 0)) : undefined;
  if (body === undefined || facts[at].macros.has(word(tokens, 0))) return [];
  const given = macroArguments(text);
  return body.flatMap((line) => statementsOf(`${[1, 2, 3, 4, 5, 6, 7, 8, 9].reduce((made, number) => made.split(`&${number}`).join(given[number - 1] ?? ''), line)}.`));
}

/** Adds the rows of a selection field and of what lays out the selection screen. */
function screenRows(statement, more = {}) {
  const { at, unit, tokens, depths } = statement;
  const field = selectionField(tokens);
  if (field !== undefined) {
    const made = row('inputs', statement, { ...field, ...placeOnScreen(statement), ...more });
    if (made.name !== null) textRows.push({ made, part: 'selections', key: made.name });
  }
  if (word(tokens, 0) !== 'SELECTION-SCREEN') return;
  const { columns, title } = layoutOf(tokens, depths) ?? {};
  const inside = placeOnScreen(statement, columns);
  if (columns === undefined) return;
  const made = row('selection_screen', { ...statement, symbolTokens: [] }, { ...columns, ...inside, ...more });
  if (title !== undefined) titleOf(made, title, at, unit);
}

/** The statement each row of `outputs` stands for. */
const outputStatements = new Map();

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

  screenRows(statement);
  if (macro === undefined) {
    for (const { tokens: own, text: code } of writtenByMacro(statement)) screenRows({ ...statement, tokens: own, depths: depthsOf(own) }, { stands_for: code });
  }
  const given = textGiven(tokens);
  if (given !== undefined) {
    const texts = textsGiven[at];
    texts.set(given.name, [...(texts.get(given.name) ?? []), { statement, text: given.text }]);
  }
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
        const made = row('data', statement, { ...columns, ...(isTable ? {} : { unproven: true }) });
        if (!isTable) {
          gapAt(statement, 'write_unproven', `${columns.table} is not declared as a variable in the code read: a table of the database, or an internal table declared where the corpus has no code`);
          unprovenWrites.push({ made, gap: gaps.at(-1) });
        }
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

  const output = outputOf(tokens, depths, (name) => shownAs(at, name), classFor(statement));
  if (output !== undefined) {
    const { list, ...columns } = output;
    const key = `${unit.unit}\n${where.include}\n${macro}`;
    if (list && lists.has(key)) {
      const listed = lists.get(key);
      listed.lines.push(where.line);
      symbolRows(listed, statement.at, unit, statement.symbolTokens, where.line);
    } else {
      const made = row('outputs', statement, { ...columns, ...(list ? { lines: [where.line] } : {}) });
      outputStatements.set(made, statement);
      if (list) lists.set(key, made);
    }
  }
}

// ---- what leads to an output, and what its field catalog is made from -----------------------------------

/** The words that open a procedure of its own inside a unit's text, and those that close it: SAP keeps modules and forms behind a function module in its include. */
const PROCEDURES = new Map([['FORM', 'form'], ['MODULE', 'module'], ['FUNCTION', 'function'], ['METHOD', 'method']]);
const PROCEDURE_ENDS = new Set(['ENDFORM', 'ENDMODULE', 'ENDFUNCTION', 'ENDMETHOD']);

/** The object whose code a unit runs in, by its place: a plug-in's is the object it stands in. */
const homeOf = (at, unit) => {
  const host = unit.hooks?.[0]?.object;
  return (host === undefined ? undefined : objectAt.get(objectId(host.slice(0, host.indexOf(' ')), host.slice(host.indexOf(' ') + 1)))) ?? at;
};

/** The blocks of code, by key: a procedure, a macro, or what a unit holds beside them: { key, home, level, unit, name, statements }. */
const blocks = new Map();
/** The procedures, by the place of their object, their level and their name; the function modules by their name. */
const blockKey = (home, level, name) => `${home}\n${level} ${name}`;
const functionBlocks = new Map();

function blockAt(home, level, name, unit) {
  const key = blockKey(home, level, name);
  if (!blocks.has(key)) blocks.set(key, { key, home, level, name, unit, statements: [] });
  const block = blocks.get(key);
  if (level === 'function') functionBlocks.set(name, block);
  return block;
}

{
  let unit;
  let own;
  let block;
  for (const statement of statements) {
    if (statement.unit !== unit) {
      unit = statement.unit;
      const { owner, method } = methodOf(unit);
      own = blockAt(homeOf(statement.at, unit), unit.level, unit.level === 'method' ? `${owner}=>${method}` : unit.part.toUpperCase(), unit);
      block = own;
    }
    const first = word(statement.tokens, 0);
    const level = PROCEDURES.get(first);
    if (statement.macro !== undefined) statement.block = blockAt(own.home, 'macro', statement.macro, unit);
    else {
      if (level !== undefined && level !== 'method' && word(statement.tokens, 1) !== undefined && isKeyword(statement.tokens)) block = blockAt(own.home, level, word(statement.tokens, 1), unit);
      statement.block = block;
    }
    if (!statement.again) statement.block.statements.push(statement);
    if (PROCEDURE_ENDS.has(first)) block = own;
  }
}

/** The blocks of each object, and the plug-ins that stand in a block. */
const blocksOf = groupBy([...blocks.values()], (block) => block.home);
const plugIns = new Map();
for (const plugIn of [...blocks.values()].filter((block) => block.level === 'enhancement')) {
  for (const { include, line } of plugIn.unit.hooks ?? []) {
    if (typeof include !== 'string' || typeof line !== 'number') continue;
    const name = includeName(include);
    let host;
    for (const block of blocksOf.get(plugIn.home)) {
      if (block.level === 'enhancement') continue;
      for (const { where } of block.statements) {
        if (where.include === name && where.line <= line && (host === undefined || where.line > host.line)) host = { block, line: where.line };
      }
    }
    if (host !== undefined) plugIns.set(host.block, [...(plugIns.get(host.block) ?? []), { plugIn, include: name, line }]);
  }
}

/** `items` by the key `keyOf` gives each, in their order. */
function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

/** The object of the program `name`, by its place: a program, or the function group whose main program it is. */
function programAt(name) {
  const cut = name.lastIndexOf('/') + 1;
  return objectAt.get(`PROG ${name}`) ?? (name.slice(cut).startsWith('SAPL') ? objectAt.get(`FUGR ${name.slice(0, cut)}${name.slice(cut + 4)}`) : undefined);
}

/** The block of the method `method` of the class `className` as the object at `home` calls it, inherited ones too; undefined where the corpus does not hold it. */
function methodBlock(home, className, method) {
  const passed = new Set();
  let place = home;
  for (let owner = className; owner !== undefined && !passed.has(owner); ) {
    passed.add(owner);
    if (!facts[place].classes.has(owner) && !blocks.has(blockKey(place, 'method', `${owner}=>${method}`))) place = objectAt.get(`CLAS ${owner}`);
    if (place === undefined) return undefined;
    const block = blocks.get(blockKey(place, 'method', `${owner}=>${method}`));
    if (block !== undefined) return block;
    owner = facts[place].classes.get(owner)?.parent;
  }
  return undefined;
}

/** Statements a name in a text of theirs is only shown or compared by. */
const NO_CALLBACK = new Set(['WRITE', 'MESSAGE', 'IF', 'ELSEIF', 'CHECK', 'WHEN', 'CASE', 'SELECT', 'AUTHORITY-CHECK', 'PERFORM', 'WHILE', 'REPORT']);

/**
 * What a statement calls, as far as its code tells: each { calls, block } a
 * block the corpus holds, { calls } alone one it does not, { dynamic: true }
 * a target held in a variable. `how` where the code does not call it itself:
 * it names it, and a screen, an event or a function module calls it.
 */
function calledBy(statement) {
  const { at, unit, tokens, depths, block, macro } = statement;
  const { home } = block;
  const first = word(tokens, 0);
  if (first === undefined) return [];
  const second = word(tokens, 1);
  const found = [];
  const add = (level, name, target, how) => found.push({ calls: `${level} ${name}`, ...(target === undefined ? {} : { block: target }), ...(how === undefined ? {} : { how }) });
  if (facts[home].macros.has(first) && isKeyword(tokens) && first !== macro) add('macro', first, blocks.get(blockKey(home, 'macro', first)));

  const own = callOf(tokens, depths);
  if (own?.call === 'form') {
    const place = own.program === undefined ? home : own.program === null ? undefined : programAt(own.program);
    if (own.dynamic) found.push({ dynamic: true });
    else if (word(tokens, 2) === 'OF') {
      for (const token of tokens.slice(3)) if (token.word) add('form', token.v, blocks.get(blockKey(home, 'form', token.v)));
    } else add('form', own.program === undefined ? own.name : `${own.name} of ${own.program}`, place === undefined ? undefined : blocks.get(blockKey(place, 'form', own.name)));
  } else if (first === 'CALL' && second === 'FUNCTION') {
    const name = functionOf(tokens, depths)?.name;
    if (name === null) found.push({ dynamic: true });
    else if (name !== undefined) add('function', name, functionBlocks.get(name));
  } else if (own?.call === 'submit') {
    if (own.dynamic) found.push({ dynamic: true });
    else {
      const place = programAt(own.name);
      const run = place === undefined ? [] : (blocksOf.get(place) ?? []).filter((each) => each.level === 'event' || each.level === 'declarations');
      if (run.length === 0) add('program', own.name);
      for (const each of run) add('program', own.name, each);
    }
  }
  const screen = screenOf(tokens);
  if (screen !== undefined && screen.kind.endsWith('screen') && screen.kind !== 'call selection screen' && screen.name !== '0000') {
    // Which modules the screen runs is in its flow logic, which the corpus does not hold.
    for (const each of blocksOf.get(home)) if (each.level === 'module') add('module', each.name, each, 'by a screen');
  }

  const className = unit.level === 'method' ? methodOf(unit).owner : undefined;
  const handler = first === 'SET' && second === 'HANDLER';
  const explicit = first === 'CALL' && second === 'METHOD';
  /** The method as the class that implements it has it, where the corpus holds that one. */
  const method = (owner, name, how) => {
    const target = methodBlock(home, owner, name);
    add('method', target?.name ?? `${owner}=>${name}`, target, how);
  };
  for (let place = explicit || handler ? 2 : 0; place < tokens.length; place += 1) {
    if (!tokens[place].word || (tokens[place].glued && ['->', '=>'].includes(tokens[place - 1]?.v))) continue;
    if (handler && ['FOR', 'ACTIVATION'].includes(tokens[place].v)) break;
    const { path, end, byName, open } = pathAt(tokens, place);
    const called = handler || (explicit && place === 2) || (sign(tokens[end], '(') && tokens[end].glued);
    const how = handler ? 'as the handler of an event' : undefined;
    if (byName && explicit && place === 2) found.push({ dynamic: true });
    if (word(tokens, place - 1) === 'NEW') {
      method(path[0], 'CONSTRUCTOR');
      continue;
    }
    if (!called || open || byName) continue;
    const name = path.at(-1);
    if (path.length === 1) {
      // A name with a parenthesis is a function of ABAP, a type or a method of the unit's own class: only a method the corpus holds is one for sure.
      const target = className === undefined ? undefined : methodBlock(home, className, name);
      if (target !== undefined) add('method', target.name, target, how);
      continue;
    }
    const owner = path.at(-2) === '=>' ? path.at(-3) : path.length === 3 && path[0] === 'ME' ? className : path.length === 3 && path[0] === 'SUPER' ? facts[home].classes.get(className)?.parent : typeOf(variableOf(at, unit, path.slice(0, -2)));
    if (owner === undefined || owner === null) found.push({ calls: `method ${path.join('')}`, unknown: true });
    else method(owner, name, how);
  }
  if (first === 'CREATE' && second === 'OBJECT' && tokens[2]?.word) {
    const typed = find(tokens, depths, ['TYPE'], 3);
    const named_ = typed === -1 ? undefined : named(tokens, typed + 1);
    if (named_?.dynamic) found.push({ dynamic: true });
    const owner = typed === -1 ? typeOf(variableOf(at, unit, pathAt(tokens, 2).path)) : named_.name;
    if (owner !== undefined && owner !== null) method(owner, 'CONSTRUCTOR');
  }
  if (!NO_CALLBACK.has(first)) {
    for (const token of tokens) {
      const target = token.literal ? blocks.get(blockKey(home, 'form', token.v.trim().toUpperCase())) : undefined;
      if (target !== undefined) add('form', target.name, target, 'by its name in a text');
    }
  }
  return found;
}

/** The calls of each statement. */
const callsOf = new Map();
for (const { statements: own } of blocks.values()) for (const statement of own) callsOf.set(statement, calledBy(statement));

/** Where a statement stands, in short: its include and line. */
const spotOf = ({ where }) => `${where.include ?? where.unit} ${where.line ?? ''}`.trim();

/** The blocks the corpus's root begins with; undefined where it was read from no root. */
function rootBlocks() {
  const root = index.scope?.root;
  const place = root === undefined ? -1 : index.objects.findIndex((object) => object.depth === 0 && object.kind === undefined);
  if (place === -1) return undefined;
  const own = blocksOf.get(place) ?? [];
  const asked = String(root.type).toUpperCase().slice(0, 4);
  const module = String(root.name).toUpperCase().split('|').at(-1);
  if (asked === 'FUNC') return { begins: own.filter((each) => each.level === 'function' && each.name === module), later: [] };
  const levels = { PROG: ['event', 'declarations'], FUGR: ['function'], CLAS: ['method'] }[ids[place].slice(0, 4)] ?? [];
  // A screen of the program itself, started by a transaction, runs its modules.
  return { begins: own.filter((each) => levels.includes(each.level)), later: own.filter((each) => each.level === 'module') };
}

/**
 * What leads to a block weighs: a call nothing; a name the code only mentions
 * something; a way into the class of a control more than those, a way through
 * an output of SAP's own more than all.
 */
const NAMED_ONLY = 1;
const INSIDE_A_CONTROL = 1000;
const INSIDE_AN_OUTPUT = 1_000_000;

/**
 * The blocks the root reaches, each with the block before it and the step
 * between; the way of the fewest names only mentioned is the one kept. And
 * what the calls in them lead to that the corpus does not tell.
 */
function reachedFrom({ begins, later }) {
  const reached = new Map();
  const dynamic = [];
  const outside = new Map();
  const unknown = new Map();
  const waiting = new Map([[0, begins.map((block) => ({ block }))], [NAMED_ONLY, later.map((block) => ({ block }))]]);
  const outputs = new Map([...outputStatements].map(([row, statement]) => [statement, row.target]));
  while (waiting.size > 0) {
    const cost = Math.min(...waiting.keys());
    // Steps that weigh nothing are added to this list while it is gone through.
    const now = waiting.get(cost);
    const go = (block, step, weight) => {
      if (reached.has(block)) return;
      if (weight > 0 && !waiting.has(cost + weight)) waiting.set(cost + weight, []);
      (weight === 0 ? now : waiting.get(cost + weight)).push({ block, step });
    };
    for (const { block, step } of now) {
      if (reached.has(block)) continue;
      reached.set(block, step);
      for (const statement of block.statements) {
        const shown = outputs.get(statement);
        for (const { calls, block: target, how, dynamic: held, unknown: untyped } of callsOf.get(statement)) {
          const place = spotOf(statement);
          // How a known output is made is no output of its own that could be missed.
          if (cost >= INSIDE_AN_OUTPUT && target === undefined) continue;
          if (held) dynamic.push(`${place}: ${statement.text}`);
          else if (untyped) unknown.set(calls, [...(unknown.get(calls) ?? []), place]);
          else if (target === undefined) {
            const isOutput = shown !== undefined || CATALOG_FUNCTIONS.has(calls.slice('function '.length));
            if (!isOutput && !calls.endsWith('=>CONSTRUCTOR')) outside.set(calls, [...(outside.get(calls) ?? []), place]);
          } else {
            const through = shown !== undefined && calls.startsWith('function ') ? shown : undefined;
            const inside = through ?? controlOf(target);
            go(target, { from: block, said: `${place}: ${calls}${how === undefined ? '' : `, ${how}`}`, ...(inside === undefined ? {} : { inside }) }, through !== undefined ? INSIDE_AN_OUTPUT : inside !== undefined ? INSIDE_A_CONTROL : how === undefined ? 0 : NAMED_ONLY);
          }
        }
      }
      for (const { plugIn, include, line } of plugIns.get(block) ?? []) go(plugIn, { from: block, said: `${include} ${line}: enhancement ${plugIn.unit.object_name}` }, 0);
      // An event of a logical database is fed by the form PUT_<node> of its program.
      const database = index.objects[block.home].logical_database_program;
      const fed = database === undefined ? undefined : programAt(database);
      if (fed !== undefined && block.level === 'event' && block.name.startsWith('GET ')) {
        const form = blocks.get(blockKey(fed, 'form', `PUT_${block.name.slice(4).trim().split(' ')[0]}`));
        if (form !== undefined) go(form, { from: block, said: `event ${block.name}: form ${form.name} of ${database}` }, 0);
      }
      // What the system runs of a program in memory: its events, and what is outside its procedures.
      if (block.level !== 'enhancement') {
        for (const each of blocksOf.get(block.home)) if (each.level === 'event' || each.level === 'declarations') go(each, { from: block, said: `${ids[block.home]}: ${each.level} ${each.name}, by the system` }, NAMED_ONLY);
      }
    }
    waiting.delete(cost);
  }
  return { reached, dynamic, outside, unknown };
}

/** The class of a control a method belongs to, where it is an object of its own that the root is not: what is put out in it is part of the control. */
function controlOf({ level, name, home }) {
  if (level !== 'method' || !ids[home].startsWith('CLAS ') || index.objects[home].depth === 0) return undefined;
  const owner = name.slice(0, name.indexOf('=>'));
  return SCREEN_CLASSES.get(ancestry(home, owner).end) === undefined && !OUTPUT_CLASSES.has(owner) ? undefined : owner;
}

/** The steps from the root to `block`, and the output one of them passes through. */
function wayTo(reached, block) {
  const steps = [];
  let inside;
  for (let step = reached.get(block); step !== undefined; step = reached.get(step.from)) {
    steps.unshift(step.said);
    inside = step.inside ?? inside;
  }
  return { steps, inside };
}

const beginning = rootBlocks();
/** What is reached and what is not followed: from the root, or, in a corpus read from none, of all its code. */
const reach = reachedFrom(beginning ?? { begins: [...blocks.values()], later: [] });
if (beginning !== undefined) {
  for (const [made, { block }] of outputStatements) {
    if (!reach.reached.has(block)) {
      Object.assign(made, { steps: null, through: null });
      continue;
    }
    const { steps, inside } = wayTo(reach.reached, block);
    Object.assign(made, { steps: steps.length, through: steps, ...(inside === undefined || inside === made.target ? {} : { part_of: inside }) });
  }
}
if (reach.dynamic.length + reach.outside.size + reach.unknown.size > 0) {
  const listed = (found) => [...found].map(([calls, at]) => ({ calls, at }));
  gaps.push({
    code: 'outputs_not_followed',
    message: `these calls ${beginning === undefined ? 'of the code read' : 'the root reaches'} were not followed, so what they put out is in no row of outputs: a target held in a variable is known at run time alone, code the corpus does not hold is read by a corpus of greater depth or from its own root, and the class of a reference may be declared where the corpus has no code. Calls in SAP's own code by which a listed output itself is made are not among them`,
    held_in_a_variable: reach.dynamic,
    not_in_the_corpus: listed(reach.outside),
    of_an_unknown_class: listed(reach.unknown),
  });
}

/** How many calls the outputs may lie behind unseen, and why, in words; undefined for none. */
function notFollowed() {
  const calls = (found) => [...found.values()].reduce((sum, at) => sum + at.length, 0);
  const [held, outside, unknown] = [reach.dynamic.length, calls(reach.outside), calls(reach.unknown)];
  const all = held + outside + unknown;
  if (all === 0) return undefined;
  const why = [
    ...(held === 0 ? [] : [`${held} with ${held === 1 ? 'its target' : 'their targets'} held in a variable`]),
    ...(outside === 0 ? [] : [`${outside} of code the corpus does not hold (a greater depth may read it)`]),
    ...(unknown === 0 ? [] : [`${unknown} through a reference whose class the code read does not tell`]),
  ];
  return `outputs behind ${all} ${all === 1 ? 'call' : 'calls'} are not known: ${why.join(', ')}`;
}

/**
 * How many function modules the corpus does not hold are called only from code
 * the root does not reach, in words; undefined for none. They are no part of
 * what the root is known to call, so they are counted, not named.
 */
function calledAside() {
  const unread = (reached) => {
    const calls = [...blocks.values()].filter((block) => reach.reached.has(block) === reached).flatMap((block) => block.statements.flatMap((statement) => callsOf.get(statement)));
    return new Set(calls.filter((call) => call.block === undefined && call.calls?.startsWith('function ')).map((call) => call.calls.slice('function '.length)));
  };
  const used = unread(true);
  const aside = [...unread(false)].filter((name) => !used.has(name) && !OUTPUT_FUNCTIONS.has(name) && !CATALOG_FUNCTIONS.has(name)).length;
  if (aside === 0) return undefined;
  return `${aside} further function ${aside === 1 ? 'module, unread, is' : 'modules, unread, are'} called only from code no call read from the root leads to`;
}

// ---- the field catalogs ----

/** The operands of `tokens`, each the name it begins with, null for one that is no name. */
function operandsOf(tokens) {
  const found = [];
  for (const token of tokens) if (found.length === 0 || !token.glued) found.push(token.word ? token.v : null);
  return found;
}

/** The names a list of FORM parameters declares, without their types. */
function formalsOf(tokens) {
  const found = [];
  let at = 0;
  while (at < tokens.length) {
    const byValue = word(tokens, at) === 'VALUE' && sign(tokens[at + 1], '(');
    found.push(word(tokens, byValue ? at + 2 : at) ?? null);
    at += byValue ? 4 : 1;
    if (!['TYPE', 'LIKE', 'STRUCTURE'].includes(word(tokens, at))) continue;
    at += 1;
    while (TYPE_WORDS.has(word(tokens, at) ?? '')) at += 1;
    // `TYPE STANDARD TABLE` ends with its last word; any other type goes on with its name.
    if (!['TABLE', 'ANY'].includes(word(tokens, at - 1))) at += 1;
    while (tokens[at] !== undefined && tokens[at].glued) at += 1;
  }
  return found;
}

/** The parameters of a FORM or PERFORM statement in their order, TABLES apart: USING and CHANGING are one list. */
function parametersIn(tokens, read) {
  const lists = { tables: [], others: [] };
  let from = -1;
  let into;
  const close = (end) => {
    if (into !== undefined) into.push(...read(tokens.slice(from, end)));
  };
  tokens.forEach((token, at) => {
    const v = word(tokens, at);
    if (at < 2 || !['TABLES', 'USING', 'CHANGING', 'RAISING'].includes(v)) return;
    close(at);
    from = at + 1;
    into = v === 'TABLES' ? lists.tables : v === 'RAISING' ? undefined : lists.others;
  });
  close(tokens.length);
  return lists;
}

/** The pairs of names a call hands over: { given, taken }, of a PERFORM by their place, of any other call by their name. */
function handedOver(statement, target) {
  if (target.level === 'form') {
    const opening = target.statements.find((each) => word(each.tokens, 0) === 'FORM');
    if (opening === undefined || word(statement.tokens, 0) !== 'PERFORM') return [];
    const given = parametersIn(statement.tokens, operandsOf);
    const taken = parametersIn(opening.tokens, formalsOf);
    return ['tables', 'others'].flatMap((list) => given[list].map((name, at) => ({ given: name, taken: taken[list][at] })));
  }
  return statement.tokens.flatMap((token, at) => (token.word && sign(statement.tokens[at + 1], '=') && word(statement.tokens, at + 2) !== undefined ? [{ given: word(statement.tokens, at + 2), taken: token.v }] : []));
}

/** Every call of each block by a statement of the corpus, made when a catalog first asks for it. */
let callers;
function callersOf(block) {
  if (callers === undefined) {
    callers = new Map();
    for (const { statements: own } of blocks.values()) {
      for (const statement of own) {
        // Only a call that hands something over: the others say nothing of a catalog.
        if (!statement.tokens.some((token) => token.word && ['USING', 'CHANGING', 'TABLES', 'EXPORTING'].includes(token.v)) && !statement.tokens.some((token) => sign(token, '='))) continue;
        for (const { block: target } of callsOf.get(statement)) if (target !== undefined) callers.set(target, [...(callers.get(target) ?? []), statement]);
      }
    }
  }
  return callers.get(block) ?? [];
}

/** The variable `name` is in `block`; undefined where the code read does not declare it. */
const variableIn = ({ statements: [first], unit }, name) => (first === undefined ? undefined : variableOf(first.at, unit, [name]));

/** The parameters of a block, by name. */
function parametersOfBlock(block) {
  if (block.level === 'method') return [...(facts[block.home].scopes.get(`method ${block.name}`)?.keys() ?? [])];
  const opening = block.statements.find((each) => PROCEDURES.has(word(each.tokens, 0)));
  if (opening === undefined) return [];
  if (block.level === 'form') return Object.values(parametersIn(opening.tokens, formalsOf)).flat();
  return block.level === 'function' ? parametersOf(opening.tokens).map((each) => each.name) : [];
}

/** The statements that are an output. */
const shownBy = new Set(outputStatements.values());

/**
 * What fills the field catalog `name` as `block` has it: the function modules
 * that make one out of a structure, and the lines that add a column — in the
 * block, in the forms, function modules and methods it hands the catalog to,
 * in the callers it was handed over by, and, of a catalog the program or
 * the class holds, in every procedure that sees it. `handed`: the search came into the block from its
 * caller, so its other callers, with catalogs of their own, are not asked.
 * `seen` ends what goes round.
 */
function catalogSources(block, name, handed = false, seen = new Set()) {
  const key = `${block.key}\n${name}\n${handed}`;
  if (seen.has(key)) return [];
  seen.add(key);
  const found = [];
  for (const statement of block.statements) {
    const { tokens, depths, where } = statement;
    if (!tokens.some((token) => token.word && token.v === name)) continue;
    const at = { include: where.include, line: where.line };
    const maker = word(tokens, 0) === 'CALL' && word(tokens, 1) === 'FUNCTION' && tokens[2]?.literal ? tokens[2].v.trim().toUpperCase() : undefined;
    const into = argumentAt(tokens, 3, 'CT_FIELDCAT');
    if (CATALOG_FUNCTIONS.has(maker) && word(tokens, into) === name) {
      const from = argumentAt(tokens, 3, CATALOG_FUNCTIONS.get(maker));
      found.push({ ...structureAt(tokens, from), by: maker, ...at });
      continue;
    }
    const target = ['APPEND', 'INSERT', 'COLLECT'].includes(word(tokens, 0)) ? find(tokens, depths, ['TO', 'INTO'], 1) : -1;
    if (target !== -1 && word(tokens, word(tokens, target + 1) === 'TABLE' ? target + 2 : target + 1) === name) {
      // One entry for the columns a block adds by itself, at the first.
      if (!found.some((each) => each.by === tokens[0].v)) found.push({ structure: null, by: tokens[0].v, ...at });
      continue;
    }
    const equals = tokens.findIndex((token) => sign(token, '='));
    if (tokens[0].v === name && equals !== -1 && tokens.slice(1, equals).every((token) => ['[', ']'].includes(token.v)) && word(tokens, equals + 1) !== undefined) {
      found.push(...catalogSources(block, tokens[equals + 1].v, handed, seen));
    }
    // What shows a catalog is handed it, and makes none.
    if (shownBy.has(statement)) continue;
    for (const { block: called } of callsOf.get(statement)) {
      if (called === undefined || called === block) continue;
      for (const { given, taken } of handedOver(statement, called)) if (given === name && typeof taken === 'string') found.push(...catalogSources(called, taken, true, seen));
    }
  }
  if (parametersOfBlock(block).includes(name)) {
    if (!handed) for (const caller of callersOf(block)) {
      for (const pair of handedOver(caller, block)) if (pair.taken === name && typeof pair.given === 'string') found.push(...catalogSources(caller.block, pair.given, false, seen));
    }
  } else {
    // The same variable, in the other procedures that see it: of the program, or of the class.
    const variable = variableIn(block, name);
    if (variable !== undefined) for (const other of blocksOf.get(block.home)) if (other !== block && variableIn(other, name) === variable) found.push(...catalogSources(other, name, handed, seen));
  }
  return found;
}

/** The structure the parameter at `at` names: null with the variable that holds it, or null alone where the call names none. */
function structureAt(tokens, at) {
  if (at === undefined) return { structure: null };
  return tokens[at]?.literal ? { structure: tokens[at].v.trim().toUpperCase() } : { structure: null, structure_from: tokens[at]?.raw ?? null };
}

for (const [made, { block, tokens, where }] of outputStatements) {
  if (made.kind !== 'alv') continue;
  const direct = STRUCTURE_PARAMETERS.map((name) => argumentAt(tokens, 1, name)).filter((at) => at !== undefined);
  const handed = CATALOG_PARAMETERS.map((name) => argumentAt(tokens, 1, name)).filter((at) => at !== undefined);
  if (direct.length + handed.length === 0) continue;
  const found = direct.map((at) => ({ ...structureAt(tokens, at), by: made.target, include: where.include, line: where.line }));
  for (const at of handed) if (word(tokens, at) !== undefined) found.push(...catalogSources(block, pathAt(tokens, at).path.at(-1)));
  made.field_catalog = [...new Map(found.map((each) => [JSON.stringify(each), each])).values()];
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

// ---- the texts and the fields SAP is read for ------------------------------------------------------------

/** The places a text or a field is named at, as a gap lists them. */
const placeIn = ({ object, unit, include, line }) => ({ object, unit, include, line });

/** The tables and views of the `data`, whose fields the code may name. */
const databaseTables = new Set(rowsOf.data.filter((each) => each.table !== null && !each.unproven).map((each) => each.table));
/** The names unproven writes name: the dictionary says whether each is a table of the database. */
const unprovenTables = new Set(unprovenWrites.map(({ made }) => made.table));
/** The tables whose fields the code may name, those the dictionary is asked about too. */
const candidateTables = new Set([...databaseTables, ...unprovenTables]);

/** Each column the code names, with its place; `candidates`, the tables it may belong to. */
const mentions = [];
for (const statement of statements) {
  const { at, unit, tokens, depths, where, lineOf, macro } = statement;
  if (statement.again || statement.native || statement.procedure) continue;
  const add = (token, clause, more) => {
    const line = lineOf(token.line) ?? where.line;
    const modified = !where.object.startsWith('CLAS') && isModified(where.include, line);
    const place = { ...where, line, clause, ...(modified ? { in_development: true } : {}), ...(macro === undefined ? {} : { macro }) };
    mentions.push({ place, name: null, ...more });
  };
  const first = word(tokens, 0);
  const write = first === 'UPDATE' || first === 'DELETE' ? writeOf(tokens, depths) : undefined;
  const writes = write !== undefined && write.cluster !== true && candidateTables.has(write.table) ? write.table : undefined;
  if (writes !== undefined || tokens.some((token) => token.word && token.v === 'SELECT')) {
    for (const { at: place, clause, of, scopes, ...column } of columnsIn(tokens, depths, writes)) {
      let levels = scopes;
      if (of !== undefined) {
        const scope = scopes.find(({ sources }) => sources.some((each) => each.alias === of || each.table === of));
        const source = scope?.sources.find((each) => each.alias === of) ?? scope?.sources.find((each) => each.table === of);
        levels = [{ sources: source === undefined ? [] : [source], aliases: new Set() }];
      } else if (column.name === null) levels = scopes.slice(0, 1);
      // A name the select list itself gives is no column.
      else if (['ORDER BY', 'GROUP BY', 'HAVING'].includes(clause) && scopes[0].aliases.has(column.name)) continue;
      add(tokens[place], clause, { ...column, levels: levels.map(({ sources }) => sources.map((each) => each.table)) });
    }
  }
  tokens.forEach((token, place) => {
    const cut = token.word && !token.open ? token.v.indexOf('-') : -1;
    if (cut < 1 || token.v.includes('~') || (token.glued && ['->', '=>'].includes(tokens[place - 1]?.v))) return;
    const table = token.v.slice(0, cut);
    const [name] = token.v.slice(cut + 1).split('-');
    if (name !== '' && candidateTables.has(table) && !isVariableOf(at, unit, table)) add(token, 'by name', { name, levels: [[table]] });
  });
}

/** The kind of text elements an object has, undefined for none an ADT read serves. */
// A title held in a variable is every text the code gives that variable.
const titlesGiven = heldTitles.map(({ at, made, name }) => {
  made.title_from = name;
  const texts = (textsGiven[at].get(name) ?? []).map(({ statement, text }) => {
    const each = { ...statement.where };
    titleOf(each, text, statement.at, statement.unit);
    return each;
  });
  return { made, texts };
});

const TEXT_KINDS = { PROG: 'program', FUGR: 'function_group', CLAS: 'class' };
/** What the rows need of each object's text elements: { kind, name, parts }, by the object's id. */
const textsWanted = new Map();
for (const { made, part } of textRows) {
  const object = index.objects[objectAt.get(made.object)];
  const kind = TEXT_KINDS[object.object_type.slice(0, 4)];
  if (kind === undefined) continue;
  if (!textsWanted.has(made.object)) textsWanted.set(made.object, { kind, name: object.object_name, parts: new Set() });
  textsWanted.get(made.object).parts.add(part);
}
const numbered = rowsOf.messages.filter((each) => each.class !== null && each.number !== null);
const classesWanted = [...new Set(numbered.map((each) => each.class))];
// Each table once: those whose fields the code names, then those only an unproven write names.
const tablesWanted = [...new Set([...mentions.filter((each) => each.name !== null).flatMap((each) => each.levels.flat()).filter((table) => candidateTables.has(table)), ...unprovenTables])];
const reads = [
  ...[...textsWanted].map(([of, { kind, name, parts }]) => ({ what: 'texts', of, ...READS.texts(kind, name, ['symbols', 'selections'].filter((part) => parts.has(part))) })),
  ...classesWanted.map((of) => ({ what: 'messages', of, ...READS.messages(of) })),
  ...tablesWanted.map((of) => ({ what: 'fields', of, ...READS.fields(of) })),
];
const readAnswers = await readAll(reads);
/** What SAP answered of each text element, message class and table, by its name: { read } or { failed }. */
const answersOf = (what) => new Map(reads.flatMap((each, at) => (each.what === what ? [[each.of, readAnswers[at]]] : [])));
const textsOf = answersOf('texts');
const messagesOf = answersOf('messages');
const fieldsOf = answersOf('fields');

/** The gaps of one kind, one for each thing missing, with every place that names it. */
const lacking = new Map();
const lacks = (code, target, name, message, place) => {
  const key = `${code}\n${target}\n${name}`;
  if (!lacking.has(key)) lacking.set(key, { target, ...(name === undefined ? {} : { name }), code, message, named_at: [] });
  lacking.get(key).named_at.push(placeIn(place));
};

/** Why the list `name` of an answer was not read; undefined where it was: only what a read list leaves out is missing. */
const unreadOf = ({ read, failed }, name) => failed ?? (Array.isArray(read[name]) ? undefined : `the answer holds no ${name}`);

for (const { made, part, key, literal, line, title } of textRows) {
  const answer = textsOf.get(made.object);
  const unread = answer === undefined ? undefined : unreadOf(answer, part);
  const target = `text elements of ${made.object}`;
  let text = literal;
  if (answer === undefined) lacks('texts_unread', target, undefined, 'text elements are read of a program, a function group and a class: those this code names are not known', made);
  else if (unread !== undefined) lacks('texts_unread', target, undefined, `they are not read: ${unread}`, made);
  else if (part === 'symbols') {
    text = answer.read.symbols.find((each) => each.key.toUpperCase() === key)?.text ?? literal;
    if (text === undefined) lacks('text_missing', target, `TEXT-${key}`, `the object has no text symbol ${key}`, made);
  } else {
    const entry = answer.read.selections.find((each) => each.name.toUpperCase() === key);
    if (entry?.ddic_reference) made.text_from = 'dictionary';
    if (entry !== undefined && entry.text !== '') text = entry.text;
    else if (made.no_display !== true) lacks('text_missing', target, key, entry === undefined ? `the object has no selection text for ${key}: the screen shows the name itself` : `SAP gives no text for ${key}${entry.ddic_reference ? ', whose text is the dictionary\'s' : ''}`, made);
  }
  if (title === true) {
    made.title = text ?? null;
    continue;
  }
  if (part === 'selections') made.text = text ?? null;
  if (part === 'symbols') made.text_symbols = { ...made.text_symbols, [`TEXT-${key}`]: text ?? null };
  // A row of several lines (a list) says which of them name each symbol.
  if (part === 'symbols' && made.lines !== undefined) {
    const name = `TEXT-${key}`;
    const lines = made.text_symbol_lines?.[name] ?? [];
    if (!lines.includes(line)) made.text_symbol_lines = { ...made.text_symbol_lines, [name]: [...lines, line] };
  }
}

for (const { made, texts } of titlesGiven) {
  made.titles_given = texts.map(({ title, include, line }) => ({ title, include, line }));
  if (texts.length === 1) made.title = texts[0].title;
}

for (const made of numbered) {
  const target = `message class ${made.class}`;
  const answer = messagesOf.get(made.class);
  const unread = unreadOf(answer, 'messages');
  made.text = null;
  if (unread !== undefined) {
    lacks('texts_unread', target, undefined, `its messages are not read: ${unread}`, made);
    continue;
  }
  const found = answer.read.messages.find((each) => each.msgno === made.number);
  if (found === undefined) lacks('text_missing', target, made.number, `the class has no message ${made.number}`, made);
  else made.text = found.msgtext;
}

/** A table's field `name` as the dictionary has it: { at (its place there), … }, undefined where it has none or was not read. */
const dictionary = new Map([...fieldsOf].map(([table, { read }]) => [table, new Map((read?.fields ?? []).map((each, at) => [each.name, { ...each, at }]))]));
const isRead = (table) => fieldsOf.get(table)?.read !== undefined;
/** Whether the dictionary has `table` as a table of the database (TABL/DT). */
const inDatabase = (table) => fieldsOf.get(table)?.read?.object_type === 'TABL/DT';

// The dictionary proves no write: the statement may name an internal table
// of the same name. An unproven write stays so, its gap saying what the
// dictionary had: a table of the database is evidence, not proof; anything
// else is no table of the database; no answer is told in SAP's words.
const unconfirmed = (table) => unprovenTables.has(table) && !databaseTables.has(table) && !inDatabase(table);
for (const { made, gap } of unprovenWrites) {
  const { read, failed } = fieldsOf.get(made.table);
  if (read === undefined) gap.message = `${gap.message}; the dictionary did not answer for it: ${failed}`;
  else if (inDatabase(made.table)) gap.message = `${gap.message}; the dictionary has a table of the database of this name (TABL/DT), which does not prove the statement writes it`;
  else gap.message = `${gap.message}; the dictionary has it as ${read.object_type ?? 'an object of no stated type'}, no table of the database`;
}
/** The names of fields of the tables the code names: a table the dictionary did not confirm is none of them. */
const fieldMentions = mentions.flatMap((each) => {
  const levels = each.levels.map((level) => level.filter((table) => !unconfirmed(table)));
  return each.levels.flat().length > 0 && levels.flat().length === 0 ? [] : [{ ...each, levels }];
});

/**
 * The tables a column belongs to: those of the innermost query that has it;
 * where none has, those of it that were not read. `tables` none where the
 * code's query reads something else than tables by name, which may have it.
 */
function ownersOf({ name, levels }) {
  for (const level of levels) {
    const tables = [...new Set(level.filter((table) => table !== undefined))];
    if (name === null) return { tables };
    const having = tables.filter((table) => dictionary.get(table)?.has(name));
    if (having.length > 0) return { tables: having };
    const unread = tables.filter((table) => !isRead(table));
    if (unread.length > 0) return { tables: unread };
    if (level.includes(undefined) || level.length === 0) return { tables: [] };
  }
  const tables = [...new Set(levels[0])];
  return { tables: tables.length === 1 ? tables : [], unknown: tables };
}

/** The rows of the fields, by table and field: { row, told }, the places it has. */
const fieldRows = new Map();
for (const mention of fieldMentions) {
  const { tables, unknown } = ownersOf(mention);
  const { name, place } = mention;
  const add = (table, more) => {
    const key = `${table}\n${name}\n${mention.all === true}\n${(more.one_of ?? more.or ?? []).join()}`;
    if (!fieldRows.has(key)) {
      const known = dictionary.get(table)?.get(name);
      const facts = { description: known?.text ?? null, data_element: known?.data_element ?? null, type: known?.type ?? null, length: known?.length ?? null, ...(known?.decimals === undefined ? {} : { decimals: known.decimals }), key: known === undefined ? null : known.key === true };
      const row = { table, field: name, ...(mention.all ? { all_fields: true } : mention.dynamic ? { dynamic: true } : facts), ...more, places: [] };
      fieldRows.set(key, { row, at: known?.at ?? -1, told: new Set() });
    }
    const { row, told } = fieldRows.get(key);
    const said = JSON.stringify(place);
    if (!told.has(said)) row.places.push(place);
    told.add(said);
  };
  for (const table of tables) add(table, tables.length === 1 || name === null ? {} : { or: tables.filter((each) => each !== table) });
  if (unknown !== undefined) {
    if (tables.length === 0) add(null, { one_of: unknown });
    lacks('field_unknown', unknown.join(', '), name, `the dictionary has no field ${name} in ${unknown.join(' or ')}`, place);
  }
  for (const table of name === null ? [] : tables) {
    const failed = fieldsOf.get(table)?.failed;
    if (failed !== undefined) lacks('fields_unread', table, undefined, `its fields are not read, so description, type and key of those the code names are not known: ${failed}`, place);
  }
}
// Table by table, the fields in the order the dictionary has them.
const byTable = (one, other) => (one === other ? 0 : one === null || (other !== null && one > other) ? 1 : -1);
rowsOf.fields.push(...[...fieldRows.values()].sort((a, b) => byTable(a.row.table, b.row.table) || a.at - b.at).map((each) => each.row));
gaps.push(...lacking.values());

// ---- the tables, in order -----------------------------------------------------------------------------

/** What the columns of every table hold: of each row, then those a row has where they apply. */
const COMMON = {
  first: 'object, then unit (object + " / " + unit is the id excerpt.js takes, unit null where the corpus has none with the line), include and line there; code: the statement as written, of a chain its keyword and the one part',
  where: {
    in_development: 'true where the line is one the development modified in a standard object',
    dynamic: 'true where a name is held in a variable, the name null',
    macro: 'the macro whose definition holds the statement, its calls under macros',
    stands_for: 'the code is a call of a macro of the logical database, and this the statement it puts there',
    enhancement: 'the enhancement whose source code plug-in holds the statement, its include and line those of the plug-in',
    text_symbols: 'the text of each text symbol the statement names, by its name, null where it was not read or not found',
  },
};
/** The columns of every table, and of each its own. */
const COLUMNS = {
  all: [COMMON.first, ...Object.entries(COMMON.where).map(([column, holds]) => `${column}: ${holds}`)].join('; '),
  inputs: 'kind (parameter, select-option, function parameter, method parameter, file: one opened to be read); text: the selection text of a field, null where it was not read or not found; text_from: dictionary, where the text is the one of the dictionary; name, of a file the expression as written; type as written; obligatory, default, shown_as, no_display of a selection field; screen, block: the selection screen and the block it stands in, where its own include opens them; of, direction, optional, default of a parameter; visibility of the method of a parameter: public, or null where its section is not known',
  data: 'table; access (read, insert, update, modify, delete, native SQL); cluster: a data cluster in that table; unproven: the code alone does not prove the name is a table of the database',
  fields: 'a row is a field, not a statement: table, field, description, data_element, type, length, decimals, key as the dictionary has them, null where it was not read or has no such field; all_fields: true for SELECT *, dynamic: true for a list or a condition held in a variable, the field then null; or: the other tables of a join the field may belong to as well; one_of: the tables of a join none of which has it; places: where the code names it, each { object, unit, include, line, clause }, clause the one of its SQL or by name for TABLE-FIELD, with in_development, macro and enhancement as in the other tables. A component of a variable that has the type of a table is not followed',
  messages: 'class, type, number; text: the message as the class has it, its placeholders as written, null where it was not read or not found; class_from where the statement names no class; free_text for a text given in place of a message',
  authorizations: 'authorization_object; fields, each { id, field } with the value as written or { id, dummy }; for_user',
  external_calls: 'kind (RFC, asynchronous RFC, background RFC, new task, update task, submit, transaction); target; destination, or destination_from the variable that holds it',
  function_calls: 'name; destination, or destination_from the variable that holds it; mode (in update task, starting new task, in background); a call with a destination or a mode is also in external_calls',
  enhancement_calls: 'kind (get badi, call badi, classic badi: CL_EXITHANDLER=>GET_INSTANCE, classic badi call: a method called through such an instance, customer function); badi: the name of the BAdI, null where the code does not prove it; handle: its variable; method; filters, each { filter, value }, filter_table, context of GET BADI; badi_from: the variable that holds the name; interface: the one the variable of a classic BAdI refers to; number of a customer function',
  outputs: 'kind (list, alv, control: any other object on the screen, file, form, mail, idoc, log, print); target; inherits: the superclasses, nearest first, that make an object one of the screen; a list has one row per unit and include, at its first WRITE, ULINE or SKIP, lines naming them all, text_symbol_lines the lines that name each text symbol; field_catalog of an ALV: what its field catalog is made from, each { structure, by, include, line }, by the function module that makes it out of the structure or the statement that adds columns (structure null; structure_from the variable that holds its name), empty where the code read does not tell; through, where the corpus was read from a root: the calls that lead from the root to the output, one way of them, each `<include> <line>: <what it calls>`, empty for the root\'s own code outside procedures, null where no call read leads to it; a step with `, by …` is no call in the code: a form named in a text, an event of the system, or a module of the program of a screen, whose flow logic was not read, so which screen runs it is not known; part_of: the output whose own function module or class holds this one; steps: how many calls through has. The rows the root leads to come first, the fewest steps before the others',
  flow: 'event, in the order a report runs through its events; calls: what the event calls by itself, each { call, name, program, line }, include where it is another',
  conditions: 'kind (IF, ELSEIF, CASE, CHECK)',
  screens: 'kind (call screen, call selection screen, set screen, leave to screen, PBO module, PAI module); name: the number of the screen or the name of the module',
  selection_screen: 'in the order of the code: kind (screen, block, tabbed block, tab, button, function key, comment, include: elements of another block); name: the number of a screen, the name of a block, the variable of a tab or a button, the field a comment is for; title: its text, null where it has none in the code read; title_from: the variable that holds it, titles_given then every text the code gives that variable, each { title, include, line }, title the only one; shown_as (window, subscreen) of a screen; user_command; opens_screen of a tab; screen, block: what it stands in, where its own include opens them. The fields are in inputs. What stands on no named screen is on the standard one, 1000',
};

/** A table's rows object by object, include by include, line by line; the flow by the order of its events. The fields are in order already. */
for (const table of TABLES.filter((each) => each !== 'fields')) {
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
// The outputs the root leads to first, the fewest steps from it before the others; then those inside another output, then those no call leads to.
if (beginning !== undefined) {
  const rank = (each) => (each.through === null ? 2 : each.part_of === undefined ? 0 : 1);
  rowsOf.outputs.sort((a, b) => rank(a) - rank(b) || (a.steps ?? 0) - (b.steps ?? 0));
}

/** The macros of the corpus, and those a list of rows names. */
const macros = facts.flatMap((fact) => [...fact.macros.values()]);
const macrosIn = (rows) => {
  const names = new Set(rows.flatMap((each) => each.places ?? [each]).filter((each) => each.macro !== undefined).map((each) => `${each.object}\n${each.macro}`));
  return macros.filter((each) => names.has(`${each.object}\n${each.macro}`));
};

const some = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

async function store(text, description, key, mime = 'application/json') {
  return (await call('HandlerResource', { action: 'write', kind: 'transfer', text, description, mime_type: mime }, key)).uri;
}

const KIND = { data: 'access', fields: 'table', function_calls: 'name', messages: 'class', authorizations: 'authorization_object', flow: undefined };

/** The rows of a list by the value of `column`, the most frequent first. */
function tally(rows, column) {
  const found = new Map();
  for (const each of rows) {
    const value = each[column] ?? (each.one_of === undefined ? 'dynamic' : 'not known');
    found.set(value, (found.get(value) ?? 0) + 1);
  }
  return Object.fromEntries([...found].sort((a, b) => b[1] - a[1]));
}

/** A value as a cell: text as it is, one that would break the line or the row, a list and an object as JSON. */
function cellOf(value) {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  if (typeof value === 'string') return ['\t', '\n', '\r'].some((each) => value.includes(each)) ? JSON.stringify(value) : value;
  return value === null || typeof value === 'number' ? String(value) : JSON.stringify(value);
}

/** What an event calls, in the order of the code: `<what> <name> <lines>`, a line of another include with it. */
function callsCell(calls) {
  const said = [];
  for (const { call: what, name, program, include, line, ...more } of calls) {
    const called = [what, name ?? 'null', ...(program === undefined ? [] : [`(${program})`]), ...(Object.keys(more).length === 0 ? [] : [JSON.stringify(more)])].join(' ');
    const at = include === undefined ? String(line) : `${include}:${line}`;
    if (said.at(-1)?.called === called) said.at(-1).at.push(at);
    else said.push({ called, at: [at] });
  }
  return said.length === 0 ? 'none' : said.map(({ called, at }) => `${called} ${at.join(',')}`).join('; ');
}

/** The events of one kind: those of the selection screen, those of the logical database, each other by its name. */
const eventKind = (name) => ['AT SELECTION-SCREEN', 'GET'].find((kind) => name === kind || name.startsWith(`${kind} `)) ?? name;

/** The place the rows of a group share; a row of `fields` has its places in itself. */
const headingOf = (each) => (each.include === undefined ? undefined : `${each.object} / ${each.unit ?? 'null'}, include ${each.include}`);

/** The rows with the value `column` has, and how many hold each mark: counted here, so nobody counts them. */
function countsOf(rows, column) {
  const kinds = column !== undefined && rows.some((each) => each[column] !== undefined) ? Object.entries(tally(rows, column)) : [];
  const marks = new Map();
  for (const each of rows) for (const [name, value] of Object.entries(each)) if (value === true) marks.set(name, (marks.get(name) ?? 0) + 1);
  return [kinds, [...marks]].filter((each) => each.length > 0).map((each) => `; ${each.map(([name, count]) => `${name} ${count}`).join(', ')}`).join('');
}

/** What several rows of a table may name again: how many different ones there are. */
const DIFFERENT = { data: ['table', 'different tables'], function_calls: ['name', 'different function modules'] };

/** How many different ones a table names, and how many of its rows enhancements add to the code. */
function differentOf(table, rows) {
  const [column, what] = DIFFERENT[table] ?? [];
  const names = column === undefined ? 0 : new Set(rows.map((each) => each[column]).filter((name) => name !== undefined && name !== null)).size;
  const added = rows.filter((each) => each.enhancement !== undefined).length;
  return [...(names === 0 ? [] : [`${what} ${names}`]), ...(added === 0 ? [] : [`in enhancements ${added}`])].map((each) => `; ${each}`).join('');
}

/**
 * A table to read: what it is, how many rows of each kind it has, its columns,
 * then the rows, those of one place under a heading that names it. A column
 * few rows have stands after the others as `<name>=<value>`.
 */
function tableText(table, rows, called, unfollowed) {
  const shown = rows.map(({ object, unit, include, code, ...own }) => ({ ...own, ...(own.calls === undefined ? {} : { calls: callsCell(own.calls) }), ...(code === undefined ? {} : { code }) }));
  // An event is its statement in capitals: said where it is not.
  if (table === 'flow') for (const each of shown) if (each.event === each.code?.toUpperCase()) delete each.event;
  const held = new Map();
  for (const each of shown) for (const name of Object.keys(each)) held.set(name, (held.get(name) ?? 0) + 1);
  const common = [...held].filter(([, count]) => count * 3 >= shown.length).map(([name]) => name);
  const columns = [...common.filter((name) => name !== 'code'), ...common.filter((name) => name === 'code')];
  const where = Object.entries(COMMON.where).filter(([column]) => held.has(column));
  const lines = [
    `# ${index.corpus} / facts: ${table}`,
    `# rows ${rows.length}${table === 'flow' ? countsOf(rows.map(({ event: name }) => ({ kind: eventKind(name) })), 'kind') : countsOf(rows, table === 'function_calls' ? undefined : (KIND[table] ?? 'kind'))}${differentOf(table, rows)}`,
    ...unfollowed.map((each) => `# not followed: ${each}`),
    `# of this table: ${COLUMNS[table]}`,
    ...(where.length === 0 ? [] : [`# of any table: ${where.map(([column, holds]) => `${column}: ${holds}`).join('; ')}`]),
    `# a heading names the unit (excerpt.js takes it) and the include of the rows under it; yes, no: true, false; null: see its column; <name>=<value>: a column few rows have${table === 'flow' ? '; event: where it is not the code in capitals; calls: <call> <name> (<program>) <lines>, <include>:<line> where it is another' : ''}`,
    ...called.map((each) => `# macro ${JSON.stringify(each)}`),
    columns.join('\t'),
  ];
  const places = rows.map(headingOf);
  const counted = new Map();
  for (const place of places) counted.set(place, (counted.get(place) ?? 0) + 1);
  shown.forEach((each, at) => {
    if (places[at] !== undefined && places[at] !== places[at - 1]) lines.push(`# in ${places[at]}: ${some(counted.get(places[at]), 'row')}`);
    const rare = Object.keys(each).filter((name) => !columns.includes(name));
    const cells = columns.map((name) => (each[name] === undefined ? '' : cellOf(each[name])));
    while (rare.length === 0 && cells.at(-1) === '') cells.pop();
    lines.push([...cells, ...rare.map((name) => `${name}=${cellOf(each[name])}`)].join('\t'));
  });
  return lines.join('\n');
}

/** The table another script takes by its URI, as JSON. */
function tableForScript(table, rows, called) {
  const head = JSON.stringify({ corpus: index.corpus, index_uri: args.index, table, columns: `${COLUMNS.all}. Of this table: ${COLUMNS[table]}`, ...(called.length === 0 ? {} : { macros: called }) });
  return `${head.slice(0, -1)},"rows":[\n${rows.map((each) => JSON.stringify(each)).join(',\n')}\n]}`;
}

const counts = Object.fromEntries(TABLES.map((table) => [table, rowsOf[table].length]));
const filled = TABLES.filter((table) => counts[table] > 0);
const refused = [];
const uris = await inLanes(filled, async (table, key) => {
  const rows = rowsOf[table];
  const called = macrosIn(rows);
  const unseen = table === 'outputs' ? notFollowed() : undefined;
  const added = ['inputs', 'selection_screen'].includes(table) ? [...new Set(databaseOf.values())].map((include) => `the logical database has a selection screen of its own, in the include ${include}: its fields are in no row`) : [];
  const unfollowed = [...added, ...(unseen === undefined ? [] : [`${unseen}; named in the gaps, outputs_not_followed`]), ...(table === 'outputs' ? [calledAside() ?? []].flat() : [])];
  const about = `${index.corpus} / facts: ${table}`;
  try {
    return table === 'enhancement_calls'
      ? await store(tableForScript(table, rows, called), about, key)
      : await store(tableText(table, rows, called, unfollowed), about, key, 'text/plain');
  } catch (error) {
    refused.push({ table, code: 'table_not_stored', message: String(error?.message ?? error) });
    return undefined;
  }
});
// In the order of the tables, not the order their writes ended in.
gaps.push(...filled.flatMap((table) => refused.filter((each) => each.table === table)));

/** What a table holds, in a line. */
const HOLDS = {
  inputs: 'the fields of the selection screens with their texts, the parameters of function modules and public methods, and the files opened to be read',
  data: 'the tables and views of the database, each access a row',
  fields: 'the fields the code names of those tables and views, with description, data element, type and key',
  messages: 'the messages with class, type, number and text',
  authorizations: 'the authorization checks with object, fields and values',
  external_calls: 'the calls outside: RFC, SUBMIT, transactions, update task',
  function_calls: 'every call of a function module, from any unit',
  enhancement_calls: 'the places where code of others can change what the program does: BAdIs, new and classic, and customer functions',
  outputs: 'what is put out, each with its kind and the calls that lead to it from the root',
  flow: 'the events in their order, each with what it calls',
  conditions: 'every IF, ELSEIF, CASE and CHECK: where a business rule may be',
  screens: 'the screens called and the PBO and PAI modules',
  selection_screen: 'the layout of the selection screens: screens, blocks, tabs, buttons and comments with their titles',
};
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
  const own = Object.fromEntries(TABLES.map((table) => [table, rowsOf[table].filter((each) => (each.places === undefined ? each.object === id : each.places.some((place) => place.object === id)))]));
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
  const unseen = notFollowed();
  if (unseen !== undefined) missing.push(unseen);
  const aside = calledAside();
  if (aside !== undefined) missing.push(aside);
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
  const classless = coded('superclass_unknown').length;
  if (classless > 0) missing.push(`whether the objects of ${some(classless, 'class', 'classes')} are shown on the screen is not known`);
  const unread = coded('texts_unread').length + coded('fields_unread').length;
  const macroless = coded('macros_unread').length;
  if (macroless > 0) missing.push(`${some(macroless, 'include of a logical database was', 'includes of logical databases were')} not read, so what its macros put on a selection screen is not in the tables`);
  if (unread > 0) missing.push(`${some(unread, 'text pool, message class or table was', 'text pools, message classes and tables were')} not read`);
  const textless = coded('text_missing').length;
  if (textless > 0) missing.push(`${some(textless, 'text was', 'texts were')} not found`);
  const unplaced = coded('field_unknown').length;
  if (unplaced > 0) missing.push(`${some(unplaced, 'name is', 'names are')} no field of the tables it may belong to`);
  if (withoutSection.size > 0) missing.push(`the section of the methods of ${some(withoutSection.size, 'class', 'classes')} is not known`);
  if (missing.length > 0) said.push(`Partial: ${missing.join('; ')}.`);
  const lines = read.reduce((sum, each) => sum + (each.text === '' ? 0 : each.text.split('\n').length), 0);
  said.push(`The code of ${some(read.length, 'unit')} of ${some(new Set(read.map((each) => each.at)).size, 'object')} was read from the corpus: ${some(lines, 'line')}, ${some(statements.length, 'statement')}.`);
  if (reads.length + superclasses.size + databaseIncludes.size > 0) said.push(`From SAP were read: ${[[textsOf, 'object\'s text elements', 'objects\' text elements'], [messagesOf, 'message class', 'message classes'], [fieldsOf, 'table in the dictionary', 'tables in the dictionary'], [superclasses, 'class for its superclass', 'classes for their superclasses'], [databaseIncludes, 'include of a logical database', 'includes of logical databases']].filter(([answers]) => answers.size > 0).map(([answers, one, many]) => some(answers.size, one, many)).join(', ')}.`);
  said.push(`The tables hold ${some(TABLES.reduce((sum, table) => sum + counts[table], 0), 'row')}: ${TABLES.map((table) => `${counts[table]} ${table}`).join(', ')}.`);
  if (beginning !== undefined && counts.outputs > 0) {
    const alone = rowsOf.outputs.filter((each) => each.through === null).length;
    const inside = rowsOf.outputs.filter((each) => each.part_of !== undefined).length;
    const distances = rowsOf.outputs.filter((each) => each.through !== null && each.part_of === undefined).map((each) => each.steps);
    const near = [...new Set(distances)].map((steps) => `${distances.filter((each) => each === steps).length} at ${steps}`).join(', ');
    said.push(`Calls from the root lead to ${counts.outputs - alone - inside} of the ${some(counts.outputs, 'output')}, each row with them in through${near === '' ? '' : `, by the steps from the root: ${near}`}${inside === 0 ? '' : `; ${inside} more ${inside === 1 ? 'is' : 'are'} part of how another output is made`}${alone === 0 ? '' : `; no call read from the root leads to ${alone} of the ${some(counts.outputs, 'output')}`}.`);
  }
  const outlines = index.objects.filter((object) => object.boundary && object.kind === undefined).length;
  if (outlines > 0) said.push(`${some(outlines, 'object')} outside the development ${outlines === 1 ? 'is' : 'are'} in the corpus as an outline only and gave no row.`);
  const dynamic = TABLES.reduce((sum, table) => sum + rowsOf[table].filter((each) => each.dynamic).length, 0);
  if (dynamic > 0) said.push(`${some(dynamic, 'row names', 'rows name')} something held in a variable.`);
  said.push("An output is found by its statement, by the superclasses of the class an object is made of, and by the function modules and classes of SAP whose code does not show it.");
  return said.join(' ');
}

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

// The answer: what was not read first, then the facts and where the parts are, beside the data (README, "What a script answers").
const overviewHolds = `the overview: ${some(tables.length, 'table')} of facts, each with its URI and its rows by kind, and the ${some(perObject.length, 'object')} with their counts, database tables and authorization objects`;
const factsHolds = `for a script: the same tables with their URIs and columns, and ${some(macros.length, 'macro')} with the places that call each`;
const gapsHolds = `the ${some(gaps.length, 'gap')}: what is missing and why`;
const unread = unreadInAnswer(gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    evidence: evidenceOf(),
    overview_uri: overviewUri,
    facts_uri: factsUri,
    ...(gapsUri === undefined ? {} : { gaps_uri: gapsUri }),
    counts,
    gaps: gaps.length,
    routes: reads.length + superclasses.size + databaseIncludes.size === 0 ? ['library'] : ['adt', 'library'],
    resources: [
      { uri: overviewUri, holds: overviewHolds },
      ...tables.map(({ table, uri, rows }) => ({ uri, holds: `${table}, ${some(rows, 'row')}: ${HOLDS[table]}` })),
      ...(gapsUri === undefined ? [] : [{ uri: gapsUri, holds: gapsHolds }]),
      { uri: factsUri, holds: factsHolds },
    ],
    next: [
      { read: overviewUri, for: 'which facts there are and where: read it, then the tables you need together, in one turn; each row has the statement with its include and line, so the code is not read again' },
      ...(gapsUri === undefined ? [] : [{ read: gapsUri, for: 'what the tables lack and why, texts and fields SAP did not answer among it: the lines of code the corpus does not hold are read from SAP by their include' }]),
      {
        run: `${LIBRARY}excerpt.js`,
        args: { index: args.index, take: [{ include: '<the include of a row>', from: '<a line>', to: '<a line>' }], format: 'lines' },
        for: 'the code around a row, where its statement alone does not say enough',
      },
      { run: `${LIBRARY}call-graph.js`, args: { index: args.index }, for: 'which unit calls which, methods among them' },
    ],
  },
  data: Object.fromEntries(filled.map((table) => [table, rowsOf[table]])),
};
