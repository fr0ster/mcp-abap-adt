/**
 * The documents ADT answers for an enhancement implementation (on premise,
 * 2026-12-20), their shape whole, every name, user, system, date and text
 * replaced: a BAdI implementation at `enhoxhb` and a source code plug-in at
 * `enhoxhh`.
 */

/** A BAdI implementation's document (`GET …/enhancements/enhoxhb/<name>`). */
export const BADI_IMPLEMENTATION_XML = String.raw`<?xml version="1.0" encoding="utf-8"?><enho:objectData adtcore:responsible="SAPUSER01" adtcore:masterLanguage="EN" adtcore:masterSystem="SID" adtcore:abapLanguageVersion="standard" adtcore:name="ZDEMO_BADI_IMPL" adtcore:type="ENHO/XHB" adtcore:changedAt="2026-01-01T00:00:00Z" adtcore:version="active" adtcore:createdAt="2026-01-01T00:00:00Z" adtcore:changedBy="SAPUSER01" adtcore:createdBy="SAPUSER01" adtcore:description="BAdI implementation description" adtcore:language="EN" xmlns:enho="http://www.sap.com/adt/enhancements/enho" xmlns:adtcore="http://www.sap.com/adt/core"><atom:link href="versions" rel="http://www.sap.com/adt/relations/versions" title="Historic versions" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/repository/informationsystem/abaplanguageversions?uri=%2Fsap%2Fbc%2Fadt%2Fenhancements%2Fenhoxhb%2Fzdemo_badi_impl" rel="http://www.sap.com/adt/relations/informationsystem/abaplanguageversions" type="application/vnd.sap.adt.nameditems.v1+xml" title="Allowed ABAP language versions" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/vit/wb/object_type/enhoxh/object_name/ZDEMO_BADI_IMPL" rel="self" type="application/vnd.sap.sapgui" title="Representation in SAP GUI" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="./zdemo_badi_impl" rel="http://www.sap.com/adt/relations/source" type="text/html" title="Landing Page (HTML)" xmlns:atom="http://www.w3.org/2005/Atom"/><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zdemo" adtcore:type="DEVC/K" adtcore:name="ZDEMO" adtcore:description="Package description"/><enho:contentCommon enho:toolType="BADI_IMPL" enho:adjustmentStatus="adjusted" enho:upgradeFlag="false" enho:switchSupported="true"><enho:usages><enhcore:referencedObject enhcore:program_id="R3TR" enhcore:element_usage="USEO" enhcore:upgrade="false" enhcore:automatic_transport="false" xmlns:enhcore="http://www.sap.com/abapsource/enhancementscore"><enhcore:objectReference adtcore:uri="/sap/bc/adt/oo/classes/zcl_demo_impl" adtcore:type="CLAS/OC" adtcore:name="ZCL_DEMO_IMPL"/><enhcore:mainObjectReference adtcore:uri="/sap/bc/adt/oo/classes/zcl_demo_impl" adtcore:type="CLAS/OC" adtcore:name="ZCL_DEMO_IMPL"/></enhcore:referencedObject><enhcore:referencedObject enhcore:program_id="R3TR" enhcore:element_usage="EXTO" enhcore:upgrade="false" enhcore:automatic_transport="false" xmlns:enhcore="http://www.sap.com/abapsource/enhancementscore"><enhcore:objectReference adtcore:uri="/sap/bc/adt/enhancements/enhsxsb/zdemo_spot" adtcore:type="ENHS/XSB" adtcore:name="ZDEMO_SPOT"/><enhcore:mainObjectReference adtcore:uri="/sap/bc/adt/enhancements/enhsxsb/zdemo_spot" adtcore:type="ENHS/XSB" adtcore:name="ZDEMO_SPOT"/></enhcore:referencedObject><enhcore:referencedObject enhcore:program_id="R3TR" enhcore:element_usage="USEO" enhcore:upgrade="false" enhcore:automatic_transport="false" xmlns:enhcore="http://www.sap.com/abapsource/enhancementscore"><enhcore:objectReference adtcore:uri="/sap/bc/adt/oo/interfaces/zif_demo_badi" adtcore:type="INTF/OI" adtcore:name="ZIF_DEMO_BADI"/><enhcore:mainObjectReference adtcore:uri="/sap/bc/adt/oo/interfaces/zif_demo_badi" adtcore:type="INTF/OI" adtcore:name="ZIF_DEMO_BADI"/></enhcore:referencedObject></enho:usages></enho:contentCommon><enho:contentSpecific><enho:badiTechnology><enho:badiImplementations><enho:badiImplementation enho:name="ZDEMO_IMPL_01" enho:shortText="Demo implementation" enho:example="false" enho:default="false" enho:active="true" enho:customizingLock="X" enho:runtimeBehaviorShorttext="The implementation will be called"><enho:enhancementSpot adtcore:uri="/sap/bc/adt/enhancements/enhsxsb/zdemo_spot" adtcore:type="ENHS/XSB" adtcore:name="ZDEMO_SPOT"/><enho:badiDefinition adtcore:uri="/sap/bc/adt/enhancements/enhsxsb/zdemo_spot#type=enhs%2fxb;name=zdemo_badi" adtcore:type="ENHS/XB" adtcore:name="ZDEMO_BADI"/><enho:implementingClass adtcore:uri="/sap/bc/adt/oo/classes/zcl_demo_impl" adtcore:type="CLAS/OC" adtcore:name="ZCL_DEMO_IMPL"/></enho:badiImplementation></enho:badiImplementations></enho:badiTechnology></enho:contentSpecific></enho:objectData>`;

/** A source code plug-in's document (`GET …/enhancements/enhoxhh/<name>`). */
export const SOURCE_PLUGIN_XML = String.raw`<?xml version="1.0" encoding="utf-8"?><enho:enhancement abapsource:sourceUri="./zdemo_plugin/source/main" abapsource:fixPointArithmetic="false" abapsource:activeUnicodeCheck="false" adtcore:responsible="SAPUSER01" adtcore:masterLanguage="EN" adtcore:masterSystem="SID" adtcore:abapLanguageVersion="standard" adtcore:name="ZDEMO_PLUGIN" adtcore:type="ENHO/XHH" adtcore:changedAt="2026-01-01T00:00:00Z" adtcore:version="active" adtcore:createdAt="2026-01-01T00:00:00Z" adtcore:changedBy="SAPUSER01" adtcore:createdBy="SAPUSER01" adtcore:description="Plug-in description" adtcore:language="EN" xmlns:enho="http://www.sap.com/adt/enhancements/enho" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:adtcore="http://www.sap.com/adt/core"><atom:link href="./zdemo_plugin/source/main/versions" rel="http://www.sap.com/adt/relations/versions" title="Historic versions" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/repository/informationsystem/abaplanguageversions?uri=%2Fsap%2Fbc%2Fadt%2Fenhancements%2Fenhoxhh%2Fzdemo_plugin%2Fsource%2Fmain" rel="http://www.sap.com/adt/relations/informationsystem/abaplanguageversions" type="application/vnd.sap.adt.nameditems.v1+xml" title="Allowed ABAP language versions" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="./zdemo_plugin/source/main" rel="http://www.sap.com/adt/relations/source" type="text/plain" title="Source Content" etag="ETAG" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="./zdemo_plugin/source/main" rel="http://www.sap.com/adt/relations/source" type="text/html" title="Source Content (HTML)" etag="" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/vit/wb/object_type/enhoxh/object_name/ZDEMO_PLUGIN" rel="self" type="application/vnd.sap.sapgui" title="Representation in SAP Gui" xmlns:atom="http://www.w3.org/2005/Atom"/><atom:link href="/sap/bc/adt/functions/groups/zdemo_group/enhancements/options?enhancementImplementation=ZDEMO_PLUGIN" rel="http://www.sap.com/adt/relations/enhancementOptionsOfEnhancedObject" type="application/vnd.sap.adt.enhancementoptions.v2+xml" title="Enhancement Options" xmlns:atom="http://www.w3.org/2005/Atom"/><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zdemo" adtcore:type="DEVC/K" adtcore:name="ZDEMO" adtcore:description="Package description"/><enho:contentCommon enho:toolType="HOOK_IMPL" enho:adjustmentStatus="adjusted" enho:upgradeFlag="false"><enho:usages><enhcore:referencedObject enhcore:program_id="R3TR" enhcore:element_usage="REDO" enhcore:upgrade="false" enhcore:automatic_transport="false" xmlns:enhcore="http://www.sap.com/abapsource/enhancementscore"><enhcore:objectReference adtcore:uri="/sap/bc/adt/functions/groups/zdemo_group" adtcore:type="FUGR/F" adtcore:name="ZDEMO_GROUP"/><enhcore:mainObjectReference adtcore:uri="/sap/bc/adt/functions/groups/zdemo_group" adtcore:type="FUGR/F" adtcore:name="ZDEMO_GROUP"/></enhcore:referencedObject><enhcore:referencedObject enhcore:program_id="LIMU" enhcore:element_usage="REDI" enhcore:parent="#///contentCommon/usages/1" enhcore:upgrade="false" enhcore:automatic_transport="false" xmlns:enhcore="http://www.sap.com/abapsource/enhancementscore"><enhcore:objectReference adtcore:uri="/sap/bc/adt/functions/groups/zdemo_group/includes/lzdemo_groupl02" adtcore:type="FUGR/I" adtcore:name="LZDEMO_GROUPL02"/><enhcore:mainObjectReference adtcore:uri="/sap/bc/adt/functions/groups/zdemo_group" adtcore:type="FUGR/F" adtcore:name="ZDEMO_GROUP"/></enhcore:referencedObject></enho:usages></enho:contentCommon><enho:contentSpecific><enho:hookTechnology enho:nextId="2"><enho:enhancedObject adtcore:uri="/sap/bc/adt/functions/groups/zdemo_group" adtcore:type="FUGR/F" adtcore:name="ZDEMO_GROUP"/><enho:hookImplementation enho:id="1" enho:spotname="" enho:programname="SAPLZDEMO_GROUP" enho:overwrite="" enho:method="" enho:enhmode="D" enho:full_name="\PR:SAPLZDEMO_GROUP\TY:LCL_DEMO\ME:GET_DEMO\SE:END\EI" enho:full_description=" Typ LCL_DEMO, Method GET_DEMO, End"><atom:link href="/sap/bc/adt/functions/groups/zdemo_group/includes/lzdemo_groupl02/source/main#start=186,2" rel="enclosure" title="The enclosing object" xmlns:atom="http://www.w3.org/2005/Atom"/></enho:hookImplementation></enho:hookTechnology></enho:contentSpecific></enho:enhancement>`;

/** What {@link BADI_IMPLEMENTATION_XML} says, as the reads answer it. */
export const BADI_IMPLEMENTATION_METADATA = {
  name: 'ZDEMO_BADI_IMPL',
  type: 'ENHO/XHB',
  description: 'BAdI implementation description',
  package: 'ZDEMO',
  tool_type: 'BADI_IMPL',
  objects: [
    { name: 'ZCL_DEMO_IMPL', type: 'CLAS/OC', usage: 'USEO' },
    { name: 'ZDEMO_SPOT', type: 'ENHS/XSB', usage: 'EXTO' },
    { name: 'ZIF_DEMO_BADI', type: 'INTF/OI', usage: 'USEO' },
  ],
  badi_implementations: [
    {
      name: 'ZDEMO_IMPL_01',
      short_text: 'Demo implementation',
      active: true,
      default: false,
      example: false,
      enhancement_spot: 'ZDEMO_SPOT',
      badi_definition: 'ZDEMO_BADI',
      implementing_class: 'ZCL_DEMO_IMPL',
    },
  ],
};

/** What {@link SOURCE_PLUGIN_XML} says, as the reads answer it. */
export const SOURCE_PLUGIN_METADATA = {
  name: 'ZDEMO_PLUGIN',
  type: 'ENHO/XHH',
  description: 'Plug-in description',
  package: 'ZDEMO',
  tool_type: 'HOOK_IMPL',
  objects: [
    { name: 'ZDEMO_GROUP', type: 'FUGR/F', usage: 'REDO' },
    {
      name: 'LZDEMO_GROUPL02',
      type: 'FUGR/I',
      usage: 'REDI',
      main_object: { name: 'ZDEMO_GROUP', type: 'FUGR/F' },
    },
  ],
};
