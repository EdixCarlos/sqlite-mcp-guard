import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { seed } from "../scripts/seed.ts";

// Every test goes through a real MCP client and a real server process.
const directory = mkdtempSync(join(tmpdir(), "sqlite-mcp-guard-"));
const dbPath = join(directory, "test.db");
const otherDb = join(directory, "other.db");
const client = new Client({ name: "test", version: "0.0.0" });

before(async () => {
  seed(dbPath);
  seed(otherDb);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.ts", dbPath, "--hide", "customers.email", "--max-rows", "3", "--timeout-ms", "1500"],
    }),
  );
});

after(async () => {
  await client.close();
  rmSync(directory, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { text: string }[])[0]?.text ?? "";
  return { failed: result.isError === true, text };
}

async function select(sql: string) {
  const { failed, text } = await call("query", { sql });
  assert.equal(failed, false, text);
  return JSON.parse(text) as { rows: Record<string, unknown>[]; truncated: boolean };
}

test("lists tables and marks hidden columns", async () => {
  assert.deepEqual(JSON.parse((await call("list_tables")).text), ["customer_directory", "customers", "orders"]);
  const columns = JSON.parse((await call("describe_table", { table: "customers" })).text);
  assert.deepEqual(columns.find((column: { name: string }) => column.name === "email"), {
    name: "email",
    type: "TEXT",
    hidden: true,
  });
});

test("answers an aggregate with a join", async () => {
  const { rows } = await select(`
    SELECT c.country, SUM(o.total_cents) AS cents FROM orders o
    JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' GROUP BY c.country ORDER BY c.country`);
  assert.deepEqual(rows, [{ country: "MX", cents: 9900 }, { country: "PE", cents: 12000 }]);
});

test("a hidden column reads as NULL however it is reached", async () => {
  for (const sql of [
    "SELECT email AS leak FROM customers",
    "SELECT EMAIL AS leak FROM Customers",
    "SELECT contact AS leak FROM customer_directory",
    "SELECT leak FROM (SELECT upper(c.email) AS leak FROM customers c)",
    "SELECT max(email) AS leak FROM customers",
  ]) {
    for (const row of (await select(sql)).rows) assert.equal(row.leak, null, sql);
  }
});

test("a hidden column cannot be guessed through a filter", async () => {
  const { rows } = await select("SELECT name FROM customers WHERE email LIKE 'ada%'");
  assert.deepEqual(rows, []);
});

test("rejects everything that is not a read", async () => {
  for (const sql of [
    "DELETE FROM orders",
    "UPDATE customers SET name = 'x'",
    "DROP TABLE orders",
    "CREATE TEMP TABLE t (x)",
    "PRAGMA writable_schema = 1",
    `ATTACH DATABASE '${otherDb.replaceAll("\\", "/")}' AS other`,
  ]) {
    assert.equal((await call("query", { sql })).failed, true, sql);
  }
});

test("a second statement never runs", async () => {
  await call("query", { sql: "SELECT 1; DELETE FROM orders" });
  const db = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(db.prepare("SELECT count(*) AS n FROM orders").get()?.n, 4);
  db.close();
});

test("caps the rows and says so", async () => {
  const result = await select("SELECT id FROM orders");
  assert.equal(result.rows.length, 3);
  assert.equal(result.truncated, true);
});

test("kills a runaway query and keeps serving", async () => {
  const runaway = await call("query", {
    sql: "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT count(*) FROM n",
  });
  assert.equal(runaway.failed, true);
  assert.match(runaway.text, /stopped after 1500 ms/);
  assert.deepEqual((await select("SELECT 1 AS alive")).rows, [{ alive: 1 }]);
});

test("refuses to start when --hide has a typo", async () => {
  const broken = new Client({ name: "test", version: "0.0.0" });
  await assert.rejects(
    broken.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["src/server.ts", dbPath, "--hide", "customers.emial"],
        stderr: "ignore",
      }),
    ),
  );
});
