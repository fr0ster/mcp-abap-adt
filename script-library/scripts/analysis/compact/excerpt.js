/**
 * @script excerpt
 * @description Excerpts a corpus's stored code by unit, include, line range or
 * text, from the stored resources alone; stores them in a session resource, returns its URI.
 * @input {
 *   "type": "object",
 *   "description": "Takes excerpts of a corpus's code from its resources alone, never reading SAP again: the lines of a unit or of an include by range, or every line that holds a text with the whole ABAP statement it stands in — from the statement's first line to its full stop, a chained statement's too —, each line with its include and its line there. With a text and neither unit nor include it searches every unit of the corpus — the search of code already read. Use it to quote code already read: the evidence, the lines that show a point. A unit's lines are mapped to their include and line through the unit's segments, so a line of an event block read across an INCLUDE names the include it is in. With unit, from and to are lines of the unit, counted from 1; to take lines by the numbers its resource shows, give include. pattern is plain text, never a pattern language.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "The URI of the corpus index the corpus script answered (index_uri)."},
 *     "take": {"type": "array", "items": {"type": "object", "properties": {"unit": {"type": "string"}, "include": {"type": "string"}, "from": {"type": "integer"}, "to": {"type": "integer"}, "pattern": {"type": "string"}}}, "description": "What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`, `FUGR <group> / function <module>`), or its part's name alone (`<method>`, `<module>`) where one unit of the corpus has it; include, an include's name, with its namespace where it has one (`/NS/INC`), a class's local include by its kind (definitions, implementations, macros, testclasses), or its URI; from and to, the first and last line — of the unit, counted from 1, or of the include, by the numbers the code resources show; pattern, a text a line must hold, case ignored: each such line comes with the rest of its statement."},
 *     "format": {"enum": ["json", "lines"], "description": "How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>`, a line `## <include>` wherever the include changes, and one line per line taken, `<line>: <text>` by the include's numbers (`+<unit line>: <text>` where no include is known), the shortest form to read or quote."}
 *   },
 *   "required": ["index", "take"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { excerpts }: { unit, lines } each, lines in the form of format lines: `## <include>` wherever the include changes, then `<line>: <text>`. summary: The URI of the excerpts resource and its counts. The resource is JSON { corpus, index_uri, excerpts }, each excerpt { take, unit, lines: [{ unit_line, include, include_line, text }] }, or with format lines the plain text; read it with HandlerResource read. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "excerpts_uri": {"type": "string"},
 *         "excerpts": {"type": "integer"},
 *         "lines": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["excerpts_uri", "excerpts", "lines", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"excerpts": {"type": "array"}}, "required": ["excerpts"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Takes excerpts of a corpus's stored code by unit, include, range or text, each with its include and number there.
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @route library
 * @set compact
 * @group analysis
 */

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
if (typeof args.index !== 'string') {
  throw new Error('index: the URI of a corpus index is required');
}
const format = args.format ?? 'json';
if (format !== 'json' && format !== 'lines') throw new Error('format: json or lines');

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

if (!Array.isArray(args.take) || args.take.length === 0) {
  throw new Error('take: a list of what to take is required');
}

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

/** Whether a segment's include is the one a take names, case ignored: by its whole address or by its own name. */
function isInclude(segmentInclude, given) {
  if (segmentInclude === undefined || segmentInclude === null) return false;
  const held = String(segmentInclude);
  const wanted = decoded(String(given));
  return decoded(held) === wanted || ownName(held) === wanted;
}

/** Whether `text` holds `pattern`, case ignored: plain text, never a pattern language. */
function holds(text, pattern) {
  return pattern === undefined || text.toUpperCase().includes(String(pattern).toUpperCase());
}

const index = JSON.parse(await readText(args.index, 0));
const objectData = await inLanes(index.objects, async (object, key) =>
  JSON.parse(await readText(object.uri, key)),
);
const units = objectData.flatMap((data) => data.units);
const byId = new Map(units.map((unit) => [unit.unit, unit]));

/**
 * The part of a unit's id after its object (`<TYPE> <OBJECT> / <level> <name>`):
 * `<level> <name>`, and `<name>` alone, upper case.
 */
function partNames(id) {
  const cut = id.indexOf(' / ');
  if (cut === -1) return [];
  const part = id.slice(cut + 3).toUpperCase();
  const space = part.indexOf(' ');
  return space === -1 ? [part] : [part, part.slice(space + 1)];
}

/**
 * The unit a take names: by its whole id as the corpus names it, case
 * ignored; else by its part (`function BSPL_GRID_CREATE`) or the part's name
 * alone (`BSPL_GRID_CREATE`), when exactly one unit has it. A name several
 * units share is refused with their ids; a name no unit has is refused.
 */
function unitNamed(given) {
  const text = String(given);
  const exact = byId.get(text);
  if (exact !== undefined) return exact;
  const wanted = text.toUpperCase();
  const byCase = units.filter((unit) => unit.unit.toUpperCase() === wanted);
  const found = byCase.length > 0 ? byCase : units.filter((unit) => partNames(unit.unit).includes(wanted));
  if (found.length === 1) return found[0];
  if (found.length > 1) {
    throw new Error(`${text}: ${found.length} units of the corpus have this name; give one of their ids: ${found.map((unit) => unit.unit).join('; ')}`);
  }
  throw new Error(`${text}: no unit of the corpus has this id or name; a unit's id is <TYPE> <OBJECT> / <kind> <name>, as the corpus index lists it`);
}

/** The units each take reads. */
const takes = args.take.map((take) => {
  if (take.unit !== undefined) return { take, units: [unitNamed(take.unit)] };
  if (take.include !== undefined) {
    return {
      take,
      units: units.filter((unit) => unit.segments.some((segment) => isInclude(segment.include, take.include))),
    };
  }
  if (take.pattern === undefined) throw new Error('a take names a unit, an include or a pattern');
  return { take, units };
});

const needed = [...new Set(takes.flatMap((each) => each.units.map((unit) => unit.unit)))];
const texts = new Map(
  await inLanes(needed, async (id, key) => [id, bareCode(await readText(byId.get(id).uri, key))]),
);

/**
 * Where the ABAP code of `text` has a statement's full stop: the positions
 * of each `.` outside a literal ('…', `…`, |…|) and before a comment (`"`,
 * or `*` in the first column), read character by character.
 */
function stops(text) {
  if (text.startsWith('*')) return [];
  const found = [];
  let quote;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];
    if (quote !== undefined) {
      if (character === quote) quote = undefined;
      continue;
    }
    if (character === '"') break;
    if (character === "'" || character === '`' || character === '|') quote = character;
    else if (character === '.') found.push(at);
  }
  return found;
}

/** Whether `text` holds no code: blank, or a comment alone. */
function codeless(text) {
  const trimmed = text.trim();
  return trimmed === '' || text.startsWith('*') || trimmed.startsWith('"');
}

/**
 * The lines of the whole statement line `at` of `lines` stands in: back to
 * the line after the previous statement's full stop (the code before it
 * left out where a line ends one statement and begins this one), and on to
 * the line of its own full stop — a chained statement's too, the stop after
 * its last comma. `match`, where a text was matched on line `at`, is its
 * position: a full stop before it ends an earlier statement.
 */
function statementAround(lines, at, match) {
  const own = stops(lines[at]);
  let first = at;
  if (!own.some((stop) => stop < match)) {
    while (first > 0) {
      const before = lines[first - 1];
      const ends = stops(before);
      if (ends.length > 0) {
        // Code after the line's last full stop begins this statement there.
        const rest = before.slice(ends[ends.length - 1] + 1).trim();
        if (rest !== '' && !rest.startsWith('"')) first -= 1;
        break;
      }
      first -= 1;
    }
    while (first < at && codeless(lines[first])) first += 1;
  }
  let last = at;
  if (!own.some((stop) => stop >= match)) {
    while (last < lines.length - 1) {
      last += 1;
      if (stops(lines[last]).length > 0) break;
    }
  }
  return { first, last };
}

const excerpts = [];
for (const { take, units: read } of takes) {
  for (const unit of read) {
    const lines = [];
    const code = texts.get(unit.unit).split('\n');
    const taken = new Set();
    const keep = (at) => {
      if (taken.has(at)) return;
      taken.add(at);
      const unitLine = at + 1;
      lines.push({ unit_line: unitLine, ...placeOf(unit.segments, unitLine), text: code[at] });
    };
    code.forEach((text, at) => {
      const unitLine = at + 1;
      const place = placeOf(unit.segments, unitLine);
      if (take.include !== undefined) {
        if (!isInclude(place.include, take.include)) return;
        if (take.from !== undefined && place.include_line < take.from) return;
        if (take.to !== undefined && place.include_line > take.to) return;
      } else {
        if (take.from !== undefined && unitLine < take.from) return;
        if (take.to !== undefined && unitLine > take.to) return;
      }
      if (!holds(text, take.pattern)) return;
      if (take.pattern === undefined) {
        keep(at);
        return;
      }
      // A line a text was found on comes with its whole statement: from its
      // first line to its full stop.
      const span = statementAround(code, at, text.toUpperCase().indexOf(String(take.pattern).toUpperCase()));
      for (let line = span.first; line <= span.last; line += 1) keep(line);
    });
    lines.sort((a, b) => a.unit_line - b.unit_line);
    if (lines.length > 0) excerpts.push({ take, unit: unit.unit, lines });
  }
}

/** An include's name as a line shows it: its own name where its address ends in its source, else the address as it is. */
const includeName = (address) => (String(address).split('/').includes('source') ? ownName(String(address)).toUpperCase() : String(address));

/**
 * The lines taken of one excerpt, written as the corpus stores code: the
 * include named once, `## <include>`, wherever it changes, then
 * `<line>: <text>` by its numbers; a line no segment places keeps its unit
 * line, `+<unit line>: <text>`.
 */
function written(lines) {
  const out = [];
  let include;
  for (const line of lines) {
    if (line.include === undefined) {
      out.push(`+${line.unit_line}: ${line.text}`);
      continue;
    }
    if (line.include !== include) {
      include = line.include;
      out.push(`## ${includeName(include)}`);
    }
    out.push(`${line.include_line}: ${line.text}`);
  }
  return out;
}

/** The excerpts as plain lines: `# <unit>`, then its lines as `written` gives them. */
const asLines = () => excerpts.flatMap((each) => [`# ${each.unit}`, ...written(each.lines)]).join('\n');

const saved = await call(
  'HandlerResource',
  {
    action: 'write',
    kind: 'transfer',
    text: format === 'lines' ? asLines() : JSON.stringify({ corpus: index.corpus, index_uri: args.index, excerpts }),
    description: `${index.corpus} / excerpts`,
    mime_type: format === 'lines' ? 'text/plain' : 'application/json',
  },
  0,
);

// The answer: the counts and where the excerpts are, beside the lines themselves (README, "What a script answers").
const lineCount = excerpts.reduce((sum, each) => sum + each.lines.length, 0);
return {
  summary: {
    excerpts_uri: saved.uri,
    excerpts: excerpts.length,
    lines: lineCount,
    routes: ['library'],
    resources: [
      {
        uri: saved.uri,
        holds: `${excerpts.length} excerpts, ${lineCount} lines, each line with its unit line, include and include line`,
      },
    ],
    next: [{ read: saved.uri, for: 'the lines taken, to quote with their include and line' }],
  },
  data: { excerpts: excerpts.map((each) => ({ unit: each.unit, lines: written(each.lines) })) },
};
