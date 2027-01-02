import type { IAbapTraceEntry } from '../../lib/readings';

/** A trace list entry with `given` over placeholders. */
export const traceEntry = (
  given: Partial<IAbapTraceEntry> = {},
): IAbapTraceEntry => ({
  id: 'TRACE',
  recordedAt: '2026-01-01T00:00:00Z',
  user: 'SAPUSER01',
  objectName: 'ZPROG',
  state: { value: 'R', text: 'Finished' },
  expiresAt: '2026-01-08T00:00:00Z',
  system: 'SID',
  client: '001',
  host: 'HOST',
  size: 8,
  runtime: 42,
  runtimeABAP: 30,
  runtimeSystem: 10,
  runtimeDatabase: 2,
  isAggregated: false,
  amdpFileSize: 0,
  ...given,
});

/** The trace list as SAP writes it, with one trace of `objectName`, recorded as the list was read. */
export const traceListOf = (objectName: string): string =>
  '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:trc="http://www.sap.com/adt/runtime/traces/abaptraces">' +
  '<atom:updated>2026-01-01T00:00:00Z</atom:updated>' +
  '<atom:entry><atom:id>/sap/bc/adt/runtime/traces/abaptraces/TRACE</atom:id><atom:published>2026-01-01T00:00:00Z</atom:published><atom:title>my trace</atom:title>' +
  `<trc:extendedData><trc:objectName>${objectName}</trc:objectName><trc:state value="R" text="Finished"/><trc:runtime>42</trc:runtime><trc:user>SAPUSER01</trc:user><trc:host>HOST</trc:host>` +
  '<trc:expiration>2026-01-08T00:00:00Z</trc:expiration><trc:system>SID</trc:system><trc:client>001</trc:client><trc:size>8</trc:size>' +
  '<trc:runtimeABAP>30</trc:runtimeABAP><trc:runtimeSystem>10</trc:runtimeSystem><trc:runtimeDatabase>2</trc:runtimeDatabase><trc:isAggregated>false</trc:isAggregated><trc:amdpFileSize>0</trc:amdpFileSize></trc:extendedData>' +
  '</atom:entry></atom:feed>';
