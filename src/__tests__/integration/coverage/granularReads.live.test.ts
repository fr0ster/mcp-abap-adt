/**
 * The granular reads, live, read only (granular reads spec 2026-12-17,
 * Task 1), over the objects the config case `source_parts_read` names
 * (`tests/test-config.yaml.template`): a list's names, then each unit read
 * by its name answers the lines the list gave.
 *
 * - a class (`class_name`): its methods listed; its definition; the first
 *   method's declaration and implementation at the lines the list gave, and
 *   a range of the implementation; an unknown method `not_found`;
 * - a program (`program_name`): its forms listed, the first one read whole
 *   and in a range; its main source, its include and hash;
 * - a program with a repeated event (`events_program_name`,
 *   `repeated_event`): its events listed, the second block of the repeated
 *   one read by occurrence at its listed lines;
 * - a function module (`function_group_name`, `function_module_name`): its
 *   signature inside its body.
 *
 * A case whose object is not named is skipped, naming the parameter.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { type LiveAnswer, liveCall, liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member, payloadOf, succeeded } from './ownObjects';

/** The configured name of `param`, upper case; empty when not given. */
function configured(param: string): string {
  const value = getTestCase('source_parts_read', 'read_in_parts')?.params?.[
    param
  ];
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

/** The units a list answered, across its includes, each with its include. */
function unitsOf(
  answer: LiveAnswer,
  key: 'methods' | 'events' | 'forms',
): { include: unknown; unit: unknown }[] {
  const includes = member(payloadOf(answer), 'includes');
  assert.ok(Array.isArray(includes), answer.text.slice(0, 500));
  return includes.flatMap((each) => {
    const units = member(each, key);
    return Array.isArray(units)
      ? units.map((unit) => ({ include: member(each, 'include'), unit }))
      : [];
  });
}

/** The one part a unit read answered. */
function partOf(step: string, answer: LiveAnswer): unknown {
  const parts = member(payloadOf(succeeded(step, answer)), 'parts');
  assert.ok(Array.isArray(parts) && parts.length === 1, answer.text);
  return parts[0];
}

/** That a part spans `first`..`last` of its include. */
function assertSpan(part: unknown, first: unknown, last: unknown): void {
  assert.equal(member(part, 'first_line'), first, JSON.stringify(part));
  assert.equal(member(part, 'last_line'), last, JSON.stringify(part));
}

liveSuite(['onprem', 'cloud'], 'The granular reads', () => {
  it('a class: methods listed, its definition, a method by name, a range', async () => {
    const cls = configured('class_name');
    if (cls === '') {
      skipRunningTest('source_parts_read names no class_name');
      return;
    }
    const methods = await liveCall('ListClassMethods', { class_name: cls });
    const listed = succeeded('ListClassMethods', methods);
    assert.equal(listed.text.includes('"ref"'), false);
    const method = unitsOf(listed, 'methods').find(
      (each) =>
        Array.isArray(member(each.unit, 'implementation')) &&
        Array.isArray(member(each.unit, 'definition')),
    );
    assert.ok(method !== undefined, listed.text.slice(0, 2000));
    const name = String(member(method.unit, 'name'));
    const [first, last] = [member(method.unit, 'implementation')]
      .flat()
      .filter((line) => typeof line === 'number');
    const definitionRead = await liveCall('GetClassDefinition', {
      class_name: cls,
    });
    const definition = partOf('GetClassDefinition', definitionRead);
    assert.ok(
      String(member(definition, 'text')).toUpperCase().includes('DEFINITION'),
    );
    const [defFirst, defLast] = [member(method.unit, 'definition')]
      .flat()
      .filter((line) => typeof line === 'number');
    const signature = await liveCall('GetMethodSignature', {
      class_name: cls,
      method_name: name,
    });
    assertSpan(partOf('GetMethodSignature', signature), defFirst, defLast);
    const body = await liveCall('GetMethodBody', {
      class_name: cls,
      method_name: name,
    });
    assertSpan(partOf('GetMethodBody', body), first, last);
    const ranged = await liveCall('GetMethodBody', {
      class_name: cls,
      method_name: name,
      start_line: first,
      end_line: first,
    });
    assertSpan(partOf('GetMethodBody range', ranged), first, first);
    const unknown = await liveCall('GetMethodBody', {
      class_name: cls,
      method_name: 'NO_SUCH_METHOD_ANYWHERE',
    });
    assert.equal(unknown.isError, true);
    assert.equal(member(payloadOf(unknown), 'code'), 'not_found');
  });

  it('a program: forms listed, a form whole and in a range, its main source', async () => {
    const program = configured('program_name');
    if (program === '') {
      skipRunningTest('source_parts_read names no program_name');
      return;
    }
    const forms = await liveCall('ListProgramForms', {
      program_name: program,
    });
    const listed = succeeded('ListProgramForms', forms);
    const form = unitsOf(listed, 'forms').find(
      (each) => typeof member(each.unit, 'first_line') === 'number',
    );
    assert.ok(form !== undefined, listed.text.slice(0, 2000));
    const first = member(form.unit, 'first_line');
    const last = member(form.unit, 'last_line');
    const wholeRead = await liveCall('GetFormBody', {
      program_name: program,
      form_name: member(form.unit, 'name'),
    });
    const whole = partOf('GetFormBody', wholeRead);
    assertSpan(whole, first, last);
    assert.equal(member(whole, 'include'), form.include);
    const ranged = await liveCall('GetFormBody', {
      program_name: program,
      form_name: member(form.unit, 'name'),
      start_line: first,
      end_line: first,
    });
    assertSpan(partOf('GetFormBody range', ranged), first, first);
    const mainRead = await liveCall('GetProgramMain', {
      program_name: program,
    });
    const main = payloadOf(succeeded('GetProgramMain', mainRead));
    assert.equal(typeof member(main, 'source_hash'), 'string');
    assert.ok(String(member(main, 'include')).includes('/programs/programs/'));
  });

  it('a program with a repeated event: the second block by occurrence, at its listed lines', async () => {
    const program = configured('events_program_name');
    const event = configured('repeated_event');
    if (program === '' || event === '') {
      skipRunningTest(
        'source_parts_read names no events_program_name and repeated_event',
      );
      return;
    }
    const events = await liveCall('ListProgramEvents', {
      program_name: program,
    });
    const listed = succeeded('ListProgramEvents', events);
    const second = unitsOf(listed, 'events').find(
      (each) =>
        String(member(each.unit, 'name')).toUpperCase() === event &&
        member(each.unit, 'occurrence') === 2,
    );
    assert.ok(second !== undefined, listed.text.slice(0, 2000));
    const read = await liveCall('GetEventBody', {
      program_name: program,
      event_name: member(second.unit, 'name'),
      occurrence: 2,
      include: second.include,
    });
    assertSpan(
      partOf('GetEventBody', read),
      member(second.unit, 'first_line'),
      member(second.unit, 'last_line'),
    );
  });

  it('a function module: its signature inside its body', async () => {
    const group = configured('function_group_name');
    const module = configured('function_module_name');
    if (group === '' || module === '') {
      skipRunningTest(
        'source_parts_read names no function_group_name and function_module_name',
      );
      return;
    }
    const bodyRead = await liveCall('GetFunctionModuleBody', {
      function_module_name: module,
      function_group_name: group,
    });
    const body = partOf('GetFunctionModuleBody', bodyRead);
    const signatureRead = await liveCall('GetFunctionModuleSignature', {
      function_module_name: module,
      function_group_name: group,
    });
    const signature = partOf('GetFunctionModuleSignature', signatureRead);
    assert.equal(member(signature, 'first_line'), member(body, 'first_line'));
    assert.ok(
      String(member(body, 'text')).startsWith(
        String(member(signature, 'text')),
      ),
    );
    assert.ok(
      String(member(body, 'text')).toUpperCase().startsWith('FUNCTION'),
    );
    // The parameters SAP serves inside the FUNCTION statement are the
    // signature's: each parameter keyword of the body's first statement is
    // in the signature.
    const bodyText = String(member(body, 'text')).toUpperCase();
    const statement = bodyText.slice(0, bodyText.indexOf('.') + 1);
    const signatureText = String(member(signature, 'text')).toUpperCase();
    for (const keyword of [
      'IMPORTING',
      'EXPORTING',
      'CHANGING',
      'TABLES',
      'EXCEPTIONS',
    ])
      if (statement.includes(keyword))
        assert.ok(signatureText.includes(keyword), signatureText);
  });
});
