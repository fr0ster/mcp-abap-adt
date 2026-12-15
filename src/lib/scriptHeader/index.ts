/**
 * A script's typed header (`@script`, `@description`, `@input`, `@output`):
 * read by plain code, surfaced on one line, and the `@input` schema checked
 * against a run's `args` before it starts.
 */
export {
  isPlainScriptName,
  parseScriptHeader,
  type ScriptHeader,
  type ScriptHeaderProblems,
  type ScriptHeaderTag,
  scriptArgsProblems,
  scriptArgsRefusalWords,
  scriptHeaderRefusalWords,
  scriptSignature,
} from './header';
export {
  fullMembersText,
  fullTypeText,
  membersText,
  memberTypeText,
  outputText,
  readSchema,
  requiredAlternatives,
  SCHEMA_TYPES,
  type SchemaType,
  type ScriptSchema,
  schemaProblems,
} from './schema';
