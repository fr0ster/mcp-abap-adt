/**
 * @script excerpt
 * @description Excerpts a corpus's stored code by unit, include, line range or
 * text, from the stored resources alone; stores them in a session resource, returns its URI.
 * @input {
 *   "type": "object",
 *   "description": "Takes excerpts of a corpus's code from its resources alone, never reading SAP again: the lines of a unit or of an include by range, or every line that holds a text, each line with its include and its line there. With a text and neither unit nor include it searches every unit of the corpus — the search of code already read. Use it to quote code already read: the evidence, the lines that show a point. A unit's lines are mapped to their include and line through the unit's segments, so a line of an event block read across an INCLUDE names the include it is in. With unit, from and to are lines of the unit, counted from 1; to take lines by the numbers its resource shows, give include. pattern is plain text, never a pattern language.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "The URI of the corpus index the corpus script answered (index_uri)."},
 *     "take": {"type": "array", "items": {"type": "object", "properties": {"unit": {"type": "string"}, "include": {"type": "string"}, "from": {"type": "integer"}, "to": {"type": "integer"}, "pattern": {"type": "string"}}}, "description": "What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`); include, an include's name, with its namespace where it has one (`/NS/INC`), a class's local include by its kind (definitions, implementations, macros, testclasses), or its URI; from and to, the first and last line — of the unit, counted from 1, or of the include, by the numbers the code resources show; pattern, a text a line must hold, case ignored."},
 *     "format": {"enum": ["json", "lines"], "description": "How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>` and then one line per line taken, `<INCLUDE>:<line> <text>` (`+<unit line> <text>` where no include is known), the shortest form to read or quote."}
 *   },
 *   "required": ["index", "take"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URI of the excerpts resource and its counts. The resource is JSON { corpus, index_uri, excerpts }, each excerpt { take, unit, lines: [{ unit_line, include, include_line, text }] }, or with format lines the plain text; read it with ReadResource. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready.",
 *   "properties": {
 *     "excerpts_uri": {"type": "string"},
 *     "excerpts": {"type": "integer"},
 *     "lines": {"type": "integer"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["excerpts_uri", "excerpts", "lines", "stored_in", "resources", "next"]
 * }
 * @purpose Takes excerpts of a corpus's stored code by unit, include, range or text, each with its include and number there.
 * @calls ReadResource
 * @calls WriteResource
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

/** The units each take reads. */
const takes = args.take.map((take) => {
  if (take.unit !== undefined) {
    const unit = byId.get(String(take.unit));
    if (unit === undefined) throw new Error(`${take.unit}: no unit of the corpus has this id`);
    return { take, units: [unit] };
  }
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

const excerpts = [];
for (const { take, units: read } of takes) {
  for (const unit of read) {
    const lines = [];
    texts
      .get(unit.unit)
      .split('\n')
      .forEach((text, at) => {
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
        lines.push({ unit_line: unitLine, ...place, text });
      });
    if (lines.length > 0) excerpts.push({ take, unit: unit.unit, lines });
  }
}

/** An include's name as a line shows it: its own name where its address ends in its source, else the address as it is. */
const includeName = (address) => (String(address).split('/').includes('source') ? ownName(String(address)).toUpperCase() : String(address));

/** The excerpts as plain lines: `# <unit>`, then `<INCLUDE>:<line> <text>` per line taken. */
const asLines = () =>
  excerpts
    .flatMap((each) => [
      `# ${each.unit}`,
      // A line no segment places keeps its unit line: `+<unit line>`.
      ...each.lines.map((line) =>
        line.include === undefined ? `+${line.unit_line} ${line.text}` : `${includeName(line.include)}:${line.include_line} ${line.text}`,
      ),
    ])
    .join('\n');

const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: format === 'lines' ? asLines() : JSON.stringify({ corpus: index.corpus, index_uri: args.index, excerpts }),
    description: `${index.corpus} / excerpts`,
    mime_type: format === 'lines' ? 'text/plain' : 'application/json',
  },
  0,
);

// The answer names what is stored and how to read it (README, "What a script answers").
const lineCount = excerpts.reduce((sum, each) => sum + each.lines.length, 0);
return {
  excerpts_uri: saved.uri,
  excerpts: excerpts.length,
  lines: lineCount,
  stored_in: `Stored in 1 resources of this session; read ${saved.uri} first.`,
  resources: [
    {
      uri: saved.uri,
      holds: `${excerpts.length} excerpts, ${lineCount} lines, each line with its unit line, include and include line`,
    },
  ],
  next: [{ read: saved.uri, for: 'the lines taken, to quote with their include and line' }],
};
