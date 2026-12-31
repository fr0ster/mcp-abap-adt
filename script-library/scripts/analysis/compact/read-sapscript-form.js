/**
 * @script read-sapscript-form
 * @description Reads a SAPscript form whole — header, pages, windows with their placement, paragraphs,
 * each window's elements and INCLUDEs — and the texts its INCLUDEs name; returns { summary, data }.
 * Does not look for where the form is used.
 * @input {
 *   "type": "object",
 *   "description": "Reads the SAPscript form (SE71) named: its definition (DEF) and its texts (TXT) with HandlerRead, parsed here — the header, pages with their next page, windows with type, default paragraph and placement per page (a window placed on no page said so), paragraphs and character formats, the form's and pages' settings, each window's elements with their lines, and every INCLUDE with its options and the conditions it stands under, every line no rule reads named — then each text an INCLUDE names, and the form's package from TADIR where the server serves the SQL read (else named unread). Reads only. It does not look for the programs or the configuration that use the form.",
 *   "properties": {
 *     "form": {"type": "string", "description": "The form's name."},
 *     "language": {"type": "string", "description": "A one-letter SAP language key: the language whose texts (TXT) are read. Absent: the language of the definition."}
 *   },
 *   "required": ["form"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: routes (adt; sql where it gave the package), reads (what was read and what was not looked for), unparsed? (how many lines no rule reads; data.unparsed names each), unread? (each { what, why, how? }), form ({ name, description, language, languages, style, start_page, default_paragraph, settings?, created_on, created_by, changed_on, changed_by, package }), pages ({ name, next, description, settings? }), windows ({ name, type (as the definition states it, MAIN for the main window, else not stated), paragraph, description, placed: [{ page, left, top, width, height }] or not_placed: true, settings?, elements: [names] }), paragraphs and character_formats (names), includes ({ window, element, line, name, object, id, language?, paragraph?, new_paragraph?, conditions? (the IF/CASE lines it stands under), state: read | not-in-language | not-in-system | filled-at-run-time (symbols names which of name, object, id, language is a symbol) | unread, languages? (held), language_note?, why? }). data: elements ({ window, element, lines: [[format, text]] as stored, without trailing blanks }, element '' the window's text before its first element), paragraphs and character_formats ({ name, description, attributes }), texts (each included text read: { object, name, id, language, title, style, form, created_on, created_by, changed_on, changed_by, lines }), unparsed? ({ part, line, format, text, why }).",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads a SAPscript form's pages, windows, paragraphs, elements and INCLUDEs, and the texts it includes.
 * @calls HandlerRead FORM
 * @calls HandlerRead STYLE
 * @calls HandlerRead STANDARD_TEXT
 * @calls HandlerRead LONG_TEXT
 * @calls [HandlerGetData]
 * @needs datapreview/freestyle
 * @tables TADIR
 * @route adt
 * @route sql
 * @kind onprem
 * @set compact
 * @group analysis
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  /** The form's definition and texts, every language. */
  form: (name) => ['HandlerRead', { object_type: 'FORM', object_name: name }],
  /** A text an INCLUDE names, every language. */
  text: (object, name, id) => {
    if (object === 'TEXT') return ['HandlerRead', { object_type: 'STANDARD_TEXT', object_name: name, text_id: id }];
    if (object === 'FORM' || object === 'STYLE') return ['HandlerRead', { object_type: object, object_name: name, text_id: id }];
    return ['HandlerRead', { object_type: 'LONG_TEXT', object_name: name, text_object: object, text_id: id }];
  },
  sql: (statement) => ['HandlerGetData', { sql_query: statement, max_rows: 10, detail: 'medium' }],
};

/** The SQL read, as an unread fact names it. */
const SQL_TOOL = 'HandlerGetData';

// ---- calls -----------------------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ').trim();
}

/** The words of an error. */
function wordsOf(error) {
  return oneLine(error?.message ?? error);
}

/** A tool's answer: its structured data, else its text as JSON. Throws on an error. */
async function call([tool, input], key) {
  const answer = await mcp.call(tool, input, { session: key ?? 0 });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    return structured.data;
  }
  const text = textOf(answer);
  if (!text.startsWith('{')) throw new Error(`${tool}: ${oneLine(text)}`);
  return JSON.parse(text);
}

// ---- the request ---------------------------------------------------------------

/** Whether `text` can stand inside a quoted literal: no quote, no control character, not empty, at most `most`. */
function literalText(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    if (character === "'" || character === '`' || character === '*' || character < ' ') return false;
  }
  return true;
}

const formName = String(args.form ?? '').trim().toUpperCase();
if (!literalText(formName, 16)) throw new Error('form must be a form name, at most 16 characters, no quote and no *');
let wanted;
if (args.language !== undefined) {
  wanted = String(args.language).trim();
  if (wanted.length !== 1 || !literalText(wanted, 1)) throw new Error('language must be a one-letter SAP language key (E, D, …)');
}

// ---- ITF ---------------------------------------------------------------------

/**
 * The lines of a text as commands: each extended line (format `=`) joined
 * to the line before it, as SAPscript reads it, so a control command written
 * over several lines is one command; `at` the number of its first stored
 * line (from 1), `stored` the stored lines it was made of. The lines come as
 * HandlerRead LONG_TEXT answers them, without trailing blanks: a continued line that
 * ended in a blank is joined without it.
 */
function joined(lines) {
  const out = [];
  lines.forEach(([format, text], index) => {
    const last = out[out.length - 1];
    if (format === '=' && last !== undefined) {
      last.text += text;
      last.stored.push([format, text]);
    } else {
      out.push({ format, text, at: index + 1, stored: [[format, text]] });
    }
  });
  return out;
}

/** `text` split at `separator` outside quoted literals ('…', a quote inside doubled), each part trimmed, empty parts dropped. */
function splitOutside(text, separator) {
  const parts = [];
  let part = '';
  let quoted = false;
  for (const character of text) {
    if (character === "'") quoted = !quoted;
    if (character === separator && !quoted) {
      parts.push(part);
      part = '';
    } else {
      part += character;
    }
  }
  parts.push(part);
  return parts.map((each) => each.trim()).filter((each) => each !== '');
}

/** A quoted literal's text, a doubled quote inside one quote; anything else as it is. */
function unquoted(word) {
  if (word.length >= 2 && word.startsWith("'") && word.endsWith("'")) return word.slice(1, -1).split("''").join("'");
  return word;
}

/** A command's clauses (split at `;`), each its words (split at blanks), quotes kept. */
function clausesOf(command) {
  return splitOutside(command, ';').map((clause) => splitOutside(clause, ' '));
}

/** Pairs of value and unit as one string each: `0.50 CM` → `0.50 CM`; a lone value as it is. */
function measures(words) {
  const out = [];
  for (let at = 0; at < words.length; at += 1) {
    const unit = words[at + 1];
    if (unit !== undefined && Number.isNaN(Number(unit))) {
      out.push(`${words[at]} ${unit}`);
      at += 1;
    } else {
      out.push(words[at]);
    }
  }
  return out;
}

/** Whether a word is or holds a SAPscript symbol (&…&), filled when the form is printed. */
const symbolic = (word) => word !== undefined && word.includes('&');

/** The lines no rule reads, each named with its part, line, format, text and why. */
const unparsed = [];
const notRead = (part, line, why) => unparsed.push({ part, line: line.at, format: line.format, text: line.text, why });

/** The definition (DEF): the form's settings, its paragraphs, character formats, windows and pages. */
function readDefinition(lines) {
  const form = { settings: [] };
  const paragraphs = new Map();
  const strings = new Map();
  const windows = new Map();
  const pages = new Map();
  const windowOf = (name) => {
    if (!windows.has(name)) windows.set(name, { name, placed: [], settings: [] });
    return windows.get(name);
  };
  const pageOf = (name) => {
    if (!pages.has(name)) pages.set(name, { name, settings: [] });
    return pages.get(name);
  };
  for (const line of joined(lines)) {
    if (line.format !== '/:') {
      // A definition holds control commands only.
      if (line.text.trim() !== '') notRead('definition', line, 'not a control command (/:)');
      continue;
    }
    const clauses = clausesOf(line.text);
    const head = clauses[0];
    if (head === undefined) continue;
    const keyword = head[0].toUpperCase();
    // Every clause after the first stands on its own; the first one's words after the keyword and the name.
    const rest = (skip) => [head.slice(skip), ...clauses.slice(1)].filter((words) => words.length > 0);
    if (keyword === 'FORM') {
      for (const words of rest(1)) {
        const key = words[0].toUpperCase();
        if (key === 'START-PAGE' && words[1] !== undefined) form.start_page = words[1];
        else if (key === 'PARAGRAPH' && words[1] !== undefined) form.default_paragraph = words[1];
        else form.settings.push(words.join(' '));
      }
    } else if ((keyword === 'PARAGRAPH' || keyword === 'STRING') && head[1] !== undefined) {
      const named = keyword === 'PARAGRAPH' ? paragraphs : strings;
      if (!named.has(head[1])) named.set(head[1], { name: head[1], attributes: [] });
      for (const words of rest(2)) named.get(head[1]).attributes.push(words.join(' '));
    } else if (keyword === 'WINDOW' && head[1] !== undefined) {
      const window = windowOf(head[1]);
      for (const words of rest(2)) {
        const key = words[0].toUpperCase();
        if (key === 'TYPE' && words[1] !== undefined) window.type = words[1];
        else if (key === 'PARAGRAPH' && words[1] !== undefined) window.paragraph = words[1];
        else window.settings.push(words.join(' '));
      }
    } else if (keyword === 'PAGE' && head[1] !== undefined) {
      const page = pageOf(head[1]);
      const what = (head[2] ?? '').toUpperCase();
      if (what === 'MAIN' || (what === 'WINDOW' && head[3] !== undefined)) {
        // PAGE <page> MAIN <index> <left> <top> <width> <height>, PAGE <page> WINDOW <window> <left> <top> <width> <height>.
        const window = what === 'MAIN' ? 'MAIN' : head[3];
        const [left, top, width, height, ...more] = measures(head.slice(4));
        if (height === undefined || more.length > 0 || clauses.length > 1) {
          notRead('definition', line, 'a placement of other than four measures');
          continue;
        }
        windowOf(window).placed.push({ page: page.name, ...(what === 'MAIN' ? { index: head[3] } : {}), left, top, width, height });
      } else {
        for (const words of rest(2)) {
          if (words[0].toUpperCase() === 'NEXT' && words[1] !== undefined) page.next = words[1];
          else page.settings.push(words.join(' '));
        }
      }
    } else {
      notRead('definition', line, head[1] === undefined ? 'a command without a name' : `a command no rule reads (${keyword})`);
    }
  }
  return { form, paragraphs, strings, windows, pages };
}

/** The options an INCLUDE takes, each with one value after it. */
const INCLUDE_OPTIONS = ['OBJECT', 'ID', 'LANGUAGE', 'PARAGRAPH', 'NEW-PARAGRAPH'];

/** An INCLUDE command's words: its name, its options, and the words no option takes. */
function includeOf(words) {
  const include = { name: unquoted(words[1] ?? ''), options: {} };
  const left = [];
  for (let at = 2; at < words.length; at += 1) {
    const key = words[at].toUpperCase();
    const value = words[at + 1];
    if (INCLUDE_OPTIONS.includes(key) && value !== undefined) {
      include.options[key] = unquoted(value);
      at += 1;
    } else {
      left.push(words[at]);
    }
  }
  return { include, left };
}

/** The control commands that open, continue and close a condition. */
const OPENS = ['IF', 'CASE'];
const CONTINUES = ['ELSEIF', 'ELSE', 'WHEN'];
const CLOSES = ['ENDIF', 'ENDCASE'];

/** The texts (TXT): descriptions of the form, paragraphs, character formats, windows and pages; each window's elements; every INCLUDE. */
function readTexts(lines) {
  const descriptions = { form: undefined, PARAGRAPH: new Map(), WINDOW: new Map(), PAGE: new Map(), STRING: new Map() };
  const elements = [];
  const includes = [];
  let current;
  /** The conditions the current line stands under, outermost first. */
  let conditions = [];
  for (const line of joined(lines)) {
    const { format, text } = line;
    if (format === '/W') {
      current = { window: text.trim(), element: '', lines: [] };
      elements.push(current);
      conditions = [];
      continue;
    }
    if (format === '/E') {
      if (current === undefined) {
        notRead('texts', line, 'an element before the first window (/W)');
        continue;
      }
      current = { window: current.window, element: text.trim(), lines: [] };
      elements.push(current);
      conditions = [];
      continue;
    }
    const command = format === '/:' ? splitOutside(splitOutside(text, ';')[0] ?? '', ' ') : [];
    const keyword = (command[0] ?? '').toUpperCase();
    if (current === undefined) {
      // Before the first window: the descriptions alone.
      const kind = keyword === 'FORM' ? 'form' : keyword;
      const at = keyword === 'FORM' ? 1 : 2;
      if (descriptions[kind] !== undefined || kind === 'form') {
        if ((command[at] ?? '').toUpperCase() === 'TEXT' && command[at + 1] !== undefined) {
          const description = unquoted(command.slice(at + 1).join(' '));
          if (kind === 'form') descriptions.form = description;
          else descriptions[kind].set(command[1], description);
          continue;
        }
      }
      if (text.trim() !== '' || format !== '') notRead('texts', line, 'a line before the first window that is no description');
      continue;
    }
    current.lines.push(...line.stored);
    if (format !== '/:') continue;
    if (OPENS.includes(keyword)) conditions = [...conditions, text.trim()];
    else if (CONTINUES.includes(keyword) && conditions.length > 0) conditions = [...conditions.slice(0, -1), text.trim()];
    else if (CLOSES.includes(keyword)) conditions = conditions.slice(0, -1);
    else if (keyword === 'INCLUDE') {
      if (command[1] === undefined) {
        notRead('texts', line, 'an INCLUDE without a name');
        continue;
      }
      const { include, left } = includeOf(command);
      if (left.length > 0) notRead('texts', line, `INCLUDE words no option takes: ${left.join(' ')}`);
      includes.push({ window: current.window, element: current.element, line: line.at, ...include, ...(conditions.length === 0 ? {} : { conditions }) });
    }
  }
  // A window whose text opens with an element has no text of its own.
  return { descriptions, elements: elements.filter((each) => each.element !== '' || each.lines.length > 0), includes };
}

// ---- the form ------------------------------------------------------------------

const unread = [];
const read = await call(TOOLS.form(formName));
for (const each of read.unread ?? []) {
  unread.push({ what: `${each.object} ${each.name} ${each.id} ${each.language}`, why: each.words ?? each.reason });
}
const forms = read.texts ?? [];
const definitions = forms.filter((text) => text.id === 'DEF');
if (definitions.length === 0) {
  throw new Error(`form ${formName}: the system holds no definition (FORM ${formName} DEF in STXH)${unread.length > 0 ? `; unread: ${unread.map((each) => `${each.what}: ${each.why}`).join('; ')}` : ''}`);
}
const definition = definitions.find((text) => text.language === wanted) ?? definitions[0];
const language = wanted ?? definition.language;
const textsOfForm = forms.filter((text) => text.id === 'TXT');
const txt = textsOfForm.find((text) => text.language === language);
if (txt === undefined) {
  unread.push({
    what: `the form's texts (TXT) in language ${language}`,
    why: textsOfForm.length === 0 ? 'the system holds no texts of the form' : `the form's texts are held in ${textsOfForm.map((text) => text.language).join(', ')} only`,
    ...(textsOfForm.length === 0 ? {} : { how: 'run again with language set to one of them' }),
  });
}

const parsed = readDefinition(definition.lines);
const texts = readTexts(txt?.lines ?? []);

// ---- the package: TADIR, by the SQL read where served ---------------------------

/** Whether an SQL read's error says the server serves no SQL read to scripts: the tool is not there. */
const notServed = (words) => words.includes(`Tool ${SQL_TOOL} not found`);

let pkg;
try {
  const rows = (await call(TOOLS.sql(`SELECT devclass FROM tadir WHERE pgmid = 'R3TR' AND object = 'FORM' AND obj_name = '${formName}'`))).rows ?? [];
  pkg = String(rows[0]?.DEVCLASS ?? '').trim();
  if (pkg === '') unread.push({ what: 'the package', why: `TADIR holds no entry R3TR FORM ${formName}` });
} catch (error) {
  const why = wordsOf(error);
  unread.push({
    what: 'the package',
    why,
    ...(notServed(why) ? { how: `start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow TADIR) for ${SQL_TOOL}` } : {}),
  });
}

// ---- the included texts --------------------------------------------------------

/** What an INCLUDE names: its name, object (TEXT where not given), ID (ST where not given) and language, as written. */
const includes = texts.includes.map((include) => ({
  window: include.window,
  element: include.element,
  line: include.line,
  name: include.name,
  object: (include.options.OBJECT ?? 'TEXT').toUpperCase(),
  id: (include.options.ID ?? 'ST').toUpperCase(),
  ...(include.options.LANGUAGE === undefined ? {} : { language: include.options.LANGUAGE }),
  ...(include.options.PARAGRAPH === undefined ? {} : { paragraph: include.options.PARAGRAPH }),
  ...(include.options['NEW-PARAGRAPH'] === undefined ? {} : { new_paragraph: include.options['NEW-PARAGRAPH'] }),
  ...(include.conditions === undefined ? {} : { conditions: include.conditions }),
}));

/** The parts of an INCLUDE's key that are symbols, filled when the form is printed. */
const symbolsOf = (include) => ['name', 'object', 'id', 'language'].filter((part) => symbolic(include[part]));
/** Whether an INCLUDE's text can be read: its name, object and ID fixed and readable as given. */
const readable = (include) =>
  !symbolic(include.name) && !symbolic(include.object) && !symbolic(include.id) && literalText(include.name, 70) && literalText(include.object, 10) && literalText(include.id, 4);
/** One key per included text: object, name and ID (every language is read). */
const keyOf = (include) => `${include.object}\u0000${include.name}\u0000${include.id}`;
const keys = [...new Map(includes.filter(readable).map((include) => [keyOf(include), include])).values()];
const answers = new Map();
const parallel = Math.max(1, mcp.parallelCalls ?? 1);
for (let start = 0; start < keys.length; start += parallel) {
  const batch = keys.slice(start, start + parallel);
  const results = await Promise.all(
    batch.map((include, at) =>
      call(TOOLS.text(include.object, include.name, include.id), at).then(
        (answer) => ({ answer }),
        (error) => ({ error: wordsOf(error) }),
      ),
    ),
  );
  batch.forEach((include, at) => answers.set(keyOf(include), results[at]));
}

const includedTexts = [];
for (const include of includes) {
  const symbols = symbolsOf(include);
  if (!readable(include)) {
    if (symbols.length > 0) {
      include.state = 'filled-at-run-time';
      include.symbols = symbols;
      include.why = `${symbols.join(', ')} ${symbols.length === 1 ? 'is a symbol' : 'are symbols'}, filled when the form is printed: the text is known only then`;
    } else {
      include.state = 'unread';
      include.why = 'its key cannot be read as given (a quote, a *, or longer than SAP allows)';
    }
    continue;
  }
  const got = answers.get(keyOf(include));
  if (got.error !== undefined) {
    include.state = 'unread';
    include.why = got.error;
    continue;
  }
  const found = (got.answer.texts ?? []).filter((text) => text.object === include.object && text.name === include.name && text.id === include.id);
  const held = found.map((text) => text.language);
  if (held.length > 0) include.languages = held;
  if (symbols.length > 0) {
    // Name, object and ID fixed, the language a symbol: the languages held are known, which one prints is not.
    include.state = 'filled-at-run-time';
    include.symbols = symbols;
    include.why =
      held.length === 0 ? 'the language is a symbol, filled when the form is printed; the system holds the text in no language' : 'the language is a symbol, filled when the form is printed: languages lists those the system holds';
    continue;
  }
  // Without LANGUAGE the text is printed in the print language: it is judged in the language of the texts read here.
  const inLanguage = include.language ?? language;
  if (include.language === undefined) include.language_note = `LANGUAGE not given: the text is printed in the print language; judged here in ${language}, the language of the texts read`;
  const text = found.find((each) => each.language === inLanguage);
  if (text === undefined) {
    include.state = held.length === 0 ? 'not-in-system' : 'not-in-language';
    if (held.length > 0) include.why = `not held in ${inLanguage}; held in ${held.join(', ')}`;
    continue;
  }
  include.state = 'read';
  if (!includedTexts.some((each) => each.object === text.object && each.name === text.name && each.id === text.id && each.language === text.language)) includedTexts.push(text);
}

// ---- the answer ------------------------------------------------------------------

/** YYYYMMDD as YYYY-MM-DD. */
const dashed = (date) => (date === undefined || date === '' || date === '00000000' ? undefined : `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`);

const windowNames = [...new Set([...parsed.windows.keys(), ...texts.elements.map((each) => each.window)])];
const windows = windowNames.map((name) => {
  const window = parsed.windows.get(name) ?? { name, placed: [], settings: [] };
  const elements = texts.elements.filter((each) => each.window === name && each.element !== '').map((each) => each.element);
  // The main window is MAIN by name; any other window's type is the one its definition states.
  const type = window.type ?? (name === 'MAIN' ? 'MAIN' : undefined);
  return {
    name,
    ...(type === undefined ? { type: 'not stated' } : { type }),
    ...(window.paragraph === undefined ? {} : { paragraph: window.paragraph }),
    ...(texts.descriptions.WINDOW.has(name) ? { description: texts.descriptions.WINDOW.get(name) } : {}),
    ...(window.placed.length === 0 ? { not_placed: true } : { placed: window.placed }),
    ...(window.settings.length === 0 ? {} : { settings: window.settings }),
    ...(parsed.windows.has(name) ? {} : { not_defined: true }),
    elements,
  };
});

const summary = {
  routes: pkg === undefined || pkg === '' ? ['adt'] : ['adt', 'sql'],
  reads: `The form ${formName}: its definition and texts, and the texts its INCLUDEs name. It does not look for where the form is used: a form's name is a text value, held in programs and in configuration, so no read can name every user.`,
  ...(unparsed.length === 0 ? {} : { unparsed: `${unparsed.length} line(s) no rule of this script reads: data.unparsed names each` }),
  ...(unread.length === 0 ? {} : { unread }),
  form: {
    name: formName,
    ...(texts.descriptions.form === undefined ? { description: definition.title } : { description: texts.descriptions.form }),
    language: definition.language,
    languages: [...new Set(forms.map((text) => text.language))],
    ...(txt === undefined || txt.language === definition.language ? {} : { texts_language: txt.language }),
    style: definition.style,
    ...(parsed.form.start_page === undefined ? {} : { start_page: parsed.form.start_page }),
    ...(parsed.form.default_paragraph === undefined ? {} : { default_paragraph: parsed.form.default_paragraph }),
    ...(parsed.form.settings.length === 0 ? {} : { settings: parsed.form.settings }),
    created_on: dashed(definition.created_on),
    created_by: definition.created_by,
    changed_on: dashed(definition.changed_on),
    changed_by: definition.changed_by,
    ...(pkg === undefined || pkg === '' ? {} : { package: pkg }),
  },
  pages: [...parsed.pages.values()].map((page) => ({
    name: page.name,
    ...(page.next === undefined ? {} : { next: page.next }),
    ...(texts.descriptions.PAGE.has(page.name) ? { description: texts.descriptions.PAGE.get(page.name) } : {}),
    ...(page.settings.length === 0 ? {} : { settings: page.settings }),
  })),
  windows,
  paragraphs: [...parsed.paragraphs.keys()],
  character_formats: [...parsed.strings.keys()],
  includes,
};

const described = (named, kind) =>
  [...named.values()].map((each) => ({
    name: each.name,
    ...(texts.descriptions[kind].has(each.name) ? { description: texts.descriptions[kind].get(each.name) } : {}),
    attributes: each.attributes,
  }));

const data = {
  elements: texts.elements,
  paragraphs: described(parsed.paragraphs, 'PARAGRAPH'),
  character_formats: described(parsed.strings, 'STRING'),
  texts: includedTexts.map((each) => ({ ...each, created_on: dashed(each.created_on), changed_on: dashed(each.changed_on) })),
  ...(unparsed.length === 0 ? {} : { unparsed }),
};

return { summary, data };
