import type { ShutdownProcess } from '../shutdownSequence.js';
import { thrownAs } from '../thrownValue';
import {
  ParameterRefusal,
  type ParameterTable,
  refuseUnreadArguments,
  type YamlCheck,
} from './authParameters.js';
import {
  type ConfTemplate,
  readConfigFile,
  type YamlConfig,
} from './yamlConfig.js';

/** The process's edges a binary's start reports through. */
export interface StartupEdges {
  /** One line to stderr; nothing goes to stdout. */
  readonly stderr: (line: string) => void;
  readonly exit: (code: number) => void;
}

/**
 * A binary's configuration, read by its own table: every argument checked
 * against it (an unknown, positional or repeated one refused), `--conf` first (a missing
 * file gets `template`'s text — the binary's `--init-conf` file — else the
 * table's template, and the start ends `0`), then every row. A
 * refusal — a removed parameter, an invalid value, a refused config file —
 * is reported in its words and ends the start `1`; undefined is returned
 * then, and the launcher stops. `check`: what of the config file `read`
 * checks itself.
 */
export function readStartupConfig<T>(
  table: ParameterTable,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  edges: StartupEdges,
  read: (
    argv: readonly string[],
    env: NodeJS.ProcessEnv,
    yaml: YamlConfig | null,
  ) => T,
  check?: YamlCheck,
  folder?: (() => string) | undefined,
  template?: ConfTemplate | undefined,
): T | undefined {
  try {
    // Every argument is read, or the start ends naming the one that is not.
    refuseUnreadArguments(table, argv);
    const file = readConfigFile(table, argv, check, folder, template);
    if (file.template) {
      edges.stderr(
        '[MCP-CONFIG] Template generated. Edit it and rerun with --conf.',
      );
      edges.exit(0);
      return undefined;
    }
    return read(argv, env, file.yaml);
  } catch (error) {
    const refusal = thrownAs(error, ParameterRefusal);
    if (refusal === undefined) throw error;
    edges.stderr(`[MCP] ${refusal.words}`);
    edges.exit(1);
    return undefined;
  }
}

/**
 * The process as a binary's `main` meets it: the arguments, the
 * two output streams as lines, the exit, and where the shutdown listens. The
 * program passes `processEdges()`; a test passes its own.
 */
export interface LauncherEdges extends StartupEdges {
  /** The arguments, without node's and the script's. */
  readonly argv: readonly string[];
  /** `--version`'s one line: the only thing a launcher writes to stdout. */
  readonly stdout: (line: string) => void;
  /** Where the shutdown listens: the process's `on`, `stdin` and `stdout` in the program. */
  readonly processLike: ShutdownProcess;
}

/** The edges of the program: `process`. */
export function processEdges(): LauncherEdges {
  return {
    argv: process.argv.slice(2),
    stdout: (line) => console.log(line),
    stderr: (line) => process.stderr.write(`${line}\n`),
    exit: (code) => process.exit(code),
    // The process's own members, never `process` itself.
    processLike: {
      on: (event, listener) => {
        process.on(event, listener);
      },
      stdin: process.stdin,
      stdout: process.stdout,
    },
  };
}

/**
 * `--version` (`-v`) and `--help` (`-h`), answered before anything is read:
 * the version on stdout, the help on stderr, exit `0`. True when one was
 * answered — the launcher then stops.
 */
export function answerVersionOrHelp(
  edges: LauncherEdges,
  answers: { readonly version: string; readonly help: () => string },
): boolean {
  const { argv } = edges;
  if (argv.includes('--version') || argv.includes('-v')) {
    edges.stdout(answers.version);
    edges.exit(0);
    return true;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    edges.stderr(answers.help());
    edges.exit(0);
    return true;
  }
  return false;
}
