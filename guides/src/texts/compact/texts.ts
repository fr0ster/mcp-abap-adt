/** The handwritten text of a compact tool hint: what is particular to its group. */
export const textsText = `SAPscript texts are rows of STXH, their lines compressed in STXL. \`HandlerRead\` reads them by
object type: \`FORM\` a form (SE71; text_id DEF its definition, TXT its texts), \`STYLE\` a style (SE72),
\`STANDARD_TEXT\` a standard text (SO10, text object TEXT; text_id ST, or every ID when not given), and
\`LONG_TEXT\` the long text of any other text object, given as text_object. Each takes object_name (a
pattern with *), text_id and text_language, and answers each text's header and lines; a text it cannot
decode is named first, with its key and the reason.

The language is SAP's one-character key as stored: the keys are of either case.

Pitfalls: a text with no rows is named unread; an empty answer means nothing matched the selection.
`;

/**
 * An Adobe form's read, where `HandlerRead` serves `ADOBE_FORM`. On premise
 * only; every SAP answer quoted here was measured there (2026-12-24/25).
 */
export const adobeFormReadText = `Adobe forms (\`ADOBE_FORM\`, SFPF/5F, on premise): \`HandlerRead\` reads one \`part\` per call — \`source\`
(the form's JSON; \`generalInformation.dataprovider\` names its data provider), \`metadata\` (the ADT
object document), \`layout\` (the XDP) or \`schema\` (the XSD of the data provider: an unqualified
\`schema\` whose \`Form\` element holds the provider's leading entity) — of the \`version\` \`active\`
(default) or \`inactive\`. SAP refuses \`inactive\` on a form with no inactive version: the layout
read answers 422 "The model could not be retrieved from the database". Of a classic SFP form (no
data provider) the \`source\` names its description, the \`metadata\` its package (\`packageRef\`)
and the \`layout\` is its XDP; its \`schema\` is refused, and a form tool reads neither its interface
nor its context; its write is refused, the refusal naming what changes such a form.`;

/**
 * Who prints an Adobe form, where its read and the source search are
 * served: the route measured on premise (2026-12-25).
 */
export const adobeFormCallersText = `Who prints a form: a print program names the form to \`FP_FUNCTION_MODULE_NAME\`, gets the name of
the form's generated function module (\`/1BCDWB/SM…\`) back at run time and calls it through that
variable, so \`where_used\` names no caller of the form, and the repository search finds no
generated module to ask it for.
\`search_source\` for the form's name in its package finds the literal or constant each print
program names it by, and the call follows a few lines below.`;

/**
 * An Adobe form's writes, where `HandlerWrite` updates `ADOBE_FORM`: the
 * order SAP keeps them in, the data provider, the layout, printing and the
 * failures, each as measured on premise (2026-12-24/25).
 */
export const adobeFormWriteText = `\`HandlerWrite\` \`create\` \`ADOBE_FORM\` sends the create alone: the form is inactive, with no data provider
and no layout. \`update\` writes one \`part\` under the lock, and SAP keeps a form's writes
only in one order, in one lock window: \`lock\`; the metadata as \`HandlerRead\` \`part\`
\`metadata\` read it, written back (\`part\` \`metadata\`, \`source_code\`), only when the form has
no inactive version (that write opens one); the layout (\`part\` \`layout\`, \`layout\`); the data provider (\`part\`
\`source\`, \`data_provider\`); \`unlock\`; \`activate\`. Each part is
read back, and what SAP did not keep is the call's error. To change the data provider alone, write
the form's own layout (\`part\` \`layout\` read \`active\`) again in the same window: SAP cancels the
activation of a source write alone. A form activates only with a layout and a data provider.

The data provider is a service definition, with no service binding. Its leading entity, named by
\`@ObjectModel.leadingEntity.name\` in the definition, carries
\`@ObjectModel.supportedCapabilities: [ #OUTPUT_FORM_DATA_PROVIDER ]\`; the definition exposes it and
the entities under it. Create the entities and the definition, and activate them, before the form's
activation: it checks the definition exists, its C1 use for the form's ABAP language version, and
the annotation.

The layout is a whole XDP whose root subform is named \`Form\`, as the schema's root element, its
subforms and fields bound to the schema's elements by \`$.\` refs. This minimal layout uploads, reads
back byte for byte and activates as it stands (\`Header\` stands for the alias the definition
exposes its leading entity as, \`DocumentNo\` for one of that entity's elements, as the schema
names them):

\`\`\`xml
<?xml version="1.0" encoding="UTF-8"?>
<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">
<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">
<subform name="Form" layout="tb" locale="en_US">
<pageSet><pageArea name="Page1"><contentArea x="15mm" y="15mm" w="180mm" h="267mm"/>
<medium stock="a4" short="210mm" long="297mm"/></pageArea></pageSet>
<subform name="Header" w="180mm" layout="tb"><bind match="dataRef" ref="$.Header"/>
<field name="DocumentNo" w="60mm" h="5mm"><ui><textEdit/></ui>
<bind match="dataRef" ref="$.DocumentNo"/></field>
</subform>
</subform>
</template>
</xdp:xdp>
\`\`\`

Printing: SAP's form API refuses a form that is not ABAP for Cloud Development ("… is a legacy form
and cannot be used with this api"). A printable form is created with \`abap_language_version\`
\`cloudDevelopment\`; its service definition and entities are in that language version too, reading
their data through released APIs — the tools that create them do not set the language version, so
those are created in it by hand. The data comes as XML from \`CL_FP_FDP_SERVICES\`, and
\`CL_FP_ADS_UTIL=>render_pdf\` renders the PDF over the system's ADS destination; a preview is that
PDF opened on the PC. No tool renders or prints.

Pitfalls (SAP's answers, measured):
- activation without a data provider: \`SWB_TOOL(004)\` "Data Provider is empty"; without a layout
  it is cancelled, \`SWB_TOOL(004)\` "Please upload layout and click Save/Check";
- on an active form, a layout with no metadata write before it in the lock window: 422
  \`BLUE_AFF_MESSAGES 000\` "The model could not be retrieved from the database";
- the data provider before the layout: the upload answers 200 "The file is uploaded successfully"
  and writes nothing, and activation answers "Please upload layout and click Save/Check"; the data
  provider before the metadata: the metadata write is refused 400 "The description is missing …"
  (\`SWB_TOOL 019\`);
- each source write empties the form's context until the next activation.`;
