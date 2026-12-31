/**
 * @script classes
 * @description Reads classes, each structured; stores them in session
 * resources and returns the URIs written, what each holds, and the next steps.
 * @input {
 *   "type": "object",
 *   "description": "Reads classes and stores each one, structured, in resources of this session: an overview per class — its description, package, superclass, interfaces, friends, aliases, attributes, constants, types, events and methods with their declarations and visibility, its local and test classes, and which of the other given classes it uses and is used by — each line pointing to the resource that holds its code; a resource for the class definition, one for each method implementation, one for each local class, local interface and test class, one for each interface the classes implement, and an index for excerpt. Use it to understand or compare a few classes by name (a handful that work together, say); for a whole package, a development or everything one object reaches, use corpus. For each class it reads its metadata, its outline (each element with its include and lines, without declaration text) and its includes — the main source, the local definitions and implementations, the local macros and the test classes —, once each; then each interface the classes implement, once. It writes CLAS <class> / overview: … (plain text: its description, package, dates, statement, superclass, friends; its interfaces, aliases with what each names in its interface, attributes, constants, types and events, each with its visibility, level, declaration and its line in the class's source; its methods, each with its declaration — an interface method's from its interface — and the URI of its implementation; its local classes, local interfaces and test classes, each with its statement, its components and the URI of its code; which of the other given classes it uses and is used by — the units that name a class, or an interface of the class's namespace that it alone implements, comments left out —, and its gaps); CLAS <class> / definition <class>: full code (all its sections); CLAS <class> / method <METHOD>: full code (<INTF>~<METHOD> for an interface method without an alias); CLAS <class> / local class <NAME>, / local interface <NAME>, / test class <NAME>: full code (definition and implementation joined, a class of the test classes include being a test class); CLAS <class> / other code of the <include>: full code (what the local classes leave of a local include — a deferred definition, local friends, local types —, where it holds more than comments); CLAS <class> / object <class>: units (each unit with its include lines); INTF <interface> / definition: full code; <name> / corpus index (each class with the URI of its overview and of its units, for excerpt). Its declarations are cut by plain code from the statement SAP's outline places each element on: a chain's member, a structure from its BEGIN OF to its END OF. A local include a class lacks (SAP's 404, with an outline that names it empty) is outside the gaps; any other include left unread is a gap, as are the lines of a unit the source read lacks.",
 *   "properties": {
 *     "classes": {"type": "array", "items": {"type": "string"}, "description": "The class names to read, as an array of names."},
 *     "name": {"type": "string", "description": "The name of the set, which starts the description of its index (default CLAS <first class> and N more)."}
 *   },
 *   "required": ["classes"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { classes }: { class, overview } each, the overview as its resource holds it. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. Resources lists every resource written, each { uri, holds } with one line saying what it holds — per class its overview first, then its definition, its method implementations, its local and test classes, its units for excerpt —, then the interfaces and the index; next says to read each class's overview and to find lines with excerpt. unread names a class whose metadata, outline or main source could not be read, with SAP's words; a unit whose lines were not all read is described as incomplete code, or not written where none were, and the class's overview and the index name it in gaps. The overview is plain text; every declaration in it carries its line in the class's source, and every unit of code the URI of its resource, where each line stands behind its number in its include (`196: code`) after a line `## <INCLUDE>`.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "routes": {"type": "array", "items": {"enum": ["adt"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"classes": {"type": "array"}}, "required": ["classes"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads a few classes by name into session resources, each structured: overview, definition, methods and local classes.
 * @calls GetClass
 * @calls GetLocalDefinitions
 * @calls GetLocalTypes
 * @calls GetLocalMacros
 * @calls GetLocalTestClass
 * @calls GetInterface
 * @calls GetObjectOutline
 * @calls WriteResource
 * @route adt
 * @set core
 * @group analysis
 */

/** The analysis library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analysis/';

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
if (!Array.isArray(args.classes) || args.classes.length === 0) {
  throw new Error('classes: a list of class names is required');
}
const classNames = [...new Set(args.classes.map((name) => String(name).trim().toUpperCase()))];
const setName =
  args.name ??
  `CLAS ${classNames[0]}${classNames.length > 1 ? ` and ${classNames.length - 1} more` : ''}`;

// ---- the reads of this set --------------------------------------------------

/** The class's metadata document (ADT XML): description, package, flags. */
const readMetadata = async (name, key) =>
  String((await call('GetClass', { class_name: name, part: 'metadata' }, key)).metadata ?? '');

/**
 * The elements of a class or an interface, from its outline with the links:
 * the blocks SAP states, no declaration text — the parts view reads the
 * sources for those, and the script reads the sources itself. Each element
 * { type, name, scope, include, first_line, last_line, side }, one per block
 * (its definition, its implementation); one SAP places nowhere has no lines.
 */
async function readElements(type, name, key) {
  const root = (
    await callJson(
      'GetObjectOutline',
      { object_type: type === 'CLAS' ? 'CLAS/OC' : 'INTF/OI', object_name: name, detail: 'medium' },
      key,
    )
  ).outline;
  const blockOf = (component, rel) =>
    component.links.find((link) => link.rel === rel && link.start !== undefined && link.end !== undefined);
  const includeOf = (link) => (link === undefined ? '' : link.source.split('?')[0]);
  const rootInclude = includeOf(blockOf(root, 'definitionBlock'));
  const elements = [];
  const visit = (component, outer) => {
    // In the main source an element's scope starts with the class; in a local include it does not.
    const scopeIn = (include) => (component === root ? [] : include === rootInclude ? [root.name, ...outer] : outer);
    const own = { type: component.type, name: component.name };
    const blocks = ['definition', 'implementation']
      .map((side) => ({ side, link: blockOf(component, `${side}Block`) }))
      .filter((block) => block.link !== undefined);
    for (const { side, link } of blocks) {
      const include = includeOf(link);
      elements.push({ ...own, scope: scopeIn(include), include, first_line: link.start.line, last_line: link.end.line, side });
    }
    if (blocks.length === 0) {
      const include = includeOf(component.links[0]);
      elements.push({ ...own, scope: scopeIn(include), include });
    }
    for (const child of component.children) visit(child, component === root ? [] : [...outer, component.name]);
  };
  visit(root, []);
  return elements;
}

/** The source of one include of a class: `main` or a local include. */
const INCLUDE_READS = {
  main: (name, key) => callSource('GetClass', { class_name: name }, key),
  definitions: (name, key) => callSource('GetLocalDefinitions', { class_name: name }, key),
  implementations: (name, key) => callSource('GetLocalTypes', { class_name: name }, key),
  macros: (name, key) => callSource('GetLocalMacros', { class_name: name }, key),
  testclasses: (name, key) => callSource('GetLocalTestClass', { class_name: name }, key),
};

/** An interface's source. */
const readInterface = (name, key) => callSource('GetInterface', { interface_name: name }, key);

// ---- calls and resources -------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON. Throws on an error. */
async function call(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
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

/** A tool's answer, its text as JSON. Throws on an error. */
async function callJson(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  return JSON.parse(textOf(answer));
}

/**
 * A source read's text: the structured part's, the JSON text's `source`, or
 * the answer's text itself — a terse source read answers the code alone.
 */
async function callSource(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured?.kind === 'answer') {
    return String(structured.data?.source_part?.text ?? structured.data?.source ?? '');
  }
  const text = textOf(answer);
  if (!text.startsWith('{')) return text;
  const parsed = JSON.parse(text);
  return typeof parsed.source === 'string' ? parsed.source : text;
}

/** Writes `text` as a resource described `description`: its URI. */
async function write(text, description, mimeType, key) {
  const saved = await call(
    'WriteResource',
    { kind: 'transfer', text, description, mime_type: mimeType },
    key,
  );
  return saved.uri;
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

/** The first line of an error's message: SAP's words, as the tool answered them. */
const firstLine = (error) => String(error?.message ?? error).split('\n')[0];

/** SAP's message text in a tool's error, else its first line. */
function sapWords(error) {
  const line = firstLine(error);
  const at = line.indexOf('"text":"');
  if (at === -1) return line;
  const start = at + '"text":"'.length;
  return line.slice(start, line.indexOf('"', start));
}

/** Whether a tool's error is SAP's 404: the resource does not exist. */
const isNotFound = (error) => firstLine(error).includes('"status":404');

// ---- reading ABAP text, by plain code ---------------------------------------
// SAP's outline says which element sits on which lines; the code below only
// cuts the declaration of one element out of the statement those lines start.

/** The lines of a source, without the carriage returns of CRLF. */
const linesOf = (text) => text.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));

/** A line's code without its comment: `*` in column 1 comments the line, `"` outside a literal the rest. */
function codeOfLine(line) {
  if (line.startsWith('*')) return '';
  let quote;
  for (let at = 0; at < line.length; at += 1) {
    const c = line[at];
    if (quote !== undefined) {
      if (c === quote) {
        if (quote !== '|' && line[at + 1] === quote) at += 1;
        else quote = undefined;
      }
      continue;
    }
    if (c === "'" || c === '`' || c === '|') quote = c;
    else if (c === '"') return line.slice(0, at);
  }
  return line;
}

/** Whether `c` is white space: a blank, a tab, a line break. */
const isBlank = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';

/** A text with every run of white space made one blank, trimmed. */
function collapsed(text) {
  let out = '';
  let blank = false;
  for (const c of text) {
    if (isBlank(c)) {
      blank = out !== '';
      continue;
    }
    if (blank) out += ' ';
    blank = false;
    out += c;
  }
  return out;
}

/**
 * The statement that starts on line `first` (1-based) of `lines`: its head
 * (the words before a chain's colon, else its first word) and its parts
 * (the chain's members, split at the commas outside literals and
 * parentheses), up to its period.
 */
function statementAt(lines, first) {
  let text = '';
  let quote;
  let depth = 0;
  let done = false;
  let colon = -1;
  for (let at = first - 1; at < lines.length && !done; at += 1) {
    const code = codeOfLine(lines[at]);
    for (let i = 0; i < code.length; i += 1) {
      const c = code[i];
      if (quote !== undefined) {
        if (c === quote) {
          if (quote !== '|' && code[i + 1] === quote) {
            text += c;
            i += 1;
          } else quote = undefined;
        }
        text += c;
        continue;
      }
      if (c === "'" || c === '`' || c === '|') quote = c;
      else if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      else if (c === ':' && depth === 0 && colon === -1) colon = text.length;
      else if (c === '.' && depth === 0 && (i + 1 === code.length || code[i + 1] === ' ' || code[i + 1] === '\t')) {
        done = true;
        break;
      }
      text += c;
    }
    text += '\n';
  }
  let head;
  let body;
  if (colon !== -1) {
    head = collapsed(text.slice(0, colon));
    body = text.slice(colon + 1);
  } else {
    const words = collapsed(text);
    const space = words.indexOf(' ');
    head = space === -1 ? words : words.slice(0, space);
    body = space === -1 ? '' : words.slice(space + 1);
  }
  const parts = [];
  let part = '';
  quote = undefined;
  depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (quote !== undefined) {
      if (c === quote) quote = undefined;
    } else if (c === "'" || c === '`' || c === '|') quote = c;
    else if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (c === ',' && depth === 0) {
      parts.push(collapsed(part));
      part = '';
      continue;
    }
    part += c;
  }
  if (collapsed(part) !== '') parts.push(collapsed(part));
  return { head: head.toUpperCase(), parts, text: collapsed(text) };
}

const isNameChar = (c) =>
  c !== undefined && ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '/');

/** Whether `part` (upper case) starts with the word `word`. */
function startsWithWord(part, word) {
  return part.startsWith(word) && !isNameChar(part[word.length]);
}

/**
 * The declaration of element `name` in a statement: its chain member (a
 * structure from its BEGIN OF to its END OF), `nested` when it is a
 * component of an enclosing structure, undefined when no member names it.
 */
function declarationOf(statement, name) {
  const wanted = name.toUpperCase();
  let depth = 0;
  for (let at = 0; at < statement.parts.length; at += 1) {
    const upper = statement.parts[at].toUpperCase();
    if (upper.startsWith('BEGIN OF ')) {
      const begun = upper.slice('BEGIN OF '.length).trim();
      if (startsWithWord(begun, wanted)) {
        if (depth > 0) return { nested: true };
        let inner = 0;
        for (let end = at + 1; end < statement.parts.length; end += 1) {
          const upperEnd = statement.parts[end].toUpperCase();
          if (upperEnd.startsWith('BEGIN OF ')) inner += 1;
          else if (upperEnd.startsWith('END OF ')) {
            if (inner === 0) return { text: statement.parts.slice(at, end + 1).join(', ') };
            inner -= 1;
          }
        }
        return { text: statement.parts.slice(at).join(', ') };
      }
      depth += 1;
      continue;
    }
    if (upper.startsWith('END OF ')) {
      depth -= 1;
      continue;
    }
    if (depth === 0 && startsWithWord(upper, wanted)) return { text: statement.parts[at] };
  }
  // A member that names it inside a structure, or the END of an END OF that
  // SAP's outline lists as an element: no declaration of its own.
  for (const part of statement.parts) {
    if (startsWithWord(part.toUpperCase(), wanted)) return { nested: true };
  }
  return undefined;
}

/** The words of a text, upper case. */
const wordsOf = (text) => collapsed(text).toUpperCase().split(' ');

/** The word after the words `after` in `words`, or undefined. */
function wordAfter(words, ...after) {
  for (let at = 0; at + after.length < words.length; at += 1) {
    if (after.every((word, i) => words[at + i] === word)) return words[at + after.length];
  }
  return undefined;
}

/** The section each line of a definition block is in, by its SECTION statements. */
function sectionsOf(lines, block) {
  const starts = [];
  for (let line = block.first; line <= block.last; line += 1) {
    const words = wordsOf(codeOfLine(lines[line - 1] ?? ''));
    if (words[1] === 'SECTION.' || (words[1] === 'SECTION' && words[2] === '.')) {
      if (words[0] === 'PUBLIC' || words[0] === 'PROTECTED' || words[0] === 'PRIVATE') {
        starts.push({ line, visibility: words[0].toLowerCase() });
      }
    }
  }
  return (line) => {
    let found;
    for (const start of starts) if (start.line <= line) found = start.visibility;
    return found;
  };
}

/** Static or instance, from the declaring statement's head. */
function levelOf(head) {
  if (head.startsWith('CLASS-') || head === 'CONSTANTS') return 'static';
  if (head === 'DATA' || head === 'METHODS' || head === 'EVENTS') return 'instance';
  return undefined;
}

/** Whether a line of code holds nothing but blanks and comments. */
const isQuiet = (line) => collapsed(codeOfLine(line)) === '';

/**
 * The places `text` names `name` (upper case): each a whole word — no name
 * character on either side —, comments left out.
 */
function names(lines, name) {
  for (const line of lines) {
    const code = codeOfLine(line).toUpperCase();
    let from = 0;
    for (;;) {
      const at = code.indexOf(name, from);
      if (at === -1) break;
      if (!isNameChar(code[at - 1]) && !isNameChar(code[at + name.length])) return true;
      from = at + 1;
    }
  }
  return false;
}

// ---- the code as it is stored ---------------------------------------------------

/**
 * What a segment's include is called where its code is read: an include's or
 * a program's name, a class's, with the kind of a local include after it.
 */
function codeName(include) {
  const address = String(include);
  if (!address.startsWith('/sap/bc/adt/')) return address;
  const parts = address.split('/');
  const name = (at) => decodeURIComponent(parts[at]).toUpperCase();
  const source = parts.lastIndexOf('source');
  // A class's local include: …/classes/<class>/includes/<kind>.
  if (source === -1) return parts.at(-2) === 'includes' ? `${name(parts.length - 3)} (${parts.at(-1)})` : name(parts.length - 1);
  if (parts[source - 2] !== 'groups') return name(source - 1);
  const group = name(source - 1);
  const cut = group.lastIndexOf('/') + 1;
  return `${group.slice(0, cut)}SAPL${group.slice(cut)}`;
}

/**
 * A unit's code as its resource holds it: each line behind its number in its
 * include (`196: code`), as the tools answer a part, and a line `## <include>`
 * before the first line of each include. `?` is the number of a line SAP
 * places nowhere.
 */
function numberedCode(text, segments) {
  if (text === '') return '';
  const lines = text.split('\n');
  const out = [];
  let include;
  segments.forEach((segment, at) => {
    const name = codeName(segment.include);
    if (name !== include) out.push(`## ${name}`);
    include = name;
    const end = segments[at + 1]?.unit_line ?? lines.length + 1;
    for (let line = segment.unit_line; line < end; line += 1) {
      out.push(`${segment.first_line === null ? '?' : segment.first_line + line - segment.unit_line}: ${lines[line - 1]}`);
    }
  });
  return out.join('\n');
}

// ---- the elements of a class or interface -------------------------------------

/** The include an element's address names: main, or the local include's kind. */
function includeKind(address) {
  const path = String(address ?? '');
  for (const kind of ['definitions', 'implementations', 'macros', 'testclasses']) {
    if (path.endsWith(`/includes/${kind}`)) return kind;
  }
  if (path.endsWith('/source/main')) return 'main';
  return undefined;
}

/** What each local include is called in a resource's description. */
const INCLUDE_LABELS = {
  main: 'main',
  definitions: 'local definitions',
  implementations: 'local implementations',
  macros: 'local macros',
  testclasses: 'test classes include',
};

/** The kind of a component by its element type, after the slash: OA/IA attribute, … */
const COMPONENT_KINDS = {
  OA: 'attribute',
  IA: 'attribute',
  OLA: 'attribute',
  ONA: 'attribute',
  OM: 'method',
  IO: 'method',
  OLD: 'method',
  ONO: 'method',
  OT: 'type',
  IT: 'type',
  OLT: 'type',
  ONT: 'type',
  OE: 'event',
  IE: 'event',
  OLE: 'event',
  ONE: 'event',
  OB: 'alias',
  OR: 'interface',
  OLN: 'interface',
  OF: 'friend',
  OLF: 'friend',
};
const codeOf = (type) => type.slice(type.indexOf('/') + 1);

/**
 * The declared components of one class or interface (global, or a local
 * one), from the outline's elements of its definition side: each with its
 * kind, visibility, level, declaration text and line.
 */
function componentsOf(elements, lines, block, owner) {
  const visibilityAt = block === undefined ? () => undefined : sectionsOf(lines, block);
  const components = [];
  for (const element of elements) {
    const kind = COMPONENT_KINDS[codeOf(element.type)];
    if (kind === undefined || kind === 'friend') continue;
    if (element.side === 'implementation') continue;
    if (typeof element.first_line !== 'number') continue;
    const statement = statementAt(lines, element.first_line);
    const declared = declarationOf(statement, element.name.includes('~') ? element.name.split('~')[1] : element.name);
    if (declared?.nested === true) continue;
    const text = declared?.text ?? `${element.name.toLowerCase()} (its declaration was not found in the statement at line ${element.first_line})`;
    const upper = text.toUpperCase();
    let category = kind;
    if (kind === 'attribute' && statement.head === 'CONSTANTS') category = 'constant';
    components.push({
      kind: category,
      name: element.name.toUpperCase(),
      owner,
      visibility: owner.startsWith('INTF ') ? 'public' : visibilityAt(element.last_line ?? element.first_line),
      level: levelOf(statement.head),
      keyword: statement.head,
      declaration: text,
      read_only: kind === 'attribute' && upper.includes(' READ-ONLY'),
      line: element.first_line,
      last_line: element.last_line ?? element.first_line,
      include: element.include,
    });
  }
  return components;
}

/** The lines `from`..`to` (1-based, inclusive) of `lines`, as one text. */
const slice = (lines, from, to) => lines.slice(from - 1, to).join('\n');

// ---- phase 1: each class's metadata, outline and includes ----------------------

/** A value of the metadata document's first `name="…"` attribute, entities decoded. */
function attribute(xml, name) {
  const at = xml.indexOf(` ${name}="`);
  if (at === -1) return undefined;
  const start = at + name.length + 3;
  const end = xml.indexOf('"', start);
  return xml
    .slice(start, end)
    .split('&quot;').join('"')
    .split('&apos;').join("'")
    .split('&lt;').join('<')
    .split('&gt;').join('>')
    .split('&amp;').join('&');
}

/** The package the metadata document's packageRef names. */
function packageOf(xml) {
  const at = xml.indexOf('packageRef');
  if (at === -1) return undefined;
  return attribute(xml.slice(at), 'adtcore:name');
}

/** What was not read of a class, in the form of a corpus's gaps. */
const gapOf = (name, part, code, message) => ({ object_type: 'CLAS/OC', object_name: name, part, code, message });

const read = await inLanes(classNames, async (name, key) => {
  try {
    const metadata = await readMetadata(name, key);
    const elements = await readElements('CLAS', name, key);
    const texts = {};
    const gaps = [];
    // The includes whose source was not read though the class has them.
    const unreadIncludes = new Set();
    for (const [kind, readInclude] of Object.entries(INCLUDE_READS)) {
      try {
        texts[kind] = linesOf(await readInclude(name, key));
      } catch (error) {
        // Without its main source the class is not read: no unit of it is told complete.
        if (kind === 'main') throw error;
        texts[kind] = [];
        // A class without the local include: SAP answers 404, its outline
        // names nothing there, and there is nothing to read.
        if (isNotFound(error) && !elements.some((element) => includeKind(element.include) === kind)) continue;
        unreadIncludes.add(kind);
        gaps.push(gapOf(name, INCLUDE_LABELS[kind], 'include_not_read', sapWords(error)));
      }
    }
    return { name, metadata, elements, texts, gaps, unreadIncludes };
  } catch (error) {
    return { name, failed: sapWords(error) };
  }
});
const classes = read.filter((each) => each.failed === undefined);
const notRead = read.filter((each) => each.failed !== undefined).map((each) => ({ class: each.name, error: each.failed }));

// ---- phase 2: the interfaces the classes implement -----------------------------

const interfaceNames = [
  ...new Set(
    classes.flatMap((each) =>
      each.elements
        .filter((element) => element.type === 'CLAS/OR' && element.scope.length <= 1)
        .map((element) => element.name.toUpperCase()),
    ),
  ),
];
const interfaceList = await inLanes(interfaceNames, async (name, key) => {
  try {
    const listed = await readElements('INTF', name, key);
    const lines = linesOf(await readInterface(name, key));
    const elements = listed.filter((element) => element.type !== 'INTF/OI');
    const container = listed.find((element) => element.type === 'INTF/OI');
    const block = container === undefined ? undefined : { first: container.first_line, last: container.last_line };
    return { name, lines, components: componentsOf(elements, lines, block, `INTF ${name}`) };
  } catch (error) {
    return { name, failed: sapWords(error) };
  }
});
const interfaces = new Map(interfaceList.map((each) => [each.name, each]));

/** The declaration of `component` of interface `name`, when it was read. */
function interfaceComponent(name, component) {
  const found = interfaces.get(name);
  if (found === undefined || found.failed !== undefined) return undefined;
  return found.components.find((each) => each.name === component.toUpperCase());
}

// ---- phase 3: each class's units and overview ----------------------------------

/** The interfaces of the given classes, each with the classes implementing it. */
const implementers = new Map();
for (const each of classes) {
  for (const element of each.elements) {
    if (element.type !== 'CLAS/OR' || element.scope.length > 1) continue;
    const name = element.name.toUpperCase();
    implementers.set(name, [...(implementers.get(name) ?? []), each.name]);
  }
}

/**
 * One class, its units cut from its includes: `definition`, each global
 * method implementation, each local class and interface (definition and
 * implementation joined), and what is left of each local include.
 */
function unitsOf(each) {
  const { name, elements, texts } = each;
  const units = [];
  const gaps = [...each.gaps];
  /**
   * The lines of `ranges` (each with its include's `kind`) the sources read
   * hold, and those they do not: a range the source ends in is in both, cut
   * at its last line.
   */
  const cutAtSource = (ranges) => {
    const held = [];
    const missing = [];
    for (const range of ranges) {
      const lines = texts[range.kind];
      // The text after the last line break is no line that came.
      const came = lines.at(-1) === '' ? lines.length - 1 : lines.length;
      if (each.unreadIncludes.has(range.kind)) missing.push(range);
      else if (range.last <= came) held.push(range);
      else if (range.first > came) missing.push(range);
      else {
        held.push({ ...range, last: came });
        missing.push({ ...range, first: came + 1 });
      }
    }
    return { held, missing };
  };
  /** Names the ranges of a unit that were not read among the class's gaps. */
  const unreadLines = (part, ranges) => {
    if (ranges.length === 0) return;
    const where = ranges.map((range) => `${INCLUDE_LABELS[range.kind]} ${range.first}-${range.last}`).join(', ');
    gaps.push(gapOf(name, part, 'lines_not_read', where));
  };
  const unit = (level, part, include, ranges) => {
    const lines = texts[include];
    const segments = [];
    const pieces = [];
    let unitLine = 1;
    const { held, missing } = cutAtSource(ranges.map((range) => ({ ...range, kind: include })));
    unreadLines(`${level} ${part}`, missing);
    if (held.length === 0) return;
    for (const range of held) {
      pieces.push(slice(lines, range.first, range.last));
      segments.push({ include: range.address, first_line: range.first, last_line: range.last, unit_line: unitLine });
      unitLine += range.last - range.first + 1;
    }
    units.push({
      unit: `CLAS ${name} / ${level} ${part}`,
      level,
      part,
      include,
      text: pieces.join('\n'),
      lines: unitLine - 1,
      complete: missing.length === 0,
      segments,
    });
  };
  const container = elements.find((element) => element.type === 'CLAS/OC' && element.side === 'definition');
  if (container !== undefined) {
    unit('definition', name, 'main', [{ first: container.first_line, last: container.last_line, address: container.include }]);
  }
  for (const element of elements) {
    if (element.type !== 'CLAS/OM' || element.side !== 'implementation') continue;
    unit('method', element.name.toUpperCase(), 'main', [
      { first: element.first_line, last: element.last_line, address: element.include },
    ]);
  }
  // Local classes and interfaces: definition and implementation joined, in
  // whichever local includes they sit.
  const covered = { definitions: [], implementations: [], macros: [], testclasses: [] };
  const locals = new Map();
  for (const element of elements) {
    if (element.type !== 'CLAS/OCL' && element.type !== 'CLAS/ON') continue;
    const kind = includeKind(element.include);
    if (kind === undefined || kind === 'main' || typeof element.first_line !== 'number') continue;
    const key = element.name.toUpperCase();
    const entry = locals.get(key) ?? { name: key, type: element.type, ranges: [] };
    entry.ranges.push({ kind, first: element.first_line, last: element.last_line, address: element.include, side: element.side });
    locals.set(key, entry);
  }
  for (const local of locals.values()) {
    local.ranges.sort((a, b) => (a.side === b.side ? 0 : a.side === 'definition' ? -1 : 1));
    const definition = local.ranges.find((range) => range.side === 'definition') ?? local.ranges[0];
    const declared = cutAtSource([definition]).held.length > 0;
    const head = declared ? statementAt(texts[definition.kind], definition.first) : { text: 'its definition was not read' };
    const words = wordsOf(head.text);
    const forTesting = wordAfter(words, 'FOR') === 'TESTING';
    const inTests = local.ranges.some((range) => range.kind === 'testclasses');
    local.level = local.type === 'CLAS/ON' ? 'local interface' : forTesting || inTests ? 'test class' : 'local class';
    local.head = head.text;
    local.declared = declared;
    local.for_testing = forTesting;
    for (const range of local.ranges) covered[range.kind].push(range);
    // A unit's ranges may sit in two includes: each segment names its own.
    const { held, missing } = cutAtSource(local.ranges);
    unreadLines(`${local.level} ${local.name}`, missing);
    if (held.length === 0) continue;
    const lines = [];
    const segments = [];
    let unitLine = 1;
    for (const range of held) {
      lines.push(slice(texts[range.kind], range.first, range.last));
      segments.push({ include: range.address, first_line: range.first, last_line: range.last, unit_line: unitLine });
      unitLine += range.last - range.first + 1;
    }
    units.push({
      unit: `CLAS ${name} / ${local.level} ${local.name}`,
      level: local.level,
      part: local.name,
      include: definition.kind,
      text: lines.join('\n'),
      lines: unitLine - 1,
      complete: missing.length === 0,
      segments,
    });
  }
  // What is left of each local include, its comments and blanks aside.
  for (const kind of ['definitions', 'implementations', 'macros', 'testclasses']) {
    const lines = texts[kind];
    const ranges = [];
    let start;
    // The text after the last line break is no line.
    const count = lines.at(-1) === '' ? lines.length - 1 : lines.length;
    for (let line = 1; line <= count + 1; line += 1) {
      const inside = covered[kind].some((range) => range.first <= line && line <= range.last);
      const left = line <= count && !inside;
      if (left && start === undefined) start = line;
      if (!left && start !== undefined) {
        ranges.push({ first: start, last: line - 1 });
        start = undefined;
      }
    }
    const kept = ranges.filter((range) => !lines.slice(range.first - 1, range.last).every(isQuiet));
    if (kept.length === 0) continue;
    const address = `/sap/bc/adt/oo/classes/${name.toLowerCase()}/includes/${kind}`;
    unit('other code', `of the ${INCLUDE_LABELS[kind]}`, kind, kept.map((range) => ({ ...range, address })));
  }
  return { units, gaps, locals: [...locals.values()] };
}

const built = classes.map((each) => ({ ...each, ...unitsOf(each) }));

/** A name's namespace: /NS/, Z or Y; none for a standard name. */
function namespaceOf(name) {
  if (name.startsWith('/')) return name.slice(0, name.indexOf('/', 1) + 1);
  return name.startsWith('Z') || name.startsWith('Y') ? name[0] : undefined;
}

/**
 * The names that stand for a given class: its own, and each interface of
 * its namespace that it alone of the given classes implements.
 */
const aliasesOf = (each) => [
  each.name,
  ...[...implementers.entries()]
    .filter(([intf, by]) => by.length === 1 && by[0] === each.name && namespaceOf(intf) !== undefined && namespaceOf(intf) === namespaceOf(each.name))
    .map(([intf]) => intf),
];

/** For each class, the units naming each other given class (or an interface it implements). */
const uses = new Map(built.map((each) => [each.name, []]));
for (const user of built) {
  const own = new Set(aliasesOf(user));
  for (const target of built) {
    if (target.name === user.name) continue;
    const found = [];
    for (const name of aliasesOf(target)) {
      if (own.has(name)) continue;
      const where = user.units.filter((unit) => names(unit.text.split('\n'), name)).map((unit) => `${unit.level} ${unit.part}`);
      if (where.length > 0) found.push({ name, where });
    }
    if (found.length > 0) uses.get(user.name).push({ target: target.name, found });
  }
}

/** The text of one class's overview, its units' URIs known. */
function overviewOf(each, uris, interfaceUris) {
  const { name, metadata, elements, texts, units, locals, gaps } = each;
  const main = texts.main;
  const container = elements.find((element) => element.type === 'CLAS/OC' && element.side === 'definition');
  const block = container === undefined ? undefined : { first: container.first_line, last: container.last_line };
  const definitionUnit = units.find((unit) => unit.level === 'definition');
  const head = block === undefined ? undefined : statementAt(main, block.first);
  const words = head === undefined ? [] : wordsOf(head.text);
  const superclass = wordAfter(words, 'INHERITING', 'FROM');
  const globalElements = elements.filter(
    (element) => includeKind(element.include) === 'main' && element.scope.length <= 1 && element.type !== 'CLAS/OC',
  );
  const components = componentsOf(globalElements, main, block, `CLAS ${name}`);
  const out = [];
  const description = attribute(metadata, 'adtcore:description');
  out.push(`CLAS ${name}${description ? ` — ${description}` : ''}`);
  const facts = [
    `package ${packageOf(metadata) ?? 'not stated'}`,
    attribute(metadata, 'adtcore:responsible') ? `responsible ${attribute(metadata, 'adtcore:responsible')}` : undefined,
    attribute(metadata, 'adtcore:createdAt') ? `created ${attribute(metadata, 'adtcore:createdAt').slice(0, 10)} by ${attribute(metadata, 'adtcore:createdBy')}` : undefined,
    attribute(metadata, 'adtcore:changedAt') ? `changed ${attribute(metadata, 'adtcore:changedAt').slice(0, 10)} by ${attribute(metadata, 'adtcore:changedBy')}` : undefined,
    attribute(metadata, 'class:category') ? `category ${attribute(metadata, 'class:category')}` : undefined,
    attribute(metadata, 'class:hasTests') === 'true' ? 'has unit tests' : 'no unit tests',
  ].filter((fact) => fact !== undefined);
  out.push(facts.join('; '));
  if (head !== undefined) out.push(`statement: ${head.text}`);
  const given = (other) => (classNames.includes(other) && other !== name ? ' (one of the given classes)' : '');
  out.push(`superclass: ${superclass === undefined ? 'none' : `${superclass}${given(superclass)}`}`);
  const friends = elements.filter((element) => element.type === 'CLAS/OF').map((element) => element.name.toUpperCase());
  out.push(`friends: ${friends.length === 0 ? 'none' : friends.map((friend) => `${friend}${given(friend)}`).join(', ')}`);
  if (definitionUnit !== undefined) {
    out.push(`definition (${definitionUnit.complete ? 'all sections' : 'incomplete'}, ${definitionUnit.lines} lines; "line N" below is the line it numbers N): ${uris.get(definitionUnit.unit)}`);
  }
  const ofKind = (kind) => components.filter((component) => component.kind === kind);
  const where = (component) => `line ${component.line}`;
  const shown = (component) =>
    [component.visibility, component.level, component.read_only ? 'read-only' : undefined, component.declaration]
      .filter((word) => word !== undefined)
      .join(' ');

  out.push('', 'interfaces:');
  const implemented = ofKind('interface');
  if (implemented.length === 0) out.push('  none');
  for (const component of implemented) {
    const intf = interfaces.get(component.name);
    const read = intf === undefined || intf.failed !== undefined
      ? `not read${intf?.failed ? ` (${intf.failed})` : ''}`
      : `components: ${intf.components.length}; its definition: ${interfaceUris.get(component.name)}`;
    out.push(`  ${component.declaration} (${where(component)}) — ${read}`);
  }

  /** The interface component an alias names: { intf, comp } from "x FOR intf~comp". */
  const aliasTarget = (component) => {
    const upper = wordsOf(component.declaration);
    const target = wordAfter(upper, 'FOR');
    if (target === undefined || !target.includes('~')) return undefined;
    const [intf, comp] = target.split('~');
    return { intf, comp };
  };
  const aliases = new Map(ofKind('alias').map((component) => [component.name, aliasTarget(component)]));

  out.push('', 'aliases:');
  if (aliases.size === 0) out.push('  none');
  for (const component of ofKind('alias')) {
    const target = aliases.get(component.name);
    const declared = target === undefined ? undefined : interfaceComponent(target.intf, target.comp);
    out.push(
      `  ${shown(component)} (${where(component)})${declared === undefined ? '' : ` — in ${target.intf}: ${declared.keyword} ${declared.declaration}`}`,
    );
  }
  for (const [title, kind] of [
    ['attributes', 'attribute'],
    ['constants', 'constant'],
    ['types', 'type'],
    ['events', 'event'],
  ]) {
    out.push('', `${title}:`);
    const listed = ofKind(kind);
    if (listed.length === 0) out.push('  none');
    for (const component of listed) out.push(`  ${shown(component)} (${where(component)})`);
  }

  out.push('', 'methods (each with the resource of its implementation):');
  const implementations = new Map(
    elements
      .filter((element) => element.type === 'CLAS/OM' && element.side === 'implementation')
      .map((element) => [element.name.toUpperCase(), element]),
  );
  const code = (methodName) => {
    const unit = units.find((each) => each.level === 'method' && each.part === methodName);
    if (unit === undefined && implementations.has(methodName)) return 'its code was not read (see gaps)';
    return unit === undefined ? 'no implementation in the class' : `${unit.complete ? 'code' : 'incomplete code'} (${unit.lines} lines): ${uris.get(unit.unit)}`;
  };
  const listedMethods = new Set();
  for (const component of ofKind('method')) {
    listedMethods.add(component.name);
    out.push(`  ${shown(component)} (${where(component)}) — ${code(component.name)}`);
  }
  for (const methodName of implementations.keys()) {
    if (listedMethods.has(methodName)) continue;
    let intf;
    let comp;
    if (methodName.includes('~')) [intf, comp] = methodName.split('~');
    else if (aliases.get(methodName) !== undefined) ({ intf, comp } = aliases.get(methodName));
    const declared = intf === undefined ? undefined : interfaceComponent(intf, comp);
    const through = intf === undefined || methodName.includes('~') ? '' : ` = ${intf}~${comp}`;
    const origin =
      intf === undefined
        ? 'declared outside the class definition (inherited, or of an interface not read)'
        : declared === undefined
          ? `declared in ${intf}, not read`
          : declared.declaration;
    out.push(`  public ${methodName}${through}: ${origin} — ${code(methodName)}`);
  }

  out.push('', 'local classes, local interfaces and test classes (each with the resource of its code):');
  if (locals.length === 0) out.push('  none');
  for (const local of locals) {
    const unit = units.find((each) => each.unit === `CLAS ${name} / ${local.level} ${local.name}`);
    const where = local.ranges.map((range) => `${INCLUDE_LABELS[range.kind]} ${range.first}-${range.last}`).join(', ');
    out.push(`  ${local.level} ${local.name}: ${local.head} (${where}) — ${unit === undefined ? 'its code was not read (see gaps)' : `${unit.complete ? 'code' : 'incomplete code'} (${unit.lines} lines): ${uris.get(unit.unit)}`}`);
    if (!local.declared) continue;
    const definition = local.ranges.find((range) => range.side === 'definition') ?? local.ranges[0];
    const localElements = elements.filter((element) => element.scope.length > 0 && element.scope.at(-1).toUpperCase() === local.name);
    const localComponents = componentsOf(
      localElements,
      texts[definition.kind],
      { first: definition.first, last: definition.last },
      `${local.level} ${local.name}`,
    );
    for (const component of localComponents) {
      out.push(`    ${component.kind} ${[component.visibility, component.level].filter((w) => w !== undefined).join(' ')} ${component.declaration}`);
    }
    for (const element of localElements) {
      if (element.type === 'CLAS/OLD' && element.side === 'implementation' && element.name.includes('~')) {
        const [intf, comp] = element.name.toUpperCase().split('~');
        const declared = interfaceComponent(intf, comp);
        out.push(`    method ${element.name.toUpperCase()}${declared === undefined ? '' : `: ${declared.declaration}`}`);
      }
    }
  }
  const localFriends = elements.filter((element) => element.type === 'CLAS/OLF').map((element) => element.name.toUpperCase());
  if (localFriends.length > 0) out.push(`  local friends of the class: ${localFriends.join(', ')}`);
  const others = units.filter((unit) => unit.level === 'other code');
  for (const unit of others) {
    const where = unit.segments.map((segment) => `${segment.first_line}-${segment.last_line}`).join(', ');
    out.push(`  other code ${unit.part} (lines ${where}) — code (${unit.lines} lines): ${uris.get(unit.unit)}`);
  }

  out.push('', 'uses among the given classes (the units that name it, or an interface of its namespace only it implements):');
  const used = uses.get(name);
  if (used.length === 0) out.push('  none');
  for (const entry of used) {
    for (const found of entry.found) {
      out.push(`  ${entry.target}${found.name === entry.target ? '' : ` through ${found.name}`}: ${found.where.join(', ')}`);
    }
  }
  out.push('', 'used by among the given classes:');
  const usedBy = [...uses.entries()].filter(([, list]) => list.some((entry) => entry.target === name));
  if (usedBy.length === 0) out.push('  none');
  for (const [user, list] of usedBy) {
    for (const found of list.find((entry) => entry.target === name).found) {
      out.push(`  ${user}${found.name === name ? '' : ` through ${found.name}`}: ${found.where.join(', ')}`);
    }
  }
  if (gaps.length > 0) out.push('', 'gaps:', ...gaps.map((gap) => `  ${gap.part}: not read (${gap.message})`));
  return { text: out.join('\n'), description, components };
}

// The interfaces' own resources first: the overviews name them.
const interfaceUris = new Map(
  await inLanes(
    interfaceList.filter((each) => each.failed === undefined),
    async (each, key) => [
      each.name,
      await write(
        numberedCode(each.lines.join('\n'), [{ include: each.name, first_line: 1, last_line: each.lines.length, unit_line: 1 }]),
        `INTF ${each.name} / definition: full code`, 'text/plain', key),
    ],
  ),
);

/** What a unit's resource holds: its full code, or incomplete code. */
const holdsOfUnit = (unit) => (unit.complete ? 'full code' : 'incomplete code');

const written = await inLanes(built, async (each, key) => {
  const uris = new Map();
  const resources = [];
  for (const unit of each.units) {
    const description = `${unit.unit}: ${holdsOfUnit(unit)}`;
    const uri = await write(numberedCode(unit.text, unit.segments), description, 'text/plain', key);
    uris.set(unit.unit, uri);
    const where = unit.segments.map((segment) => `${segment.first_line}-${segment.last_line}`).join(', ');
    resources.push({
      uri,
      holds: `${unit.unit}: its ${holdsOfUnit(unit)}, ${unit.lines} lines (${INCLUDE_LABELS[unit.include]} lines ${where})`,
    });
  }
  const unitsUri = await write(
    JSON.stringify({
      object_type: 'CLAS/OC',
      object_name: each.name,
      units: each.units.map((unit) => ({
        uri: uris.get(unit.unit),
        description: `${unit.unit}: ${holdsOfUnit(unit)}`,
        unit: unit.unit,
        object_type: 'CLAS/OC',
        object_name: each.name,
        level: unit.level,
        part: unit.part,
        complete: unit.complete,
        segments: unit.segments,
      })),
    }),
    `CLAS ${each.name} / object ${each.name}: units`,
    'application/json',
    key,
  );
  resources.push({ uri: unitsUri, holds: `CLAS ${each.name}: its ${each.units.length} units as JSON, each with its URI and include lines (what excerpt reads)` });
  const overview = overviewOf(each, uris, interfaceUris);
  const overviewUri = await write(
    overview.text,
    `CLAS ${each.name} / overview: declarations and code, each line with the URI of its resource`,
    'text/plain',
    key,
  );
  const count = (kind) => overview.components.filter((component) => component.kind === kind).length;
  const methods = each.units.filter((unit) => unit.level === 'method').length;
  const locals = each.locals.length;
  return {
    name: each.name,
    overviewUri,
    unitsUri,
    units: each.units.length,
    package: packageOf(each.metadata) ?? null,
    overview: overview.text,
    resources: [
      {
        uri: overviewUri,
        holds: `CLAS ${each.name} overview${overview.description ? ` (${overview.description})` : ''}: package, superclass, interfaces, friends, ${count('attribute')} attributes, ${count('constant')} constants, ${count('type')} types, ${count('alias')} aliases, ${methods} method implementations with their declarations, ${locals} local and test classes, the uses among the given classes${each.gaps.length > 0 ? `, ${each.gaps.length} gaps` : ''}; each line with the URI of its code`,
      },
      ...resources,
    ],
  };
});

const indexUri = await write(
  JSON.stringify({
    corpus: setName,
    scope: { classes: classNames },
    objects: written.map((each) => ({
      object_type: 'CLAS/OC',
      object_name: each.name,
      uri: each.unitsUri,
      overview_uri: each.overviewUri,
      units: each.units,
      package: each.package,
    })),
    interfaces: interfaceList.map((each) => ({
      interface: each.name,
      ...(each.failed === undefined ? { uri: interfaceUris.get(each.name) } : { unread: each.failed }),
      implemented_by: implementers.get(each.name) ?? [],
    })),
    unread: notRead,
    gaps: built.flatMap((each) => each.gaps),
  }),
  `${setName} / corpus index`,
  'application/json',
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

// The answer: what was not read first, then the resources, each class's
// overview first, and the next steps; beside them the overviews themselves.
const listed = [
  ...written.flatMap((each) => each.resources),
  ...interfaceList
    .filter((each) => each.failed === undefined)
    .map((each) => ({
      uri: interfaceUris.get(each.name),
      holds: `INTF ${each.name}: its full source, ${each.lines.length} lines; implemented by ${(implementers.get(each.name) ?? []).join(', ')}`,
    })),
  {
    uri: indexUri,
    holds: `the index of the ${written.length} classes: each with the URI of its overview and of its units (what excerpt reads), the interfaces, the classes not read`,
  },
];
const unread = [
  ...notRead.map((each) => ({ what: `not read: CLAS/OC ${each.class}`, why: each.error })),
  ...interfaceList.filter((each) => each.failed !== undefined).map((each) => ({ what: `not read: INTF/OI ${each.name}`, why: each.failed })),
  ...unreadInAnswer(built.flatMap((each) => each.gaps)),
];
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    routes: ['adt'],
    resources: listed,
    next: [
      ...written.map((each) => ({
        read: each.overviewUri,
        for: `CLAS ${each.name}: what it declares and where each piece of its code is; read a method's resource from there, not the class whole`,
      })),
      {
        run: `${LIBRARY}excerpt.js`,
        args: { index: indexUri, take: [{ pattern: '<a text the lines hold>' }], format: 'lines' },
        for: 'the lines of the classes that hold a name or a text, each with its unit, include and line — to find a use without reading the code whole',
      },
    ],
  },
  data: { classes: written.map((each) => ({ class: each.name, overview: each.overview })) },
};
