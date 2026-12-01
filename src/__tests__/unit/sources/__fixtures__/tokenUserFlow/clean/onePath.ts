// Accepted: the token is decoded in tokenUserOf alone, called only inside
// requestIdentityOf, whose result goes only to the pool's identity through
// one local constant.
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

export function route(config: SapConfig): void {
  const identity = requestIdentityOf(config);
  pool.serve({ identity });
}
