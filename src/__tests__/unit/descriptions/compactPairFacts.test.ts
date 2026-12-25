/**
 * Each compact pair, and each description the review named, says what its
 * route does (Codex review of PR #378): the words of a member, part or
 * action are checked against the handler that serves it, one case per
 * finding.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TOOL_DEFINITION as GetObjectDraft } from '../../../handlers/common/readonly/handleGetObjectDraft';
import { TOOL_DEFINITION as GetFunctionInclude } from '../../../handlers/function_include/readonly/handleGetFunctionInclude';
import { TOOL_DEFINITION as GetInclude } from '../../../handlers/include/readonly/handleGetInclude';
import { TOOL_DEFINITION as GetObjectStructure } from '../../../handlers/system/readonly/handleGetObjectStructure';
import { NARROWINGS } from '../../../lib/access/narrowing';
import {
  compactDeleteDescription,
  compactDeletionCheckDescription,
  compactGetDescription,
  compactLockDescription,
  compactUpdateDescription,
} from '../../../lib/compact/compactDescriptions';
import { handlerGetPartialDefinitionFor } from '../../../lib/compact/sourceParts';
import {
  lockAnswersStateHandle,
  stateHandleAnswered,
  unlockUnderLock,
} from '../../../lib/description';
import { withTypeCodes } from '../../../lib/description/purpose';
import { listedJson } from '../../helpers/listedJson';

const DRAFT_PAIR =
  'reads whether a repository object holds an unactivated change, and whose';

describe('the compact pairs say what each route does', () => {
  it('CDS_UNIT_TEST is deleted, and checked for deletion, as the global test class of a CDS view', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      for (const text of [
        compactDeleteDescription(variant),
        compactDeletionCheckDescription(variant),
      ]) {
        assert.ok(
          text.includes('the global test class (CLAS) of a CDS view (DDLS)'),
          text,
        );
        assert.equal(text.includes('unit tests of a CDS view'), false, text);
      }
    }
  });

  it('HandlerGet reads whether an object holds an unactivated change, and whose — and only while the draft part is served', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const text = compactGetDescription(variant);
      assert.ok(text.includes(DRAFT_PAIR), text);
      assert.equal(text.includes("object's unactivated change"), false, text);
    }
    const get = NARROWINGS.get('HandlerGet');
    assert.ok(get !== undefined);
    const packageOnly = get.definition('onprem', ['PACKAGE'], undefined);
    const part = listedJson(packageOnly.inputSchema).properties?.part;
    assert.ok(part !== undefined && typeof part !== 'boolean');
    assert.equal((part.enum ?? []).includes('draft'), false);
    assert.equal(packageOnly.description.includes(DRAFT_PAIR), false);
    const withClass = get.definition('onprem', ['PACKAGE', 'CLASS'], undefined);
    assert.ok(withClass.description.includes(DRAFT_PAIR));
  });

  it('GetObjectDraft names a program only where it reads one: on premise', () => {
    assert.ok(GetObjectDraft.variants.onprem.description.includes('program'));
    assert.equal(
      GetObjectDraft.variants.cloud.description.includes('program'),
      false,
      GetObjectDraft.variants.cloud.description,
    );
  });

  it("an include of a function group is coded by the group's main type, FUGR; a program's include PROG", () => {
    assert.equal(
      withTypeCodes('Reads an include of an ABAP function group.'),
      'Reads an include (FUGR) of an ABAP function group (FUGR).',
    );
    assert.equal(
      withTypeCodes('Creates an include in an existing ABAP function group.'),
      'Creates an include (FUGR) in an existing ABAP function group (FUGR).',
    );
    assert.ok(GetFunctionInclude.description.includes('an include (FUGR)'));
    assert.ok(GetInclude.description.includes('ABAP include (PROG)'));
    assert.equal(
      withTypeCodes('Reads every include of a program or include.'),
      'Reads every include (PROG) of a program (PROG) or include.',
    );
  });

  it('HandlerGet reads the binding definition of a service binding, not its source code', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const text = compactGetDescription(variant);
      assert.ok(
        text.includes(
          'reads the binding definition, metadata and URLs of a service binding (SRVB)',
        ),
        text,
      );
      assert.equal(
        text.includes('reads the source code of a service binding'),
        false,
      );
    }
  });

  it('HandlerUpdate publishes or unpublishes a service binding', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const text = compactUpdateDescription(variant);
      assert.ok(
        text.includes('publishes or unpublishes a service binding (SRVB)'),
        text,
      );
      assert.equal(text.includes('updates a service binding'), false);
    }
  });

  it("HandlerLock's state_handle notes name their action", () => {
    const both = compactLockDescription('onprem');
    assert.ok(both.includes(lockAnswersStateHandle.text));
    assert.ok(both.includes(unlockUnderLock.text));
    assert.equal(both.includes(stateHandleAnswered.text), false);
    const lockOnly = NARROWINGS.get('HandlerLock')?.definition(
      'onprem',
      ['CLASS'],
      undefined,
      ['lock'],
    ).description;
    assert.ok(lockOnly?.includes(lockAnswersStateHandle.text));
    assert.equal(lockOnly?.includes(unlockUnderLock.text), false);
    const unlockOnly = NARROWINGS.get('HandlerLock')?.definition(
      'onprem',
      ['CLASS'],
      undefined,
      ['unlock'],
    ).description;
    assert.ok(unlockOnly?.includes(unlockUnderLock.text));
    assert.equal(unlockOnly?.includes(lockAnswersStateHandle.text), false);
    assert.ok(lockAnswersStateHandle.text.includes('a lock that gives'));
    assert.ok(unlockUnderLock.text.includes('an unlock runs under'));
  });
});

describe('the outline words name the structure each read gives', () => {
  const outlines = [
    [
      'CLASS',
      'reads the structure of a class: its interfaces, attributes, methods, events, types, macros and local classes',
    ],
    [
      'INTERFACE',
      'reads the structure of an interface: its types, attributes, methods and events',
    ],
    [
      'PROGRAM',
      'reads the structure of a program: its includes, data, types, forms, events, local classes, macros and screens',
    ],
    [
      'INCLUDE',
      'reads the structure of the program or function group an include belongs to',
    ],
    [
      'FUNCTION_GROUP',
      'reads the structure of a function group: its function modules, includes, data, forms, dialog modules and screens',
    ],
  ] as const;

  for (const [type, words] of outlines) {
    it(`HandlerGetPartial ${type}: ${words}`, () => {
      // The assembled text carries type codes after the words they name.
      const text = handlerGetPartialDefinitionFor([type]).description.replace(
        / \([A-Z/]+\)/g,
        '',
      );
      // The description opens the first pair with a capital.
      assert.ok(
        text.includes(words.replace(/^r/, 'R')) || text.includes(words),
        text,
      );
      assert.equal(text.includes('reads the outline of'), false, text);
    });
  }

  it('HandlerGet names object_structure as the repository tree of an object', () => {
    const get = NARROWINGS.get('HandlerGet');
    assert.ok(get !== undefined);
    const text = JSON.stringify(
      listedJson(get.definition('onprem', ['CLASS'], undefined).inputSchema),
    );
    assert.ok(
      text.includes(
        'object_structure (the repository tree of an object, such as a CDS view: its nodes and theirs; object_adt_type*, object_name*)',
      ),
      text,
    );
  });
});

describe('"structure of" is the structure of another thing, not a DDIC structure', () => {
  it('HandlerGetPartial reads "the structure of a class (CLAS)": no TABL', () => {
    const text = handlerGetPartialDefinitionFor(['CLASS']).description;
    assert.ok(
      text.includes('Reads the structure of a class (CLAS): its interfaces'),
      text,
    );
    assert.equal(text.includes('(TABL)'), false, text);
  });

  it('GetObjectStructure reads "the structure of an ABAP repository object": no TABL', () => {
    const text = GetObjectStructure.description;
    assert.ok(
      text.includes('Reads the structure of an ABAP repository object'),
      text,
    );
    assert.equal(text.includes('(TABL)'), false, text);
  });

  it('a DDIC structure keeps its code', () => {
    assert.equal(
      withTypeCodes('Reads a structure and its structures.'),
      'Reads a structure (TABL) and its structures.',
    );
    assert.equal(
      withTypeCodes('Creates a structure in a package.'),
      'Creates a structure (TABL) in a package (DEVC).',
    );
  });

  it('every other noun followed by "of" keeps its code', () => {
    assert.equal(
      withTypeCodes('Checks a function module of a function group.'),
      'Checks a function module (FUGR) of a function group (FUGR).',
    );
  });
});
