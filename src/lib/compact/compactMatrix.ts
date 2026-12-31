import type { CompactObjectType } from './compactObjectTypes';

export type CompactCrudOperation = 'create' | 'get' | 'update' | 'delete';

export const COMPACT_CRUD_MATRIX: Record<
  CompactObjectType,
  readonly CompactCrudOperation[]
> = {
  PACKAGE: ['create', 'get', 'update', 'delete'],
  DOMAIN: ['create', 'get', 'update', 'delete'],
  DATA_ELEMENT: ['create', 'get', 'update', 'delete'],
  TRANSPORT: ['get'],
  TABLE: ['create', 'get', 'update', 'delete'],
  STRUCTURE: ['create', 'get', 'update', 'delete'],
  TABLE_TYPE: ['create', 'get', 'update', 'delete'],
  DDL: ['create', 'get', 'update', 'delete'],
  SERVICE_DEFINITION: ['create', 'get', 'update', 'delete'],
  SERVICE_BINDING: ['create', 'get', 'update', 'delete'],
  CLASS: ['create', 'get', 'update', 'delete'],
  // A unit-test run's result by its id (the read route); compact writes no
  // ABAP Unit test (D5). A CDS unit test's create is its class's create
  // request alone; its tests are written under the class's lock (the owner,
  // 2026-12-28).
  UNIT_TEST: ['get'],
  CDS_UNIT_TEST: ['create', 'get', 'update', 'delete'],
  LOCAL_TEST_CLASS: ['get', 'update', 'delete'],
  LOCAL_TYPES: ['get', 'update', 'delete'],
  LOCAL_DEFINITIONS: ['get', 'update', 'delete'],
  LOCAL_MACROS: ['get', 'update', 'delete'],
  PROGRAM: ['create', 'get', 'update', 'delete'],
  INCLUDE: ['create', 'get', 'update', 'delete'],
  TYPE_GROUP: ['create', 'get', 'update', 'delete'],
  ADOBE_FORM: ['create', 'get', 'update', 'delete'],
  INTERFACE: ['create', 'get', 'update', 'delete'],
  FUNCTION_GROUP: ['create', 'get', 'update', 'delete'],
  FUNCTION_MODULE: ['create', 'get', 'update', 'delete'],
  // Locked and unlocked alone, for HandlerWrite's update with part edits.
  FUNCTION_INCLUDE: [],
  BEHAVIOR_DEFINITION: ['create', 'get', 'update', 'delete'],
  BEHAVIOR_IMPLEMENTATION: ['create', 'get', 'update', 'delete'],
  METADATA_EXTENSION: ['create', 'get', 'update', 'delete'],
  MESSAGE_CLASS: ['create', 'get', 'update', 'delete'],
  MESSAGE_CLASS_MESSAGE: ['create', 'get', 'update', 'delete'],
  RUNTIME_PROFILE: [],
  RUNTIME_DUMP: [],
  // An object's sub-resources: read, and written under the caller's lock.
  PROGRAM_TEXT_ELEMENTS: ['get', 'update'],
  FUNCTION_GROUP_TEXT_ELEMENTS: ['get', 'update'],
  CLASS_TEXT_ELEMENTS: ['get', 'update'],
  TABLE_SETTINGS: ['get', 'update'],
  ENHANCEMENT_IMPLEMENTATION: ['get'],
  ENHANCEMENT_SPOT: ['get'],
  // SAPscript texts: forms (SE71), styles (SE72), standard texts (SO10)
  // and the long texts of any other text object.
  FORM: ['get'],
  STYLE: ['get'],
  STANDARD_TEXT: ['get'],
  LONG_TEXT: ['get'],
  // Application logs (SLG1): headers and messages, as GetApplicationLog reads them.
  APPLICATION_LOG: ['get'],
  // Program variants (VARID/VARIT/VARI): headers and values, as GetProgramVariant reads them.
  PROGRAM_VARIANT: ['get'],
  // ATC check variants, repository and classic, as GetCheckVariant reads them.
  CHECK_VARIANT: ['create', 'get', 'update', 'delete'],
  // A transaction code's properties (HandlerRead), and two kinds whose only
  // reads are their history parts (no route of their own).
  TRANSACTION: ['get'],
  TRANSFORMATION: [],
  ACCESS_CONTROL: [],
};
