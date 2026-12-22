import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { readTransportItem, transportItem } from '../results/transport';
import {
  assertEqual,
  assertMatchObject,
  assertThrows,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';
import {
  BARE_ROOT,
  EMPTY_TASK,
  NOT_TRANSPORT,
  PARENT,
  REQUEST,
  TASK,
  TASK_WITH_OBJECTS,
} from './serverDocuments';

/**
 * The readings the server team found reading something other than what the
 * document holds (adt-strategies 0.28.0), each pinned on the document it was
 * found with: a recording of adt-clients' corpus (`stepTagged`), or a
 * document of the server's tests (`serverDocuments.ts`, which names the file
 * each came from).
 */
const wire = (data: string): IAdtWireResponse => ({
  status: 200,
  statusText: 'OK',
  headers: {},
  data,
});

// ---------------------------------------------------------------------------
// transportItem — the request or task document
// ---------------------------------------------------------------------------

describe('transportItem reads a request or a task document', () => {
  it('a task document: its header, its parent’s header and its objects', () => {
    const item = readTransportItem(TASK_WITH_OBJECTS, TASK);
    if (item.kind !== 'task') throw new Error('expected a task');
    assertEqual(item.header, {
      number: TASK,
      parent: PARENT,
      description: 'Integration tests',
      type: 'Development/Correction',
      status: 'D',
      statusText: 'Modifiable',
      owner: 'SAPUSER01',
      target: '',
      client: 'CLIENT1',
      ctsProject: '',
      lastChanged: '20261122090956',
    });
    assertEqual(item.parent, {
      number: PARENT,
      parent: '',
      description: 'Integration tests',
      type: 'K',
      status: 'D',
      statusText: 'Modifiable',
      owner: 'SAPUSER01',
      target: '/SIDTOQAS/',
      client: 'CLIENT1',
      ctsProject: '',
      lastChanged: '20261122090950',
    });
    assertEqual(
      item.objects.map((o) => [o.task, o.name, o.position]),
      [
        [TASK, 'ZCL_ONE', '000001'],
        [TASK, 'ZCL_ONE                       RUN', '000002'],
      ],
    );
  });

  it('the recorded cloud task holding nothing', () => {
    const item = transportItem(TASK)(wire(EMPTY_TASK));
    assert.equal(item.kind, 'task');
    if (item.kind !== 'task') return;
    assert.equal(item.header.number, TASK);
    assert.equal(item.parent?.number, PARENT);
    assertEqual(item.objects, []);
  });

  it('a request document: its header and its tasks with their object counts', () => {
    const item = readTransportItem(REQUEST, PARENT);
    if (item.kind !== 'request') throw new Error('expected a request');
    assertMatchObject(item.header, {
      number: PARENT,
      description: 'A request',
      type: 'K',
      target: '/SIDTOQAS/',
      client: 'CLIENT1',
    });
    assert.equal(item.header.lastChanged, undefined);
    assertEqual(
      item.tasks.map((t) => [t.header.number, t.header.owner, t.objectCount]),
      [[TASK, 'SAPUSER01', 1]],
    );
  });

  it('without tm:object_type, a tm:task naming the number makes it a task', () => {
    const unmarked = TASK_WITH_OBJECTS.replace('tm:object_type="T" ', '');
    assert.equal(readTransportItem(unmarked, TASK).kind, 'task');
    const request = REQUEST.replace('tm:object_type="R" ', '');
    assert.equal(readTransportItem(request, PARENT).kind, 'request');
  });

  // Since 0.28.1. SAP marks a task's document (`prepare_tm_root_for_task`,
  // on premise and on the cloud), so these documents are built from the
  // recorded cloud task and the on-premise reconstruction by removing the
  // marker: the case is defensive.
  each(it, [
    ['the on-premise task (reduced from a recording)', TASK_WITH_OBJECTS],
    ['the recorded cloud task', EMPTY_TASK],
  ])(
    'without tm:object_type, %s asked by its parent’s number is not the parent',
    (_what, document) => {
      const unmarked = document.replace('tm:object_type="T" ', '');
      assertThrows(
        () => readTransportItem(unmarked, PARENT),
        'readTransportItem: the answer is not the transport request or task asked for',
      );
      assert.equal(readTransportItem(unmarked, TASK).kind, 'task');
    },
  );

  each(it, [
    ['another number', () => readTransportItem(TASK_WITH_OBJECTS, PARENT)],
    [
      'a task and its request both naming the number, marked',
      () =>
        readTransportItem(
          TASK_WITH_OBJECTS.replace(
            `tm:number="${PARENT}"`,
            `tm:number="${TASK}"`,
          ),
          TASK,
        ),
    ],
    [
      'a task and its request both naming the number, unmarked',
      () =>
        readTransportItem(
          TASK_WITH_OBJECTS.replace('tm:object_type="T" ', '').replace(
            `tm:number="${PARENT}"`,
            `tm:number="${TASK}"`,
          ),
          TASK,
        ),
    ],
    [
      'a task document marked as a request',
      () =>
        readTransportItem(
          TASK_WITH_OBJECTS.replace('tm:object_type="T"', 'tm:object_type="R"'),
          TASK,
        ),
    ],
    [
      'a request document marked as a task',
      () =>
        readTransportItem(
          REQUEST.replace('tm:object_type="R"', 'tm:object_type="T"'),
          PARENT,
        ),
    ],
    ['a request asked as a task', () => readTransportItem(REQUEST, TASK)],
    [
      'a task element without a number',
      () =>
        readTransportItem(
          TASK_WITH_OBJECTS.replace(`tm:number="${TASK}" `, ''),
          TASK,
        ),
    ],
    ['a bare root', () => readTransportItem(BARE_ROOT, PARENT)],
    ['no transport document', () => readTransportItem(NOT_TRANSPORT, PARENT)],
    ['an empty body', () => readTransportItem('', PARENT)],
  ])('refuses %s, in fixed words', (_what, read) => {
    assertThrows(
      read,
      'readTransportItem: the answer is not the transport request or task asked for',
    );
  });
});

// ---------------------------------------------------------------------------
// By namespace, not prefix; numbers and markers trimmed after decoding
// (0.28.1, Codex's review). Variants of the recorded documents, each built
// in the test.
// ---------------------------------------------------------------------------

const TM = 'http://www.sap.com/cts/adt/tm';
const REFUSAL =
  'readTransportItem: the answer is not the transport request or task asked for';

/** The document with `element` added as the root's last child. */
const withRootChild = (document: string, element: string): string =>
  document.replace('</tm:root>', `${element}</tm:root>`);

/** The document with `xmlns="…tm"` on its root: bare names are in the tm namespace. */
const withDefaultTm = (document: string): string =>
  document.replace('<tm:root ', `<tm:root xmlns="${TM}" `);

describe('transportItem counts elements by namespace, whatever the prefix', () => {
  each(it, [
    [
      'a bare task in the default tm namespace',
      () =>
        readTransportItem(
          withRootChild(
            withDefaultTm(TASK_WITH_OBJECTS),
            `<task tm:number="${TASK}"/>`,
          ),
          TASK,
        ),
    ],
    [
      'a task under a second prefix bound to tm',
      () =>
        readTransportItem(
          withRootChild(
            TASK_WITH_OBJECTS,
            `<t2:task xmlns:t2="${TM}" t2:number="${TASK}"/>`,
          ),
          TASK,
        ),
    ],
    [
      'a request under a second prefix bound to tm',
      () =>
        readTransportItem(
          withRootChild(
            REQUEST,
            `<t2:request xmlns:t2="${TM}" t2:number="${PARENT}"/>`,
          ),
          PARENT,
        ),
    ],
    [
      'a second request in the default tm namespace',
      () =>
        readTransportItem(
          withRootChild(
            withDefaultTm(REQUEST),
            `<request number="${PARENT}"/>`,
          ),
          PARENT,
        ),
    ],
  ])('refuses a duplicate across prefixes: %s', (_what, read) => {
    assertThrows(read, REFUSAL);
  });

  it('reads a task written under another prefix bound to tm', () => {
    const renamed = TASK_WITH_OBJECTS.replace(
      '<tm:root ',
      `<tm:root xmlns:t2="${TM}" `,
    )
      .replace('<tm:task tm:number=', '<t2:task t2:number=')
      .replace('</tm:task>', '</t2:task>');
    const item = readTransportItem(renamed, TASK);
    assert.equal(item.kind, 'task');
    assert.equal(item.header.number, TASK);
  });

  it('does not count an element of another namespace', () => {
    const item = readTransportItem(
      withRootChild(
        TASK_WITH_OBJECTS,
        `<x:task xmlns:x="urn:other" x:number="${TASK}"/>`,
      ),
      TASK,
    );
    assert.equal(item.kind, 'task');
  });
});

describe('transportItem trims a number or marker after decoding it', () => {
  it('reads the number asked for trimmed', () => {
    assert.equal(
      readTransportItem(TASK_WITH_OBJECTS, ` ${TASK} `).header.number,
      TASK,
    );
  });

  each(it, [
    ['literal', ` ${TASK} `, ' T '],
    ['entity-encoded', `&#32;${TASK}&#32;`, '&#32;T&#32;'],
  ])('reads %s padding as the value', (_what, number, marker) => {
    const padded = TASK_WITH_OBJECTS.replace(
      `<tm:task tm:number="${TASK}"`,
      `<tm:task tm:number="${number}"`,
    ).replace('tm:object_type="T"', `tm:object_type="${marker}"`);
    const item = readTransportItem(padded, TASK);
    assert.equal(item.kind, 'task');
    assert.equal(item.header.number, TASK);
  });

  each(it, [
    ['literal', '   '],
    ['entity-encoded', '&#32;'],
  ])(
    'refuses a %s whitespace-only number, asked for as written',
    (_what, blank) => {
      const document = TASK_WITH_OBJECTS.replace(
        `<tm:task tm:number="${TASK}"`,
        `<tm:task tm:number="${blank}"`,
      );
      assertThrows(() => readTransportItem(document, ' '), REFUSAL);
      assertThrows(() => readTransportItem(document, '   '), REFUSAL);
    },
  );
});

describe('transportItem reads every field of the item by namespace, whatever the prefix', () => {
  /** The document with `xmlns:t2` bound to tm and every element from `open` through `close` written with `t2:`. */
  const underT2 = (document: string, open: string, close: string): string => {
    const start = document.indexOf(open);
    const end = document.indexOf(close, start) + close.length;
    const block = document.slice(start, end).split('tm:').join('t2:');
    return document
      .slice(0, start)
      .concat(block, document.slice(end))
      .replace(
        '<tm:root ',
        document.includes('xmlns:t2=')
          ? '<tm:root '
          : `<tm:root xmlns:t2="${TM}" `,
      );
  };

  it('a task, its parent and its entries under t2 read as under tm', () => {
    const asTm = readTransportItem(TASK_WITH_OBJECTS, TASK);
    const t2Task = underT2(TASK_WITH_OBJECTS, '<tm:task ', '</tm:task>');
    const both = underT2(t2Task, '<tm:request ', '</tm:request>');
    assertEqual(readTransportItem(t2Task, TASK), asTm);
    assertEqual(readTransportItem(both, TASK), asTm);
  });

  it('a request and its tasks under t2 read as under tm', () => {
    const asTm = readTransportItem(REQUEST, PARENT);
    const t2 = underT2(REQUEST, '<tm:request ', '</tm:request>');
    assertEqual(readTransportItem(t2, PARENT), asTm);
  });
});

// ---------------------------------------------------------------------------
// Codex round 3: precedence, trimming of every value, duplicates and
// foreign elements. Variants of the documents above, each built here.
// ---------------------------------------------------------------------------

describe('transportItem: a tm-qualified attribute wins over a bare one', () => {
  it('for the number, a header field and the marker', () => {
    const document = TASK_WITH_OBJECTS.replace(
      `<tm:task tm:number="${TASK}"`,
      `<tm:task number="SIDK999999" desc="BARE" tm:number="${TASK}"`,
    ).replace('tm:object_type="T"', 'object_type="R" tm:object_type="T"');
    const item = readTransportItem(document, TASK);
    assert.equal(item.kind, 'task');
    assert.equal(item.header.description, 'Integration tests');
    assertThrows(() => readTransportItem(document, 'SIDK999999'), REFUSAL);
  });
});

describe('transportItem trims every value after decoding it', () => {
  /** Every number of the document padded, `pad` on each side. */
  const padded = (document: string, pad: string): string =>
    document
      .split(`tm:number="${TASK}"`)
      .join(`tm:number="${pad}${TASK}${pad}"`)
      .split(`tm:number="${PARENT}"`)
      .join(`tm:number="${pad}${PARENT}${pad}"`)
      .split(`tm:parent="${PARENT}"`)
      .join(`tm:parent="${pad}${PARENT}${pad}"`)
      .split('tm:desc="Integration tests"')
      .join(`tm:desc="${pad}Integration tests${pad}"`);

  each(it, [
    ['a task document', TASK_WITH_OBJECTS, TASK],
    ['a request document', REQUEST, PARENT],
  ])(
    '%s reads the same padded literally, by reference, or not at all',
    (_what, document, number) => {
      const plain = readTransportItem(document, number);
      assertEqual(readTransportItem(padded(document, ' '), number), plain);
      assertEqual(readTransportItem(padded(document, '&#32;'), number), plain);
    },
  );

  it('pins the values read off a reference-padded task', () => {
    const item = readTransportItem(padded(TASK_WITH_OBJECTS, '&#32;'), TASK);
    if (item.kind !== 'task') throw new Error('expected a task');
    assert.equal(item.header.parent, PARENT);
    assert.equal(item.header.description, 'Integration tests');
    assert.equal(item.parent?.number, PARENT);
    assertEqual(
      item.objects.map((o) => o.task),
      [TASK, TASK],
    );
  });

  it('pins the task summaries of a reference-padded request', () => {
    const item = readTransportItem(padded(REQUEST, '&#32;'), PARENT);
    if (item.kind !== 'request') throw new Error('expected a request');
    assertEqual(
      item.tasks.map((t) => [t.header.number, t.header.parent]),
      [[TASK, PARENT]],
    );
  });
});

describe('transportItem: duplicates under one prefix, and elements of no tm namespace', () => {
  /** `SIDK…` with its first letter written as a numeric reference. */
  const referenced = (number: string): string => `&#83;${number.slice(1)}`;

  each(it, [
    [
      'a second tm:task',
      TASK_WITH_OBJECTS,
      `<tm:task tm:number="${TASK}"/>`,
      TASK,
    ],
    [
      'a second tm:task naming the number by reference',
      TASK_WITH_OBJECTS,
      `<tm:task tm:number="${referenced(TASK)}"/>`,
      TASK,
    ],
    [
      'a second tm:request',
      REQUEST,
      `<tm:request tm:number="${PARENT}"/>`,
      PARENT,
    ],
    [
      'a second tm:request naming the number by reference',
      REQUEST,
      `<tm:request tm:number="${referenced(PARENT)}"/>`,
      PARENT,
    ],
  ])('refuses %s', (_what, document, element, number) => {
    assertThrows(
      () => readTransportItem(withRootChild(document, element), number),
      REFUSAL,
    );
  });

  each(it, [
    [
      'a foreign task',
      TASK_WITH_OBJECTS,
      `<x:task xmlns:x="urn:other" tm:number="${TASK}"/>`,
      TASK,
      'task',
    ],
    [
      'an unbound task',
      TASK_WITH_OBJECTS,
      `<u:task tm:number="${TASK}"/>`,
      TASK,
      'task',
    ],
    [
      'a foreign request',
      REQUEST,
      `<x:request xmlns:x="urn:other" tm:number="${PARENT}"/>`,
      PARENT,
      'request',
    ],
    [
      'an unbound request',
      REQUEST,
      `<u:request tm:number="${PARENT}"/>`,
      PARENT,
      'request',
    ],
  ])(
    'ignores %s carrying a valid tm:number',
    (_what, document, element, number, kind) => {
      const item = readTransportItem(withRootChild(document, element), number);
      assert.equal(item.kind, kind);
      assertEqual(item, readTransportItem(document, number));
    },
  );
});
