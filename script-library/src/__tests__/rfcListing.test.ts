/**
 * The script library lists a script whose header declares `@rfc` only where
 * it can run: the server states an RFC destination and every required
 * module is on the operator's allow list; an optional `@rfc [MODULE]` hides
 * nothing and is named where allowed. A header's `@rfc` is one exact name.
 *
 * Runs in the unit suite on a server view rebuilt with an `rfc` part;
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import {
  type ProviderView,
  providerViewOf,
  type RfcView,
} from '@mcp-abap-adt/lib/embeddable';
import { sapConnection } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { createAbapConnection } from '../../../src/lib/connectionFactory';
import { credentialFromDestination } from '../../../src/lib/credentialSources';
import { headerContext } from '../../../src/lib/httpTransport/headerSource';
import { parseHeader, scriptLibraryProvider } from '../index';
import { serverOf, viewOf } from './stand';

/** `view` with its `rfc` part replaced. */
function withRfc(view: ProviderView, rfc: RfcView | undefined): ProviderView {
  return providerViewOf({
    setKind: view.setKind,
    registered: {
      model: [...view.modelTools.values()],
      script: [...view.scriptTools.values()],
    },
    may: view.may,
    ceiling: view.ceiling,
    sessionKeys: view.sessionKeys,
    nestingDepth: view.nestingDepth,
    systemKind: view.systemKind,
    codeRuns: view.codeRuns,
    ...(rfc !== undefined ? { rfc } : {}),
  });
}

const code = [
  '/**',
  ' * @script texts',
  ' * @description Reads a text. Returns its lines; stores nothing.',
  ' * @input {"type": "object", "properties": {}}',
  ' * @calls GetClass',
  ' * @rfc RFC_READ_TEXT',
  ' * @rfc [DOCU_GET]',
  ' * @route docu: rfc DOCU_GET, rfc RFC_READ_TEXT',
  ' * @route text: rfc RFC_READ_TEXT',
  ' * @set core',
  ' * @group gr',
  ' */',
  "await mcp.rfcCall('RFC_READ_TEXT', {});",
].join('\n');

describe('the script library: a script that calls over RFC', () => {
  const header = parseHeader(code);
  assert.ok(!('problems' in header));
  const own = scriptLibraryProvider({
    scripts: [{ group: 'gr', set: 'core', name: 'texts', header, code }],
    useTexts: {},
  });
  const catalog = (view: ProviderView): string =>
    own.read('mcp-abap://library/gr', view)?.text ?? '';

  it('reads @rfc required and [optional]', () => {
    assert.deepEqual(header.rfc, ['RFC_READ_TEXT']);
    assert.deepEqual(header.rfcWhenAllowed, ['DOCU_GET']);
  });

  it('is hidden where no RFC destination is stated, where it is not one, or the module is not allowed', async () => {
    const view = await viewOf();
    for (const rfc of [
      undefined,
      { connected: false, modules: new Set(['RFC_READ_TEXT']) },
      { connected: true, modules: new Set<string>() },
      { connected: true, modules: new Set(['DOCU_GET']) },
    ]) {
      const text = catalog(withRfc(view, rfc));
      assert.equal(text.includes('## texts'), false, text);
    }
  });

  it('is listed where every required module is allowed, its Here line naming the route this server gives', async () => {
    const view = await viewOf();
    const only = catalog(
      withRfc(view, { connected: true, modules: new Set(['RFC_READ_TEXT']) }),
    );
    assert.ok(only.includes('## texts'), only);
    assert.ok(
      only.includes('\n- Here it reads only, over RFC with RFC_READ_TEXT.\n'),
      only,
    );
    assert.equal(only.includes('DOCU_GET'), false, only);
    const both = catalog(
      withRfc(view, {
        connected: true,
        modules: new Set(['RFC_READ_TEXT', 'DOCU_GET']),
      }),
    );
    assert.ok(
      both.includes(
        '\n- Here it reads only, over RFC with DOCU_GET and over RFC with RFC_READ_TEXT.\n',
      ),
      both,
    );
  });

  it('refuses an @rfc that is no exact name', () => {
    for (const bad of ['RFC_*', 'rfc_read_text', 'A B', '[X', '']) {
      const parsed = parseHeader(
        code.replace('@rfc RFC_READ_TEXT', `@rfc ${bad}`),
      );
      assert.ok('problems' in parsed, bad);
      assert.ok(
        parsed.problems.some((problem) =>
          problem.includes('@rfc names one function module'),
        ),
        `${bad}: ${parsed.problems.join('; ')}`,
      );
    }
  });
});

describe("the script library: an instance lists @rfc by its own connection's type", () => {
  const header = parseHeader(code);
  assert.ok(!('problems' in header));
  const own = scriptLibraryProvider({
    scripts: [{ group: 'gr', set: 'core', name: 'texts', header, code }],
    useTexts: {},
  });
  /** The catalog an instance serves on `context`, the module allowed. */
  const catalogOn = async (
    use: (server: ReturnType<typeof serverOf>['server']) => void,
  ): Promise<string> => {
    const { server } = serverOf({
      library: own,
      rfcModules: ['RFC_READ_TEXT'],
    });
    try {
      use(server);
      return own.read('mcp-abap://library/gr', server.view())?.text ?? '';
    } finally {
      await server.close();
    }
  };

  it('an HTTP launcher instance, its context from the request headers: hidden', async () => {
    const text = await catalogOn((server) =>
      server.use(
        headerContext({
          'x-sap-url': 'https://sap.invalid',
          'x-sap-login': 'USER',
          'x-sap-password': 'secret',
        }),
      ),
    );
    assert.equal(text.includes('## texts'), false, text);
  });

  it('a source stating rfc, or an injected connection the factory built for RFC: listed', async () => {
    const built = await catalogOn((server) =>
      server.use({
        kind: 'built',
        source: {
          connectionType: 'rfc',
          resolve: async () => {
            throw new Error('not asked while listing');
          },
        },
      }),
    );
    assert.ok(built.includes('## texts'), built);
    const injected = await catalogOn((server) =>
      server.use({
        kind: 'injected',
        connection: createAbapConnection(
          {
            connectionType: 'rfc',
            ashost: '127.0.0.1',
            sysnr: '00',
            client: '001',
            language: 'EN',
            authType: 'basic',
          },
          credentialFromDestination(new BasicAuthProvider('USER', 'secret')),
          undefined,
          undefined,
          undefined,
          'onprem',
        ),
      }),
    );
    assert.ok(injected.includes('## texts'), injected);
  });

  it('an injected connection saying rfc that the factory did not build: hidden, as its run has no RFC', async () => {
    const text = await catalogOn((server) => {
      const connection = sapConnection('says-rfc', 'EMBEDDED_SAP');
      connection.getConfig = () => ({ connectionType: 'rfc' }) as never;
      server.use({ kind: 'injected', connection });
    });
    assert.equal(text.includes('## texts'), false, text);
  });

  it('an injected connection stating no type is an HTTP one: hidden', async () => {
    const text = await catalogOn((server) =>
      server.use({
        kind: 'injected',
        connection: sapConnection('plain', 'EMBEDDED_SAP'),
      }),
    );
    assert.equal(text.includes('## texts'), false, text);
  });
});
