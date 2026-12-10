/**
 * Integration tests for Check High-Level Handlers
 *
 * Tests high-level Check handlers that perform syntax/semantic validation.
 * Each handler wraps a low-level check, strips session fields,
 * and adds normalized object_name field.
 *
 * Run: npm run test:integration -- src/__tests__/integration/high/check/CheckHighHandlers.test.ts
 */

import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, it } from 'node:test';
import * as z from 'zod';
import { handleCheckBehaviorDefinition } from '../../../../handlers/behavior_definition/high/handleCheckBehaviorDefinition';
import { handleCheckClass } from '../../../../handlers/class/high/handleCheckClass';
import { handleCreateClass } from '../../../../handlers/class/high/handleCreateClass';
import { handleDeleteClass } from '../../../../handlers/class/high/handleDeleteClass';
import { handleUpdateClass } from '../../../../handlers/class/high/handleUpdateClass';
import { handleCheckDataElement } from '../../../../handlers/data_element/high/handleCheckDataElement';
import { handleCheckDdl } from '../../../../handlers/ddl/high/handleCheckDdl';
import { handleCheckMetadataExtension } from '../../../../handlers/ddlx/high/handleCheckMetadataExtension';
import { handleCheckDomain } from '../../../../handlers/domain/high/handleCheckDomain';
import { handleCheckFunctionGroup } from '../../../../handlers/function/high/handleCheckFunctionGroup';
import { handleCheckFunctionModule } from '../../../../handlers/function/high/handleCheckFunctionModule';
import { handleCheckInterface } from '../../../../handlers/interface/high/handleCheckInterface';
import { handleCheckPackage } from '../../../../handlers/package/high/handleCheckPackage';
import { handleCheckProgram } from '../../../../handlers/program/high/handleCheckProgram';
import { handleCheckStructure } from '../../../../handlers/structure/high/handleCheckStructure';
import { handleCheckTable } from '../../../../handlers/table/high/handleCheckTable';
import {
  getSharedDependenciesConfig,
  resolvePackageName,
} from '../../helpers/configHelpers';
import { assertEquals } from '../../helpers/liveAssert';
import { createTestLogger } from '../../helpers/loggerHelpers';
import { servedSuite } from '../../helpers/servedHere';
import { readCaseParams, stated } from '../../helpers/testConfigSchema';
import { LambdaTester } from '../../helpers/testers/LambdaTester';
import type { LambdaTesterContext } from '../../helpers/testers/types';
import { createHandlerContext, handlerAnswer } from '../../helpers/testHelpers';

/** What a check answers, as these tests read it. */
const CheckAnswer = z.looseObject({
  object_name: z.unknown(),
  ran: z.unknown(),
  status_text: z.unknown(),
  messages: z
    .array(
      z.looseObject({
        type: z.string().optional(),
        text: z.string().optional(),
      }),
    )
    .optional(),
});

/** What this file's cases state, as its tests read them. */
const CheckParams = z.looseObject({
  class_name: z.string().optional(),
  name: z.string().optional(),
  ddl_name: z.string().optional(),
  domain_name: z.string().optional(),
  data_element_name: z.string().optional(),
  table_name: z.string().optional(),
  structure_name: z.string().optional(),
  interface_name: z.string().optional(),
  program_name: z.string().optional(),
  function_group_name: z.string().optional(),
  function_module_name: z.string().optional(),
  package_name: z.string().optional(),
  super_package: z.string().optional(),
  description: z.string().optional(),
  source_code: z.string().optional(),
});

/**
 * Assert the normalized check response contract.
 *
 * What a high-tier check answers is its low-tier sibling's terse projection
 * (`terseCheck` in `src/lib/strategies/projections.ts`) with `object_name`
 * added and the two session fields removed by `normalizeCheckResponse`. So
 * the fields are the check run's own: whether it ran, SAP's own status
 * sentence, and the messages when there are any.
 *
 * The three fields this used to require — `success`, `message`,
 * `check_result` — were the pre-migration handler's own envelope, built by
 * the former check-run parser around a boolean this repository derived itself.
 * The verdict now belongs to `analyseException`: a check run that reports
 * errors is a refusal and never reaches here, which is why no `success`
 * boolean survives on the success path. `check_result` is gone with the
 * envelope; its content is `status_text` plus `messages`.
 */
/**
 * A refusal says what it refused, in the failure message.
 *
 * `expect(response.isError).toBe(false)` prints `Expected: false / Received:
 * true` and nothing else, so a refused check needed a second run with
 * `DEBUG_HTTP_WIRE=true` before anyone could see why. Measured 2026-09-28:
 * `CheckPackage` answered `isError: true` for the polygon's own package because
 * a guard demanded `super_package` and refused before any request — invisible
 * from this assertion, obvious from the payload. The handler's own envelope
 * carries `message`, `origin` and `request`; printing it makes the failure
 * self-explanatory.
 */
function expectAccepted(response: any, what: string): void {
  if (response?.isError) {
    throw new Error(
      `${what} was refused: ${String(response?.content?.[0]?.text ?? '(no payload)').slice(0, 1200)}`,
    );
  }
  assert.equal(response.isError, false);
}

function assertNormalizedCheckResponse(data: any, expectedObjectName: string) {
  assert.equal(data.object_name, expectedObjectName.toUpperCase());
  assert.equal(data.ran, true);
  assert.equal(typeof data.status_text, 'string');
  assert.ok(!('session_id' in data));
  assert.ok(!('session_state' in data));
  // The shared objects are active and correct, and every check here asks
  // about the active version: an error is a broken test environment or a
  // broken implementation, not an answer to accept. Warnings may stand.
  const errors = (data.messages ?? []).filter(
    (m: { type?: string }) => m.type === 'E',
  );
  assertEquals(errors, []);
}

/**
 * This file's `describe`: the suite runs where the configured system serves
 * every tool it calls, and skips naming the first it does not serve.
 */
const describe = servedSuite([
  'CheckBehaviorDefinition',
  'CheckClass',
  'CheckDataElement',
  'CheckDdl',
  'CheckDomain',
  'CheckFunctionGroup',
  'CheckFunctionModule',
  'CheckInterface',
  'CheckMetadataExtension',
  'CheckPackage',
  'CheckProgram',
  'CheckStructure',
  'CheckTable',
  'CreateClass',
  'DeleteClass',
  'UpdateClass',
]);

describe('Check High-Level Handlers Integration', () => {
  // CheckClass
  describe('CheckClass', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_class_high',
        'check_existing',
        'check-class-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing class and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.class_name, 'class_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-class');
        const response = await tester.invokeToolOrHandler(
          'CheckClass',
          { class_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckClass(ctx, {
              class_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckClass — a finding is an answer, not a failure
  //
  // A check that finds an error has done its job: the handler answers it
  // (`isError: false`) with the error among the messages. The shared objects
  // are correct by definition, so this uses a class of the test's own,
  // created on the test request with a misspelt keyword in its method
  // (`DAAT` for `DATA`). It cannot activate, so it is saved inactive, and it
  // is the inactive version that is checked.
  describe('CheckClass finds an error', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_class_high',
        'check_findings',
        'check-class-findings',
      );
      await tester.beforeAll(
        async () => {},
        async (context: LambdaTesterContext) => {
          const { connection, transportRequest } = context;
          const params = readCaseParams(
            context.params,
            CheckParams,
            'check_high',
          );
          if (!params?.class_name) return;
          await handleDeleteClass(
            createHandlerContext({
              connection,
              logger: createTestLogger('check-findings-cleanup'),
            }),
            {
              class_name: params.class_name,
              ...(transportRequest && { transport_request: transportRequest }),
            },
          );
        },
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('answers the keyword error as a finding, not as a failed call', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger, packageName, transportRequest } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.class_name, 'class_name');
        const ctx = () =>
          createHandlerContext({
            connection,
            logger: createTestLogger('check-findings'),
          });

        logger?.info(`   • create: ${objectName}`);
        const created = await handleCreateClass(ctx(), {
          class_name: objectName,
          description: params.description,
          package_name: packageName,
          ...(transportRequest && { transport_request: transportRequest }),
        } as any);
        assert.equal(created.isError, false);

        logger?.info(`   • write the broken source (inactive): ${objectName}`);
        const written = await handleUpdateClass(ctx(), {
          class_name: objectName,
          source_code: params.source_code,
          ...(transportRequest && { transport_request: transportRequest }),
          activate: false,
        } as any);
        assert.equal(written.isError, false);

        logger?.info(`   • check the inactive version: ${objectName}`);
        const response = await tester.invokeToolOrHandler(
          'CheckClass',
          { class_name: objectName, version: 'inactive' },
          async () =>
            handleCheckClass(ctx(), {
              class_name: objectName,
              version: 'inactive',
            }),
        );

        // Reported, not raised: the finding is the answer.
        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assert.equal(data.object_name, objectName.toUpperCase());
        assert.equal(data.ran, true);
        const errors = (data.messages ?? []).filter((m) => m.type === 'E');
        assert.ok(errors.length > 0);

        logger?.success(
          `✅ check: ${objectName} — ${errors.length} error(s): ${errors.map((e) => e.text).join('; ')}`,
        );
      });
    });
  });

  // CheckBehaviorDefinition
  describe('CheckBehaviorDefinition', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_bdef_high',
        'check_existing',
        'check-bdef-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing behavior definition and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.name, 'name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-bdef');
        const response = await tester.invokeToolOrHandler(
          'CheckBehaviorDefinition',
          { name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckBehaviorDefinition(ctx, {
              name: objectName,
              version: 'active',
            });
          },
        );

        // It used to take a name and nothing else, so it could only ask
        // about the inactive version — which an active behaviour
        // definition does not have ("Inactive version … does not exist").
        // It asks about the active one now, like every check here.
        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckDdl
  describe('CheckDdl', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_ddl_high',
        'check_existing',
        'check-ddl-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing CDS view and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.ddl_name, 'ddl_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-ddl');
        const response = await tester.invokeToolOrHandler(
          'CheckDdl',
          { ddl_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckDdl(ctx, {
              ddl_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckDomain
  describe('CheckDomain', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_domain_high',
        'check_existing',
        'check-domain-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing domain and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.domain_name, 'domain_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-domain');
        const response = await tester.invokeToolOrHandler(
          'CheckDomain',
          { domain_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckDomain(ctx, {
              domain_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckDataElement
  describe('CheckDataElement', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_data_element_high',
        'check_existing',
        'check-dtel-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing data element and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(
          params.data_element_name,
          'data_element_name',
        );

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-dtel');
        const response = await tester.invokeToolOrHandler(
          'CheckDataElement',
          { data_element_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckDataElement(ctx, {
              data_element_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckTable
  describe('CheckTable', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_table_high',
        'check_existing',
        'check-table-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing table and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.table_name, 'table_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-table');
        const response = await tester.invokeToolOrHandler(
          // `version` is not optional here, and the default is not the
          // one this test wants. `CheckTableLow` defaults to `new`, which
          // the check endpoint treats as `inactive`; the shared table is
          // active-only, so SAP answers `status="notProcessed"` with
          // `statusText="Inactive version for TABL ZMCP_SHR_RTABL does not
          // exist"` — a check that never ran, which `analyseException` reports
          // as the refusal it is. Before the migration the same answer was
          // parsed into `success: false` inside an `isError: false`
          // response, which is the masking this work removed. Asking for
          // the active version is asking the question the test's own name
          // states.
          'CheckTable',
          { table_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckTable(ctx, {
              table_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckStructure
  describe('CheckStructure', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_structure_high',
        'check_existing',
        'check-structure-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing structure and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.structure_name, 'structure_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-structure');
        const response = await tester.invokeToolOrHandler(
          'CheckStructure',
          { structure_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckStructure(ctx, {
              structure_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckInterface
  describe('CheckInterface', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_interface_high',
        'check_existing',
        'check-interface-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing interface and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.interface_name, 'interface_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-interface');
        const response = await tester.invokeToolOrHandler(
          'CheckInterface',
          { interface_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckInterface(ctx, {
              interface_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  /**
   * CheckPackage's `package_name` names the package checked, not one created
   * in: the tester's package is the default one, checked by the package guard.
   */
  class PackageReadTester extends LambdaTester {
    protected override creationPackage(): string {
      return resolvePackageName();
    }
  }

  // CheckPackage
  describe('CheckPackage', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new PackageReadTester(
        'check_package_high',
        'check_existing',
        'check-package-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing package and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        // The case's package, else the shared package the shared-objects
        // setup creates (shared_dependencies.package): present on every
        // system that ran it, whatever the configuration names it.
        const objectName = stated(
          params.package_name ?? getSharedDependenciesConfig()?.package,
          'package_name',
        );

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-package');
        const response = await tester.invokeToolOrHandler(
          'CheckPackage',
          {
            package_name: objectName,
            super_package: params.super_package,
          },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckPackage(ctx, {
              package_name: objectName,
              super_package: params.super_package,
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckProgram
  describe('CheckProgram', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_program_high',
        'check_existing',
        'check-program-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing program and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.program_name, 'program_name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-program');
        const response = await tester.invokeToolOrHandler(
          'CheckProgram',
          { program_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckProgram(ctx, {
              program_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckFunctionGroup
  describe('CheckFunctionGroup', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_function_group_high',
        'check_existing',
        'check-fgrp-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing function group and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(
          params.function_group_name,
          'function_group_name',
        );

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-fgrp');
        const response = await tester.invokeToolOrHandler(
          'CheckFunctionGroup',
          { function_group_name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckFunctionGroup(ctx, {
              function_group_name: objectName,
              version: 'active',
            });
          },
        );

        // An active, healthy function group checks clean. This used to
        // demand `MESSAGE(G46)` — "The REPORT/PROGRAM statement is missing,
        // or the program type is INCLUDE." — as what SAP says about any
        // function group (measured 2026-09-16). It is what SAP says about a
        // group that was never activated, whose main program has not been
        // generated yet: once the shared group was activated (an on-premise system,
        // 2026-09-25) the same check answered no message at all, and the
        // test failed on a correct answer. A shared object is active by
        // definition, so this asserts the answer's shape, as CheckTable
        // does, and not a finding the shared object must not have.
        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckFunctionModule
  describe('CheckFunctionModule', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_function_module_high',
        'check_existing',
        'check-fm-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing function module and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(
          params.function_module_name,
          'function_module_name',
        );

        logger?.info(
          `   • check: ${objectName} (group: ${params.function_group_name})`,
        );
        const checkLogger = createTestLogger('check-fm');
        const response = await tester.invokeToolOrHandler(
          'CheckFunctionModule',
          {
            function_group_name: params.function_group_name,
            function_module_name: objectName,
            version: 'active',
          },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckFunctionModule(ctx, {
              function_group_name: stated(
                params.function_group_name,
                'function_group_name',
              ),
              function_module_name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });

  // CheckMetadataExtension
  describe('CheckMetadataExtension', () => {
    let tester: LambdaTester;

    before(async () => {
      tester = new LambdaTester(
        'check_metadata_extension_high',
        'check_existing',
        'check-ddlx-high',
      );
      await tester.beforeAll(
        async () => {},
        async () => {},
      );
    });

    after(async () => {
      await tester.afterAll(async () => {});
    });
    beforeEach(async () => {
      await tester.beforeEach(async () => {});
    });
    afterEach(async () => {
      await tester.afterEach();
    });

    it('should check existing metadata extension and return normalized response', async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        const { connection, logger } = context;
        const params = readCaseParams(
          context.params,
          CheckParams,
          'check_high',
        );
        const objectName = stated(params.name, 'name');

        logger?.info(`   • check: ${objectName}`);
        const checkLogger = createTestLogger('check-ddlx');
        const response = await tester.invokeToolOrHandler(
          'CheckMetadataExtension',
          { name: objectName, version: 'active' },
          async () => {
            const ctx = createHandlerContext({
              connection,
              logger: checkLogger,
            });
            return handleCheckMetadataExtension(ctx, {
              name: objectName,
              version: 'active',
            });
          },
        );

        expectAccepted(response, `check ${objectName}`);
        const data = handlerAnswer(response, CheckAnswer);
        assertNormalizedCheckResponse(data, objectName);

        logger?.success(
          `✅ check: ${objectName} — ${data.status_text} (${data.messages?.length ?? 0} message(s))`,
        );
      });
    });
  });
});
