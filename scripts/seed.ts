import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function seed(path: string): void {
  rmSync(path, { force: true });
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, country TEXT NOT NULL);
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES customers (id),
      total_cents INTEGER NOT NULL,
      status TEXT NOT NULL
    );
    CREATE VIEW customer_directory AS SELECT name, email AS contact FROM customers;
    INSERT INTO customers VALUES
      (1, 'Ada', 'ada@example.com', 'PE'),
      (2, 'Grace', 'grace@example.com', 'MX'),
      (3, 'Linus', 'linus@example.com', 'PE');
    INSERT INTO orders VALUES
      (1, 1, 12000, 'paid'), (2, 1, 4500, 'refunded'), (3, 2, 9900, 'paid'), (4, 3, 700, 'pending');
  `);
  db.close();
}

if (import.meta.main) {
  seed("demo.db");
  console.log("Created demo.db");
}
