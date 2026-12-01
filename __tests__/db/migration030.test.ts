/** @jest-environment node */
// Migration shape only: never connects to a database.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

it("S2: has one cascading read cursor per user and project without changing chat history", () => {
  const file = join(process.cwd(), "db/migrations/030_project_chat_reads.sql");
  expect(existsSync(file)).toBe(true);
  const sql = readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  expect(sql).toMatch(/^CREATE TABLE(?: IF NOT EXISTS)? project_chat_reads \(/);
  expect(sql).toContain("project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE");
  expect(sql).toContain("user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE");
  expect(sql).toContain("last_read_message_id INTEGER NOT NULL CHECK (last_read_message_id > 0)");
  expect(sql).toContain("PRIMARY KEY (project_id, user_id)");
  expect(sql).not.toMatch(/ALTER TABLE|DROP |INSERT INTO/);
});
