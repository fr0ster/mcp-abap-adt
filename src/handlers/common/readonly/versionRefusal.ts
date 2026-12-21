/**
 * A version list's or a version's failure, read by the cause SAP names.
 *
 * On-premise ADT reads versions through `CL_ADT_RES_VERSION` (read
 * 2026-12-21). Its `get_version_list` catches every `CX_WB_OBJECT_VERSIONING`
 * and raises `CX_ADT_RES_NOT_FOUND` with the cause's T100 message; its
 * `get_version_content` maps an unknown version (`get_version` answering
 * nothing, or `CX_WB_OBJ_VERS_INVALID_VERS_ID`) to `CX_ADT_RES_NOT_FOUND`
 * for resource `Version` and the number, an absent object
 * (`CX_WB_OBJ_OBJECT_NOT_EXISTENT`) to `CX_ADT_RES_NOT_FOUND` with its T100,
 * and a timestamp that no longer fits the list (`CX_WB_OBJ_VERS_OUTDATED_PLAN`)
 * to `CX_ADT_REST_PARAM_VALUE_INVLD`. Measured the same day, on premise:
 *
 * | Probe | Answer |
 * |---|---|
 * | the list or a version of an include, program or class that does not exist | `404` `WB_VERSIONING 001` |
 * | a version number the list does not hold (an include, a class); a version of a class that does not exist | `404` `SADT_RESOURCE 002` (`Version`, the number) |
 * | a timestamp segment other than the list's | `400` `WB_VERSIONING 006` |
 * | an address no ADT resource matches | `404`, the plain text `No suitable resource found` |
 *
 * Read so: `WB_VERSIONING 001` `OBJECT_NOT_FOUND`, the object named; `005`
 * ("The object type &1 is not supported") `UNSUPPORTED_OPERATION`, the type
 * named; `008` ("Permission denied to read Version of Object &1 &2") a
 * refused authorization; `006` / `007` (the list outdated) the address's
 * timestamp, the list to read again; another `WB_VERSIONING` key SAP's words
 * with the key; `SADT_RESOURCE 002` for resource `Version`
 * `OBJECT_NOT_FOUND`, the version named; a `404` whose body is plain text
 * `UNSUPPORTED_OPERATION`, no ADT resource matching the address, SAP's text
 * quoted. A `404` or `406` that is none of these is named as
 * `analyseUnsupportedStatus` names it; any other failure passes through as
 * it came. SAP's messages, `adtType` and namespace are kept.
 */
import {
  analyseUnsupportedStatus,
  readExceptionRefusal,
} from '@mcp-abap-adt/adt-strategies';
import {
  ADT_NO_FAILURE,
  AdtObjectErrorCodes,
  type IAdtError,
  type IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';

/** The T100 message class of SAP's version management. */
const VERSIONING_CLASS = 'WB_VERSIONING';

/** `SADT_RESOURCE 002` "Resource &1 &2 does not exist.", raised with `&1` `Version` for a version number. */
const RESOURCE_CLASS = 'SADT_RESOURCE';

/** The longest piece of a plain-text answer a message quotes. */
const QUOTED_TEXT_LIMIT = 200;

/** A refused answer's body when it is plain text (no exception document), trimmed and bounded; else `undefined`. */
function plainTextOf(data: unknown): string | undefined {
  if (typeof data !== 'string') return undefined;
  const text = data.trim();
  if (text === '' || text.startsWith('<')) return undefined;
  return text.length > QUOTED_TEXT_LIMIT
    ? `${text.slice(0, QUOTED_TEXT_LIMIT)}…`
    : text;
}

/** The analysis of a version read; `what` names the resource (`version history`, `version source`). */
export const analyseVersionStatus = (what: string): IAnalyse<IAdtError> => {
  const unsupported = analyseUnsupportedStatus([404, 406], what);
  return (verdict, answer) => {
    if (verdict === ADT_NO_FAILURE) return ADT_NO_FAILURE;
    const response = verdict.response ?? answer;
    const status = response?.status;
    const refusal = readExceptionRefusal(response?.data);
    if (refusal === null) {
      const plain = status === 404 ? plainTextOf(response?.data) : undefined;
      return plain === undefined
        ? unsupported(verdict, answer)
        : {
            ...verdict,
            code: AdtObjectErrorCodes.UNSUPPORTED_OPERATION,
            message: `No ADT resource on this system matches this ${what} address (HTTP 404, SAP: "${plain}")`,
          };
    }
    const read = {
      ...verdict,
      adtType: verdict.adtType ?? refusal.adtType,
      namespace: verdict.namespace ?? refusal.namespace,
      messages: refusal.messages,
    };
    const keys = refusal.messages.map((message) => message.t100);
    const versioning = keys.find((t100) => t100?.id === VERSIONING_CLASS);
    if (versioning !== undefined) {
      const [first = '', second = ''] = versioning.values ?? [];
      const object = [first, second].filter((part) => part !== '').join(' ');
      const cause = `SAP: ${VERSIONING_CLASS} ${versioning.no}, HTTP ${status}`;
      switch (versioning.no) {
        case '006':
        case '007':
          return {
            ...read,
            message: `The timestamp in this ${what} address is other than the one in the current version list of ${object} (${cause}): read the version list again and use the address it gives`,
          };
      }
      if (status !== 404) return verdict;
      switch (versioning.no) {
        case '001':
          return {
            ...read,
            code: AdtObjectErrorCodes.OBJECT_NOT_FOUND,
            message: `Object ${object} is absent from this system (${cause}): check its name and its type; the ${what} belongs to an object on the system`,
          };
        case '005':
          return {
            ...read,
            code: AdtObjectErrorCodes.UNSUPPORTED_OPERATION,
            message: `Object type ${first} is outside SAP's version management (${cause}), the ${what} included`,
          };
        case '008':
          return {
            ...read,
            message: `The user's authorization to read the ${what} of ${object} was refused (${cause})`,
          };
        default: {
          const text =
            refusal.messages.find((message) => message.t100 === versioning)
              ?.text ?? verdict.message;
          return { ...read, message: `${text} (${cause})` };
        }
      }
    }
    const version = keys.find(
      (t100) =>
        t100?.id === RESOURCE_CLASS &&
        t100.no === '002' &&
        t100.values?.[0]?.toLowerCase() === 'version',
    );
    if (status === 404 && version !== undefined) {
      const number = version.values?.[1] ?? '';
      return {
        ...read,
        code: AdtObjectErrorCodes.OBJECT_NOT_FOUND,
        message: `Version ${number} is absent from the object's version list (SAP: ${RESOURCE_CLASS} 002, HTTP 404): read the version list for the versions there are; an object absent from the system answers the same`,
      };
    }
    return unsupported(verdict, answer);
  };
};
