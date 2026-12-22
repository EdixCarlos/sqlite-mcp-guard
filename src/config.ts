import { parseArgs } from "node:util";

export type Config = {
  dbPath: string;
  /** Lowercase "table.column" names the agent must never read. */
  hidden: string[];
  maxRows: number;
  timeoutMs: number;
};

export function readConfig(argv: string[]): Config {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      hide: { type: "string", multiple: true, default: [] },
      "max-rows": { type: "string", default: "100" },
      "timeout-ms": { type: "string", default: "2000" },
    },
  });
  const dbPath = positionals[0];
  if (!dbPath) {
    throw new Error("Usage: server.ts <database.db> [--hide table.column] [--max-rows 100] [--timeout-ms 2000]");
  }
  return {
    dbPath,
    hidden: values.hide.map((name) => name.toLowerCase()),
    maxRows: positiveInteger(values["max-rows"], "--max-rows"),
    timeoutMs: positiveInteger(values["timeout-ms"], "--timeout-ms"),
  };
}

function positiveInteger(text: string, flag: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${flag} must be a positive integer`);
  return value;
}
