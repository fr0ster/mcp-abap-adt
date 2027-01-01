const PROGRAMS = '/sap/bc/adt/programs/programs/';
const POOL = 'SAPL';

/**
 * What to read instead where a request for a program named the main program
 * of a function group (`SAPL<group>`, `/NS/SAPL<group>`), which ADT serves as
 * the group alone: it answers "does not exist" for one that is there.
 * `undefined` for any other request.
 */
export function functionPoolHint(url: string | undefined): string | undefined {
  if (url === undefined || !url.toLowerCase().startsWith(PROGRAMS)) return;
  const [segment = ''] =
    url.slice(PROGRAMS.length).split('?')[0]?.split('/') ?? [];
  let program: string;
  try {
    program = decodeURIComponent(segment).toUpperCase();
  } catch {
    return;
  }
  const own = program.lastIndexOf('/') + 1;
  const name = program.slice(own);
  if (!name.startsWith(POOL) || name.length === POOL.length) return;
  const group = program.slice(0, own) + name.slice(POOL.length);
  return `${program} is the main program of function group ${group}, which ADT serves as the group alone: read function group ${group}`;
}
