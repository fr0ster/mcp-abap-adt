/**
 * An ADT type code in the server's production source — `src` and every
 * package directory's `src`, tool descriptions included — is typed by the
 * tables of `@mcp-abap-adt/interfaces-adt`, and a code named in a comment or
 * inside a string is a code of the tables (`helpers/typeCodeScan.ts` has the
 * rules). The program is built from `tsconfig.test.json`, which maps every
 * package of this repository to its source.
 *
 * What looks like a code and is not one goes into ALLOWED, with its reason;
 * an entry that matches no finding fails too, so the list cannot rot.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../helpers/repoRoot';
import {
  productionFiles,
  typeCodeFindings,
} from '../unit/sources/helpers/typeCodeScan';

const ROOT = repositoryRoot(__dirname);
const TSCONFIG = join(ROOT, 'tsconfig.test.json');

/** `src`, and the `src` of every package directory of the repository. */
const SOURCE_DIRS: readonly string[] = [
  join(ROOT, 'src'),
  ...readdirSync(ROOT, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name !== 'node_modules' &&
        existsSync(join(ROOT, entry.name, 'package.json')) &&
        existsSync(join(ROOT, entry.name, 'src')),
    )
    .map((entry) => join(ROOT, entry.name, 'src')),
];

/** `<file>:<literal or word>` → why it is not a type code. */
const ALLOWED: ReadonlyMap<string, string> = new Map([
  [
    'src/lib/readings/results/answeredObject.ts:PROG/PS',
    'An example of a code no table holds, which an answer may carry and `unknownType` exists for: the comment explains exactly that.',
  ],
  [
    'src/lib/readings/results/answeredObject.ts:CLAS/OM',
    'An example of a code no table holds, which an answer may carry and `unknownType` exists for: the comment explains exactly that.',
  ],
  [
    'src/handlers/enhancement/readonly/enhancementAvailability.ts:ENHS/XS',
    'A plain enhancement spot as the repository search answers its type (`adtcore:type`): a type ADT does not expose (measured, the collection answers `500`), so no API serves it and no table holds it; the reader names it and stops. Keyed by what SAP answers, and named so in the comment.',
  ],
  [
    'src/handlers/enhancement/readonly/enhancementAvailability.ts:ENHO/XH',
    'A class enhancement as the repository search answers its type: a type ADT does not expose (measured, `500`), so no table holds it; the reader names it and stops.',
  ],
  [
    'src/handlers/enhancement/readonly/handleGetEnhancementImpl.ts:ENHO/XH',
    'The words a caller gets for a class enhancement, which ADT does not expose: the type as SAP answers it, held by no table.',
  ],
  [
    'src/handlers/enhancement/readonly/handleGetEnhancements.ts:ENHO/XH',
    'The words of an argument on what the list leaves out: a class enhancement, which ADT does not expose, by the type SAP answers for it; no table holds it.',
  ],
  [
    'script-library/src/shipped.ts:ENHO/XH',
    "read-class-enhancement's type of a class enhancement in a where-used list, as SAP answers it: ADT does not expose the type, so no table holds it; the script keeps the users of that type.",
  ],
  [
    'src/handlers/data_element/high/handleCreateDataElement.ts:CHAR',
    'The ABAP data type a data element defaults to (the DDIC built-in type `CHAR`), not an object type; it is also the search name of characteristics (`CHAR/8B`), which this literal does not mean.',
  ],
  [
    'src/handlers/domain/high/handleCreateDomain.ts:CHAR',
    'The ABAP data type a domain defaults to (the DDIC built-in type `CHAR`), not an object type; it is also the search name of characteristics (`CHAR/8B`), which this literal does not mean.',
  ],
  [
    'src/lib/strategies/abapIncludeStatement.ts:TYPE',
    'The ABAP keyword `INCLUDE TYPE` (a structure include in a type definition), compared with the word after `INCLUDE`, not an object type; it is also a search name (`TYPE/DG`), which this literal does not mean.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:CLAS/OM',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:CLAS/OCN',
    "A local include: the type SAP's list of inactive objects has for a class's part; no interfaces-adt table holds element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.",
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:CLAS/OSU',
    "The public section: the type SAP's list of inactive objects has for a class's part; no interfaces-adt table holds element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.",
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:CLAS/OSO',
    "The protected section: the type SAP's list of inactive objects has for a class's part; no interfaces-adt table holds element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.",
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:CLAS/OSI',
    "The private section: the type SAP's list of inactive objects has for a class's part; no interfaces-adt table holds element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.",
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:INTF/IO',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:PROG/PE',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:PROG/PU',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:PROG/PM',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:FUGR/PU',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'src/lib/sourceParts/elementTypes.ts:FUGR/PE',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'guides/src/scriptExamples.ts:PROG/PE',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'guides/src/scriptExamples.ts:PROG/PU',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'script-library/src/shipped.ts:ENHO/XH',
    'A class enhancement as a where-used list answers its type, which read-class-enhancement keeps: a type ADT does not expose (measured, `500`), so no table holds it.',
  ],
  [
    'script-library/src/shipped.ts:ENHS/XB',
    'A BAdI definition as the repository search answers its type, which read-enhancements finds by its exact name: no API serves it, so no table holds it.',
  ],
  [
    'script-library/src/shipped.ts:CLAS/OR',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'script-library/src/shipped.ts:CLAS/OM',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'script-library/src/shipped.ts:CLAS/ON',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'script-library/src/shipped.ts:CLAS/OF',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'script-library/src/shipped.ts:CLAS/OLF',
    'ADT outline element type; no interfaces-adt table holds outline element types yet — the table is added in the capability-table redesign after 26.6.0, which removes this entry.',
  ],
  [
    'guides/src/scriptExamples.ts:PROG/P',
    "A guide's example argument, written as the model writes it: the guides package depends on lib alone, not on the type tables, so the value cannot be typed by them; `scriptCalls.test.ts` runs the example through the tool's registered schema. It is also the outline's program element type (no interfaces-adt table holds outline element types yet; the table is added in the capability-table redesign after 26.6.0, which removes this entry).",
  ],
  [
    'guides/src/useCases/analysis.ts:PROG/P',
    "A use case's example argument, written as the model writes it: the guides package depends on lib alone, not on the type tables, so the value cannot be typed by them; `useCaseProfiles.test.ts` runs the arguments through the tool's registered schema.",
  ],
  [
    'guides/src/useCases/support.ts:PROG/P',
    "A use case's example argument, written as the model writes it: the guides package depends on lib alone, not on the type tables, so the value cannot be typed by them; `useCaseProfiles.test.ts` runs the arguments through the tool's registered schema.",
  ],
  [
    'guides/src/useCases/support.ts:MSAG/N',
    "A use case's example argument, written as the model writes it: the guides package depends on lib alone, not on the type tables, so the value cannot be typed by them; `useCaseProfiles.test.ts` runs the arguments through the tool's registered schema.",
  ],
  [
    'guides/src/useCases/development.ts:CHAR',
    "The ABAP data type of a use case's example domain (the DDIC built-in type `CHAR`), not an object type; it is also the search name of characteristics (`CHAR/8B`), which this value does not mean.",
  ],
  [
    'guides/src/guidePieces.ts:CLAS',
    'The scriptExamples.ts value of the same code, in the words generated from it (`npm run pieces:generate`).',
  ],
  [
    'guides/src/guidePieces.ts:PROG/PE',
    'The scriptExamples.ts value of the same code, in the words generated from it (`npm run pieces:generate`).',
  ],
  [
    'guides/src/guidePieces.ts:PROG/PU',
    'The scriptExamples.ts value of the same code, in the words generated from it (`npm run pieces:generate`).',
  ],
]);

describe('type codes in production source come from the tables', () => {
  const findings = typeCodeFindings(
    ROOT,
    TSCONFIG,
    SOURCE_DIRS.flatMap((dir) => productionFiles(dir)),
  );

  it('scans src and every package directory', () => {
    assert.ok(SOURCE_DIRS.length > 10, `${SOURCE_DIRS.length} directories`);
  });

  it('types every code literal and names only table codes in comments and strings', () => {
    assert.deepEqual(
      findings
        .filter((finding) => !ALLOWED.has(finding.key))
        .map((finding) => finding.line),
      [],
    );
  });

  it('keeps no allow-list entry that matches no finding', () => {
    const keys = new Set(findings.map((finding) => finding.key));
    assert.deepEqual(
      [...ALLOWED.keys()].filter((key) => !keys.has(key)),
      [],
    );
  });
});
