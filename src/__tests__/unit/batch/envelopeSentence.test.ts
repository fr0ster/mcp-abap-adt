/**
 * The envelope sentence a core tool's description ends with (spec §5.1):
 * from its core entries alone — the always form for an entry that admits
 * every call, the "When …" form, its arguments in the table's words, for
 * entries that admit some; none for a tool no core entry names. The
 * compact batch sentence reads compact entries alone.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import type { BatchEntry } from '../../../lib/batch/eligibility';
import {
  batchSentence,
  ENVELOPE_SENTENCE,
  envelopeSentence,
  envelopeSentenceOf,
  OUTSIDE_BATCH_SENTENCE,
  RECORDABLE_SENTENCE,
} from '../../../lib/batch/sentence';
import { schemaFields } from '../../../lib/schemaFields';

const row = (when?: BatchEntry['when']): BatchEntry => ({
  tool: 'GetFunctionModule',
  set: 'core',
  handler:
    'src/handlers/function_module/high/handleGetFunctionModule.ts#handleGetFunctionModule',
  sends: 'one request: GET the metadata document',
  ...(when !== undefined ? { when } : {}),
});

describe('the envelope sentence', () => {
  it('an entry with no when: the always form', () => {
    assert.equal(envelopeSentenceOf([row()]), ENVELOPE_SENTENCE);
  });

  it('entries with a when: the When form, in the words of the table', () => {
    assert.equal(
      envelopeSentenceOf([row([{ argument: 'part', equals: ['metadata'] }])]),
      'When part is metadata, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.',
    );
  });

  it('no core entry: no sentence', () => {
    assert.equal(envelopeSentenceOf([]), undefined);
    assert.equal(envelopeSentence('HandlerProfile'), undefined);
  });

  it("the compact sentences are unchanged: a compact entry's tool keeps its sentence, a core-only tool none", () => {
    assert.equal(batchSentence('HandlerProfile'), RECORDABLE_SENTENCE);
    assert.equal(batchSentence('GetClass'), OUTSIDE_BATCH_SENTENCE);
  });
});

describe('the sentence names only what the served schema offers', () => {
  const fields = (shape: z.ZodRawShape) => schemaFields(z.object(shape));
  const tail = (sentence: string): string =>
    sentence.slice(0, sentence.indexOf(', recordable'));

  it('a value the schema does not offer leaves the words, and a form with none left goes', () => {
    assert.equal(
      tail(
        batchSentence(
          'HandlerWrite',
          fields({
            action: z.enum(['create']),
            object_type: z.enum(['CLASS', 'MESSAGE_CLASS_MESSAGE']),
          }),
        ),
      ),
      'When action is create and object_type is CLASS',
    );
    assert.equal(
      batchSentence(
        'HandlerWrite',
        fields({
          action: z.enum(['create']),
          object_type: z.enum(['MESSAGE_CLASS_MESSAGE']),
        }),
      ),
      OUTSIDE_BATCH_SENTENCE,
    );
  });

  it('an excluded value that is not offered is not named; with none left every call is recorded', () => {
    assert.equal(
      tail(
        batchSentence(
          'HandlerTest',
          fields({
            action: z.enum(['syntax']),
            object_type: z.enum(['CLASS', 'FUNCTION_MODULE']),
          }),
        ),
      ),
      'When action is syntax and object_type is any value but FUNCTION_MODULE',
    );
    assert.equal(
      batchSentence(
        'HandlerTest',
        fields({
          action: z.enum(['syntax']),
          object_type: z.enum(['CLASS']),
        }),
      ),
      // Every syntax call is recorded; HandlerTest's other actions have rows of their own.
      'When action is syntax, recordable: in batch mode a call is recorded under the next number, and its answer comes back under that number after the batch ends.',
    );
  });

  it('HandlerRead: the types read as metadata are those served, and a part not offered is no form', () => {
    assert.equal(
      tail(
        batchSentence(
          'HandlerRead',
          fields({
            object_type: z.enum(['CLASS', 'DOMAIN']),
            part: z.enum(['source', 'metadata', 'draft']).optional(),
          }),
        ),
      ),
      'When part is source (absent reads as source) and object_type is CLASS; or part is metadata (absent reads as metadata for DOMAIN) and object_type is one of DOMAIN, CLASS; or part is draft',
    );
  });

  it('metadata read by default is named for the types its form records alone', () => {
    assert.equal(
      tail(
        batchSentence(
          'HandlerRead',
          fields({
            object_type: z.enum(['DOMAIN', 'ENHANCEMENT_SPOT']),
            part: z.enum(['metadata']).optional(),
          }),
        ),
      ),
      'When part is metadata (absent reads as metadata for DOMAIN) and object_type is DOMAIN',
    );
  });

  it('a function module is named with its group, where the schema offers one', () => {
    const module = {
      object_type: z.enum(['CLASS', 'FUNCTION_MODULE']),
      function_group_name: z.string().optional(),
      function_module_name: z.string().optional(),
    };
    assert.equal(
      tail(
        batchSentence(
          'HandlerRead',
          fields({
            object_type: module.object_type,
            object_name: z.string(),
            parent_name: z.string().optional(),
            part: z.enum(['draft']).optional(),
          }),
        ),
      ),
      'When part is draft and a FUNCTION_MODULE, if read, is named with parent_name',
    );
    assert.equal(
      envelopeSentence('GetObjectDraft', fields(module))?.startsWith(
        'When a FUNCTION_MODULE, if read, is named with function_group_name, with envelope_handle',
      ),
      true,
    );
    assert.equal(
      envelopeSentence(
        'GetObjectDraft',
        fields({ ...module, object_type: z.enum(['CLASS']) }),
      ),
      ENVELOPE_SENTENCE,
    );
  });

  it('a member of a list is narrowed as an argument is', () => {
    const activate = (codes: [string, ...string[]]) =>
      tail(
        batchSentence(
          'HandlerWrite',
          fields({
            action: z.enum(['activate']),
            objects: z
              .array(z.object({ object_adt_type: z.enum(codes) }))
              .optional(),
          }),
        ),
      );
    assert.equal(
      activate(['CLAS/OC', 'FUGR/FF']),
      'When action is activate and objects is given and the object_adt_type of every objects item is any value but FUGR/FF',
    );
    assert.equal(
      activate(['CLAS/OC']),
      'When action is activate and objects is given',
    );
  });

  it('a form that excludes every value offered goes', () => {
    assert.equal(
      batchSentence(
        'HandlerTest',
        fields({
          action: z.enum(['syntax']),
          object_type: z.enum(['FUNCTION_MODULE']),
        }),
      ),
      OUTSIDE_BATCH_SENTENCE,
    );
  });

  it('an argument that takes no value is not given, and a list whose entries need one is no form', () => {
    assert.equal(
      tail(
        batchSentence(
          'HandlerWrite',
          fields({
            action: z.enum(['activate']),
            object_type: z.enum(['PACKAGE']).optional(),
            object_adt_type: z.never().optional(),
            objects: z
              .array(
                z.object({
                  object_name: z.string(),
                  object_adt_type: z.never(),
                }),
              )
              .optional(),
          }),
        ),
      ),
      'When action is activate and objects is absent and object_type is PACKAGE',
    );
  });

  it("a version's content is offered of no kind whose list alone SAP serves", () => {
    const history = (kinds: [string, ...string[]]) =>
      tail(
        batchSentence(
          'HandlerRead',
          fields({
            part: z.enum(['versions', 'version_source', 'version_diff']),
            object_type: z.enum(kinds),
          }),
        ),
      );
    assert.equal(
      history(['TABLE_TYPE', 'DOMAIN', 'DATA_ELEMENT']),
      'When part is versions',
    );
    assert.equal(
      history(['CLASS', 'TABLE_TYPE']),
      'When part is versions; or part is one of version_source, version_diff and object_type is any value but TABLE_TYPE',
    );
  });

  it('a free text is no list of values: the words stay as the table has them', () => {
    assert.equal(
      batchSentence(
        'HandlerDeletionCheck',
        fields({ object_type: z.string() }),
      ),
      batchSentence('HandlerDeletionCheck'),
    );
  });

  it('core: the envelope sentence is narrowed alike', () => {
    const parts = (offered: [string, ...string[]]) =>
      envelopeSentence(
        'GetFunctionModule',
        fields({
          part: z.enum(offered).optional(),
          function_group_name: z.string().optional(),
        }),
      );
    assert.equal(
      parts(['source', 'metadata']),
      envelopeSentence('GetFunctionModule'),
    );
    assert.equal(parts(['source']), undefined);
  });
});
