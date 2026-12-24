/**
 * @script read-sapscript-form
 * @description Reads a SAPscript form whole — header, pages, windows with their placement, paragraphs,
 * each window's elements and INCLUDEs — and the texts its INCLUDEs name; returns { summary, data }.
 * Does not look for where the form is used.
 * @input {
 *   "type": "object",
 *   "description": "Reads the SAPscript form (SE71) named: its definition (DEF) and its texts (TXT) with HandlerGet, parsed here — the header, pages with their next page, windows with type, default paragraph and placement per page (a window placed on no page said so), paragraphs, each window's elements with their lines, and every INCLUDE — then each text an INCLUDE names, and the form's package from TADIR where the server serves the SQL read (else named unread). Reads only. It does not look for the programs or the configuration that use the form.",
 *   "properties": {
 *     "form": {"type": "string", "description": "The form's name."},
 *     "language": {"type": "string", "description": "A one-letter SAP language key: the language whose texts (TXT) are read. Absent: the language of the definition."}
 *   },
 *   "required": ["form"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: reads (what was read and what was not looked for), unread? (each { what, why, how? }), form ({ name, description, language, languages, style, start_page, default_paragraph, created_on, created_by, changed_on, changed_by, package }), pages ({ name, next, description }), windows ({ name, type, paragraph, description, placed: [{ page, left, top, width, height }] or not_placed: true, elements: [names] }), paragraphs (names), includes ({ window, element, name, object, id, language, state: read | not-in-system | name-at-run-time | unread, languages?, why? }). data: elements ({ window, element, lines: [[format, text]] }, element '' the window's text before its first element), paragraphs ({ name, description, attributes }), texts (each included text read: { object, name, id, language, title, style, form, created_on, created_by, changed_on, changed_by, lines }).",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads a SAPscript form's pages, windows, paragraphs, elements and INCLUDEs, and the texts it includes.
 * @calls HandlerGet FORM
 * @calls HandlerGet STYLE
 * @calls HandlerGet STANDARD_TEXT
 * @calls HandlerGet LONG_TEXT
 * @calls [HandlerGetData]
 * @needs datapreview/freestyle
 * @tables TADIR
 * @kind onprem
 * @set compact
 * @group analysis
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  /** The form's definition and texts, every language. */
  form: (name) => ['HandlerGet', { object_type: 'FORM', text_name: name }],
  /** A text an INCLUDE names, every language. */
  text: (object, name, id) => {
    if (object === 'TEXT') return ['HandlerGet', { object_type: 'STANDARD_TEXT', text_name: name, text_id: id }];
    if (object === 'FORM' || object === 'STYLE') return ['HandlerGet', { object_type: object, text_name: name, text_id: id }];
    return ['HandlerGet', { object_type: 'LONG_TEXT', text_object: object, text_name: name, text_id: id }];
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
 * The lines of a text with each extended line (format `=`) joined to the
 * line before it, as SAPscript reads it: a control command written over
 * several lines is one command.
 */
function joined(lines) {
  const out = [];
  for (const [format, text] of lines) {
    const last = out[out.length - 1];
    if (format === '=' && last !== undefined) last[1] += text;
    else out.push([format, text]);
  }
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

/** The definition (DEF): the form's settings, its paragraphs, windows and pages. */
function readDefinition(lines) {
  const form = { settings: [] };
  const paragraphs = new Map();
  const windows = new Map();
  const pages = new Map();
  const windowOf = (name) => {
    if (!windows.has(name)) windows.set(name, { name, placed: [] });
    return windows.get(name);
  };
  const pageOf = (name) => {
    if (!pages.has(name)) pages.set(name, { name, settings: [] });
    return pages.get(name);
  };
  for (const [format, text] of joined(lines)) {
    if (format !== '/:') continue;
    const clauses = clausesOf(text);
    const head = clauses[0];
    if (head === undefined) continue;
    const keyword = head[0].toUpperCase();
    // Every clause after the first stands on its own; the first one's words after the keyword and the name.
    const rest = (skip) => [head.slice(skip), ...clauses.slice(1)].filter((words) => words.length > 0);
    if (keyword === 'FORM') {
      for (const words of rest(1)) {
        const key = words[0].toUpperCase();
        if (key === 'START-PAGE') form.start_page = words[1];
        else if (key === 'PARAGRAPH') form.default_paragraph = words[1];
        else form.settings.push(words.join(' '));
      }
    } else if (keyword === 'PARAGRAPH' && head[1] !== undefined) {
      if (!paragraphs.has(head[1])) paragraphs.set(head[1], { name: head[1], attributes: [] });
      for (const words of rest(2)) paragraphs.get(head[1]).attributes.push(words.join(' '));
    } else if (keyword === 'WINDOW' && head[1] !== undefined) {
      const window = windowOf(head[1]);
      for (const words of rest(2)) {
        const key = words[0].toUpperCase();
        if (key === 'TYPE') window.type = words[1];
        else if (key === 'PARAGRAPH') window.paragraph = words[1];
      }
    } else if (keyword === 'PAGE' && head[1] !== undefined) {
      const page = pageOf(head[1]);
      const what = (head[2] ?? '').toUpperCase();
      if (what === 'MAIN') {
        // PAGE <page> MAIN <index> <left> <top> <width> <height>: the main window's place.
        const [left, top, width, height] = measures(head.slice(4));
        const window = windowOf('MAIN');
        window.type ??= 'MAIN';
        window.placed.push({ page: page.name, index: head[3], left, top, width, height });
      } else if (what === 'WINDOW' && head[3] !== undefined) {
        const [left, top, width, height] = measures(head.slice(4));
        windowOf(head[3]).placed.push({ page: page.name, left, top, width, height });
      } else {
        for (const words of rest(2)) {
          if (words[0].toUpperCase() === 'NEXT' && words[1] !== undefined) page.next = words[1];
          else page.settings.push(words.join(' '));
        }
      }
    }
  }
  return { form, paragraphs, windows, pages };
}

/** An INCLUDE command's text, its name and options: OBJECT, ID, LANGUAGE, PARAGRAPH. */
function includeOf(words) {
  const include = { name: unquoted(words[1] ?? '') };
  for (let at = 2; at < words.length; at += 1) {
    const key = words[at].toUpperCase();
    const value = words[at + 1];
    if (value === undefined) break;
    if (key === 'OBJECT') include.object = unquoted(value);
    else if (key === 'ID') include.id = unquoted(value);
    else if (key === 'LANGUAGE') include.language = unquoted(value);
    else if (key === 'PARAGRAPH') include.paragraph = unquoted(value);
    else continue;
    at += 1;
  }
  return include;
}

/** The texts (TXT): descriptions of the form, paragraphs, windows and pages; each window's elements; every INCLUDE. */
function readTexts(lines) {
  const descriptions = { form: undefined, PARAGRAPH: new Map(), WINDOW: new Map(), PAGE: new Map(), STRING: new Map() };
  const elements = [];
  const includes = [];
  let current;
  for (const [format, text] of joined(lines)) {
    if (format === '/W') {
      current = { window: text.trim(), element: '', lines: [] };
      elements.push(current);
      continue;
    }
    if (format === '/E' && current !== undefined) {
      current = { window: current.window, element: text.trim(), lines: [] };
      elements.push(current);
      continue;
    }
    if (current === undefined) {
      // Before the first window: the descriptions.
      if (format !== '/:') continue;
      const words = splitOutside(splitOutside(text, ';')[0] ?? '', ' ');
      const keyword = (words[0] ?? '').toUpperCase();
      if (keyword === 'FORM' && (words[1] ?? '').toUpperCase() === 'TEXT') descriptions.form = unquoted(words.slice(2).join(' '));
      else if (descriptions[keyword] instanceof Map && words[1] !== undefined && (words[2] ?? '').toUpperCase() === 'TEXT') {
        descriptions[keyword].set(words[1], unquoted(words.slice(3).join(' ')));
      }
      continue;
    }
    current.lines.push([format, text]);
    if (format === '/:') {
      const words = splitOutside(splitOutside(text, ';')[0] ?? '', ' ');
      if ((words[0] ?? '').toUpperCase() === 'INCLUDE' && words[1] !== undefined) {
        includes.push({ window: current.window, element: current.element, ...includeOf(words) });
      }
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

let pkg;
try {
  const rows = (await call(TOOLS.sql(`SELECT devclass FROM tadir WHERE pgmid = 'R3TR' AND object = 'FORM' AND obj_name = '${formName}'`))).rows ?? [];
  pkg = String(rows[0]?.DEVCLASS ?? '').trim();
  if (pkg === '') unread.push({ what: 'the package', why: `TADIR holds no entry R3TR FORM ${formName}` });
} catch (error) {
  unread.push({ what: 'the package', why: wordsOf(error), how: `start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow TADIR) for ${SQL_TOOL}` });
}

// ---- the included texts --------------------------------------------------------

/** One key per included text: object, name and ID (every language is read). */
const keyOf = (include) => `${include.object}\u0000${include.name}\u0000${include.id}`;
const includes = texts.includes.map((include) => ({
  window: include.window,
  element: include.element,
  name: include.name,
  object: (include.object ?? 'TEXT').toUpperCase(),
  id: (include.id ?? 'ST').toUpperCase(),
  ...(include.language === undefined ? {} : { language: include.language }),
}));
const readable = (include) => !include.name.includes('&') && literalText(include.name, 70) && literalText(include.object, 10) && literalText(include.id, 4);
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
  if (!readable(include)) {
    include.state = include.name.includes('&') ? 'name-at-run-time' : 'unread';
    include.why = include.name.includes('&') ? 'its name is a symbol, filled when the form is printed' : 'its key cannot be read as given';
    continue;
  }
  const got = answers.get(keyOf(include));
  if (got.error !== undefined) {
    include.state = 'unread';
    include.why = got.error;
    continue;
  }
  const found = (got.answer.texts ?? []).filter((text) => text.object === include.object && text.name === include.name && text.id === include.id);
  const languages = found.map((text) => text.language);
  const inLanguage = include.language === undefined ? found : found.filter((text) => text.language === include.language);
  if (inLanguage.length === 0) {
    include.state = 'not-in-system';
    if (languages.length > 0) {
      include.languages = languages;
      include.why = `held in ${languages.join(', ')} only`;
    }
    continue;
  }
  include.state = 'read';
  include.languages = inLanguage.map((text) => text.language);
  for (const text of inLanguage) {
    if (!includedTexts.some((each) => each.object === text.object && each.name === text.name && each.id === text.id && each.language === text.language)) includedTexts.push(text);
  }
}

// ---- the answer ------------------------------------------------------------------

/** YYYYMMDD as YYYY-MM-DD. */
const dashed = (date) => (date === undefined || date === '' || date === '00000000' ? undefined : `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`);

const windowNames = [...new Set([...parsed.windows.keys(), ...texts.elements.map((each) => each.window)])];
const windows = windowNames.map((name) => {
  const window = parsed.windows.get(name) ?? { name, placed: [] };
  const elements = texts.elements.filter((each) => each.window === name && each.element !== '').map((each) => each.element);
  return {
    name,
    ...(window.type === undefined ? {} : { type: window.type }),
    ...(window.paragraph === undefined ? {} : { paragraph: window.paragraph }),
    ...(texts.descriptions.WINDOW.has(name) ? { description: texts.descriptions.WINDOW.get(name) } : {}),
    ...(window.placed.length === 0 ? { not_placed: true } : { placed: window.placed }),
    ...(parsed.windows.has(name) ? {} : { not_defined: true }),
    elements,
  };
});

const summary = {
  reads: `The form ${formName}: its definition and texts, and the texts its INCLUDEs name. It does not look for where the form is used: a form's name is a text value, held in programs and in configuration, so no read can name every user.`,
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
  })),
  windows,
  paragraphs: [...parsed.paragraphs.keys()],
  includes,
};

const data = {
  elements: texts.elements,
  paragraphs: [...parsed.paragraphs.values()].map((paragraph) => ({
    name: paragraph.name,
    ...(texts.descriptions.PARAGRAPH.has(paragraph.name) ? { description: texts.descriptions.PARAGRAPH.get(paragraph.name) } : {}),
    attributes: paragraph.attributes,
  })),
  texts: includedTexts.map((text) => ({ ...text, created_on: dashed(text.created_on), changed_on: dashed(text.changed_on) })),
};

return { summary, data };
