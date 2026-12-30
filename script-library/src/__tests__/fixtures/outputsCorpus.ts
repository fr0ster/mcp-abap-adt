/**
 * Corpora written by hand for the outputs of `analysis/code-facts.js`: a
 * stock report that shows a list itself, a grid and a tree through function
 * modules, and more by the ways a call is not written as one.
 */
import type { Entry } from './factsCorpus';

export const STOCK = { type: 'PROG', name: 'ZSTOCK' } as const;

const program = '/sap/bc/adt/programs/programs/zstock/source/main';
const fmodule = (name: string): string =>
  `/sap/bc/adt/functions/groups/zstock/fmodules/${name}/source/main`;
const forms =
  '/sap/bc/adt/functions/groups/zstock/includes/lzstockf01/source/main';
const global = (name: string): string =>
  `/sap/bc/adt/oo/classes/${name}/source/main`;

/** A unit whose text stands in `include` from line `first` on. */
const unit = (
  level: string,
  part: string,
  include: string,
  first: number,
  text: readonly string[],
) => ({
  level,
  part,
  text,
  segments: [
    {
      include,
      first_line: first,
      last_line: first + text.length - 1,
      unit_line: 1,
    },
  ],
});

const root = (units: Entry['units']): Entry => ({
  type: 'PROG/P',
  name: 'ZSTOCK',
  units,
  index: { depth: 0 },
});

export const stockCorpus: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'DATA: gv_name TYPE funcname, gs_set TYPE zset, go_stock TYPE REF TO zcl_stock.',
    ]),
    unit('event', 'START-OF-SELECTION', program, 3, [
      'START-OF-SELECTION.',
      "  CALL FUNCTION 'Z_STOCK_GRID'.",
      '  PERFORM show_tree.',
      "  gs_set-callback = 'ON_DOUBLE_CLICK'.",
      '  go_stock->notify( ).',
    ]),
    unit('form', 'SHOW_TREE', program, 8, [
      'FORM show_tree.',
      "  CALL FUNCTION 'Z_STOCK_TREE'.",
      '  gv_name = 1.',
      '  CALL FUNCTION gv_name.',
      "  CALL FUNCTION 'Z_ELSEWHERE'.",
      "  CALL FUNCTION 'REUSE_ALV_LIST_DISPLAY' EXPORTING i_structure_name = 'ZSTOCK_S_DIRECT'.",
      'ENDFORM.',
    ]),
    unit('form', 'ON_DOUBLE_CLICK', program, 15, [
      'FORM on_double_click.',
      "  CALL FUNCTION 'GUI_DOWNLOAD' TABLES data_tab = gt.",
      'ENDFORM.',
    ]),
  ]),
  {
    type: 'FUGR/F',
    name: 'ZSTOCK',
    index: { depth: 1 },
    units: [
      unit('declarations', 'LZSTOCKTOP', forms.replace('f01', 'top'), 1, [
        'FUNCTION-POOL zstock.',
        'DATA: go_tree TYPE REF TO cl_gui_alv_tree, gt_fcat TYPE lvc_t_fcat.',
      ]),
      unit('function', 'Z_STOCK_GRID', fmodule('z_stock_grid'), 1, [
        'FUNCTION z_stock_grid.',
        '  DATA lt_fcat TYPE slis_t_fieldcat_alv.',
        "  CALL FUNCTION 'REUSE_ALV_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZSTOCK_S_GRID' CHANGING ct_fieldcat = lt_fcat.",
        '  SORT lt_fcat.',
        '  PERFORM sort_it TABLES lt_fcat.',
        "  CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' EXPORTING it_fieldcat = lt_fcat[] TABLES t_outtab = gt.",
        "  CALL FUNCTION 'Z_ELSEWHERE'.",
        'ENDFUNCTION.',
      ]),
      // SAP keeps modules and forms behind a function module in its include.
      unit('function', 'Z_STOCK_TREE', fmodule('z_stock_tree'), 1, [
        'FUNCTION z_stock_tree.',
        '  CALL SCREEN 200.',
        'ENDFUNCTION.',
        'MODULE status_0200 OUTPUT.',
        '  CREATE OBJECT go_tree.',
        "  PERFORM columns USING 'X' space CHANGING gt_fcat.",
        '  CALL METHOD go_tree->set_table_for_first_display CHANGING it_outtab = gt it_fieldcatalog = gt_fcat.',
        'ENDMODULE.',
        'FORM columns USING VALUE(pv_a) TYPE c pt_any TYPE STANDARD TABLE',
        '             CHANGING pt_columns TYPE lvc_t_fcat.',
        '  CLEAR pv_a.',
        "  CALL FUNCTION 'LVC_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZSTOCK_S_TREE' CHANGING ct_fieldcat = pt_columns.",
        'ENDFORM.',
      ]),
      unit('form', 'BY_HAND', forms, 1, [
        'FORM by_hand. DATA lt_own TYPE lvc_t_fcat.',
        '  APPEND ls_col TO lt_own.',
        '  PERFORM handed_over USING lt_own.',
        'ENDFORM.',
      ]),
      unit('form', 'HANDED_OVER', forms, 5, [
        'FORM handed_over USING pt_own TYPE lvc_t_fcat.',
        "  CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY_LVC' EXPORTING it_fieldcat_lvc = pt_own.",
        'ENDFORM.',
      ]),
      unit('form', 'UNKNOWN_SOURCE', forms, 8, [
        'FORM unknown_source.',
        "  CALL FUNCTION 'REUSE_ALV_HIERSEQ_LIST_DISPLAY' EXPORTING it_fieldcat = gt_nowhere.",
        "  CALL FUNCTION 'Z_NEVER_REACHED'.",
        'ENDFORM.',
      ]),
      unit('form', 'SORT_IT', forms, 12, [
        'FORM sort_it TABLES pt.',
        'ENDFORM.',
      ]),
    ],
  },
  {
    type: 'CLAS/OC',
    name: 'ZCL_STOCK',
    index: { depth: 1 },
    units: [
      unit('declarations', 'ZCL_STOCK', global('zcl_stock'), 10, [
        'CLASS zcl_stock DEFINITION INHERITING FROM zcl_stock_base.',
        '  PUBLIC SECTION.',
        '    METHODS notify.',
        'ENDCLASS.',
      ]),
      unit('method', 'NOTIFY', global('zcl_stock'), 1, [
        'METHOD notify.',
        '  mail( ).',
        'ENDMETHOD.',
      ]),
    ],
  },
  {
    type: 'CLAS/OC',
    name: 'ZCL_STOCK_BASE',
    index: { depth: 2 },
    units: [
      unit('declarations', 'ZCL_STOCK_BASE', global('zcl_stock_base'), 10, [
        'CLASS zcl_stock_base DEFINITION.',
        '  PROTECTED SECTION.',
        '    METHODS mail.',
        'ENDCLASS.',
      ]),
      unit('method', 'MAIL', global('zcl_stock_base'), 1, [
        'METHOD mail.',
        "  CALL FUNCTION 'SO_DOCUMENT_SEND_API1'.",
        'ENDMETHOD.',
      ]),
    ],
  },
  {
    type: 'ENHO/XHH',
    name: 'ZSTOCK_ENH',
    index: { depth: null, kind: 'enhancement' },
    units: [
      {
        ...unit(
          'enhancement',
          'ZSTOCK_ENH',
          '/sap/bc/adt/enhancements/enhoxhh/zstock_enh/source/main',
          1,
          ["CALL FUNCTION 'BAL_DB_SAVE'."],
        ),
        hooks: [{ object: 'PROG/P ZSTOCK', include: program, line: 10 }],
      },
    ],
  },
];

/** Two forms that hand the same catalog to each other. */
export const cyclic: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'DATA gt_fcat TYPE lvc_t_fcat.',
      'PERFORM one USING gt_fcat.',
    ]),
    unit('form', 'ONE', program, 4, [
      'FORM one USING pt.',
      '  PERFORM two USING pt.',
      'ENDFORM.',
    ]),
    unit('form', 'TWO', program, 7, [
      'FORM two USING pt_b.',
      '  PERFORM one USING pt_b.',
      "  CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' EXPORTING it_fieldcat = pt_b.",
      'ENDFORM.',
    ]),
  ]),
];

/** A root whose ALV function module is itself in the corpus. */
export const printing: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      "CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY'.",
    ]),
  ]),
  {
    type: 'FUGR/F',
    name: 'ZALV',
    index: { depth: 1 },
    units: [
      unit(
        'function',
        'REUSE_ALV_GRID_DISPLAY',
        fmodule('reuse_alv_grid_display'),
        1,
        [
          'FUNCTION reuse_alv_grid_display.',
          "  CALL FUNCTION 'REUSE_ALV_LIST_DISPLAY'.",
          'ENDFUNCTION.',
        ],
      ),
    ],
  },
];

/** Two grids of their own structures, shown by one function module the corpus holds: it hands its catalog on and adds to it. */
export const twoGrids: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'DATA: gt_one TYPE slis_t_fieldcat_alv, gt_two TYPE slis_t_fieldcat_alv.',
      "CALL FUNCTION 'REUSE_ALV_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZONE' CHANGING ct_fieldcat = gt_one.",
      "CALL FUNCTION 'REUSE_ALV_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZTWO' CHANGING ct_fieldcat = gt_two.",
      "CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' EXPORTING it_fieldcat = gt_one.",
      'PERFORM polish CHANGING gt_two.',
      "CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' EXPORTING it_fieldcat = gt_two.",
    ]),
    // Both catalogs pass through here: neither is made of the other's structure.
    unit('form', 'POLISH', program, 8, [
      'FORM polish CHANGING pt_any.',
      '  SORT pt_any.',
      'ENDFORM.',
      'FORM never CHANGING pt_other.',
      '  PERFORM polish CHANGING gt_one.',
      'ENDFORM.',
    ]),
  ]),
  {
    type: 'FUGR/F',
    name: 'ZALV',
    index: { depth: 1 },
    units: [
      unit(
        'function',
        'REUSE_ALV_GRID_DISPLAY',
        fmodule('reuse_alv_grid_display'),
        1,
        [
          'FUNCTION reuse_alv_grid_display IMPORTING it_fieldcat TYPE slis_t_fieldcat_alv.',
          '  APPEND ls_more TO it_fieldcat.',
          '  CALL FUNCTION gv_exit.',
          'ENDFUNCTION.',
        ],
      ),
    ],
  },
];

/** A local class that keeps its catalog in an attribute, and one that is handed it. */
export const keptInAClass: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'CLASS lcl_view DEFINITION.',
      '  PUBLIC SECTION.',
      '    METHODS: show, columns, list IMPORTING it_columns TYPE slis_t_fieldcat_alv.',
      '    DATA: mo_grid TYPE REF TO cl_gui_alv_grid, mt_fcat TYPE lvc_t_fcat.',
      'ENDCLASS.',
      'DATA: go_view TYPE REF TO lcl_view, gt_list TYPE slis_t_fieldcat_alv.',
      'CREATE OBJECT go_view.',
      'go_view->show( ).',
      "CALL FUNCTION 'REUSE_ALV_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZLIST' CHANGING ct_fieldcat = gt_list.",
      'go_view->list( it_columns = gt_list ).',
    ]),
    unit('method', 'LCL_VIEW=>SHOW', program, 12, [
      'METHOD show.',
      '  columns( ).',
      '  me->mo_grid->set_table_for_first_display( CHANGING it_outtab = gt it_fieldcatalog = me->mt_fcat ).',
      'ENDMETHOD.',
    ]),
    unit('method', 'LCL_VIEW=>COLUMNS', program, 16, [
      'METHOD columns.',
      "  CALL FUNCTION 'LVC_FIELDCATALOG_MERGE' EXPORTING i_structure_name = 'ZVIEW' CHANGING ct_fieldcat = mt_fcat.",
      'ENDMETHOD.',
    ]),
    unit('method', 'LCL_VIEW=>LIST', program, 19, [
      'METHOD list.',
      "  CALL FUNCTION 'REUSE_ALV_LIST_DISPLAY' EXPORTING it_fieldcat = it_columns.",
      'ENDMETHOD.',
    ]),
  ]),
];

/** Outputs of a report, of what it calls and of what that calls, the farther ones first in the code. */
export const nearAndFar: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, ['REPORT zstock.']),
    unit('form', 'FAR', program, 2, [
      'FORM far.',
      '  NEW-PAGE PRINT ON.',
      'ENDFORM.',
    ]),
    unit('form', 'NEAR', program, 5, [
      'FORM near.',
      '  WRITE / gv_one.',
      '  PERFORM far.',
      'ENDFORM.',
    ]),
    unit('event', 'START-OF-SELECTION', program, 9, [
      'START-OF-SELECTION.',
      '  PERFORM near.',
      "  CALL FUNCTION 'Z_STOCK_NEAR'.",
      '  TRANSFER gv_one TO gv_file.',
    ]),
  ]),
  {
    type: 'FUGR/F',
    name: 'ZSTOCK',
    index: { depth: 1 },
    units: [
      unit('function', 'Z_STOCK_NEAR', fmodule('z_stock_near'), 1, [
        'FUNCTION z_stock_near.',
        '  WRITE / gv_two.',
        'ENDFUNCTION.',
        'FORM nobody.',
        '  NEW-PAGE PRINT ON.',
        'ENDFORM.',
      ]),
    ],
  },
];

/** A report with a grid class of its own, which downloads and calls a module the corpus does not hold. */
export const withOwnGrid: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'DATA go_grid TYPE REF TO zcl_own_grid.',
      'CREATE OBJECT go_grid.',
      'go_grid->save( ).',
    ]),
  ]),
  {
    type: 'CLAS/OC',
    name: 'ZCL_OWN_GRID',
    index: { depth: 1 },
    units: [
      unit('declarations', 'ZCL_OWN_GRID', global('zcl_own_grid'), 10, [
        'CLASS zcl_own_grid DEFINITION INHERITING FROM cl_gui_alv_grid.',
        '  PUBLIC SECTION.',
        '    METHODS save.',
        'ENDCLASS.',
      ]),
      unit('method', 'SAVE', global('zcl_own_grid'), 1, [
        'METHOD save.',
        "  CALL FUNCTION 'GUI_DOWNLOAD'.",
        "  CALL FUNCTION 'Z_PRINT_STOCK'.",
        'ENDMETHOD.',
      ]),
    ],
  },
];

/** A control class whose objects its own method makes. */
export const selfMade: readonly Entry[] = [
  root([
    unit('declarations', 'ZSTOCK', program, 1, [
      'REPORT zstock.',
      'zcl_self_made=>create( ).',
    ]),
  ]),
  {
    type: 'CLAS/OC',
    name: 'ZCL_SELF_MADE',
    index: { depth: 1 },
    units: [
      unit('declarations', 'ZCL_SELF_MADE', global('zcl_self_made'), 10, [
        'CLASS zcl_self_made DEFINITION INHERITING FROM cl_gui_control.',
        '  PUBLIC SECTION.',
        '    CLASS-METHODS create.',
        'ENDCLASS.',
      ]),
      unit('method', 'CREATE', global('zcl_self_made'), 1, [
        'METHOD create.',
        '  CREATE OBJECT go_one TYPE zcl_self_made.',
        'ENDMETHOD.',
      ]),
    ],
  },
];

/**
 * A report, a form nothing calls, and the modules they call that the corpus
 * does not hold: `idle` those of the form, `used` those of the report.
 */
export const withIdleCode = (
  used: readonly string[],
  idle: readonly string[],
): readonly Entry[] => {
  const called = (names: readonly string[]) =>
    names.map((name) => `  CALL FUNCTION '${name}'.`);
  return [
    root([
      unit('declarations', 'ZSTOCK', program, 1, ['REPORT zstock.']),
      unit('form', 'IDLE', program, 2, [
        'FORM idle.',
        ...called(idle),
        'ENDFORM.',
      ]),
      unit('event', 'START-OF-SELECTION', program, 20, [
        'START-OF-SELECTION.',
        ...called(used),
      ]),
    ]),
  ];
};
