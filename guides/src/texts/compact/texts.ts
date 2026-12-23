/** The handwritten text of a compact tool hint: what is particular to its group. */
export const textsText = `SAPscript texts — standard texts (SO10, object TEXT, ID ST), forms (object FORM, ID DEF for the
definition and TXT for the texts) and the long texts of documents — are rows of STXH, their lines
compressed in STXL. \`HandlerGetData\` with \`text_object\` and \`text_name\` (a pattern with *), and
\`text_id\` and \`text_language\` where known, answers each text's header and lines; a text it cannot
decode is named first, with its key and the reason.

The language is SAP's one-character key as stored: the keys are of either case.

Pitfalls: a text with no rows is named unread; an empty answer means nothing matched the selection.
`;
