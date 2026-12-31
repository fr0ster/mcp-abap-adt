/**
 * The ATC setup reads, pinned on each variant that serves them on
 * `recordingConnection`: `GetATCCustomizing`, `ListCheckVariants` and
 * `GetATCChecks`, compact `HandlerTest`'s `atc_customizing`, `atc_variants`
 * and `atc_checks` through the same handlers, and, on premise only,
 * `GetCheckVariant` and compact `HandlerRead` with `object_type`
 * `CHECK_VARIANT`. A named check costs a read more, its defaults. SAP's
 * answers are recorded ones (`tests/fixtures/adt/atc-*`, on premise,
 * 2026-12-29 and 2026-12-30).
 */

import assert from 'node:assert/strict';
import { describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { type McpResult, pinCases } from '../../helpers/pinCases';

const answer = (exchange: string) => ({
  status: 200,
  data: corpusBody(exchange),
});

const customizing = [answer('atc-customizing--01-customizing')];
const variants = [answer('atc-check-variants-list--01-variants')];
const checks = [
  answer('atc-check-catalogue--01-formtemplate'),
  answer('atc-check-defaults--01-formtemplate'),
];
const checkVariant = [
  answer('atc-check-variant-repository--01-checkvariants-sap_cp_readiness'),
];

/** The answer's text holds `words`: what was read, not a refusal. */
const says =
  (words: string) =>
  (result: McpResult): void => {
    const [first] = result.content ?? [];
    assert.ok((first?.text ?? '').includes(words), first?.text);
  };

describe('onprem', () => {
  pinCases([
    {
      tool: 'GetATCCustomizing',
      variant: 'onprem',
      stand: 'recording',
      args: {},
      answers: customizing,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
      ],
      ran: says('DEFAULT'),
    },
    {
      tool: 'ListCheckVariants',
      variant: 'onprem',
      stand: 'recording',
      args: { name: 'SAP_CP*' },
      answers: variants,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/variants?name=SAP_CP*',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
      ran: says('SAP_CP_READINESS_INTERNAL'),
    },
    {
      tool: 'GetATCChecks',
      variant: 'onprem',
      stand: 'recording',
      args: { check_names: ['CI_ANALYZE_WHERE'] },
      answers: checks,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate?test=CI_ANALYZE_WHERE',
          headers: { Accept: 'application/json' },
          body: undefined,
        },
      ],
      ran: says('NoWhereCondition'),
    },
    {
      tool: 'HandlerTest',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'atc_customizing', detail: 'terse' },
      answers: customizing,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
      ],
      ran: says('DEFAULT'),
    },
    {
      tool: 'HandlerTest',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'atc_variants', name: 'SAP_CP*' },
      answers: variants,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/variants?name=SAP_CP*',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
      ran: says('SAP_CP_READINESS_INTERNAL'),
    },
    {
      tool: 'HandlerTest',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'atc_checks', check_names: ['CI_ANALYZE_WHERE'] },
      answers: checks,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate?test=CI_ANALYZE_WHERE',
          headers: { Accept: 'application/json' },
          body: undefined,
        },
      ],
      ran: says('NoWhereCondition'),
    },
    {
      tool: 'GetCheckVariant',
      variant: 'onprem',
      stand: 'recording',
      args: { check_variant_name: 'SAP_CP_READINESS' },
      answers: checkVariant,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/sap_cp_readiness?version=active',
          headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
          body: undefined,
        },
      ],
      ran: says('CI_NO_ORDER_BY'),
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CHECK_VARIANT',
        object_name: 'SAP_CP_READINESS',
        part: 'metadata',
      },
      answers: checkVariant,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/sap_cp_readiness?version=active',
          headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
          body: undefined,
        },
      ],
      ran: says('CI_NO_ORDER_BY'),
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'GetATCCustomizing',
      variant: 'cloud',
      stand: 'recording',
      args: {},
      answers: customizing,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
      ],
      ran: says('DEFAULT'),
    },
    {
      tool: 'ListCheckVariants',
      variant: 'cloud',
      stand: 'recording',
      args: { name: 'SAP_CP*' },
      answers: variants,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/variants?name=SAP_CP*',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
      ran: says('SAP_CP_READINESS_INTERNAL'),
    },
    {
      tool: 'GetATCChecks',
      variant: 'cloud',
      stand: 'recording',
      args: { check_names: ['CI_ANALYZE_WHERE'] },
      answers: checks,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate?test=CI_ANALYZE_WHERE',
          headers: { Accept: 'application/json' },
          body: undefined,
        },
      ],
      ran: says('NoWhereCondition'),
    },
    {
      tool: 'HandlerTest',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'atc_customizing' },
      answers: customizing,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
      ],
      ran: says('DEFAULT'),
    },
    {
      tool: 'HandlerTest',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'atc_variants', name: 'SAP_CP*' },
      answers: variants,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/variants?name=SAP_CP*',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
      ran: says('SAP_CP_READINESS_INTERNAL'),
    },
    {
      tool: 'HandlerTest',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'atc_checks', check_names: ['CI_ANALYZE_WHERE'] },
      answers: checks,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/checkvariants/formtemplate?test=CI_ANALYZE_WHERE',
          headers: { Accept: 'application/json' },
          body: undefined,
        },
      ],
      ran: says('NoWhereCondition'),
    },
  ]);
});
