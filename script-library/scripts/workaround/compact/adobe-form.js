/**
 * @script adobe-form
 * @description Reads, creates, copies, changes, activates and deletes an Adobe form of either kind:
 * a new one through the tools, a classic one (transaction SFP) by the routes ADT leaves; returns
 * { summary, data }, what was not read said first in the summary.
 * @input {
 *   "type": "object",
 *   "description": "Works on one Adobe form (on premise). A form is new (made through ADT, its data from a service definition) or classic (transaction SFP, its data from an interface). The run asks the repository search first which kind the form is and says it in its answer. A new form goes through the server's tools alone. A classic form: read whole, its interface with it, by the function modules SVRS_GET_VERSION_SFPF_40 and SVRS_GET_VERSION_SFPI_40: over the run's RFC destination, or, where it does not allow them, called by a temporary class (only where the server allows temporary objects); without either, one layout through ADT, the rest named in unread; copy, create and delete by the module ABAP4_CALL_TRANSACTION, which runs transaction SFP in the background; update of its layouts by a temporary class (CL_FP_WB_FORM, SAP's own authorization check and lock), only where the server allows temporary objects; activate through ADT. The writes of a classic form are served for the local package $TMP alone. Every write is read back; what a route needs and the server does not give is refused before anything is written; an existing form is never overwritten by copy or create.",
 *   "properties": {
 *     "action": {"type": "string", "enum": ["read", "copy", "create", "update", "activate", "delete"], "description": "read: the form's documents; copy: a classic form under a new name; create: a form, of the kind given; update: a new form's data provider and layout, a classic form's layouts; activate: this form alone; delete: the form."},
 *     "name": {"type": "string", "description": "The form worked on; copy, create: the new form's name."},
 *     "source": {"type": "string", "description": "copy: the classic form copied."},
 *     "version": {"type": "string", "enum": ["active", "inactive"], "description": "read: the version read (default active). A classic form's inactive version is read in part: one layout through ADT."},
 *     "kind": {"type": "string", "enum": ["new", "classic"], "description": "create: the kind of the form created, required."},
 *     "package": {"type": "string", "description": "copy, create: the package, required; for a classic form $TMP."},
 *     "description": {"type": "string", "description": "create: the form's description, required; for a classic form at most 60 characters."},
 *     "interface": {"type": "string", "description": "create, classic: the form's interface, required: an active one of the type XML schema. SFP ends in a short dump in the background with one of the dictionary, which is refused beforehand; copy a form that has it instead."},
 *     "data_provider": {"type": "string", "description": "create, update, new form: the service definition the form reads its data from."},
 *     "layout": {"type": "string", "description": "create, update, new form: the layout, a whole XDP document."},
 *     "layouts": {"type": "array", "items": {"type": "object", "properties": {"language": {"type": "string"}, "layout": {"type": "string"}}, "required": ["language", "layout"]}, "description": "update, classic form: the layouts replaced, each { language, layout }: SAP's one-character language key and the whole XDP document. The form's layouts in other languages stay as they are and are named in the answer."},
 *     "abap_language_version": {"type": "string", "enum": ["standard", "cloudDevelopment"], "description": "create, new form: its ABAP language version (absent: SAP's default)."},
 *     "transport": {"type": "string", "description": "create, update, delete, new form: the transport request, where its package needs one."},
 *     "activate": {"type": "boolean", "description": "copy, update, and create of a new form: activate the form after the write (default false)."}
 *   },
 *   "required": ["action", "name"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where something was not read, each { what, why, how? }; then action, name, kind (new or classic), package, routes (the routes taken, by the names this script declares; adt stands for the form tools, a new form's writes and an activation included), and by action: version, languages (read: the languages with a layout), source (copy), interface (create), written (update: what was written; for a classic form the languages), left (update, classic: the languages whose layout was left as it is), activated (true where the run activated the form), deleted (delete), class_name with class_deleted and class_delete_failed? where a temporary class was created. data: read, new form { source (the form's JSON), layout (the XDP, null for none), schema? (the XSD of its data provider) }; read, classic form { interface? (its name), interface_document? (the interface as SAP writes it in asXML: its parameters with their types, global data, initialization code), descriptions? (by language), layouts (each { language?, layout }: the XDP; no language where ADT names none), document? (the whole form as SAP writes it in asXML — the context's nodes and conditions, the layout's type — each layout and its document taken out, as layouts gives it) }; a write: empty.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads and writes an Adobe form, new or classic (transaction SFP): reads, creates, copies, changes, activates and deletes it.
 * @calls [HandlerSearch]
 * @calls [HandlerRead]
 * @calls [HandlerWrite]
 * @calls [HandlerGetData]
 * @calls [HandlerRun]
 * @rfc [SVRS_GET_VERSION_SFPF_40]
 * @rfc [SVRS_GET_VERSION_SFPI_40]
 * @rfc [ABAP4_CALL_TRANSACTION] writes
 * @route adt: tool HandlerSearch; when the kind of every form, a new form's documents, and one layout of a classic form where the RFC read leaves it
 * @route sql: tool HandlerGetData; when a classic form's interface: its type before a create, its name where the RFC read leaves it
 * @route rfc-read: rfc SVRS_GET_VERSION_SFPF_40, rfc SVRS_GET_VERSION_SFPI_40; when read of a classic form's active version, whole
 * @route sfp-transaction: rfc ABAP4_CALL_TRANSACTION; when copy, create and delete of a classic form
 * @route class-read: temporary-class; when read of a classic form's active version where the RFC read leaves it
 * @route temporary-class: temporary-class writes; when update of a classic form's layouts
 * @kind onprem
 * @tables FPCONTEXT, FPINTERFACE, FPLAYOUTT
 * @set compact
 * @group workaround
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  sql: (statement, rows) => ['HandlerGetData', { sql_query: statement, max_rows: rows, detail: 'medium' }],
  find: (form) => ['HandlerSearch', { action: 'search_object', query: form, object_type: FORM_TYPE, detail: 'full' }],
  part: (form, part, version) => ['HandlerRead', { object_type: 'ADOBE_FORM', object_name: form, part, version }],
  activateForm: (form) => ['HandlerWrite', { action: 'activate', object_type: 'ADOBE_FORM', object_name: form }],
  /** Deletes a new form under a lock it takes; the delete ends the lock, a refused one releases it. */
  removeForm: async (form, transport) => {
    const named = { object_type: 'ADOBE_FORM', object_name: form };
    const { lock_handle } = await call(['HandlerWrite', { action: 'lock', ...named }]);
    try {
      await call(['HandlerWrite', { action: 'delete', ...named, lock_handle, ...(transport === undefined ? {} : { transport_request: transport }) }]);
    } catch (error) {
      try {
        await call(['HandlerWrite', { action: 'unlock', ...named, lock_handle }]);
      } catch (unlocking) {
        throw new Error(`${wordsOf(error)}; the lock of ${form} was not released: ${wordsOf(unlocking)}`);
      }
      throw error;
    }
  },
  /** Creates a new form, writes what was given of it, and activates it when asked. */
  createForm: async (form, given) => {
    await call([
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'ADOBE_FORM',
        object_name: form,
        package_name: given.package,
        description: given.description,
        ...versionOf(given),
        ...(given.transport === undefined ? {} : { transport_request: given.transport }),
      },
    ]);
    try {
      if (given.dataProvider !== undefined || given.layout !== undefined) await writeParts(form, given);
      if (given.activate) await call(TOOLS.activateForm(form));
    } catch (error) {
      throw new Error(`the form ${form} was created; then: ${wordsOf(error)}`);
    }
  },
  /** Writes a new form's data provider and layout, and activates it when asked. */
  updateForm: async (form, given) => {
    await writeParts(form, given);
    if (given.activate) await call(TOOLS.activateForm(form));
  },
  create: (className, pkg, description) => ['HandlerWrite', { action: 'create', object_type: 'CLASS', object_name: className, package_name: pkg, description, final: true }],
  /** Writes the class's source under a lock it takes and releases (HandlerWrite's update takes a lock handle). */
  write: (className, source) => underLock('CLASS', className, (lock) => call(['HandlerWrite', { action: 'update', object_type: 'CLASS', object_name: className, source_code: source, ...lock }])),
  activate: (className) => ['HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className }],
  run: (className) => ['HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className }],
  remove: (className) => ['HandlerWrite', { action: 'delete', object_type: 'CLASS', object_name: className }],
};

/** The SQL read, as an unread fact names it. */
const SQL_TOOL = 'HandlerGetData';

/** The type the repository search filters forms by. */
const FORM_TYPE = 'SFPF/5F';

/** The language version argument of a create, where one was given. */
const versionOf = (given) => (given.languageVersion === undefined ? {} : { abap_language_version: given.languageVersion });

/** Runs `work` under a lock of the object it takes and releases; a failed write is told before a failed release. */
async function underLock(objectType, name, work) {
  const locked = await call(['HandlerWrite', { action: 'lock', object_type: objectType, object_name: name }]);
  const lock = { lock_handle: locked.lock_handle };
  let failure;
  try {
    await work(lock);
  } catch (error) {
    failure = error;
  }
  try {
    await call(['HandlerWrite', { action: 'unlock', object_type: objectType, object_name: name, ...lock }]);
  } catch (error) {
    if (failure === undefined) throw error;
  }
  if (failure !== undefined) throw failure;
}

/** Whether a form's metadata document is of an inactive version: with none, SAP answers the active one. */
function inactiveMetadata(metadata) {
  const mark = 'adtcore:version="';
  const at = metadata.indexOf(mark);
  if (at === -1) throw new Error('the metadata of the form names no version; nothing was written');
  return metadata.startsWith('inactive"', at + mark.length);
}

/**
 * Writes a new form's parts in the one order SAP keeps them, under one
 * lock: the metadata as read, which opens an inactive version where the
 * form has none; the layout (with a data provider alone, the one the form
 * holds); the data provider.
 */
async function writeParts(form, given) {
  const read = async (part, version) => (await call(TOOLS.part(form, part, version)))[part];
  const transport = given.transport === undefined ? {} : { transport_request: given.transport };
  await underLock('ADOBE_FORM', form, async (lock) => {
    const metadata = await read('metadata', 'inactive');
    const opened = inactiveMetadata(metadata);
    const layout = given.layout ?? (await read('layout', opened ? 'inactive' : 'active')) ?? undefined;
    const update = (part, content) => call(['HandlerWrite', { action: 'update', object_type: 'ADOBE_FORM', object_name: form, part, ...content, ...transport, ...lock }]);
    if (!opened) await update('metadata', { source_code: metadata });
    if (layout !== undefined) await update('layout', { layout });
    if (given.dataProvider !== undefined) await update('source', { data_provider: given.dataProvider });
  });
}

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

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call([tool, input], key) {
  const answer = await mcp.call(tool, input, { session: key ?? 0 });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    return structured.data;
  }
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : { output: text };
}

/** The routes this run took, each once, in the order taken. */
const routes = [];
function took(route) {
  if (!routes.includes(route)) routes.push(route);
}

// ---- the request ---------------------------------------------------------------

/** Whether `text` holds only upper-case letters, digits, `_` and `/`, at most `most`, and is not empty. */
function plainName(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/') return false;
  }
  return true;
}

/** The repository name in argument `argument`, upper case, or the error naming it. */
function nameIn(argument) {
  const name = String(args[argument] ?? '').trim().toUpperCase();
  if (!plainName(name, 30)) throw new Error(`${argument} must be a name: letters, digits, _ and /, at most 30`);
  return name;
}

/** The arguments each action takes beside action and name; any other is refused, not passed over. */
const TAKES = {
  read: ['version'],
  copy: ['source', 'package', 'activate'],
  create: ['kind', 'package', 'description', 'interface', 'data_provider', 'layout', 'abap_language_version', 'transport', 'activate'],
  update: ['data_provider', 'layout', 'layouts', 'transport', 'activate'],
  activate: [],
  delete: ['transport'],
};

/** Refuses the arguments given that `taken` does not hold, `where` naming the case. */
function onlyArguments(taken, where) {
  const others = Object.keys(args).filter((each) => args[each] !== undefined && each !== 'action' && each !== 'name' && !taken.includes(each));
  if (others.length > 0) throw new Error(`${where} takes no ${others.join(', ')}; nothing was done`);
}

const action = String(args.action ?? '');
if (!Object.hasOwn(TAKES, action)) throw new Error(`action must be one of ${Object.keys(TAKES).join(', ')}`);
onlyArguments(TAKES[action], action);
const name = nameIn('name');
const activating = args.activate === true;

/** The local package, the one the classic form's writes are measured for. */
const LOCAL = '$TMP';

/** Where a temporary class may be created and under which name: the server's rule. */
const temporary = mcp.temporaryObjects;

const READ_MODULE = 'SVRS_GET_VERSION_SFPF_40';
const READ_INTERFACE_MODULE = 'SVRS_GET_VERSION_SFPI_40';
const TRANSACTION_MODULE = 'ABAP4_CALL_TRANSACTION';

/** Whether the run can call `module`: an RFC connection whose allow list holds it. */
const callable = (module) => mcp.rfc.connected && mcp.rfc.modules.includes(module);

/** Why `module` cannot be called, in words. */
function rfcWhy(module) {
  return mcp.rfc.connected ? `${module} is not on the RFC destination's allow list` : `the run's connection is no RFC one, so ${module} cannot be called`;
}

/** How the route of `module` is opened. */
function rfcHow(module) {
  return mcp.rfc.connected ? `${module} on the RFC destination's allow list` : `an RFC destination with ${module} on its allow list`;
}

/** Refuses a write of a classic form that needs transaction SFP where the run cannot run it. */
function needTransaction() {
  if (!callable(TRANSACTION_MODULE)) {
    throw new Error(`${action} of a classic form runs transaction SFP over RFC, and ${rfcWhy(TRANSACTION_MODULE)}: it needs ${rfcHow(TRANSACTION_MODULE)}; nothing was done`);
  }
}

/** Refuses a write through the tools where the server's set does not write. */
function needWrites(what) {
  if (!mcp.writes) throw new Error(`${what} needs a server whose set writes (--set rw); nothing was done`);
}

/** Refuses a classic form's write outside the local package. */
function needLocal(pkg) {
  if (pkg !== LOCAL) {
    throw new Error(`${action} of a classic form is served for the package ${LOCAL} alone, and this one is ${pkg === '' ? 'not known' : pkg}: a transportable package asks for a request on a screen this script does not answer. Use transaction SFP; nothing was done`);
  }
}

// ---- which form ------------------------------------------------------------------

/** Where the search says a form opens: the ADT form editor, or SAP GUI. */
const ADT_FORMS = '/sap/bc/adt/formobjects/';
const SAP_GUI_OBJECTS = '/sap/bc/adt/vit/';

/** The form `form` as the repository search knows it — its kind and package — or undefined where there is none. */
async function find(form) {
  took('adt');
  const answer = await call(TOOLS.find(form));
  if (!Array.isArray(answer.items)) throw new Error('the repository search answered in a shape this script does not read; nothing is known of the form');
  const hit = answer.items.find((each) => String(each.object_name).toUpperCase() === form);
  if (hit === undefined) return undefined;
  const uri = String(hit.uri ?? '');
  const kind = uri.startsWith(ADT_FORMS) ? 'new' : uri.startsWith(SAP_GUI_OBJECTS) ? 'classic' : undefined;
  if (kind === undefined) throw new Error(`the repository search does not tell whether ${form} is a new or a classic form`);
  return { kind, package: String(hit.package ?? '') };
}

/** The form `form`, which must exist. */
async function existing(form) {
  const found = await find(form);
  if (found === undefined) throw new Error(`the repository search finds no Adobe form ${form}; nothing was done`);
  return found;
}

/** Refuses a name that is taken: a copy and a create overwrite nothing. */
async function needFree(form) {
  if ((await find(form)) !== undefined) throw new Error(`the Adobe form ${form} exists; ${action} overwrites none, nothing was done`);
}

// ---- transaction SFP over RFC ---------------------------------------------------------

/** A screen of the transaction and the fields put on it. */
const screen = (program, dynpro, fields) => [{ PROGRAM: program, DYNPRO: dynpro, DYNBEGIN: 'X' }, ...Object.entries(fields).map(([field, value]) => ({ FNAM: field, FVAL: value }))];

/** SFP's first screen with the form named and the function `code`. */
const start = (form, code) => screen('SAPLFPUIFB', '1000', { D_FORM_RADIO: 'X', D_INTERFACE_RADIO: '', D_FORM_NAME: form, BDC_OKCODE: code });

/** The package popup's answer: a local object. */
const AS_LOCAL = screen('SAPLSTRD', '0100', { BDC_OKCODE: '=TEMP' });

/**
 * Runs SFP over `screens` in the background and answers the messages it
 * gave, each by type, class and number: a good run ends with SUBRC 1001 as
 * a stopped one does, so the caller reads the form back to judge it.
 */
async function transaction(screens) {
  took('sfp-transaction');
  const outputs = await mcp.rfcCall(TRANSACTION_MODULE, { TCODE: 'SFP', MODE_VAL: 'N', UPDATE_VAL: 'S', USING_TAB: screens });
  const part = (value) => String(value ?? '').trim();
  const messages = (outputs.MESS_TAB ?? []).map((each) => {
    const values = [each.MSGV1, each.MSGV2, each.MSGV3, each.MSGV4].map(part).filter((value) => value !== '');
    return `${part(each.MSGTYP)} ${part(each.MSGID)}(${part(each.MSGNR)})${values.length === 0 ? '' : ` ${values.join(', ')}`}`;
  });
  return messages.length === 0 ? 'it gave no message' : `its messages: ${messages.join('; ')}`;
}

/** The form a copy or a create made, read back: classic and local, or the error with what SFP said. */
async function made(form, said) {
  const found = await find(form);
  if (found === undefined) throw new Error(`transaction SFP did not make ${form}: the repository search does not find it; ${said}`);
  if (found.kind !== 'classic' || found.package !== LOCAL) throw new Error(`transaction SFP made ${form} as a ${found.kind} form in package ${found.package}, not a classic one in ${LOCAL}; ${said}`);
  return found;
}

// ---- the SQL read ----------------------------------------------------------------

/** The rows of an SQL read, or `refused` with the words where it answered none. */
async function sqlRows(statement) {
  const [tool, input] = TOOLS.sql(statement, 1000);
  let answer;
  try {
    answer = await call([tool, input]);
  } catch (error) {
    return { refused: wordsOf(error) };
  }
  took('sql');
  return { rows: answer.rows ?? [] };
}

/** A field of an SQL row, as text without its trailing blanks. */
function cell(row, field) {
  return String(row?.[field] ?? row?.[field.toLowerCase()] ?? '').trimEnd();
}

// ---- bytes -----------------------------------------------------------------------

/** `text` as the base64 of its UTF-8 bytes. */
function base64Of(text) {
  const encoded = encodeURIComponent(text);
  let bytes = '';
  for (let at = 0; at < encoded.length; at += 1) {
    if (encoded[at] === '%') {
      bytes += String.fromCharCode(Number.parseInt(encoded.slice(at + 1, at + 3), 16));
      at += 2;
    } else {
      bytes += encoded[at];
    }
  }
  return btoa(bytes);
}

/** The text of `bytes` (one character each) read as UTF-8; throws where they are none. */
function utf8Of(bytes) {
  const parts = [];
  for (let at = 0; at < bytes.length; at += 1) parts.push(`%${bytes.charCodeAt(at).toString(16).padStart(2, '0')}`);
  return decodeURIComponent(parts.join(''));
}

/** The bytes of a base64 text that may be broken into lines. */
const bytesOf = (base64) => atob(base64.split('\r').join('').split('\n').join(''));

// ---- a classic form, whole, over RFC ----------------------------------------------------

/** `text` with XML's five named entities read. */
const unescaped = (text) => text.split('&lt;').join('<').split('&gt;').join('>').split('&quot;').join('"').split('&apos;').join("'").split('&amp;').join('&');

/** The text of the first element `tag` in `xml`; empty for an empty or absent one. */
function elementText(xml, tag) {
  const open = `<${tag}>`;
  const from = xml.indexOf(open);
  if (from === -1) return '';
  const to = xml.indexOf(`</${tag}>`, from);
  return to === -1 ? '' : xml.slice(from + open.length, to);
}

/** Every element `tag` of `xml` that is not empty: its content. */
function elements(xml, tag) {
  return xml
    .split(`<${tag}>`)
    .slice(1)
    .map((each) => each.slice(0, each.indexOf(`</${tag}>`)));
}

/** The bytes `module` answers over RFC for the active version of `name`: its rows' `field`, each to its length. */
async function versionOver(module, name, field) {
  let outputs;
  try {
    outputs = await mcp.rfcCall(module, { OBJECT_NAME: name, VERSNO: '00000' });
  } catch (error) {
    if (error?.key === 'NO_VERSION') throw new Error(`${name} has no active version; read it with version inactive`);
    throw error;
  }
  took('rfc-read');
  return (outputs.RDATA_TAB ?? []).map((row) => atob(row[field].$base64).slice(0, Number(row.LENGTH))).join('');
}

/** The form's data from the bytes of its active version, as SAP's version read answers it. */
function wholeOf(form, bytes) {
  const xml = utf8Of(bytes);
  const layouts = [];
  let document = xml;
  for (const row of elements(xml, 'FPLAYOUTT')) {
    const held = elementText(row, 'LAYOUT');
    if (held === '') continue;
    layouts.push({ language: elementText(row, 'LANGUAGE'), layout: utf8Of(bytesOf(held)) });
    document = document.split(held).join('');
  }
  if (layouts.length === 0 && !xml.includes('<LAYOUTT/>') && !xml.includes('<LAYOUTT></LAYOUTT>')) {
    throw new Error(`${READ_MODULE} answered ${form} in a shape this script does not read`);
  }
  const descriptions = {};
  for (const row of elements(xml, 'FPCONTEXTT')) {
    // A row with an ID is a text of a context node: it stays in the document.
    if (elementText(row, 'ID') === '') descriptions[elementText(row, 'LANGUAGE')] = unescaped(elementText(row, 'TEXT'));
  }
  return { interface: unescaped(elementText(xml, 'INTERFACE')), descriptions, layouts, document };
}

/**
 * The class that calls SAP's version reads where the run's RFC does not:
 * of the interface of `form`, and of the form too where `withForm`. A line
 * per row: F or I, the row's length and its bytes in base64; NONE and what
 * has no active version.
 */
function readClass(helper, form, withForm) {
  const id = helper.toLowerCase();
  const read = (word, module, type, field, name) => [
    `    DATA ${field}s TYPE STANDARD TABLE OF ${type}.`,
    `    CALL FUNCTION '${module}'`,
    `      EXPORTING object_name = CONV vrsd-objname( ${name} ) versno = '00000'`,
    `      TABLES rdata_tab = ${field}s`,
    '      EXCEPTIONS OTHERS = 4.',
    `    IF sy-subrc <> 0. out->write( |${MARK}NONE ${word}| ). ENDIF.`,
    `    LOOP AT ${field}s ASSIGNING FIELD-SYMBOL(<${field}>).`,
    `      out->write( |${MARK}${word} { <${field}>-length } { cl_http_utility=>encode_x_base64( CONV xstring( <${field}>-${field} ) ) }| ).`,
    '    ENDLOOP.',
  ];
  return [
    `CLASS ${id} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    `CLASS ${id} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    ...(withForm ? read('F', READ_MODULE, 'sfpversformr', 'form', `'${form}'`) : []),
    `    SELECT SINGLE interface FROM fpcontext WHERE name = '${form}' AND state = 'A' INTO @DATA(name).`,
    ...read('I', READ_INTERFACE_MODULE, 'sfpversinterfacer', 'interface', 'name'),
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The bytes the temporary class reads: `form` where asked, `interface`; each undefined where it has no active version. */
async function readInClass(form, withForm) {
  const helper = className('AFR');
  const ran = await inClass(helper, readClass(helper, form, withForm), 'Temporary: reads a form', 'class-read');
  if (ran.failed !== undefined) return { failed: ran.failed, facts: ran.facts };
  const lines = marked(ran.output);
  if (!lines.includes('END')) return { failed: `the temporary class did not end its answer${ran.left}`, facts: ran.facts };
  const bytes = (word) => {
    const rows = lines.filter((line) => line.startsWith(`${word} `)).map((line) => line.split(' '));
    return rows.length === 0 ? undefined : rows.map(([, length, held]) => atob(held).slice(0, Number(length))).join('');
  };
  return { form: bytes('F'), interface: bytes('I'), facts: ran.facts };
}

/**
 * A classic form's active version, whole, with its interface: each by SAP's
 * version read over RFC where the destination allows it, else by the
 * temporary class. Where neither serves the form: its part through ADT.
 */
async function readActive(form) {
  const overRfc = callable(READ_MODULE);
  const helped = temporary.allowed && !(overRfc && callable(READ_INTERFACE_MODULE)) ? await readInClass(form, !overRfc) : undefined;
  const facts = helped?.facts ?? {};
  if (!overRfc && (helped === undefined || helped.failed !== undefined)) {
    const part = await readPart(form, 'active');
    return { ...part, facts, unread: [...part.unread, ...(helped === undefined ? [] : [{ what: 'the form by a temporary class', why: helped.failed }])] };
  }
  const bytes = overRfc ? await versionOver(READ_MODULE, form, 'FORM') : helped.form;
  if (bytes === undefined) throw new Error(`${form} has no active version; read it with version inactive`);
  const data = wholeOf(form, bytes);
  const unread = [];
  const missing = (why, how) => unread.push({ what: `the interface ${data.interface}: its parameters, global data and code`, why, ...(how === undefined ? {} : { how }) });
  if (data.interface !== '') {
    try {
      const held = callable(READ_INTERFACE_MODULE) ? await versionOver(READ_INTERFACE_MODULE, data.interface, 'INTERFACE') : helped?.interface;
      if (held !== undefined) data.interface_document = utf8Of(held);
      else if (helped === undefined) missing(rfcWhy(READ_INTERFACE_MODULE), `${rfcHow(READ_INTERFACE_MODULE)}, or a server that allows temporary objects (--allow-workaround)`);
      else missing(helped.failed ?? 'SAP answers no active version of it');
    } catch (error) {
      missing(wordsOf(error));
    }
  }
  return { unread, facts, languages: data.layouts.map((each) => each.language), data };
}

/** A classic form in part: the layout ADT answers, and its interface and layout languages where the SQL read is served; what is left, in unread. */
async function readPart(form, version) {
  const { layout } = await call(TOOLS.part(form, 'layout', version));
  const state = version === 'active' ? 'A' : 'I';
  const context = await sqlRows(`SELECT interface FROM fpcontext WHERE name = '${form}' AND state = '${state}'`);
  const held = context.refused === undefined ? await sqlRows(`SELECT language FROM fplayoutt WHERE name = '${form}' AND state = '${state}'`) : context;
  const languages = held.rows?.map((row) => cell(row, 'LANGUAGE'));
  const several = languages === undefined ? "the form's layouts in other languages, if it has any" : languages.length > 1 ? `${languages.length - 1} of the form's ${languages.length} layouts (${languages.join(', ')}; ADT names no language for the one it answers)` : undefined;
  const what = [...(several === undefined ? [] : [several]), "the form's context", 'its descriptions', ...(context.refused === undefined ? [] : ["its interface's name"])];
  const whole =
    version === 'active'
      ? { why: `ADT answers one layout of a classic form, and ${rfcWhy(READ_MODULE)}`, how: `${rfcHow(READ_MODULE)}, or a server that allows temporary objects (--allow-workaround)` }
      : { why: `ADT answers one layout of a classic form, and ${READ_MODULE} reads the active version alone`, how: 'activate the form and read its active version' };
  const unread = [{ what: what.join('; '), ...whole }];
  if (context.refused !== undefined) unread.push({ what: "the form's interface and layout languages by the SQL read", why: context.refused, how: `${SQL_TOOL}: start the server with --enable-data-tools` });
  return {
    unread,
    languages,
    data: { ...(context.refused === undefined ? { interface: cell(context.rows[0], 'INTERFACE') } : {}), layouts: layout === null || layout === undefined ? [] : [{ layout }] },
  };
}

// ---- the layouts of a classic form, by a temporary class ----------------------------------

/** A class name that says what it is, unlikely to meet another's: 8 hex digits. */
function className(kind) {
  let suffix = '';
  for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
  return `${temporary.prefix}${kind}_${suffix}`;
}

/**
 * Creates the class `helper` with `source`, activates and runs it, and
 * answers its console output; deletes the class at the end, also when a
 * step failed; `route` is the route the run takes by it. It answers `{ output, facts }` or `{ failed, facts }`,
 * `failed` the words of the failed step and of what became of the class.
 */
async function inClass(helper, source, description, route) {
  took(route);
  let created = false;
  let createFailed = false;
  let failure;
  let output;
  try {
    try {
      await call(TOOLS.create(helper, temporary.package, description));
    } catch (error) {
      // A create may have written the class and still answered an error: the delete below is tried all the same.
      createFailed = true;
      throw error;
    }
    created = true;
    await TOOLS.write(helper, source);
    await call(TOOLS.activate(helper));
    const ran = await call(TOOLS.run(helper));
    output = String(ran.output ?? '');
  } catch (error) {
    failure = error;
  }
  // The class goes, whatever happened above.
  let deleteFailure;
  if (created || createFailed) {
    try {
      await call(TOOLS.remove(helper));
    } catch (error) {
      deleteFailure = error;
    }
  }
  const deleteWords = deleteFailure === undefined ? undefined : created ? wordsOf(deleteFailure) : `after the failed create: ${wordsOf(deleteFailure)}`;
  const facts = { class_name: helper, ...(deleteWords === undefined ? { class_deleted: true } : { class_deleted: false, class_delete_failed: deleteWords }) };
  const left = deleteWords === undefined ? '' : `; the temporary class ${helper} could not be deleted: ${deleteWords}`;
  if (failure !== undefined) return { failed: `the temporary class failed: ${wordsOf(failure)}${left}`, facts, left };
  return { output, facts, left };
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'AFL:';

/** The lines the class wrote in `output`, without their marker. */
const marked = (output) =>
  output
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.startsWith(MARK))
    .map((line) => line.slice(MARK.length));

/** `text` as statements that append it to the string `b64`, in literals of 200 characters. */
function appended(text) {
  const lines = [];
  for (let at = 0; at < text.length; at += 200) lines.push(`    b64 = b64 && \`${text.slice(at, at + 200)}\`.`);
  return lines;
}

/**
 * The class that replaces the layouts `given` of `form`: it writes nothing
 * where the form has layouts and none in a language asked for; each
 * language is loaded for change (SAP's authorization check and lock),
 * replaced, saved and freed before the next, all in one unit of work; an
 * error takes everything back. It then reads the inactive layouts from the
 * database: a line per language with its length and whether it is the one
 * given.
 */
function layoutClass(helper, form, given) {
  const id = helper.toLowerCase();
  return [
    `CLASS ${id} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS put IMPORTING language TYPE spras layout TYPE xstring RAISING cx_static_check.',
    ...given.map((_, at) => `    METHODS layout_${at + 1} RETURNING VALUE(result) TYPE xstring.`),
    'ENDCLASS.',
    '',
    `CLASS ${id} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    `    SELECT DISTINCT language FROM fplayoutt WHERE name = '${form}' INTO TABLE @DATA(held).`,
    '    DATA missing TYPE string.',
    ...given.map((each) => `    IF held IS NOT INITIAL AND NOT line_exists( held[ language = '${each.language}' ] ). missing = missing && ' ${each.language}'. ENDIF.`),
    '    IF missing IS NOT INITIAL.',
    `      out->write( |${MARK}MISSING{ missing }| ).`,
    '      RETURN.',
    '    ENDIF.',
    '    TRY.',
    ...given.map((each, at) => `        put( language = '${each.language}' layout = layout_${at + 1}( ) ).`),
    '        COMMIT WORK AND WAIT.',
    '      CATCH cx_root INTO DATA(error).',
    '        ROLLBACK WORK.',
    '        DATA(words) = error->get_text( ).',
    '        IF error->previous IS BOUND.',
    '          words = |{ words } { error->previous->get_text( ) }|.',
    '        ENDIF.',
    `        out->write( |${MARK}ERROR { cl_abap_classdescr=>get_class_name( error ) } { words }| ).`,
    '        RETURN.',
    '    ENDTRY.',
    `    SELECT language, layout FROM fplayoutt WHERE name = '${form}' AND state = 'I' INTO TABLE @DATA(rows).`,
    '    LOOP AT rows INTO DATA(row).',
    '      DATA(verdict) = `LEFT`.',
    '      CASE row-language.',
    ...given.flatMap((each, at) => [`        WHEN '${each.language}'.`, `          verdict = COND string( WHEN row-layout = layout_${at + 1}( ) THEN \`SAME\` ELSE \`OTHER\` ).`]),
    '      ENDCASE.',
    `      out->write( |${MARK}{ verdict } { row-language }| ).`,
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    '',
    '  METHOD put.',
    '    DATA form TYPE REF TO if_fp_form.',
    `    DATA(workbench) = cl_fp_wb_form=>load( i_name = '${form}' i_mode = if_fp_wb_object=>c_mode_write i_language = language i_suppress_language_check = 'X' ).`,
    '    TRY.',
    '        form ?= workbench->get_object( ).',
    '        form->get_layout( )->set_layout_data( i_layout_data = layout i_set_xliff_ids = abap_false ).',
    '        workbench->save( ).',
    '      CLEANUP.',
    '        TRY.',
    '            workbench->free( ).',
    '          CATCH cx_root ##NO_HANDLER ##CATCH_ALL.',
    '        ENDTRY.',
    '    ENDTRY.',
    '    workbench->free( ).',
    '  ENDMETHOD.',
    ...given.flatMap((each, at) => [
      '',
      `  METHOD layout_${at + 1}.`,
      '    DATA b64 TYPE string.',
      ...appended(base64Of(each.layout)),
      '    result = cl_http_utility=>if_http_utility~decode_x_base64( b64 ).',
      '  ENDMETHOD.',
    ]),
    'ENDCLASS.',
  ].join('\n');
}

/** Replaces the layouts `given` of the classic form `form`; answers the languages written and those left, and the class's facts. */
async function writeLayouts(form, given) {
  const helper = className('AFL');
  const ran = await inClass(helper, layoutClass(helper, form, given), 'Temporary: writes a form layout', 'temporary-class');
  if (ran.failed !== undefined) throw new Error(`${ran.failed}; whether the layouts of ${form} were written is not known: read the form`);
  const lines = marked(ran.output);
  const after = (word) => lines.filter((line) => line.startsWith(`${word} `)).map((line) => line.slice(word.length + 1));
  const missing = after('MISSING');
  if (missing.length > 0) throw new Error(`${form} has no layout in the language ${missing.join(' ').split(' ').join(', ')}: this script replaces a layout, and adds none in another language beside those the form has; nothing was written${ran.left}`);
  const errors = after('ERROR');
  if (errors.length > 0) throw new Error(`SAP refused the layouts of ${form}: ${errors.join('; ')}; everything was taken back, nothing was written${ran.left}`);
  if (!lines.includes('END')) throw new Error(`the temporary class did not end its answer; whether the layouts of ${form} were written is not known: read the form${ran.left}`);
  const written = after('SAME');
  const other = given.map((each) => each.language).filter((language) => !written.includes(language));
  if (other.length > 0) throw new Error(`SAP saved ${form} and does not hold the layout given in the language ${other.join(', ')}: read the form${ran.left}`);
  return { written, left: after('LEFT'), facts: ran.facts };
}

/** The layouts of an update of a classic form: one per language, each a document. */
function layoutsGiven() {
  const given = args.layouts ?? [];
  if (given.length === 0) throw new Error('update of a classic form needs layouts, each { language, layout }: ADT names no other part of it this script writes; nothing was done');
  const seen = [];
  for (const [at, each] of given.entries()) {
    const language = String(each.language).trim().toUpperCase();
    if (!plainName(language, 1) || language === '_' || language === '/') throw new Error(`layouts[${at}]: language must be SAP's language key, one letter or digit`);
    if (seen.some((other) => other.language === language)) throw new Error(`layouts[${at}]: the language ${language} is given twice`);
    // SAP saves any text as a classic form's layout.
    if (!String(each.layout).trim().startsWith('<')) throw new Error(`layouts[${at}]: layout must be the whole XDP document; nothing was done`);
    seen.push({ language, layout: String(each.layout) });
  }
  return seen;
}

// ---- the answer --------------------------------------------------------------------

function answered(found, { unread = [], ...facts }, data = {}) {
  return { summary: { ...(unread.length > 0 ? { unread } : {}), action, name, kind: found.kind, package: found.package, routes, ...facts }, data };
}

/** Activates the form after a write that ended well; a failure says the write stands. */
async function activateAfter(done) {
  if (!activating) return {};
  try {
    await call(TOOLS.activateForm(name));
  } catch (error) {
    throw new Error(`the form ${name} was ${done} and not activated: ${wordsOf(error)}`);
  }
  return { activated: true };
}

// ---- the actions --------------------------------------------------------------------

if (action === 'read') {
  const version = args.version ?? 'active';
  const found = await existing(name);
  if (found.kind === 'classic') {
    const { unread, facts, languages, data } = version === 'active' ? await readActive(name) : await readPart(name, version);
    return answered(found, { unread, version, ...(languages === undefined ? {} : { languages }), ...facts }, data);
  }
  const source = JSON.parse((await call(TOOLS.part(name, 'source', version))).source);
  const { layout } = await call(TOOLS.part(name, 'layout', version));
  const data = { source, layout: layout ?? null };
  const unread = [];
  if (String(source.generalInformation?.dataprovider ?? '') !== '') {
    try {
      data.schema = (await call(TOOLS.part(name, 'schema', version))).schema;
    } catch (error) {
      unread.push({ what: "the schema of the form's data provider", why: wordsOf(error) });
    }
  }
  return answered(found, { unread, version }, data);
}

if (action === 'copy') {
  const source = nameIn('source');
  needLocal(String(args.package ?? '').trim().toUpperCase());
  needTransaction();
  if (activating) needWrites('activate');
  const from = await existing(source);
  if (from.kind !== 'classic') throw new Error(`${source} is a new form, which SFP does not copy: read it, and create ${name} with its data provider and layout; nothing was done`);
  await needFree(name);
  const said = await transaction([...start(source, '=WB_COPY'), ...screen('SAPLFPUIFB', '1200', { D_FORM_NAME: name, BDC_OKCODE: '=FB_GO_ON' }), ...AS_LOCAL]);
  const found = await made(name, said);
  return answered(found, { source, ...(await activateAfter('copied')) });
}

if (action === 'create') {
  const { kind } = args;
  if (kind !== 'new' && kind !== 'classic') throw new Error('create: kind must be new or classic');
  const pkg = String(args.package ?? '').trim().toUpperCase();
  const description = String(args.description ?? '').trim();
  if (pkg === '') throw new Error('create: give package');
  if (description === '') throw new Error('create: give description');
  if (kind === 'new') {
    onlyArguments(
      TAKES.create.filter((each) => each !== 'interface'),
      'create of a new form',
    );
    if (activating && args.layout === undefined) throw new Error('create: a form activates only with a layout: give layout, or leave activate out; nothing was done');
    needWrites('create of a new form');
    await needFree(name);
    await TOOLS.createForm(name, {
      package: pkg,
      description,
      languageVersion: args.abap_language_version,
      dataProvider: args.data_provider,
      layout: args.layout,
      transport: args.transport,
      activate: activating,
    });
    return answered(await existing(name), activating ? { activated: true } : {});
  }
  onlyArguments(['kind', 'package', 'description', 'interface'], 'create of a classic form');
  if ([...description].length > 60) throw new Error("create: a classic form's description has at most 60 characters; nothing was done");
  const contract = nameIn('interface');
  needLocal(pkg);
  needTransaction();
  await needFree(name);
  const read = await sqlRows(`SELECT interface_type FROM fpinterface WHERE name = '${contract}' AND state = 'A'`);
  if (read.refused !== undefined) {
    throw new Error(`create of a classic form needs the type of its interface, which only the SQL read tells (${SQL_TOOL}: start the server with --enable-data-tools): SFP ends in a short dump with an interface of the dictionary. It was refused: ${read.refused}; nothing was done`);
  }
  if (read.rows.length === 0) throw new Error(`there is no active form interface ${contract}; nothing was done`);
  if (cell(read.rows[0], 'INTERFACE_TYPE') !== 'X') {
    throw new Error(`the interface ${contract} is not of the type XML schema: SFP creates a form with it only on screen, and ends in a short dump in the background. Copy a classic form that has this interface instead; nothing was done`);
  }
  const said = await transaction([
    ...start(name, '=WB_CREATE'),
    ...screen('SAPLFPUIFB', '1100', { D_FORM_NAME: name, D_DESCRIPTION: description, D_INTERFACE_NAME: contract, BDC_OKCODE: '=WB_SAVE' }),
    ...AS_LOCAL,
    ...screen('SAPLFPUIFB', '2000', { BDC_OKCODE: '=WB_BACK' }),
  ]);
  return answered(await made(name, said), { interface: contract });
}

if (action === 'update') {
  const found = await existing(name);
  if (found.kind === 'new') {
    onlyArguments(
      TAKES.update.filter((each) => each !== 'layouts'),
      'update of a new form',
    );
    if (args.data_provider === undefined && args.layout === undefined) throw new Error('update: give data_provider or layout; nothing was done');
    needWrites('update of a new form');
    await TOOLS.updateForm(name, { dataProvider: args.data_provider, layout: args.layout, transport: args.transport, activate: activating });
    const written = [...(args.data_provider === undefined ? [] : ['data_provider']), ...(args.layout === undefined ? [] : ['layout'])];
    return answered(found, { written, ...(activating ? { activated: true } : {}) });
  }
  onlyArguments(['layouts', 'activate'], 'update of a classic form');
  const given = layoutsGiven();
  needLocal(found.package);
  if (!temporary.allowed) {
    throw new Error(
      `update of a classic form's layout goes by a temporary class alone, and ${temporary.refused === 'abap-cloud' ? 'ABAP Cloud has no local package for one' : 'the server allows no temporary objects: start it with --allow-workaround'}; nothing was done`,
    );
  }
  if (activating) needWrites('activate');
  const { written, left, facts } = await writeLayouts(name, given);
  return answered(found, { written, left, ...facts, ...(await activateAfter('changed')) });
}

if (action === 'activate') {
  needWrites('activate');
  const found = await existing(name);
  await call(TOOLS.activateForm(name));
  return answered(found, { activated: true });
}

const found = await existing(name);
if (found.kind === 'new') {
  needWrites('delete of a new form');
  await TOOLS.removeForm(name, args.transport);
  if ((await find(name)) !== undefined) throw new Error(`the delete was answered, and the repository search still finds ${name}`);
  return answered(found, { deleted: true });
}
onlyArguments([], 'delete of a classic form');
needLocal(found.package);
needTransaction();
const said = await transaction([...start(name, '=WB_DELETE'), ...screen('SAPLSPO1', '0500', { BDC_OKCODE: '=OPT1' })]);
if ((await find(name)) !== undefined) throw new Error(`transaction SFP did not delete ${name}: the repository search still finds it; ${said}`);
return answered(found, { deleted: true });
