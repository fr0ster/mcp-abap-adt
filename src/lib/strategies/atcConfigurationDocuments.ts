import {
  atcCheckCatalogueDocuments,
  atcDocuments,
} from '@mcp-abap-adt/adt-clients';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { rawOf } from './reading';

/** A document as text: the body as our `rawOf` reads it. */
const documentText = (answer: IAdtWireResponse): string => rawOf(answer);

/** The ATC set of the configuration reads: the customizing and the variant list as their documents. */
export const atcConfigurationDocuments = {
  ...atcDocuments,
  checkVariant: documentText,
  checkVariants: documentText,
};

/** The check catalogue's set: the form template and a check's defaults as their documents. */
export const checkCatalogueDocuments = {
  ...atcCheckCatalogueDocuments,
  formTemplate: documentText,
  checkDefaults: documentText,
};
