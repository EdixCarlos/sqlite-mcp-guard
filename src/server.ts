import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readConfig } from "./config.ts";
import { runQuery } from "./query.ts";
import { assertHiddenColumnsExist, describeTable, listTables } from "./schema.ts";

const config = readConfig(process.argv.slice(2));
assertHiddenColumnsExist(config);

const server = new McpServer({ name: "sqlite-mcp-guard", version: "0.1.0" });
const annotations = { readOnlyHint: true, openWorldHint: false };

/** Errors go back to the model as text so it can correct its own SQL. */
async function reply(work: () => unknown) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await work()) }] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { isError: true, content: [{ type: "text" as const, text: message }] };
  }
}

server.registerTool(
  "list_tables",
  { description: "List the tables and views in the database.", annotations },
  () => reply(() => listTables(config)),
);

server.registerTool(
  "describe_table",
  {
    description: "List the columns of a table. Hidden columns exist but always read as NULL.",
    inputSchema: { table: z.string() },
    annotations,
  },
  ({ table }) => reply(() => describeTable(config, table)),
);

server.registerTool(
  "query",
  {
    description:
      `Run one SELECT statement (SQLite dialect). Returns at most ${config.maxRows} rows; ` +
      "when truncated is true, aggregate or filter instead of assuming you saw everything.",
    inputSchema: { sql: z.string() },
    annotations,
  },
  ({ sql }) => reply(() => runQuery(config, sql)),
);

await server.connect(new StdioServerTransport());
