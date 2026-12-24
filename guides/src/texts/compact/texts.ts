/** The handwritten text of a compact tool hint: what is particular to its group. */
export const textsText = `SAPscript texts are rows of STXH, their lines compressed in STXL. \`HandlerGet\` reads them by
object type: \`FORM\` a form (SE71; text_id DEF its definition, TXT its texts), \`STYLE\` a style (SE72),
\`STANDARD_TEXT\` a standard text (SO10, text object TEXT; text_id ST, or every ID when not given), and
\`LONG_TEXT\` the long text of any other text object, given as text_object. Each takes text_name (a
pattern with *), text_id and text_language, and answers each text's header and lines; a text it cannot
decode is named first, with its key and the reason.

The language is SAP's one-character key as stored: the keys are of either case.

Pitfalls: a text with no rows is named unread; an empty answer means nothing matched the selection.
`;
