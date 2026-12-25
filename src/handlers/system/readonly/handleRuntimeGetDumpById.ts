import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import { XMLParser } from 'fast-xml-parser';
import * as z from 'zod';
import { answer, answerFailure, answerPayload } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonValue } from '../../../lib/json';
import { afterLast, digitsAfter } from '../../../lib/plainText';
import { analyseException } from '../../../lib/readings';
import { return_error } from '../../../lib/utils';
import { parseXml } from '../../../lib/xml/node';
import {
  attr,
  child,
  childAt,
  isList,
  type XmlRead,
} from '../../../lib/xml/tree';
import { parseRuntimePayloadToJson } from './runtimePayloadParser';

/**
 * Which sections of the formatted view an answer holds: their indexes, as
 * the formatted view without `sections` lists them, or `all` for the whole
 * text. Shared with compact `HandlerFeed` (`dump_sections`).
 */
export const FORMATTED_SECTIONS_FIELD = z
  .union([z.array(z.number().int().min(0)), z.literal('all')])
  .optional()
  .describe(
    'With view "formatted": the sections to read — their indexes, as the formatted view without sections lists them — or "all" for the whole text. Absent: the dump\'s summary and the list of its sections, without the text (it runs to hundreds of kilobytes).',
  );

export const TOOL_DEFINITION = {
  name: 'RuntimeGetDumpById',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Reads an ABAP runtime dump by its id, with a summary of where and why its program terminated.',
      ),
    }),
  ),
  inputSchema: z.object({
    dump_id: z
      .string()
      .describe("The dump's id, or its URI as a dumps feed entry carries it."),
    view: z
      .enum(['default', 'summary', 'formatted'])
      .default('default')
      .optional()
      .describe(
        'Dump view mode: default payload, summary section, or formatted long text. The summary fields are read from view "default" only.',
      ),
    response_mode: z
      .enum(['payload', 'summary', 'both'])
      .optional()
      .describe(
        'What is returned: "payload" — the parsed dump, "summary" — runtime error, exception, terminated program, time, user and termination position, "both" — summary and payload. "summary" and "both" need view "default". Default: "both" with view "default", "payload" with the other views.',
      ),
    sections: FORMATTED_SECTIONS_FIELD,
  }),
} as const;

type RuntimeGetDumpByIdArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** One section of a formatted dump: its place, its heading as written, its size. */
export interface FormattedSection {
  readonly index: number;
  readonly heading: string;
  readonly chars: number;
}

/**
 * A formatted dump's sections: each run of lines between two lines of
 * dashes, the way SAP frames them (measured on premise, 2026-12-25: a
 * 764,002-character text in 130 such blocks, the `Selected Variables`
 * block split by its own frames). A block of blank lines is none. Its
 * heading is its first line, without the frame's leading `|`, trimmed — as
 * written, in the logon language; nothing is matched against it.
 */
export function formattedSections(
  text: string,
): { section: FormattedSection; text: string }[] {
  const sections: { section: FormattedSection; text: string }[] = [];
  let block: string[] = [];
  const close = () => {
    const lines = block;
    block = [];
    const first = lines.find((line) => line.trim() !== '');
    if (first === undefined) return;
    const body = lines.join('\n');
    // A framed line opens and closes with `|`.
    const opened = first.startsWith('|') ? first.slice(1) : first;
    const trimmed = opened.trimEnd();
    const heading = (
      trimmed.endsWith('|') ? trimmed.slice(0, -1) : trimmed
    ).trim();
    sections.push({
      section: { index: sections.length, heading, chars: body.length },
      text: body,
    });
  };
  for (const line of text.split('\n')) {
    if (isFrame(line)) close();
    else block.push(line.endsWith('\r') ? line.slice(0, -1) : line);
  }
  close();
  return sections;
}

/** A frame line: dashes only (the line break's carriage return aside), at least ten. */
function isFrame(line: string): boolean {
  const text = line.endsWith('\r') ? line.slice(0, -1) : line;
  if (text.length < 10) return false;
  for (const character of text) if (character !== '-') return false;
  return true;
}

const dumpXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  removeNSPrefix: true,
});

/**
 * The id `getById` takes. A caller may hold the dump's URI instead — the
 * entry id of the dumps feed, `/sap/bc/adt/vit/runtime/dumps/<id>`, or its
 * link — so everything up to `runtime/dumps/` is dropped.
 */
export function dumpIdFrom(value: string): string {
  return afterLast(value.trim(), '/runtime/dumps/');
}

/**
 * The relation of the link to the source position a dump terminated at, as
 * the BTP ABAP environment answered it (2026-10-01): compared as a whole.
 */
const TERMINATION_RELATION =
  'http://www.sap.com/adt/relations/runtime/dump/termination';

/** The members of a dump's summary read from its root's attributes. */
type DumpSummaryField =
  | 'runtime_error'
  | 'exception'
  | 'title'
  | 'terminated_program'
  | 'datetime'
  | 'user';

/** What a dump is about ({@link dumpSummaryOf}), in this order. */
export type DumpSummary = { [field in DumpSummaryField]?: string } & {
  termination?: { uri: string; line?: number };
};

/**
 * What a dump is about, read from the default view's `dump:dump` root: its
 * attributes name the runtime error, the exception, the terminated program,
 * when and whose; the link of relation `TERMINATION_RELATION` is the source
 * position where it terminated. That link is addressed `adt://<system>/sap/
 * bc/adt/…#start=<line>,<column>` (BTP ABAP environment, 2026-10-01): the
 * system part is dropped, so the URI is the ADT path any reader takes.
 * Nothing when the document has no such root.
 */
export function dumpSummaryOf(raw: string): DumpSummary | undefined {
  if (!raw.trim().startsWith('<')) return undefined;
  let parsed: XmlRead;
  try {
    parsed = parseXml(dumpXmlParser, raw);
  } catch {
    return undefined;
  }
  const root = child(parsed, 'dump');
  if (!root || typeof root !== 'object') return undefined;

  const summary: DumpSummary = {};
  const take = (attribute: string, as: DumpSummaryField) => {
    const value = child(root, attribute);
    if (typeof value === 'string' && value !== '') summary[as] = value;
  };
  take('error', 'runtime_error');
  take('exception', 'exception');
  take('title', 'title');
  take('terminatedProgram', 'terminated_program');
  take('datetime', 'datetime');
  take('author', 'user');

  const linksRaw = childAt(root, 'links', 'link');
  const links = (isList(linksRaw) ? linksRaw : linksRaw ? [linksRaw] : []).map(
    (link) => ({
      relation: attr(link, 'relation'),
      uri: attr(link, 'uri'),
    }),
  );
  const termination = links.find((l) => l.relation === TERMINATION_RELATION);
  if (termination?.uri) {
    const [addressed, fragment = ''] = termination.uri.split('#');
    const uri = withoutAdtSystem(addressed);
    const line = digitsAfter(fragment, 'start=');
    summary.termination = line
      ? { uri: decodeURIComponent(uri), line: Number(line) }
      : { uri: decodeURIComponent(uri) };
  }
  return Object.keys(summary).length > 0 ? summary : undefined;
}

/** An `adt://<system>/…` URI without its `adt://<system>` part; any other URI as it is. */
function withoutAdtSystem(uri: string): string {
  if (!uri.startsWith('adt://')) return uri;
  const path = uri.indexOf('/', 'adt://'.length);
  return path === -1 ? '' : uri.slice(path);
}

export async function handleRuntimeGetDumpById(
  context: HandlerContext,
  args: RuntimeGetDumpByIdArgs,
) {
  const { connection, logger } = context;
  const dumpId = dumpIdFrom(args?.dump_id ?? '');

  if (!dumpId) {
    return return_error(
      new Error(
        'dump_id is required. Use RuntimeListFeeds to find dump IDs first.',
      ),
    );
  }

  const view = args.view ?? 'default';
  // The summary is the default view's `dump:dump` root. The summary view is
  // an HTML fragment and the formatted view plain text, both labelled in the
  // logon language (measured on ABAP cloud, 2026-11-27, #396): they name no
  // field a reading can rely on, so a summary is asked of view `default`
  // only, and an absent mode follows the view.
  const responseMode =
    args.response_mode ?? (view === 'default' ? 'both' : 'payload');
  if (view !== 'default' && responseMode !== 'payload') {
    return return_error(
      new Error(
        `response_mode "${responseMode}" is refused with view "${view}": the summary is read only with view "default". Use view "default" for the summary, or response_mode "payload" for view "${view}".`,
      ),
    );
  }
  if (args.sections !== undefined && view !== 'formatted') {
    return return_error(
      new Error(
        `sections is refused with view "${view}": it selects the sections of view "formatted".`,
      ),
    );
  }
  const dumps = new AdtRuntimeClient(connection, logger).getDumps();
  if (view === 'formatted' && args.sections !== 'all') {
    return formattedAnswer(context, dumpId, args.sections);
  }

  // `getById` still answers the raw document (`IAdtResponse<string>`,
  // defaulted to `rawDocument` — the same transport-frame `.data` this
  // handler used to read, just reached through `.getResult().value` now).
  // `parseRuntimePayloadToJson` stays: there is still XML/JSON text here to
  // turn into an object, unlike the profiler's own views (see
  // `handleRuntimeGetProfilerTraceData.ts`), which the library now parses
  // itself. `status`/`statusText`/`headers`/`config` are dropped — the
  // envelope carries no transport state to read them from any more.
  return answer(
    { tool: 'RuntimeGetDumpById', detail: 'terse' },
    () => dumps.getById(dumpId, { analyse: analyseException, view }),
    (raw) => {
      const parsedPayload = parseRuntimePayloadToJson(raw);
      const result: DumpAnswer = {
        success: true,
        dump_id: dumpId,
        view,
      };

      if (responseMode === 'summary' || responseMode === 'both') {
        // Only view `default` reaches here with a summary asked (above).
        const summary = dumpSummaryOf(raw);
        if (summary) result.summary = summary;
      }

      if (responseMode === 'payload' || responseMode === 'both') {
        result.payload = parsedPayload;
      }

      return result;
    },
  );
}

/** What a dump read answers: its id, the view, its summary and the parsed dump, as asked. */
export interface DumpAnswer {
  success: true;
  dump_id: string;
  view: 'default' | 'summary' | 'formatted';
  summary?: DumpSummary;
  payload?: JsonValue;
}

/**
 * The formatted view of a dump, sectioned: without `sections` its summary
 * (view `default`'s) and the list of its sections, the text left out and said
 * so first — the text runs to hundreds of kilobytes (764,002 characters
 * measured), most of it the selected variables; with `sections`, the text of
 * those sections. `sections: 'all'` is the whole text (the handler, before).
 */
async function formattedAnswer(
  context: HandlerContext,
  dumpId: string,
  wanted: readonly number[] | undefined,
) {
  const { connection, logger } = context;
  const dumps = new AdtRuntimeClient(connection, logger).getDumps();
  let summary: DumpSummary | undefined;
  // The default view's failure, said in `partial`: never dropped.
  let summaryFailure: string | undefined;
  return answer(
    { tool: 'RuntimeGetDumpById', detail: 'terse' },
    async () => {
      // Both reads go out at once: neither waits for the other's answer.
      const [text, root] = await Promise.all([
        dumps.getById(dumpId, { analyse: analyseException, view: 'formatted' }),
        wanted === undefined
          ? dumps.getById(dumpId, {
              analyse: analyseException,
              view: 'default',
            })
          : undefined,
      ]);
      if (text.ok && root !== undefined) {
        if (root.ok) summary = dumpSummaryOf(root.getResult().value);
        else
          summaryFailure = JSON.stringify(
            answerPayload(
              answerFailure(root.getError(), {
                tool: 'RuntimeGetDumpById',
                detail: 'terse',
              }),
            ),
          );
      }
      return text;
    },
    (raw): FormattedDumpAnswer => {
      const sections = formattedSections(raw);
      if (wanted === undefined) {
        return {
          success: true,
          dump_id: dumpId,
          view: 'formatted',
          partial: `the formatted text (${raw.length} characters in ${sections.length} sections) is not in this answer: give sections, their indexes from this list, to read them, or sections "all" for the whole text${summaryFailure === undefined ? '' : `; the summary could not be read (view "default"): ${summaryFailure}`}`,
          ...(summary === undefined ? {} : { summary }),
          sections: sections.map(({ section }) => section),
        };
      }
      const chosen = sections.filter(({ section }) =>
        wanted.includes(section.index),
      );
      const missing = wanted.filter(
        (index) => !sections.some(({ section }) => section.index === index),
      );
      return {
        success: true,
        dump_id: dumpId,
        view: 'formatted',
        ...(missing.length === 0
          ? {}
          : {
              partial: `the dump has no section ${missing.join(', ')}: it has ${sections.length}, from 0`,
            }),
        sections: chosen.map(({ section }) => section),
        text: chosen.map(({ text }) => text).join('\n'),
      };
    },
  );
}

/** What the sectioned formatted view answers. */
export interface FormattedDumpAnswer {
  success: true;
  dump_id: string;
  view: 'formatted';
  /** Said first: what this answer leaves out of the formatted text, and how to read it. */
  partial?: string;
  summary?: DumpSummary;
  sections: FormattedSection[];
  /** The text of the sections asked for, in the dump's order. */
  text?: string;
}
