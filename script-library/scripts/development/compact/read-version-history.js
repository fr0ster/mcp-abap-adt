/**
 * @summary Reads the version history ADT does not serve (a data element, a
 * domain, a package, a view, a message class, a class enhancement, …) with
 * the version function modules: SVRS_GET_VERSION_DIRECTORY_46 lists the
 * versions and, when asked, SVRS_GET_REPS_FROM_OBJECT reads one version's
 * code (a program include, REPS; for a class enhancement, ENHO, its two
 * includes). An older version of a class enhancement is read with
 * SVRS_GET_VERSION_ENHO_40 (whether it differs from the active one) and the
 * enhancement API (its method bodies). It runs the function modules directly
 * where a tool runs a function module; where none does — and for an older
 * class enhancement version, whose stored data only ABAP reads — through a
 * temporary helper class it creates, runs and deletes at the end, also when
 * a step failed. The executable form of the version-history workaround.
 * @arg name string The object's name as the version directory (VRSD) keeps it: a program include padded with = as SAP pads it, a class enhancement by its own name.
 * @arg type string The version object type (VRSD-OBJTYPE): DTED data element, DOMD domain, DEVC package, VIED view, TABD table, MSAD message class, MESS message, ENHO enhancement implementation, REPS program or include source; DTEL, DOMA, VIEW, TABL and MSAG are taken for theirs.
 * @arg [version] number A version to read the code of (0 or 'active': the active one): only for REPS and ENHO, the types whose code SVRS answers as source lines.
 * @arg [package] string The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { name, type, versions: [{ version, request, author, date, time }], note?, code?: [{ include, version, lines } or { include, version, missing }], same_as_active?, route, class_name?, deleted? }: the versions as the directory lists them (0 the active one), with a plain note when there is none; same_as_active, for an older class enhancement version, says whether its stored data equals the active one's; route says how they were read (function-module or helper-class).
 * @calls HandlerCreate
 * @calls HandlerLock
 * @calls HandlerUpdate
 * @calls HandlerActivate
 * @calls HandlerProfileRun
 * @calls HandlerDelete
 * @set compact
 * @group development
 */

/** The tool that runs a function module directly, where the server has it. */
const FUNCTION_TOOL = 'HandlerFunctionRun';

/** The TADIR types taken for their version object type. */
const VERSION_TYPE_OF = { DTEL: 'DTED', DOMA: 'DOMD', VIEW: 'VIED', TABL: 'TABD', MSAG: 'MSAD' };

/** Whether `character` is an upper-case letter or a digit. */
function letterOrDigit(character) {
  return (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
}

/** Whether `text` is a name the directory keeps: letters, digits, _ / = $ - and spaces, at most 110. */
function plainName(text) {
  if (text.trim() === '' || text.length > 110) return false;
  for (const character of text) {
    if (letterOrDigit(character)) continue;
    if ('_/=$- '.includes(character)) continue;
    return false;
  }
  return true;
}

const name = String(args.name ?? '').trim().toUpperCase();
if (!plainName(name)) {
  throw new Error('name must be the object name the version directory keeps: letters, digits, _ / = $ - and spaces');
}
const asked = String(args.type ?? '').toUpperCase();
const type = VERSION_TYPE_OF[asked] ?? asked;
if (type.length === 0 || type.length > 4 || ![...type].every(letterOrDigit)) {
  throw new Error('type must be a version object type (VRSD-OBJTYPE): up to 4 letters and digits, as DTED, DOMD, DEVC, ENHO, REPS');
}

/** The version to read the code of: a number 0 … 99999, or undefined. */
function versionOf(value) {
  if (value === undefined || value === null) return undefined;
  if (String(value).toLowerCase() === 'active') return 0;
  const text = String(value);
  if (text === '' || text.length > 5 || ![...text].every((character) => character >= '0' && character <= '9')) {
    throw new Error("version must be a version number (0 … 99999) or 'active'");
  }
  return Number(text);
}
const version = versionOf(args.version);
if (version !== undefined && type !== 'REPS' && type !== 'ENHO') {
  throw new Error(`version: SVRS answers code as source lines only for REPS and ENHO, not for ${type}; the versions are listed without it`);
}
if (type === 'ENHO' && name.length > 30) {
  throw new Error('an enhancement implementation name has at most 30 characters');
}
/** The includes whose code is read: a class enhancement's two (padded with = to 30, then E and EIMP), else the REPS itself. */
const includes =
  version === undefined ? [] : type === 'ENHO' ? [`${name.padEnd(30, '=')}E`, `${name.padEnd(30, '=')}EIMP`] : [name];
const versionText = String(version ?? 0).padStart(5, '0');
/**
 * An older version of a class enhancement: SVRS keeps only the active form of
 * its includes, and SVRS_GET_VERSION_ENHO_40 answers the version as an ABAP
 * data cluster (measured), so its code is read by the enhancement API in the
 * helper class.
 */
const olderEnhancement = type === 'ENHO' && version !== undefined && version !== 0;
const [declarations, implementations] = includes;

const pkg = String(args.package ?? '$TMP').toUpperCase();
const transport = args.transport === undefined ? {} : { transport_request: String(args.transport).toUpperCase() };

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call(tool, input) {
  const answer = await mcp.call(tool, input);
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    return structured.data;
  }
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : { output: text };
}

/** `YYYYMMDD` as `YYYY-MM-DD`, `HHMMSS` as `HH:MM:SS`; anything else as it came. */
function dateOf(text) {
  const plain = String(text ?? '');
  return plain.length === 8 ? `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6)}` : plain;
}
function timeOf(text) {
  const plain = String(text ?? '');
  return plain.length === 6 ? `${plain.slice(0, 2)}:${plain.slice(2, 4)}:${plain.slice(4)}` : plain;
}

/** One version of the directory, from its fields as text. */
function versionEntry(versno, request, author, date, time) {
  return {
    version: Number(versno),
    request: String(request ?? '').trim(),
    author: String(author ?? '').trim(),
    date: dateOf(String(date ?? '').trim()),
    time: timeOf(String(time ?? '').trim()),
  };
}

/** The answer, once the versions and the code are known. */
function answerOf(versions, code, sameAsActive, route, extra) {
  const answer = { name, type, versions };
  if (versions.length === 0) {
    answer.note = `The version directory lists no version of ${type} ${name}: the object has none, or it was deleted with its history.`;
  }
  if (version !== undefined && versions.length > 0) answer.code = code;
  if (sameAsActive !== undefined && versions.length > 0) answer.same_as_active = sameAsActive;
  return { ...answer, route, ...extra };
}

// ---------------------------------------------------------------------------
// The direct route: the function modules run by the server's own tool.
// Small on purpose; an answer that the tool is not served (or not available
// on this destination) sends the read to the helper class below.

/** A field of an RFC answer, its name in either case. */
function fieldOf(record, field) {
  if (record === null || typeof record !== 'object') return undefined;
  return record[field.toUpperCase()] ?? record[field.toLowerCase()];
}

/** Whether a refused call says the tool is not there: then the helper class reads. */
function notServed(text) {
  return text.includes(`Tool ${FUNCTION_TOOL} not found`) || text.includes('not available') || text.includes('not RFC');
}

/** The function module run directly: its parameters, `unserved`, or SAP's refusal `{ refused }`. */
async function runFunction(functionName, importing, tables, session) {
  const answer = await mcp.call(FUNCTION_TOOL, { function_name: functionName, importing, tables }, { session });
  if (answer.isError) {
    const text = textOf(answer);
    return notServed(text) ? 'unserved' : { refused: text };
  }
  const text = textOf(answer);
  const data = answer.structuredContent?.answer?.data ?? (text.startsWith('{') ? JSON.parse(text) : {});
  return { result: fieldOf(data, 'result') ?? data };
}

/** The versions and code read directly; `undefined` when no tool runs a function module. */
async function direct() {
  const listed = await runFunction(
    'SVRS_GET_VERSION_DIRECTORY_46',
    { OBJNAME: name, OBJTYPE: type },
    { LVERSNO_LIST: [], VERSION_LIST: [] },
    0,
  );
  if (listed === 'unserved') return undefined;
  let rows = [];
  if (listed.refused !== undefined) {
    if (!listed.refused.includes('NO_ENTRY')) throw new Error(`SVRS_GET_VERSION_DIRECTORY_46: ${listed.refused}`);
  } else {
    rows = fieldOf(listed.result, 'version_list') ?? [];
  }
  const versions = rows.map((row) =>
    versionEntry(fieldOf(row, 'versno'), fieldOf(row, 'korrnum'), fieldOf(row, 'author'), fieldOf(row, 'datum'), fieldOf(row, 'zeit')),
  );
  const reads = versions.length === 0 ? [] : includes;
  // The includes are read side by side, one session each within the run's bound.
  const code = await Promise.all(
    reads.map(async (include, at) => {
      const read = await runFunction(
        'SVRS_GET_REPS_FROM_OBJECT',
        { OBJECT_NAME: include, OBJECT_TYPE: 'REPS', VERSNO: versionText },
        { REPOS_TAB: [], TRDIR_TAB: [], VSMODISRC: [], VSMODILOG: [] },
        at % mcp.parallelCalls,
      );
      if (read === 'unserved' || read.refused !== undefined) {
        const why = read === 'unserved' ? 'not served' : read.refused;
        if (why.includes('NO_VERSION')) return { include, version: version ?? 0, missing: 'no such version' };
        throw new Error(`SVRS_GET_REPS_FROM_OBJECT ${include}: ${why}`);
      }
      const lines = (fieldOf(read.result, 'repos_tab') ?? []).map((row) => String(fieldOf(row, 'line') ?? '').trimEnd());
      return { include, version: version ?? 0, lines };
    }),
  );
  return answerOf(versions, code, undefined, 'function-module', {});
}

// An older class enhancement version needs ABAP to read: no direct route for it.
const directly = olderEnhancement ? undefined : await direct();
if (directly !== undefined) return directly;

// ---------------------------------------------------------------------------
// The helper class: the same function modules, called from its main method.

// A name that says what it is, unlikely to meet another's: 8 hex digits.
let suffix = '';
for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
const className = `ZCL_TMP_RVH_${suffix}`;
const lower = className.toLowerCase();

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RVH:';

/** The ABAP that reads one include's version with SVRS_GET_REPS_FROM_OBJECT and writes its lines. */
function includeRead(include) {
  return [
    `    include_name = '${include}'.`,
    '    CLEAR: repos_tab, trdir_tab, vsmodisrc, vsmodilog.',
    "    CALL FUNCTION 'SVRS_GET_REPS_FROM_OBJECT'",
    '      EXPORTING object_name = include_name object_type = reps versno = versno',
    '      TABLES repos_tab = repos_tab trdir_tab = trdir_tab vsmodisrc = vsmodisrc vsmodilog = vsmodilog',
    '      EXCEPTIONS no_version = 1 OTHERS = 2.',
    `    out->write( |${MARK}I{ include_name }| ).`,
    '    IF sy-subrc <> 0.',
    `      out->write( |${MARK}MISSING no such version (sy-subrc { sy-subrc })| ).`,
    '    ELSE.',
    '      LOOP AT repos_tab INTO line.',
    `        out->write( |${MARK}L{ line-line }| ).`,
    '      ENDLOOP.',
    '    ENDIF.',
  ];
}

/** The ABAP that hashes the stored data of the version in `variable` (SVRS_GET_VERSION_ENHO_40) into `hash`, its sy-subrc into `rc`. */
function storedHash(variable, hash, rc) {
  return [
    '    CLEAR: head, headd, cinx, cinxd, stored.',
    "    CALL FUNCTION 'SVRS_GET_VERSION_ENHO_40'",
    `      EXPORTING object_name = objname versno = ${variable}`,
    '      TABLES head_tab = head headd_tab = headd cinx_tab = cinx cinxd_tab = cinxd',
    '      EXCEPTIONS no_version = 1 OTHERS = 2.',
    `    ${rc} = sy-subrc.`,
    '    SORT headd BY data_index.',
    '    LOOP AT headd INTO head_row.',
    '      CONCATENATE stored head_row-data_hex INTO stored IN BYTE MODE.',
    '    ENDLOOP.',
    '    SORT cinxd BY id data_index.',
    '    LOOP AT cinxd INTO index_row.',
    '      CONCATENATE stored index_row-data_hex INTO stored IN BYTE MODE.',
    '    ENDLOOP.',
    '    TRY.',
    `        cl_abap_message_digest=>calculate_hash_for_raw( EXPORTING if_algorithm = 'SHA1' if_data = stored IMPORTING ef_hashstring = ${hash} ).`,
    '      CATCH cx_abap_message_digest.',
    `        CLEAR ${hash}.`,
    '    ENDTRY.',
  ];
}

/**
 * The ABAP for an older class enhancement version: its stored data against
 * the active one's (SVRS_GET_VERSION_ENHO_40, hashed), the declarations
 * include as missing (SAP keeps only its active form), and the method bodies
 * from the enhancement API of that version.
 */
function olderEnhancementReads() {
  return [
    '    DATA head TYPE STANDARD TABLE OF enhheader_vers WITH DEFAULT KEY.',
    '    DATA headd TYPE STANDARD TABLE OF enhheader_versdata WITH DEFAULT KEY.',
    '    DATA cinx TYPE STANDARD TABLE OF enhincinx_vers WITH DEFAULT KEY.',
    '    DATA cinxd TYPE STANDARD TABLE OF enhincinx_versdata WITH DEFAULT KEY.',
    '    DATA head_row TYPE enhheader_versdata.',
    '    DATA index_row TYPE enhincinx_versdata.',
    '    DATA stored TYPE xstring.',
    '    DATA version_hash TYPE string.',
    '    DATA active_hash TYPE string.',
    '    DATA version_rc TYPE i.',
    '    DATA active_rc TYPE i.',
    "    DATA active_versno TYPE vrsd-versno VALUE '00000'.",
    `    DATA enhancement_name TYPE enhname VALUE '${name}'.`,
    '    DATA tool TYPE REF TO if_enh_tool.',
    '    DATA enhancement TYPE REF TO cl_enh_tool_class.',
    '    DATA bodies TYPE rswsourcet.',
    '    DATA body TYPE string.',
    '    DATA refused TYPE REF TO cx_root.',
    ...storedHash('versno', 'version_hash', 'version_rc'),
    ...storedHash('active_versno', 'active_hash', 'active_rc'),
    `    out->write( |${MARK}S{ version_rc };{ version_hash };{ active_hash }| ).`,
    `    out->write( |${MARK}I${declarations}| ).`,
    `    out->write( |${MARK}MISSING SAP keeps only the active form of this include (REPS version 0); an older version is generated from the enhancement's data| ).`,
    `    out->write( |${MARK}I${implementations}| ).`,
    '    IF version_rc <> 0.',
    `      out->write( |${MARK}MISSING no such version (sy-subrc { version_rc })| ).`,
    '    ELSE.',
    '      TRY.',
    '          tool = cl_enh_factory=>get_enhancement( enhancement_id = enhancement_name versno = versno run_dark = abap_true bypassing_buffer = abap_true ).',
    '          enhancement ?= tool.',
    "          bodies = enhancement->get_eimp_include( version = 'A' ).",
    '          LOOP AT bodies INTO body.',
    `            out->write( |${MARK}L{ body }| ).`,
    '          ENDLOOP.',
    '        CATCH cx_root INTO refused.',
    `          out->write( |${MARK}MISSING { refused->get_text( ) }| ).`,
    '      ENDTRY.',
    '    ENDIF.',
  ];
}
const source = [
  `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  '    INTERFACES if_oo_adt_classrun.',
  'ENDCLASS.',
  '',
  `CLASS ${lower} IMPLEMENTATION.`,
  '  METHOD if_oo_adt_classrun~main.',
  '    DATA lversno_list TYPE STANDARD TABLE OF vrsn WITH DEFAULT KEY.',
  '    DATA version_list TYPE STANDARD TABLE OF vrsd WITH DEFAULT KEY.',
  '    DATA repos_tab TYPE STANDARD TABLE OF abaptxt255 WITH DEFAULT KEY.',
  '    DATA trdir_tab TYPE STANDARD TABLE OF trdir WITH DEFAULT KEY.',
  '    DATA vsmodisrc TYPE STANDARD TABLE OF smodisrc WITH DEFAULT KEY.',
  '    DATA vsmodilog TYPE STANDARD TABLE OF smodilog WITH DEFAULT KEY.',
  '    DATA entry TYPE vrsd.',
  '    DATA line TYPE abaptxt255.',
  `    DATA objname TYPE vrsd-objname VALUE '${name}'.`,
  `    DATA objtype TYPE vrsd-objtype VALUE '${type}'.`,
  "    DATA reps TYPE vrsd-objtype VALUE 'REPS'.",
  `    DATA versno TYPE vrsd-versno VALUE '${versionText}'.`,
  '    DATA include_name TYPE vrsd-objname.',
  "    CALL FUNCTION 'SVRS_GET_VERSION_DIRECTORY_46'",
  '      EXPORTING objname = objname objtype = objtype',
  '      TABLES lversno_list = lversno_list version_list = version_list',
  '      EXCEPTIONS no_entry = 1 OTHERS = 2.',
  '    IF sy-subrc > 1.',
  `      out->write( |${MARK}FAILED { sy-subrc }| ).`,
  '      RETURN.',
  '    ENDIF.',
  '    LOOP AT version_list INTO entry.',
  `      out->write( |${MARK}V{ entry-versno };{ entry-korrnum };{ entry-author };{ entry-datum };{ entry-zeit }| ).`,
  '    ENDLOOP.',
  '    IF version_list IS INITIAL.',
  `      out->write( |${MARK}END| ).`,
  '      RETURN.',
  '    ENDIF.',
  ...(olderEnhancement ? olderEnhancementReads() : includes.flatMap(includeRead)),
  `    out->write( |${MARK}END| ).`,
  '  ENDMETHOD.',
  'ENDCLASS.',
].join('\n');

/** The versions and the code the class wrote; a FAILED mark or no END mark is an error. */
function readOutput(output) {
  const versions = [];
  const code = [];
  let current;
  let sameAsActive;
  let ended = false;
  for (const raw of String(output).split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('FAILED')) {
      throw new Error(`SVRS_GET_VERSION_DIRECTORY_46 failed (sy-subrc ${rest.slice(6).trim()})`);
    } else if (rest.startsWith('V')) {
      const [versno, request, author, date, time] = rest.slice(1).split(';');
      versions.push(versionEntry(versno, request, author, date, time));
    } else if (rest.startsWith('S')) {
      const [rc, versionHash, activeHash] = rest.slice(1).split(';');
      // An empty hash: the digest failed; then nothing is said.
      if (rc === '0' && versionHash !== '' && activeHash !== '') sameAsActive = versionHash === activeHash;
    } else if (rest.startsWith('I')) {
      current = { include: rest.slice(1).trim(), version: version ?? 0, lines: [] };
      code.push(current);
    } else if (rest.startsWith('MISSING') && current !== undefined) {
      delete current.lines;
      current.missing = rest.slice(7).trim();
    } else if (rest.startsWith('L') && current?.lines !== undefined) {
      current.lines.push(rest.slice(1));
    } else if (rest.startsWith('END')) {
      ended = true;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return { versions, code, sameAsActive };
}

let created = false;
let failure;
let read;
let lockHandle;
try {
  await call('HandlerCreate', {
    object_type: 'CLASS',
    class_name: className,
    package_name: pkg,
    description: 'Temporary: reads a version history',
    ...transport,
  });
  created = true;
  const locked = await call('HandlerLock', { object_type: 'CLASS', action: 'lock', object_name: className });
  lockHandle = locked.lock_handle;
  await call('HandlerUpdate', {
    object_type: 'CLASS',
    class_name: className,
    source_code: source,
    lock_handle: lockHandle,
    ...transport,
  });
  await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  lockHandle = undefined;
  await call('HandlerActivate', { object_type: 'CLASS', object_name: className });
  const ran = await call('HandlerProfileRun', { target_type: 'CLASS', class_name: className });
  read = readOutput(ran.output ?? '');
} catch (error) {
  failure = error;
}

// A lock still held is released before the class is deleted.
if (lockHandle !== undefined) {
  try {
    await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  } catch {
    // The delete below says whether the class could go.
  }
}

// The class goes, whatever happened above.
let deleteFailure;
if (created) {
  try {
    await call('HandlerDelete', { object_type: 'CLASS', class_name: className, ...transport });
  } catch (error) {
    deleteFailure = error;
  }
}
if (failure !== undefined) {
  const left = deleteFailure === undefined ? (created ? `; the helper class ${className} was deleted` : '') : `; the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`;
  throw new Error(`${failure?.message ?? failure}${left}`);
}
if (deleteFailure !== undefined) {
  throw new Error(`the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`);
}
return answerOf(read.versions, read.code, read.sameAsActive, 'helper-class', { class_name: className, deleted: true });
