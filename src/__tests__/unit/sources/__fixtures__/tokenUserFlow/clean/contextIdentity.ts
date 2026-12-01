// Accepted: requestIdentityOf's result goes to the pool's identity and to
// the one connection-context property the site names, the value of that
// property of the object headerContext returns.
import type { SapConfig } from '@mcp-abap-adt/connection';

function tokenUserOf(token: string): string | undefined {
  return token.split('.')[1];
}

function requestIdentityOf(config: SapConfig): string | undefined {
  return tokenUserOf(config.jwtToken ?? '');
}

const pool = {
  serve(request: { identity?: string | undefined }): string | undefined {
    return request.identity;
  },
};

export function headerContext(config: SapConfig): {
  kind: 'built';
  requestIdentity: string | undefined;
} {
  return { kind: 'built', requestIdentity: requestIdentityOf(config) };
}

export function route(config: SapConfig): void {
  const identity = requestIdentityOf(config);
  pool.serve({ identity });
}
