// Runs one query and exits. It is a separate process because a long SQLite step
// blocks its thread and cannot be interrupted from JavaScript, but a process can be killed.
import { DatabaseSync, constants } from "node:sqlite";
import { text } from "node:stream/consumers";
import type { QueryRequest, QueryResponse } from "./query.ts";

const MAX_CELL_LENGTH = 2_000;

const ALLOWED_ACTIONS = new Set([
  constants.SQLITE_SELECT,
  constants.SQLITE_READ,
  constants.SQLITE_FUNCTION,
  constants.SQLITE_RECURSIVE,
]);

function run(request: QueryRequest): QueryResponse {
  const db = new DatabaseSync(request.dbPath, { readOnly: true });
  const hidden = new Set(request.hidden);

  // SQLite calls this while compiling the statement, for every table and column it touches,
  // including the ones behind views, aliases and subqueries. No SQL parsing on our side.
  db.setAuthorizer((action, first, second) => {
    if (!ALLOWED_ACTIONS.has(action)) return constants.SQLITE_DENY;
    if (action === constants.SQLITE_READ && hidden.has(`${first}.${second}`.toLowerCase())) {
      return constants.SQLITE_IGNORE; // the column reads as NULL
    }
    return constants.SQLITE_OK;
  });

  const statement = db.prepare(request.sql);
  statement.setReadBigInts(true);
  const rows: Record<string, unknown>[] = [];
  for (const row of statement.iterate()) {
    if (rows.length === request.maxRows) return { ok: true, rows, truncated: true };
    rows.push(Object.fromEntries(Object.entries(row).map(([name, value]) => [name, toJson(value)])));
  }
  return { ok: true, rows, truncated: false };
}

function toJson(value: unknown): unknown {
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  }
  if (value instanceof Uint8Array) return `<blob, ${value.length} bytes>`;
  if (typeof value === "string" && value.length > MAX_CELL_LENGTH) {
    return `${value.slice(0, MAX_CELL_LENGTH)}... <${value.length} characters>`;
  }
  return value;
}

let response: QueryResponse;
try {
  response = run(JSON.parse(await text(process.stdin)) as QueryRequest);
} catch (error) {
  response = { ok: false, error: error instanceof Error ? error.message : String(error) };
}
process.stdout.write(JSON.stringify(response));
