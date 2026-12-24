/** The handwritten text of a tool hint: what is particular to its group. */
export const textsText = `SAPscript texts — forms (SE71; ID DEF for the definition and TXT for the texts), styles (SE72), standard
texts (SO10, object TEXT, ID ST) and the long texts of documents — are rows of STXH, their lines
compressed in STXL. \`GetLongText\` selects them by kind (FORM, STYLE, STANDARD_TEXT, each with its own
text object; LONG_TEXT any other, given as object) or by object alone, name or a pattern with *, ID and
language, and answers each text's header and lines; a text it cannot decode is named first, with its key
and the reason.

The language is SAP's one-character key as stored: the keys are of either case.

Pitfalls: a text with no rows is named unread; an empty answer means nothing matched the selection.
`;
