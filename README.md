# sqlite-mcp-guard

Read-only MCP server for SQLite, with hidden columns, a row limit and a query timeout.

TypeScript on Node.js 24, no build step.

## How it works

- The database is opened read-only, and an [authorizer](https://www.sqlite.org/c3ref/set_authorizer.html) rejects anything that isn't a read (`PRAGMA` and `ATTACH` included).
- Columns passed with `--hide` return `NULL`. The authorizer works on the real column, so views, aliases and subqueries don't get around it.
- Each query runs in a child process that is killed on timeout, because `node:sqlite` is synchronous.
- If `--hide` names a column that doesn't exist, the server doesn't start.

## Run

Needs Node.js 24.10 or later.

```bash
npm install
npm run seed   # creates demo.db
npm test
```

MCP client configuration:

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

Options: `--hide table.column` (repeatable), `--max-rows` (default 100), `--timeout-ms` (default 2000).

Tools: `list_tables`, `describe_table`, `query`.

## Limitations

- About 100 ms of overhead per query for the child process
- No row-level filtering
- Hidden columns still show up in the schema
