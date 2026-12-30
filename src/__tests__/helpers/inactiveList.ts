/** SAP's list of inactive objects, as a test's system answers and states its read. */

/** The address an activation's answer is completed from. */
export const INACTIVE_LIST_URL = '/sap/bc/adt/activation/inactiveobjects';

/** The list with no object of the user in it. */
export const NOTHING_INACTIVE =
  '<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects"/>';

/** The read every activation is followed by, as a recorded request states it. */
export const INACTIVE_LIST_READ = {
  method: 'GET',
  url: INACTIVE_LIST_URL,
  headers: {
    Accept:
      'application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8',
  },
} as const;
