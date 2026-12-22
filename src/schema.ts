import { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.ts";

export type Column = { name: string; type: string; hidden: boolean };

function open<T>(config: Config, use: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(config.dbPath, { readOnly: true });
  try {
    return use(db);
  } finally {
    db.close();
  }
}

export function listTables(config: Config): string[] {
  return open(config, (db) =>
    db
      .prepare("SELECT name FROM sqlite_schema WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => String(row.name)),
  );
}

export function describeTable(config: Config, table: string): Column[] {
  const columns = open(config, (db) => db.prepare("SELECT name, type FROM pragma_table_info(?)").all(table));
  if (columns.length === 0) throw new Error(`Unknown table: ${table}`);
  return columns.map((column) => ({
    name: String(column.name),
    type: String(column.type),
    hidden: config.hidden.includes(`${table}.${column.name}`.toLowerCase()),
  }));
}

/** A typo in --hide would silently expose data, so refuse to start instead. */
export function assertHiddenColumnsExist(config: Config): void {
  const known = new Set(
    listTables(config).flatMap((table) =>
      describeTable(config, table).map((column) => `${table}.${column.name}`.toLowerCase()),
    ),
  );
  const missing = config.hidden.filter((name) => !known.has(name));
  if (missing.length > 0) throw new Error(`--hide names a column that does not exist: ${missing.join(", ")}`);
}
