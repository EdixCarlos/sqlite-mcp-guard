import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import type { Config } from "./config.ts";

export type QueryRequest = { dbPath: string; hidden: string[]; maxRows: number; sql: string };
export type QueryResult = { rows: Record<string, unknown>[]; truncated: boolean };
export type QueryResponse = ({ ok: true } & QueryResult) | { ok: false; error: string };

const QUERY_PROCESS = fileURLToPath(new URL("./query-process.ts", import.meta.url));

export async function runQuery(config: Config, sql: string): Promise<QueryResult> {
  const child = spawn(process.execPath, ["--no-warnings", QUERY_PROCESS], {
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
  });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
  }, config.timeoutMs);

  try {
    const request: QueryRequest = { dbPath: config.dbPath, hidden: config.hidden, maxRows: config.maxRows, sql };
    child.stdin.on("error", () => {}); // the child may die before reading its input
    child.stdin.end(JSON.stringify(request));

    const output = await text(child.stdout);
    if (timedOut) throw new Error(`Query stopped after ${config.timeoutMs} ms`);
    if (!output) throw new Error("The query process ended without a result");

    const response = JSON.parse(output) as QueryResponse;
    if (!response.ok) throw new Error(response.error);
    return { rows: response.rows, truncated: response.truncated };
  } finally {
    clearTimeout(timer);
  }
}
