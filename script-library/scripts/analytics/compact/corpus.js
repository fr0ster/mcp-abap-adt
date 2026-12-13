/**
 * @summary Reads the ABAP code of a package, or of a list of objects, unit by
 * unit into resources: the code of each method (a local class's too), event
 * block, FORM and function module, an outline per object, the dynamic-call
 * candidates, and an index of every resource written.
 * @arg package string The package whose objects are read; give this or objects.
 * @arg [objects] array Instead of package, the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F).
 * @arg [subpackages] boolean With package: read its subpackages' objects too (default false).
 * @arg [name] string The corpus's name, which starts the description of its index, candidates and graphs (default DEVC <package>, or the first object).
 * @arg [parallel] number How many session keys the script uses, keys 0 to parallel - 1 (default 1).
 * @returns { index_uri, candidates_uri, objects, units, resources, candidates, gaps, not_read }: the URI of the corpus index and of the dynamic-call candidates, and counts. The code is in resources; read the index with ReadResource.
 * @calls HandlerGet
 * @calls HandlerGetPartial
 * @calls WriteResource
 * @set compact
 * @group analytics
 */

const parallel = args.parallel ?? 1;
if (!Number.isInteger(parallel) || parallel < 1) {
  throw new Error('parallel must be a whole number of at least 1');
}
if ((args.package === undefined) === (args.objects === undefined)) {
  throw new Error('give package or objects, one of them');
}

/** The object types read, by their main type and by their ADT code. */
const READ_TYPES = {
  CLAS: 'CLAS/OC',
  INTF: 'INTF/OI',
  PROG: 'PROG/P',
  FUGR: 'FUGR/F',
};
const READ_CODES = new Set(Object.values(READ_TYPES));
/** Each type read, as HandlerGetPartial's object_type names it. */
const PARTIAL_TYPES = {
  'CLAS/OC': 'CLASS',
  'INTF/OI': 'INTERFACE',
  'PROG/P': 'PROGRAM',
  'FUGR/F': 'FUNCTION_GROUP',
};

/**
 * The units of code, by the part of their outline element's type after the
 * slash: a method of a global class (OM), of a local class in a program or
 * a function group (PLM) or in a class (OLD); an event block; a FORM; a
 * function module.
 */
const LEVELS = {
  OM: 'method',
  PLM: 'method',
  OLD: 'method',
  PE: 'event',
  PU: 'form',
  FF: 'function',
};
const levelOf = (type) => LEVELS[type.slice(type.indexOf('/') + 1)];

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
  if (structured !== undefined) {
    if (structured.kind !== 'answer') {
      throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    }
    return structured.data;
  }
  return JSON.parse(textOf(answer));
}

const written = [];

/** Writes `text` as a resource described `description`: its URI. */
async function write(text, description, mimeType, key) {
  const saved = await call(
    'WriteResource',
    { kind: 'transfer', text, description, mime_type: mimeType },
    key,
  );
  written.push({ uri: saved.uri, description });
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

// ---- the dynamic calls -------------------------------------------------------

/** The statements that signal a call whose target is known only at run time. */
const DYNAMIC = [
  ['CALL FUNCTION <var>', /^CALL\s+FUNCTION\s+[^'`\s]/i],
  ['CALL METHOD (…)', /^CALL\s+METHOD\s+(\(|[^\s(]*[-=]>\s*\()/i],
  ['PERFORM (…) IN PROGRAM', /^PERFORM\s+(\(|\S+\s+IN\s+PROGRAM\s+\()/i],
  ['SUBMIT (…)', /^SUBMIT\s+\(/i],
  ['CREATE OBJECT … TYPE (…)', /^CREATE\s+OBJECT\s+\S+\s+TYPE\s+\(/i],
];

/** The kind of dynamic call `text` (a statement as written) makes, or undefined: the one regex of the library. */
function dynamicKind(text) {
  for (const [kind, pattern] of DYNAMIC) {
    if (pattern.test(text)) return kind;
  }
  return undefined;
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
 * The tokens of `code`, whose first line is `firstLine`: each { v (the
 * upper-case value), raw, line, glued (no space before it), word?,
 * literal?, embedded? }; a period is a token `.`. Comments are dropped; a
 * string template is one literal, followed by the tokens of the expressions
 * it embeds, each marked embedded.
 */
function tokensOf(code, firstLine) {
  const out = [];
  let at = 0;
  let line = firstLine;
  let lineStart = 0;
  let spaced = true;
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

// ---- the scope ------------------------------------------------------------

const objects = [];
const notRead = [];
let corpus;

if (args.package !== undefined) {
  const pkg = String(args.package).toUpperCase();
  corpus = args.name ?? `DEVC ${pkg}`;
  const contents = await call(
    'HandlerGet',
    {
      object_type: 'PACKAGE',
      part: 'contents',
      package_name: pkg,
      include_subpackages: args.subpackages === true,
    },
    0,
  );
  const seen = new Set();
  for (const listing of contents.packages) {
    for (const item of listing.items) {
      if (item.is_package || item.role !== 'result') continue;
      const key = `${item.object_type} ${item.object_name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (READ_CODES.has(item.object_type)) {
        objects.push({ type: item.object_type, name: item.object_name });
      } else {
        notRead.push({
          type: item.object_type,
          name: item.object_name,
          reason:
            item.object_type === 'PROG/I'
              ? 'an include: its units are read with its main program'
              : 'no units of code read for this type',
        });
      }
    }
  }
} else {
  for (const given of args.objects) {
    const type = String(given.type).toUpperCase();
    const code = READ_TYPES[type] ?? type;
    if (!READ_CODES.has(code)) {
      throw new Error(`${given.name}: type ${given.type} is not one the corpus reads (CLAS, INTF, PROG, FUGR)`);
    }
    objects.push({ type: code, name: String(given.name).toUpperCase() });
  }
  const [first] = objects;
  corpus =
    args.name ??
    (first === undefined
      ? 'no objects'
      : `${first.type.slice(0, 4)} ${first.name}${objects.length > 1 ? ` and ${objects.length - 1} more` : ''}`);
}

// ---- one object: its outline, its units, their candidates -------------------

/** The class a method belongs to: its innermost scope, else the object. */
function classOf(object, element) {
  return (element.scope.at(-1) ?? object.name).toUpperCase();
}

/** The part name of a unit: a method of a class not the object's as CLASS=>METHOD. */
function partOf(object, element, level) {
  if (level === 'method') {
    const owner = classOf(object, element);
    return owner === object.name ? element.name : `${owner}=>${element.name}`;
  }
  const occurrence = element.address?.occurrence;
  return occurrence !== undefined && occurrence > 1
    ? `${element.name} (${occurrence})`
    : element.name;
}

/**
 * A part's code and where its lines come from: `segments`, each a source
 * piece { include, first_line, last_line, unit_line } (unit_line: its first
 * line in the unit's text), and `gaps`, each an INCLUDE an expanded part
 * could not read, with SAP's error where it gave one.
 */
function codeOf(part) {
  if (part.kind === 'part') {
    return {
      text: part.text,
      segments: [
        { include: part.include, first_line: part.first_line, last_line: part.last_line, unit_line: 1 },
      ],
      gaps: [],
      complete: true,
    };
  }
  const texts = [];
  const segments = [];
  const gaps = [];
  let unitLine = 1;
  for (const segment of part.segments) {
    if (segment.kind === 'source') {
      texts.push(segment.text);
      segments.push({
        include: segment.include,
        first_line: segment.first_line,
        last_line: segment.last_line,
        unit_line: unitLine,
      });
      unitLine += segment.text.split('\n').length;
    } else {
      gaps.push({
        include: segment.include,
        line: segment.line,
        name: segment.name,
        reason: segment.reason,
        ...(segment.error === undefined ? {} : { error: segment.error }),
      });
    }
  }
  return { text: texts.join('\n'), segments, gaps, complete: part.complete };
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

async function readObject(object, key) {
  const main = object.type.slice(0, 4);
  const outline = await call(
    'HandlerGetPartial',
    { object_type: PARTIAL_TYPES[object.type], object_name: object.name, view: 'parts' },
    key,
  );
  const outlineUri = await write(
    JSON.stringify({
      object_type: object.type,
      object_name: object.name,
      version: outline.version,
      elements: outline.elements.map((element) => ({
        type: element.type,
        name: element.name,
        scope: element.scope,
        include: element.include,
        first_line: element.first_line ?? null,
        last_line: element.last_line ?? null,
        readable: element.readable,
      })),
      declarations: outline.interfaces
        .filter((declaration) => typeof declaration.text === 'string')
        .map((declaration) => ({
          include: declaration.include,
          first_line: declaration.first_line ?? null,
          text: declaration.text,
        })),
    }),
    `${main} ${object.name} / object ${object.name}: outline`,
    'application/json',
    key,
  );
  const elements = outline.elements.filter((element) => {
    const level = levelOf(element.type);
    if (level === undefined || !element.readable || !element.ref) return false;
    return level !== 'method' || element.address?.side !== 'definition';
  });
  const units = [];
  const gaps = [];
  const candidates = [];
  if (elements.length > 0) {
    const read = await call(
      'HandlerGetPartial',
      {
        object_type: PARTIAL_TYPES[object.type],
        object_name: object.name,
        targets: elements.map((element) => ({ ref: element.ref })),
      },
      key,
    );
    for (const part of read.parts) {
      const element = elements[part.target_index];
      const level = levelOf(element.type);
      const name = partOf(object, element, level);
      const unit = `${main} ${object.name} / ${level} ${name}`;
      const code = codeOf(part);
      const description = `${unit}: ${code.complete ? 'full code' : 'incomplete code'}`;
      const uri = await write(code.text, description, 'text/plain', key);
      units.push({
        uri,
        description,
        unit,
        object_type: object.type,
        object_name: object.name,
        level,
        part: name,
        name: element.name.toUpperCase(),
        ...(level === 'method' ? { class: classOf(object, element) } : {}),
        complete: code.complete,
        segments: code.segments,
        ...(code.gaps.length === 0 ? {} : { gaps: code.gaps }),
      });
      for (const gap of code.gaps) {
        gaps.push({
          object_type: object.type,
          object_name: object.name,
          part: name,
          code: gap.error?.code ?? gap.reason,
          message: gap.error?.message ?? `the INCLUDE ${gap.name} could not be read`,
          include: gap.include,
          line: gap.line,
        });
      }
      for (const statement of statementsOf(code.text)) {
        const kind = dynamicKind(statement.text);
        if (kind === undefined) continue;
        candidates.push({
          unit,
          uri,
          line: statement.line,
          ...placeOf(code.segments, statement.line),
          kind,
          statement: statement.text,
        });
      }
    }
    for (const error of read.errors) {
      const element = elements[error.target_index];
      gaps.push({
        object_type: object.type,
        object_name: object.name,
        part: element?.name ?? null,
        code: error.code,
        message: error.message,
      });
    }
  }
  return {
    object: { object_type: object.type, object_name: object.name, outline_uri: outlineUri },
    units,
    gaps,
    candidates,
  };
}

const read = await inLanes(objects, readObject);

const units = read.flatMap((each) => each.units);
const gaps = read.flatMap((each) => each.gaps);
const candidates = read.flatMap((each) => each.candidates);

const candidatesUri = await write(
  JSON.stringify({ corpus, candidates }),
  `${corpus} / dynamic call candidates`,
  'application/json',
  0,
);

const resources = written.slice();
const indexUri = await write(
  JSON.stringify({
    corpus,
    scope:
      args.package !== undefined
        ? { package: String(args.package).toUpperCase(), subpackages: args.subpackages === true }
        : { objects: objects.map((object) => ({ type: object.type, name: object.name })) },
    objects: read.map((each) => each.object),
    units,
    candidates_uri: candidatesUri,
    resources,
    not_read: notRead,
    gaps,
  }),
  `${corpus} / corpus index`,
  'application/json',
  0,
);

return {
  index_uri: indexUri,
  candidates_uri: candidatesUri,
  objects: objects.length,
  units: units.length,
  resources: resources.length,
  candidates: candidates.length,
  gaps: gaps.length,
  not_read: notRead.length,
};
