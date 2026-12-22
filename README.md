# sqlite-mcp-guard

An MCP server that lets an AI agent query a SQLite database without being able to change it, read hidden columns or hang the server.

TypeScript, Node.js 24, no build step.

## Why

Telling a model "only run SELECT and don't show emails" is a request, not a control. Checking the SQL with regular expressions fails on the first alias or view. Here SQLite itself enforces the rules while it compiles each statement.

| Risk | Control |
| --- | --- |
| Writes, `PRAGMA`, `ATTACH` | Read-only connection, plus an authorizer that only allows reads |
| Personal data | Hidden columns read as `NULL`, also through views, aliases, subqueries and filters |
| Endless queries | Each query runs in its own process and is killed on timeout |
| Huge results | Row limit, and the model is told when the result was cut |
| Typo in `--hide` | The server refuses to start |

## Run it

Needs Node.js 24.10 or later.

```bash
npm install
npm run seed   # creates demo.db
npm test
```

Client configuration (Claude Desktop and most MCP clients):

```json
{
  "mcpServers": {
    "shop": {
      "command": "node",
      "args": ["/path/to/sqlite-mcp-guard/src/server.ts", "/path/to/demo.db", "--hide", "customers.email"]
    }
  }
}
```

Options: `--hide table.column` (repeatable), `--max-rows 100`, `--timeout-ms 2000`.

Tools: `list_tables`, `describe_table`, `query`.

## Limits

- Starting a process per query costs around 100 ms. That is fine for an agent, not for an API.
- Hiding is per column. There is no row-level control.
- The agent can still see that a hidden column exists.
