/**
 * The partial update, live (spec §9's live table): `UpdateSourcePart`, and
 * the compact chain `HandlerLock` → `HandlerUpdatePartial` → unlock, on
 * objects the suite creates under the names of the config case
 * `partial_update.update_in_parts` (`tests/test-config.yaml.template`): a
 * class with a local class in its local types include, an interface, a
 * function group with an include of its own and a function module — and on
 * premise a program with an include. They are created in the package the
 * coverage suites create in (`ownPackage`: `$TMP` on premise, the
 * configured package on the cloud, which has no `$TMP`).
 *
 * Every write is read back: the part read again at the inactive version
 * holds exactly the text the diff made, and its `source_hash` (the hash of
 * the whole include) is the one the write answered. Rows:
 *
 * - a class method: a part edit on the active base, a second on the
 *   inactive version with the hash the first answered (no read between),
 *   then `inactive_version` for a call on the active base before
 *   activation; the activated class reads the last text;
 * - a class's local types include, activated by the call; and the same rows
 *   through the compact chain under the class's lock;
 * - an interface, by the tool and by the compact chain;
 * - a function group's include and a function module, by the tool and by
 *   the compact chain (the include under `HandlerLock FUNCTION_INCLUDE`);
 * - on premise a program's main source, its include through the program,
 *   the include itself, and the compact PROGRAM and INCLUDE;
 * - `source_changed` after a concurrent `UpdateInterface`;
 * - SAP's storage of line ends: CRLF lines, an LF line, trailing blanks and
 *   no final line end written by `UpdateInterface`, then changed by an
 *   include edit; the bodies sent and SAP's answers are recorded on the
 *   suite's connection and printed, with every difference
 *   (`docs/architecture/SOURCE_PARTS.md` §2).
 *
 * Every object's name is read free before its create and its delete
 * recorded before it; the locks a case still holds are released, everything
 * is deleted in reverse creation order and read back absent (the function
 * module by a repository search: its read answers no `404` while it is
 * absent).
 */
import assert from 'node:assert/strict';
import { after, before, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  liveCall,
  liveConnection,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import {
  holdLock,
  lockReleased,
  member,
  onPremise,
  onRequest,
  ownPackage,
  payloadOf,
  releaseHeldLocks,
  request,
  succeeded,
  unlockSending,
} from './ownObjects';

const DESCRIPTION = 'MCP partial update live case';

/** The objects the case names. */
interface Names {
  readonly class: string;
  readonly interface: string;
  readonly group: string;
  readonly functionInclude: string;
  readonly module: string;
  readonly program: string;
  readonly include: string;
}

/** The config's names, or the case fails naming the parameter. */
function names(): Names {
  const found = getTestCase('partial_update', 'update_in_parts');
  const params = member(found, 'params');
  const name = (key: string): string => {
    const value = member(params, key);
    if (typeof value !== 'string' || value === '') {
      throw new Error(
        `partial_update.update_in_parts: no ${key} in the test config`,
      );
    }
    return value.toUpperCase();
  };
  return {
    class: name('class_name'),
    interface: name('interface_name'),
    group: name('function_group_name'),
    functionInclude: name('function_include_name'),
    module: name('function_module_name'),
    program: name('program_name'),
    include: name('include_name'),
  };
}

const lower = (name: string): string => name.toLowerCase();

/** A part as `GetSourcePart` answers it. */
interface Part {
  readonly text: string;
  readonly include: string;
  readonly first_line: number;
  readonly last_line: number;
  readonly source_hash: string;
}

/** A target of `GetSourcePart`. */
type Target = { ref: string } | { address: { type: string; name: string } };

/** The object a part belongs to, as both tools name it. */
interface Owner {
  readonly object_type: string;
  readonly object_name: string;
  readonly function_group?: string;
}

/** Text with its CRLF line ends as LF: a part compared line by line. */
const lf = (text: string): string => text.split('\r\n').join('\n');

/**
 * The `ref` of the readable element `name` (on `side`, when given) whose
 * include link holds `includePart`, from the object's parts view.
 */
async function refOf(
  objectType: string,
  objectName: string,
  name: string,
  includePart: string,
  side?: 'definition' | 'implementation',
): Promise<Target> {
  const answer = succeeded(
    `GetObjectOutline ${objectName}`,
    await livePrepare('GetObjectOutline', {
      object_type: objectType,
      object_name: objectName,
      view: 'parts',
    }),
  );
  const elements = member(payloadOf(answer), 'elements');
  const found = (Array.isArray(elements) ? elements : []).find((element) => {
    const address = member(element, 'address');
    return (
      (side === undefined || member(address, 'side') === side) &&
      String(member(element, 'name')).toUpperCase() === name.toUpperCase() &&
      typeof member(element, 'ref') === 'string' &&
      String(member(address, 'include')).toLowerCase().includes(includePart)
    );
  });
  const ref = member(found, 'ref');
  if (typeof ref !== 'string') {
    throw new Error(
      `the parts view of ${objectName} names no readable ${name} in ${includePart}: ${answer.text}`,
    );
  }
  return { ref };
}

/** The part `target` of `owner` at `version`. */
async function partOf(
  owner: Owner,
  target: Target,
  version: 'active' | 'inactive',
): Promise<Part> {
  const answer = succeeded(
    `GetSourcePart ${owner.object_name} ${version}`,
    await livePrepare('GetSourcePart', {
      ...owner,
      version,
      targets: [target],
    }),
  );
  const parts = member(payloadOf(answer), 'parts');
  const part = Array.isArray(parts) ? parts[0] : undefined;
  const text = member(part, 'text');
  const include = member(part, 'include');
  const first = member(part, 'first_line');
  const last = member(part, 'last_line');
  const hash = member(part, 'source_hash');
  if (
    member(part, 'kind') !== 'part' ||
    typeof text !== 'string' ||
    typeof include !== 'string' ||
    typeof first !== 'number' ||
    typeof last !== 'number' ||
    typeof hash !== 'string'
  ) {
    throw new Error(
      `GetSourcePart ${owner.object_name} ${version}: no part: ${answer.text}`,
    );
  }
  return {
    text,
    include,
    first_line: first,
    last_line: last,
    source_hash: hash,
  };
}

/** The lines of a text, without their line ends. */
function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

/** One line of `text` changed: the diff of it, and the text it makes. */
interface LineEdit {
  readonly diff: string;
  readonly text: string;
}

/** The one line of `text` holding `from`, with `from` replaced by `to`. */
function lineEdit(text: string, from: string, to: string): LineEdit {
  const lines = linesOf(text);
  const at = lines.findIndex((line) => line.includes(from));
  const old = lines[at];
  if (at < 0 || old === undefined) {
    throw new Error(`no line holds ${from}:\n${text}`);
  }
  const next = old.split(from).join(to);
  const changed = [...lines];
  changed[at] = next;
  return {
    diff: `@@ -${at + 1},1 +${at + 1},1 @@\n-${old}\n+${next}\n`,
    text: changed.join('\n'),
  };
}

/** A part edit of `part`. */
const partEdit = (part: Part, edit: LineEdit) => ({
  relative_to: 'part' as const,
  first_line: part.first_line,
  last_line: part.last_line,
  diff: edit.diff,
});

/**
 * A write answered: its `include` is the part's, the part read again at the
 * inactive version holds exactly `expected`, and its `source_hash` is the
 * one answered. The answered hash.
 */
async function expectWritten(
  step: string,
  answer: LiveAnswer,
  owner: Owner,
  target: Target,
  part: Part,
  expected: string,
): Promise<string> {
  const payload = payloadOf(succeeded(step, answer));
  assert.equal(member(payload, 'result'), 'SUCCESS', `${step}: ${answer.text}`);
  assert.equal(member(payload, 'include'), part.include, step);
  const hash = member(payload, 'source_hash');
  assert.equal(typeof hash, 'string', `${step}: ${answer.text}`);
  const back = await partOf(owner, target, 'inactive');
  assert.equal(lf(back.text), lf(expected), `${step}: the part read back`);
  assert.equal(
    back.source_hash,
    hash,
    `${step}: the answered hash is the inactive include's`,
  );
  console.log(`[partial update] ${step}: written, read back, hash ${hash}`);
  return String(hash);
}

/** A refusal with `code`, its payload. */
function expectRefused(
  step: string,
  answer: LiveAnswer,
  code: string,
): unknown {
  assert.equal(answer.isError, true, `${step}: ${answer.text}`);
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'code'), code, `${step}: ${answer.text}`);
  console.log(`[partial update] ${step}: refused ${code}`);
  return payload;
}

/** The lock handle a `HandlerLock` answered, recorded as held with `lock`. */
function heldHandle(
  step: string,
  answer: LiveAnswer,
  lock: { object_type: string; object_name: string } & Record<string, string>,
): string {
  const handle = member(payloadOf(succeeded(step, answer)), 'lock_handle');
  if (typeof handle !== 'string' || handle === '') {
    throw new Error(`${step}: no lock_handle: ${answer.text}`);
  }
  const held = { ...lock, lock_handle: handle };
  holdLock(held);
  return handle;
}

/** The unlock's answer judged: the lock is released, or the step fails. */
function unlockAnswered(step: string, handle: string, answer: LiveAnswer) {
  if (answer.isError !== true) lockReleased(handle);
  succeeded(step, answer);
}

/** `ActivateObjects` of one object, as a prerequisite. */
async function activate(name: string, type: string): Promise<void> {
  succeeded(
    `ActivateObjects ${name}`,
    await livePrepare('ActivateObjects', { objects: [{ name, type }] }),
  );
}

/** Reads `read` free, records its delete, then creates the object. */
async function create(
  read: { tool: string; args: Record<string, unknown> },
  remove: { tool: string; args: Record<string, unknown> },
  createTool: string,
  createArgs: Record<string, unknown>,
): Promise<void> {
  if (read.tool !== '') await expectNameFree(read);
  recordCreated(remove.tool, { ...remove.args, ...onRequest() });
  succeeded(
    `${createTool} ${JSON.stringify(createArgs)}`,
    await livePrepare(createTool, { ...createArgs, ...onRequest() }),
  );
}

/** A write of a whole source, as a prerequisite. */
async function write(tool: string, args: Record<string, unknown>) {
  succeeded(tool, await livePrepare(tool, { ...args, ...onRequest() }));
}

/** Whether a repository search for the function module's name answers a hit. */
async function moduleFound(name: string): Promise<boolean> {
  const answer = succeeded(
    `SearchObject ${name}`,
    await livePrepare('SearchObject', {
      object_name: name,
      object_type: 'FUNC',
    }),
  );
  return answer.text.includes(name);
}

// ---------------------------------------------------------------------------
// The sources the suite writes.

const classSource = (name: string): string =>
  [
    `CLASS ${lower(name)} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    METHODS run RETURNING VALUE(result) TYPE string.',
    'ENDCLASS.',
    '',
    `CLASS ${lower(name)} IMPLEMENTATION.`,
    '  METHOD run.',
    '    result = `one`.',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');

/** A local class: in a class's local types, and in a function group's include. */
const LOCAL_CLASS = [
  'CLASS lcl_pu DEFINITION.',
  '  PUBLIC SECTION.',
  '    CLASS-METHODS run RETURNING VALUE(result) TYPE i.',
  'ENDCLASS.',
  '',
  'CLASS lcl_pu IMPLEMENTATION.',
  '  METHOD run.',
  '    result = 1.',
  '  ENDMETHOD.',
  'ENDCLASS.',
].join('\n');

const interfaceSource = (name: string): string =>
  [
    `INTERFACE ${lower(name)} PUBLIC.`,
    '  METHODS first.',
    '  METHODS second.',
    'ENDINTERFACE.',
  ].join('\n');

/** SAP keeps the signature lines of a module and stores the body sent (functionModuleGroup.live). */
const moduleSource = (name: string): string =>
  [`FUNCTION ${lower(name)}.`, '  DATA lv_one TYPE i.', 'ENDFUNCTION.'].join(
    '\n',
  );

const includeSource = [
  'FORM pu_incl_form.',
  "  WRITE / 'include one'.",
  'ENDFORM.',
].join('\n');

const programSource = (program: string, include: string): string =>
  [
    `REPORT ${lower(program)}.`,
    `INCLUDE ${lower(include)}.`,
    '',
    'START-OF-SELECTION.',
    '  PERFORM pu_main_form.',
    '  PERFORM pu_incl_form.',
    '',
    'FORM pu_main_form.',
    "  WRITE / 'main one'.",
    'ENDFORM.',
  ].join('\n');

// ---------------------------------------------------------------------------
// The line-end measurement: every request of a step recorded on the suite's
// connection, with the body sent and SAP's answer.

/** One request of a step: what was sent and what SAP answered. */
interface Wire {
  readonly method: string;
  readonly url: string;
  readonly sent: string | undefined;
  answered: string | undefined;
}

/**
 * Runs `work` with every `makeAdtRequest` of `connection` recorded: the
 * method, the address, the body sent and the body SAP answered (strings
 * only). Every request settles before the record is read.
 */
async function recorded<T>(
  connection: IAbapConnection,
  work: () => Promise<T>,
): Promise<{ result: T; wire: Wire[] }> {
  const wire: Wire[] = [];
  const started: Promise<unknown>[] = [];
  const original = connection.makeAdtRequest.bind(connection);
  const spy = mock.method(
    connection,
    'makeAdtRequest',
    (options: IAbapRequestOptions) => {
      const entry: Wire = {
        method: options.method,
        url: options.url,
        sent: typeof options.data === 'string' ? options.data : undefined,
        answered: undefined,
      };
      wire.push(entry);
      const answered = original(options).then((response) => {
        if (typeof response.data === 'string') entry.answered = response.data;
        return response;
      });
      started.push(answered.catch(() => undefined));
      return answered;
    },
  );
  try {
    return { result: await work(), wire };
  } finally {
    for (let awaited = 0; awaited < started.length; awaited += 1) {
      await started[awaited];
    }
    spy.mock.restore();
  }
}

/** A text's lines, each with its own line end: `CRLF`, `LF` or none. */
function endedLines(text: string): { text: string; end: string }[] {
  const lines: { text: string; end: string }[] = [];
  let start = 0;
  while (start < text.length) {
    const at = text.indexOf('\n', start);
    if (at < 0) {
      lines.push({ text: text.slice(start), end: 'none' });
      break;
    }
    const crlf = at > start && text[at - 1] === '\r';
    lines.push({
      text: text.slice(start, crlf ? at - 1 : at),
      end: crlf ? 'CRLF' : 'LF',
    });
    start = at + 1;
  }
  return lines;
}

/** Every difference of `after` from `before`, line by line: text and line end. */
function differences(before: string, after: string): string[] {
  const one = endedLines(before);
  const two = endedLines(after);
  const found: string[] = [];
  for (let at = 0; at < Math.max(one.length, two.length); at += 1) {
    const a = one[at];
    const b = two[at];
    if (a === undefined || b === undefined) {
      found.push(
        `line ${at + 1}: ${a === undefined ? 'absent' : JSON.stringify(a)} -> ${b === undefined ? 'absent' : JSON.stringify(b)}`,
      );
      continue;
    }
    if (a.text !== b.text) {
      found.push(
        `line ${at + 1}: text ${JSON.stringify(a.text)} -> ${JSON.stringify(b.text)}`,
      );
    }
    if (a.end !== b.end) {
      found.push(`line ${at + 1}: line end ${a.end} -> ${b.end}`);
    }
  }
  return found;
}

/** The one request of `wire` with `method` whose address holds `path`, the `at`-th. */
function wireOf(
  wire: readonly Wire[],
  method: string,
  path: string,
  at = 0,
): Wire {
  const found = wire.filter(
    (each) => each.method === method && lf(each.url).includes(path),
  )[at];
  if (found === undefined) {
    throw new Error(
      `no ${method} ${path} #${at + 1} was recorded on the suite's connection (the measurement needs soft mode): ${wire.map((each) => `${each.method} ${each.url}`).join(', ')}`,
    );
  }
  return found;
}

/** A text as one JSON string, for the log. */
const shown = (text: string | undefined): string => JSON.stringify(text);

// ---------------------------------------------------------------------------

liveSuite(['onprem', 'cloud'], 'The partial update', () => {
  before(async () => {
    const n = names();
    const pkg = ownPackage();
    await create(
      { tool: 'GetClass', args: { class_name: n.class } },
      { tool: 'DeleteClass', args: { class_name: n.class } },
      'CreateClass',
      { class_name: n.class, package_name: pkg, description: DESCRIPTION },
    );
    await write('UpdateClass', {
      class_name: n.class,
      source_code: classSource(n.class),
      activate: false,
    });
    await write('UpdateLocalTypes', {
      class_name: n.class,
      local_types_code: LOCAL_CLASS,
    });
    await activate(n.class, 'CLAS/OC');

    await create(
      { tool: 'GetInterface', args: { interface_name: n.interface } },
      { tool: 'DeleteInterface', args: { interface_name: n.interface } },
      'CreateInterface',
      {
        interface_name: n.interface,
        package_name: pkg,
        description: DESCRIPTION,
      },
    );
    await write('UpdateInterface', {
      interface_name: n.interface,
      source_code: interfaceSource(n.interface),
      activate: true,
    });

    if (await moduleFound(n.module)) {
      throw new Error(
        `the function module ${n.module} exists: nothing is created`,
      );
    }
    await create(
      { tool: 'GetFunctionGroup', args: { function_group_name: n.group } },
      { tool: 'DeleteFunctionGroup', args: { function_group_name: n.group } },
      'CreateFunctionGroup',
      {
        function_group_name: n.group,
        package_name: pkg,
        description: DESCRIPTION,
        activate: true,
      },
    );
    // The group is new: none of its includes exists.
    await create(
      { tool: '', args: {} },
      {
        tool: 'DeleteFunctionInclude',
        args: { function_group_name: n.group, include_name: n.functionInclude },
      },
      'CreateFunctionInclude',
      {
        function_group_name: n.group,
        include_name: n.functionInclude,
        description: DESCRIPTION,
      },
    );
    await write('UpdateFunctionInclude', {
      function_group_name: n.group,
      include_name: n.functionInclude,
      source_code: LOCAL_CLASS,
      activate: true,
    });
    await create(
      { tool: '', args: {} },
      {
        tool: 'DeleteFunctionModule',
        args: { function_group_name: n.group, function_module_name: n.module },
      },
      'CreateFunctionModule',
      {
        function_group_name: n.group,
        function_module_name: n.module,
        description: DESCRIPTION,
      },
    );
    await write('UpdateFunctionModule', {
      function_group_name: n.group,
      function_module_name: n.module,
      source_code: moduleSource(n.module),
      activate: true,
    });

    if (onPremise()) {
      await create(
        { tool: 'GetInclude', args: { include_name: n.include } },
        { tool: 'DeleteInclude', args: { include_name: n.include } },
        'CreateInclude',
        {
          include_name: n.include,
          package_name: pkg,
          description: DESCRIPTION,
        },
      );
      await write('UpdateInclude', {
        include_name: n.include,
        source_code: includeSource,
        activate: true,
      });
      await create(
        { tool: 'GetProgram', args: { program_name: n.program } },
        { tool: 'DeleteProgram', args: { program_name: n.program } },
        'CreateProgram',
        {
          program_name: n.program,
          package_name: pkg,
          description: DESCRIPTION,
        },
      );
      await write('UpdateProgram', {
        program_name: n.program,
        source_code: programSource(n.program, n.include),
        activate: true,
      });
    }
  });

  after(async () => {
    const n = names();
    // Every step runs, whatever one of them answers; the failures are raised
    // together after.
    const failures: string[] = [];
    const attempt = async (what: string, step: () => Promise<void>) => {
      try {
        await step();
      } catch (error) {
        failures.push(
          `${what}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    await attempt('release locks', () => releaseHeldLocks());
    await attempt('delete', () => deleteRecorded());
    await attempt('absent class', () =>
      expectAbsent({ tool: 'GetClass', args: { class_name: n.class } }),
    );
    await attempt('absent interface', () =>
      expectAbsent({
        tool: 'GetInterface',
        args: { interface_name: n.interface },
      }),
    );
    await attempt('absent function group', () =>
      expectAbsent({
        tool: 'GetFunctionGroup',
        args: { function_group_name: n.group },
      }),
    );
    await attempt('absent function module', async () => {
      if (await moduleFound(n.module)) {
        throw new Error(`the function module ${n.module} still exists`);
      }
    });
    if (onPremise()) {
      await attempt('absent program', () =>
        expectAbsent({
          tool: 'GetProgram',
          args: { program_name: n.program },
        }),
      );
      await attempt('absent include', () =>
        expectAbsent({
          tool: 'GetInclude',
          args: { include_name: n.include },
        }),
      );
    }
    if (failures.length > 0) {
      throw new Error(`cleanup:\n${failures.join('\n')}`);
    }
    console.log('[partial update] every object deleted and read absent');
  });

  it('a class method: a part edit, a second on the inactive version, inactive_version before activation', async () => {
    const n = names();
    const owner = { object_type: 'CLAS/OC', object_name: n.class };
    const target = await refOf(
      'CLAS/OC',
      n.class,
      'RUN',
      '/source/main',
      'implementation',
    );
    const base = await partOf(owner, target, 'active');
    const one = lineEdit(base.text, '`one`', '`two`');
    const first = await liveCall('UpdateSourcePart', {
      object_type: 'CLAS/OC',
      object_name: n.class,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      transport_request: request(),
    });
    const firstHash = await expectWritten(
      'UpdateSourcePart class, active base',
      first,
      owner,
      target,
      base,
      one.text,
    );
    // The chain: the hash the first call answered, no read between.
    const two = lineEdit(one.text, '`two`', '`three`');
    const second = await liveCall('UpdateSourcePart', {
      object_type: 'CLAS/OC',
      object_name: n.class,
      include: base.include,
      source_hash: firstHash,
      version: 'inactive',
      edits: [partEdit(base, two)],
      transport_request: request(),
    });
    await expectWritten(
      'UpdateSourcePart class, inactive base',
      second,
      owner,
      target,
      base,
      two.text,
    );
    // The active base, unchanged, while an inactive change exists.
    const stale = await liveCall('UpdateSourcePart', {
      object_type: 'CLAS/OC',
      object_name: n.class,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      transport_request: request(),
    });
    expectRefused(
      'UpdateSourcePart class, active base',
      stale,
      'inactive_version',
    );
    assert.equal(
      lf((await partOf(owner, target, 'inactive')).text),
      lf(two.text),
      'inactive_version wrote nothing',
    );
    await activate(n.class, 'CLAS/OC');
    assert.equal(
      lf((await partOf(owner, target, 'active')).text),
      lf(two.text),
      'the activated class',
    );
  });

  it("a class's local types include: a part edit, activated by the call", async () => {
    const n = names();
    const owner = { object_type: 'CLAS/OC', object_name: n.class };
    const target = await refOf(
      'CLAS/OC',
      n.class,
      'RUN',
      '/includes/implementations',
      'implementation',
    );
    const base = await partOf(owner, target, 'active');
    const edit = lineEdit(base.text, 'result = 1.', 'result = 2.');
    const written = await liveCall('UpdateSourcePart', {
      object_type: 'CLAS/OC',
      object_name: n.class,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, edit)],
      transport_request: request(),
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart local types',
      written,
      owner,
      target,
      base,
      edit.text,
    );
    assert.equal(
      lf((await partOf(owner, target, 'active')).text),
      lf(edit.text),
      'activated by the call',
    );
  });

  it("compact: a class's local types include under the class's lock — a part edit, a second on the inactive version, inactive_version", async () => {
    const n = names();
    const owner = { object_type: 'CLAS/OC', object_name: n.class };
    const target = await refOf(
      'CLAS/OC',
      n.class,
      'RUN',
      '/includes/implementations',
      'implementation',
    );
    const base = await partOf(owner, target, 'active');
    const one = lineEdit(base.text, 'result = 2.', 'result = 3.');
    const two = lineEdit(one.text, 'result = 3.', 'result = 4.');
    const locked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: n.class,
    });
    const handle = heldHandle('HandlerLock CLASS', locked, {
      object_type: 'CLASS',
      object_name: n.class,
    });
    const first = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'CLASS',
      object_name: n.class,
      include: 'implementations',
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      lock_handle: handle,
      transport_request: request(),
    });
    const firstHash = await expectWritten(
      'HandlerUpdatePartial CLASS, active base',
      first,
      owner,
      target,
      base,
      one.text,
    );
    const second = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'CLASS',
      object_name: n.class,
      include: 'implementations',
      source_hash: firstHash,
      version: 'inactive',
      edits: [partEdit(base, two)],
      lock_handle: handle,
      transport_request: request(),
    });
    await expectWritten(
      'HandlerUpdatePartial CLASS, inactive base',
      second,
      owner,
      target,
      base,
      two.text,
    );
    const stale = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'CLASS',
      object_name: n.class,
      include: 'implementations',
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      lock_handle: handle,
      transport_request: request(),
    });
    expectRefused(
      'HandlerUpdatePartial CLASS, active base',
      stale,
      'inactive_version',
    );
    unlockSending(handle);
    const unlocked = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: n.class,
      lock_handle: handle,
    });
    unlockAnswered('HandlerLock unlock CLASS', handle, unlocked);
    await activate(n.class, 'CLAS/OC');
    assert.equal(
      lf((await partOf(owner, target, 'active')).text),
      lf(two.text),
      'the activated class',
    );
  });

  it('an interface: by the tool, then by the compact chain', async () => {
    const n = names();
    const owner = { object_type: 'INTF/OI', object_name: n.interface };
    const firstTarget = await refOf(
      'INTF/OI',
      n.interface,
      'FIRST',
      '/source/main',
    );
    const base = await partOf(owner, firstTarget, 'active');
    const edit = lineEdit(
      base.text,
      'METHODS first.',
      'METHODS first IMPORTING iv_first TYPE i.',
    );
    const written = await liveCall('UpdateSourcePart', {
      object_type: 'INTF/OI',
      object_name: n.interface,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, edit)],
      transport_request: request(),
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart interface',
      written,
      owner,
      firstTarget,
      base,
      edit.text,
    );

    const secondTarget = await refOf(
      'INTF/OI',
      n.interface,
      'SECOND',
      '/source/main',
    );
    const second = await partOf(owner, secondTarget, 'active');
    const compactEdit = lineEdit(
      second.text,
      'METHODS second.',
      'METHODS second IMPORTING iv_second TYPE i.',
    );
    const locked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'INTERFACE',
      object_name: n.interface,
    });
    const handle = heldHandle('HandlerLock INTERFACE', locked, {
      object_type: 'INTERFACE',
      object_name: n.interface,
    });
    const compact = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'INTERFACE',
      object_name: n.interface,
      source_hash: second.source_hash,
      edits: [partEdit(second, compactEdit)],
      lock_handle: handle,
      transport_request: request(),
    });
    unlockSending(handle);
    const unlocked = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'INTERFACE',
      object_name: n.interface,
      lock_handle: handle,
    });
    unlockAnswered('HandlerLock unlock INTERFACE', handle, unlocked);
    await expectWritten(
      'HandlerUpdatePartial INTERFACE',
      compact,
      owner,
      secondTarget,
      second,
      compactEdit.text,
    );
    await activate(n.interface, 'INTF/OI');
  });

  it("a function group's include and a function module, by the tool", async () => {
    const n = names();
    const groupOwner = { object_type: 'FUGR/F', object_name: n.group };
    const includeTarget = await refOf(
      'FUGR/F',
      n.group,
      'RUN',
      `/includes/${lower(n.functionInclude)}`,
      'implementation',
    );
    const base = await partOf(groupOwner, includeTarget, 'active');
    const edit = lineEdit(base.text, 'result = 1.', 'result = 2.');
    const written = await liveCall('UpdateSourcePart', {
      object_type: 'FUGR/F',
      object_name: n.group,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, edit)],
      transport_request: request(),
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart function include',
      written,
      groupOwner,
      includeTarget,
      base,
      edit.text,
    );

    const moduleOwner = {
      object_type: 'FUGR/FF',
      object_name: n.module,
      function_group: n.group,
    };
    const moduleTarget = { address: { type: 'FUGR/FF', name: n.module } };
    const module = await partOf(moduleOwner, moduleTarget, 'active');
    const moduleEdit = lineEdit(module.text, 'lv_one', 'lv_two');
    const moduleWritten = await liveCall('UpdateSourcePart', {
      object_type: 'FUGR/FF',
      object_name: n.module,
      function_group: n.group,
      include: module.include,
      source_hash: module.source_hash,
      edits: [partEdit(module, moduleEdit)],
      transport_request: request(),
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart function module',
      moduleWritten,
      moduleOwner,
      moduleTarget,
      module,
      moduleEdit.text,
    );
  });

  it("compact: a function group's include under HandlerLock FUNCTION_INCLUDE, a function module under its own lock", async () => {
    const n = names();
    const groupOwner = { object_type: 'FUGR/F', object_name: n.group };
    const includeTarget = await refOf(
      'FUGR/F',
      n.group,
      'RUN',
      `/includes/${lower(n.functionInclude)}`,
      'implementation',
    );
    const base = await partOf(groupOwner, includeTarget, 'active');
    const one = lineEdit(base.text, 'result = 2.', 'result = 3.');
    const two = lineEdit(one.text, 'result = 3.', 'result = 4.');
    const locked = await liveCall('HandlerWrite', {
      action: 'lock',
      object_type: 'FUNCTION_INCLUDE',
      object_name: n.functionInclude,
      parent_name: n.group,
    });
    const handle = heldHandle('HandlerLock FUNCTION_INCLUDE', locked, {
      object_type: 'FUNCTION_INCLUDE',
      object_name: n.functionInclude,
      function_group_name: n.group,
    });
    const first = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_GROUP',
      object_name: n.group,
      program_include: n.functionInclude,
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      lock_handle: handle,
      transport_request: request(),
    });
    const firstHash = await expectWritten(
      'HandlerUpdatePartial FUNCTION_GROUP, active base',
      first,
      groupOwner,
      includeTarget,
      base,
      one.text,
    );
    const second = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_GROUP',
      object_name: n.group,
      program_include: n.functionInclude,
      source_hash: firstHash,
      version: 'inactive',
      edits: [partEdit(base, two)],
      lock_handle: handle,
      transport_request: request(),
    });
    await expectWritten(
      'HandlerUpdatePartial FUNCTION_GROUP, inactive base',
      second,
      groupOwner,
      includeTarget,
      base,
      two.text,
    );
    const stale = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_GROUP',
      object_name: n.group,
      program_include: n.functionInclude,
      source_hash: base.source_hash,
      edits: [partEdit(base, one)],
      lock_handle: handle,
      transport_request: request(),
    });
    expectRefused(
      'HandlerUpdatePartial FUNCTION_GROUP, active base',
      stale,
      'inactive_version',
    );
    unlockSending(handle);
    const unlocked = await liveCall('HandlerWrite', {
      action: 'unlock',
      object_type: 'FUNCTION_INCLUDE',
      object_name: n.functionInclude,
      parent_name: n.group,
      lock_handle: handle,
    });
    unlockAnswered('HandlerLock unlock FUNCTION_INCLUDE', handle, unlocked);

    const moduleOwner = {
      object_type: 'FUGR/FF',
      object_name: n.module,
      function_group: n.group,
    };
    const moduleTarget = { address: { type: 'FUGR/FF', name: n.module } };
    const module = await partOf(moduleOwner, moduleTarget, 'active');
    const moduleEdit = lineEdit(module.text, 'lv_two', 'lv_three');
    const moduleLocked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'FUNCTION_MODULE',
      object_name: n.module,
      parent_name: n.group,
    });
    const moduleHandle = heldHandle(
      'HandlerLock FUNCTION_MODULE',
      moduleLocked,
      {
        object_type: 'FUNCTION_MODULE',
        object_name: n.module,
        parent_name: n.group,
      },
    );
    const moduleWritten = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_MODULE',
      object_name: n.module,
      parent_name: n.group,
      source_hash: module.source_hash,
      edits: [partEdit(module, moduleEdit)],
      lock_handle: moduleHandle,
      transport_request: request(),
    });
    unlockSending(moduleHandle);
    const moduleUnlocked = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'FUNCTION_MODULE',
      object_name: n.module,
      parent_name: n.group,
      lock_handle: moduleHandle,
    });
    unlockAnswered(
      'HandlerLock unlock FUNCTION_MODULE',
      moduleHandle,
      moduleUnlocked,
    );
    await expectWritten(
      'HandlerUpdatePartial FUNCTION_MODULE',
      moduleWritten,
      moduleOwner,
      moduleTarget,
      module,
      moduleEdit.text,
    );
  });

  it('a program: its main source, its include through the program, the include itself, and the compact PROGRAM and INCLUDE', async () => {
    if (!onPremise()) {
      skipRunningTest('the cloud has no program of the customer to write');
      return;
    }
    const n = names();
    const programOwner = { object_type: 'PROG/P', object_name: n.program };
    const mainTarget = await refOf(
      'PROG/P',
      n.program,
      'PU_MAIN_FORM',
      `/programs/programs/${lower(n.program)}`,
    );
    const main = await partOf(programOwner, mainTarget, 'active');
    const mainEdit = lineEdit(main.text, "'main one'", "'main two'");
    const mainWritten = await liveCall('UpdateSourcePart', {
      object_type: 'PROG/P',
      object_name: n.program,
      include: main.include,
      source_hash: main.source_hash,
      edits: [partEdit(main, mainEdit)],
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart program',
      mainWritten,
      programOwner,
      mainTarget,
      main,
      mainEdit.text,
    );

    const throughTarget = await refOf(
      'PROG/P',
      n.program,
      'PU_INCL_FORM',
      `/programs/includes/${lower(n.include)}`,
    );
    const through = await partOf(programOwner, throughTarget, 'active');
    const throughEdit = lineEdit(
      through.text,
      "'include one'",
      "'include two'",
    );
    const throughWritten = await liveCall('UpdateSourcePart', {
      object_type: 'PROG/P',
      object_name: n.program,
      include: through.include,
      source_hash: through.source_hash,
      edits: [partEdit(through, throughEdit)],
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart program include through the program',
      throughWritten,
      programOwner,
      throughTarget,
      through,
      throughEdit.text,
    );

    const includeOwner = { object_type: 'PROG/I', object_name: n.include };
    const includeTarget = await refOf(
      'PROG/I',
      n.include,
      'PU_INCL_FORM',
      `/programs/includes/${lower(n.include)}`,
    );
    const include = await partOf(includeOwner, includeTarget, 'active');
    const includeEdit = lineEdit(
      include.text,
      "'include two'",
      "'include three'",
    );
    const includeWritten = await liveCall('UpdateSourcePart', {
      object_type: 'PROG/I',
      object_name: n.include,
      include: include.include,
      source_hash: include.source_hash,
      edits: [partEdit(include, includeEdit)],
      activate: true,
    });
    await expectWritten(
      'UpdateSourcePart include',
      includeWritten,
      includeOwner,
      includeTarget,
      include,
      includeEdit.text,
    );

    const compactMain = await partOf(programOwner, mainTarget, 'active');
    const compactMainEdit = lineEdit(
      compactMain.text,
      "'main two'",
      "'main three'",
    );
    const programLocked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'PROGRAM',
      object_name: n.program,
    });
    const programHandle = heldHandle('HandlerLock PROGRAM', programLocked, {
      object_type: 'PROGRAM',
      object_name: n.program,
    });
    const programWritten = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'PROGRAM',
      object_name: n.program,
      source_hash: compactMain.source_hash,
      edits: [partEdit(compactMain, compactMainEdit)],
      lock_handle: programHandle,
    });
    unlockSending(programHandle);
    const programUnlocked = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'PROGRAM',
      object_name: n.program,
      lock_handle: programHandle,
    });
    unlockAnswered(
      'HandlerLock unlock PROGRAM',
      programHandle,
      programUnlocked,
    );
    await expectWritten(
      'HandlerUpdatePartial PROGRAM',
      programWritten,
      programOwner,
      mainTarget,
      compactMain,
      compactMainEdit.text,
    );

    const compactInclude = await partOf(includeOwner, includeTarget, 'active');
    const compactIncludeEdit = lineEdit(
      compactInclude.text,
      "'include three'",
      "'include four'",
    );
    const includeLocked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'INCLUDE',
      object_name: n.include,
    });
    const includeHandle = heldHandle('HandlerLock INCLUDE', includeLocked, {
      object_type: 'INCLUDE',
      object_name: n.include,
    });
    const includeCompact = await liveCall('HandlerWrite', {
      action: 'update',
      part: 'edits',
      object_type: 'INCLUDE',
      object_name: n.include,
      source_hash: compactInclude.source_hash,
      edits: [partEdit(compactInclude, compactIncludeEdit)],
      lock_handle: includeHandle,
    });
    unlockSending(includeHandle);
    const includeUnlocked = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'INCLUDE',
      object_name: n.include,
      lock_handle: includeHandle,
    });
    unlockAnswered(
      'HandlerLock unlock INCLUDE',
      includeHandle,
      includeUnlocked,
    );
    await expectWritten(
      'HandlerUpdatePartial INCLUDE',
      includeCompact,
      includeOwner,
      includeTarget,
      compactInclude,
      compactIncludeEdit.text,
    );
    succeeded(
      `ActivateObjects ${n.program}`,
      await livePrepare('ActivateObjects', {
        objects: [
          { name: n.include, type: 'PROG/I' },
          { name: n.program, type: 'PROG/P' },
        ],
      }),
    );
  });

  it('source_changed after a concurrent UpdateInterface: nothing written', async () => {
    const n = names();
    const owner = { object_type: 'INTF/OI', object_name: n.interface };
    const target = await refOf('INTF/OI', n.interface, 'FIRST', '/source/main');
    const base = await partOf(owner, target, 'active');
    // Another writer: the whole source changed and activated.
    const concurrent = [
      `INTERFACE ${lower(n.interface)} PUBLIC.`,
      '  METHODS first.',
      '  METHODS second.',
      '  METHODS third.',
      'ENDINTERFACE.',
    ].join('\n');
    await write('UpdateInterface', {
      interface_name: n.interface,
      source_code: concurrent,
      activate: true,
    });
    const now = await partOf(owner, target, 'active');
    assert.notEqual(now.source_hash, base.source_hash, 'the include changed');
    const edit = lineEdit(base.text, 'METHODS first', 'METHODS first_changed');
    const stale = await liveCall('UpdateSourcePart', {
      object_type: 'INTF/OI',
      object_name: n.interface,
      include: base.include,
      source_hash: base.source_hash,
      edits: [partEdit(base, edit)],
      transport_request: request(),
    });
    const payload = expectRefused(
      'UpdateSourcePart interface after a concurrent change',
      stale,
      'source_changed',
    );
    assert.equal(member(payload, 'version'), 'active', stale.text);
    assert.equal(member(payload, 'source_hash'), now.source_hash, stale.text);
    const inactive = await partOf(owner, target, 'inactive');
    assert.equal(inactive.source_hash, now.source_hash, 'nothing written');
  });

  it("SAP's storage of line ends: CRLF lines, an LF line, trailing blanks, no final line end", async () => {
    const n = names();
    const owner = { object_type: 'INTF/OI', object_name: n.interface };
    const path = `/oo/interfaces/${lower(n.interface)}/source/main`;
    const sent = [
      `INTERFACE ${lower(n.interface)} PUBLIC.\r\n`,
      '  "a CRLF line\r\n',
      '  METHODS first.   \r\n',
      '  "an LF line\n',
      '  METHODS second.\r\n',
      'ENDINTERFACE.  ',
    ].join('');
    // Each text written whole, inactive, and read back at once: what SAP
    // stores of what the PUT carried, before any activation.
    const writeAndRead = async (text: string) => {
      const put = await recorded(liveConnection(), () =>
        livePrepare('UpdateInterface', {
          interface_name: n.interface,
          source_code: text,
          activate: false,
          ...onRequest(),
        }),
      );
      succeeded('UpdateInterface with mixed line ends', put.result);
      const read = await recorded(liveConnection(), () =>
        livePrepare('GetInterface', {
          interface_name: n.interface,
          version: 'inactive',
        }),
      );
      succeeded('GetInterface inactive', read.result);
      return {
        sent: wireOf(put.wire, 'PUT', path).sent,
        stored: wireOf(read.wire, 'GET', `${path}?version=inactive`).answered,
      };
    };
    // A final line end, then none.
    const final = await writeAndRead(`${sent}\n`);
    const whole = await writeAndRead(sent);
    const wholeSent = whole.sent;
    // Activated, so the outline the part is found by is of this text.
    await activate(n.interface, 'INTF/OI');

    const target = await refOf('INTF/OI', n.interface, 'FIRST', '/source/main');
    // An include edit: a line added after the CRLF comment, and the LF
    // comment changed; both numbered on the text SAP answers.
    const stored = await recorded(liveConnection(), () =>
      partOf(owner, target, 'active'),
    );
    const base = stored.result;
    const storedText = wireOf(
      stored.wire,
      'GET',
      `${path}?version=active`,
    ).answered;
    if (storedText === undefined) {
      throw new Error('SAP answered no text for the stored include');
    }
    assert.equal(
      sourceHash(storedText),
      base.source_hash,
      'the hash is of the text exactly as SAP answers it',
    );
    const lines = linesOf(storedText);
    const crlfAt = lines.findIndex((line) => line.includes('"a CRLF line'));
    const lfAt = lines.findIndex((line) => line.includes('"an LF line'));
    assert.ok(crlfAt >= 0 && lfAt > crlfAt, storedText);
    const diff = [
      `@@ -${crlfAt + 1},0 +${crlfAt + 2},1 @@`,
      '+  "added after the CRLF line',
      `@@ -${lfAt + 1},1 +${lfAt + 2},1 @@`,
      `-${lines[lfAt]}`,
      '+  "an LF line, changed',
      '',
    ].join('\n');
    const partial = await recorded(liveConnection(), () =>
      livePrepare('UpdateSourcePart', {
        object_type: 'INTF/OI',
        object_name: n.interface,
        include: base.include,
        source_hash: base.source_hash,
        edits: [{ relative_to: 'include', diff }],
        transport_request: request(),
      }),
    );
    const written = payloadOf(
      succeeded('UpdateSourcePart line ends', partial.result),
    );
    const merged = wireOf(partial.wire, 'PUT', path).sent;
    // The base read at the inactive version, then the read back.
    const readBack = wireOf(
      partial.wire,
      'GET',
      `${path}?version=inactive`,
      1,
    ).answered;
    if (merged === undefined || readBack === undefined) {
      throw new Error('the merged text or its read back was not recorded');
    }
    assert.equal(
      member(written, 'source_hash'),
      sourceHash(readBack),
      'the answered hash is the read back',
    );

    // The merge keeps every untouched line's own line end; the added line
    // takes the line end of the line it follows, the changed one its own
    // (spec §5.2).
    const ended = endedLines(storedText);
    const expected = ended
      .flatMap((line, at) => {
        const end =
          line.end === 'CRLF' ? '\r\n' : line.end === 'LF' ? '\n' : '';
        if (at === crlfAt) {
          return [`${line.text}${end}`, `  "added after the CRLF line${end}`];
        }
        if (at === lfAt) return [`  "an LF line, changed${end}`];
        return [`${line.text}${end}`];
      })
      .join('');
    assert.equal(merged, expected, 'the merged text keeps each line end');

    console.log(
      [
        "[partial update] SAP's storage of line ends",
        `  with a final LF, sent (PUT body):   ${shown(final.sent)}`,
        `  read back (GET inactive):           ${shown(final.stored)}`,
        `  differences, sent -> stored:        ${JSON.stringify(differences(final.sent ?? '', final.stored ?? ''))}`,
        `  without, sent (PUT body):           ${shown(wholeSent)}`,
        `  read back (GET inactive):           ${shown(whole.stored)}`,
        `  differences, sent -> stored:        ${JSON.stringify(differences(wholeSent ?? '', whole.stored ?? ''))}`,
        `  activated, read (GET active):       ${shown(storedText)}`,
        `  differences, stored -> activated:   ${JSON.stringify(differences(whole.stored ?? '', storedText))}`,
        `  merged by UpdateSourcePart (PUT):   ${shown(merged)}`,
        `  read back (GET inactive):           ${shown(readBack)}`,
        `  differences, merged -> stored:      ${JSON.stringify(differences(merged, readBack))}`,
      ].join('\n'),
    );
  });
});
