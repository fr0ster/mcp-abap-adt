/** The client hints: available to every view. The reader chooses its own page. */
export const CLIENT_HINTS = [
  {
    name: 'codex',
    title: 'Codex',
    description:
      'Command wait time, MCP tool timeout, profile switches and source reads.',
    paragraphs: [
      'For long commands, use `yield_time_ms: 60000` in Codex command tools that offer the parameter.',
      'For slow MCP calls, set `tool_timeout_sec` in the server’s `[mcp_servers.<name>]` table in `config.toml`. The value is in seconds.',
      'In the stdio test with Codex 0.177.4, `features.mcp_tool_list_changed = true` in `config.toml` and `--protocol legacy` on the server let Codex refresh its tool list after a profile switch. The feature flag is under development and off by default. On Streamable HTTP, start the server with `--profile <name>` to set the tool list Codex sees.',
      'Before each source read, say in one line why you read the whole object or only a unit. In the benchmark of 2026-12-17 (one case, two runs), whole-object reads fell from 48 to 18 a run when Codex was asked for that line.',
    ],
  },
  {
    name: 'claude-code',
    title: 'Claude Code',
    description: 'Structured content and keeping answers in context.',
    paragraphs: [
      'Claude Code uses `structuredContent` when the server sends it. In the benchmark, large answers were dropped from the model’s context and replaced by file references the model could not open in that setup.',
      'By default, Claude Code drops successful foreground text answers longer than 50,000 characters from the conversation and replaces them with a file reference. Prefer `detail: "terse"` where supported and read one source unit or a small line range at a time. [Claude Code MCP output limits](https://code.claude.com/docs/en/mcp#mcp-output-limits-and-warnings).',
    ],
  },
  {
    name: 'antigravity',
    title: 'Antigravity',
    description: 'Large results and bounded source reads.',
    paragraphs: [
      'In the benchmark, Antigravity spilled large tool answers to files and read them back in pages. Prefer `detail: "terse"` where supported and read one source unit or a small line range at a time.',
    ],
  },
];
