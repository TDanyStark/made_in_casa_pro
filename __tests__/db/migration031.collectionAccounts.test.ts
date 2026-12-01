/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";

it("keeps receipt history independent of live records and enforces one claim per task", () => {
  const sql = readFileSync(join(process.cwd(), "db/migrations/031_collection_accounts.sql"), "utf8")
    .replace(/--[^\n]*/g, "").replace(/\s+/g, " ");
  expect(sql).toMatch(/CREATE TABLE collection_accounts\s*\(/);
  expect(sql).toMatch(/CREATE TABLE collection_account_items\s*\(/);
  expect(sql).toMatch(/CREATE TABLE collection_account_events\s*\(/);
  expect(sql).toMatch(/CREATE TABLE collection_account_claims\s*\(\s*task_id INTEGER PRIMARY KEY/);
  expect(sql).toContain("FOREIGN KEY (account_id, task_id) REFERENCES collection_account_items(account_id, task_id)");
  expect(sql).toMatch(/amount NUMERIC\(12,\s*2\) NOT NULL/);
  expect(sql).not.toMatch(/REFERENCES (users|projects|project_tasks|task_quotes)\b|\b(?:ALTER|DROP|TRUNCATE) TABLE\b|ON DELETE CASCADE/i);
});
