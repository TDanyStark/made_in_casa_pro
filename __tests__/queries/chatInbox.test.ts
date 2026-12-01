/** @jest-environment node */
jest.mock("@/lib/db", () => ({ db: { execute: jest.fn() } }));

import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import { getChatInboxConversations, getChatInboxCount, markProjectChatRead } from "@/lib/queries/chatInbox";

const execute = jest.mocked(db.execute);

function statement() {
  expect(execute).toHaveBeenCalledTimes(1);
  const query = execute.mock.calls[0][0] as { sql: string; args: unknown[] };
  return { args: query.args, sql: query.sql.replace(/\s+/g, " ").trim() };
}

beforeEach(() => jest.resetAllMocks());

it.each([
  UserRole.ADMIN, UserRole.DIRECTIVO, UserRole.FINANCIERO, UserRole.COMERCIAL, UserRole.COLABORADOR,
])("scopes both listings and counts to canonical project visibility (role %s)", async (role) => {
  execute.mockResolvedValue({ rows: [] });
  const expectedVisibility = /WHERE \( \$2 = ANY\(\$3::integer\[\]\) OR \(\$2 = \$4 AND p\.created_by = \$1\) OR \(\$2 = \$5 AND EXISTS \( SELECT 1 FROM project_tasks t WHERE t\.project_id = p\.id AND t\.assigned_user_id = \$1 \)\) \)/;
  const viewer = [21, role, [UserRole.ADMIN, UserRole.DIRECTIVO, UserRole.FINANCIERO], UserRole.COMERCIAL, UserRole.COLABORADOR];

  await expect(getChatInboxConversations(21, role, "all")).resolves.toEqual([]);
  expect(statement()).toEqual({ args: [...viewer, false], sql: expect.stringMatching(expectedVisibility) });

  execute.mockClear();
  await expect(getChatInboxCount(21, role)).resolves.toBe(0);
  expect(statement()).toEqual({ args: viewer, sql: expect.stringMatching(expectedVisibility) });
  expect(statement().sql).not.toMatch(/\b(?:body|author_name)\b/);
});

it.each(["unread", "all"] as const)("applies %s filtering and selects one ordered snippet per project", async (view) => {
  const createdAt = new Date("2026-01-02T03:04:05.000Z");
  execute.mockResolvedValue({ rows: [{
    project_id: 3, project_title: "Campaña", author_name: "Ana", body: "Actualización", created_at: createdAt, unread_count: "2",
  }] });

  await expect(getChatInboxConversations(21, UserRole.ADMIN, view)).resolves.toEqual([{
    projectId: 3, projectTitle: "Campaña", authorName: "Ana", body: "Actualización",
    createdAt: createdAt.toISOString(), unreadCount: 2,
  }]);

  const { sql, args } = statement();
  expect(args[5]).toBe(view === "unread");
  expect(sql).toContain("SELECT DISTINCT ON (project_id)");
  expect(sql).toContain("COUNT(*) FILTER (WHERE is_unread) OVER (PARTITION BY project_id)");
  expect(sql).toContain("WHERE (NOT $6::boolean OR is_unread)");
  expect(sql).toContain("ORDER BY project_id, created_at DESC, id DESC");
  expect(sql).toMatch(/ORDER BY created_at DESC, id DESC$/);
});

it("counts other authors' messages without a receipt, scoped independently by viewer and project", async () => {
  execute.mockResolvedValueOnce({ rows: [{ count: "3" }] }).mockResolvedValueOnce({ rows: [{ count: "1" }] });

  await expect(getChatInboxCount(21, UserRole.COMERCIAL)).resolves.toBe(3);
  await expect(getChatInboxCount(22, UserRole.COMERCIAL)).resolves.toBe(1);

  expect(execute).toHaveBeenCalledTimes(2);
  for (const [query] of execute.mock.calls) {
    const sql = (query as { sql: string }).sql.replace(/\s+/g, " ");
    expect(sql).toContain("LEFT JOIN project_chat_reads r ON r.message_id = m.id AND r.user_id = $1");
    expect(sql).toContain("m.author_id IS DISTINCT FROM $1 AND r.message_id IS NULL");
  }
  expect(execute).toHaveBeenNthCalledWith(1, expect.objectContaining({ args: expect.arrayContaining([21]) }));
  expect(execute).toHaveBeenNthCalledWith(2, expect.objectContaining({ args: expect.arrayContaining([22]) }));
});

it("does not mask a late lower-ID message after acknowledging only the higher ID the viewer loaded", async () => {
  execute.mockResolvedValueOnce({ rows: [{ valid: true }] });
  await expect(markProjectChatRead(3, 21, [7])).resolves.toBe(true);
  expect(statement().args).toEqual([3, 21, [7]]);

  // Message 6 becomes visible after 7 was acknowledged. Neither inbox read may use an ID range.
  execute.mockClear();
  execute.mockResolvedValueOnce({ rows: [{ count: "1" }] });
  await expect(getChatInboxCount(21, UserRole.COLABORADOR)).resolves.toBe(1);
  expect(statement().sql).toContain("r.message_id = m.id AND r.user_id = $1");
  expect(statement().sql).not.toMatch(/m\.id\s*[<>]/);

  const createdAt = new Date("2026-01-02T03:04:05.000Z");
  execute.mockClear();
  execute.mockResolvedValueOnce({ rows: [{
    project_id: 3, project_title: "Campaña", author_name: "Ana",
    body: "Mensaje 6", created_at: createdAt, unread_count: "1",
  }] });
  await expect(getChatInboxConversations(21, UserRole.COLABORADOR, "unread")).resolves.toEqual([{
    projectId: 3, projectTitle: "Campaña", authorName: "Ana",
    body: "Mensaje 6", createdAt: createdAt.toISOString(), unreadCount: 1,
  }]);
  expect(statement().sql).toContain("r.message_id = m.id AND r.user_id = $1");
  expect(statement().sql).toContain("m.author_id IS DISTINCT FROM $1 AND r.message_id IS NULL");
  expect(statement().sql).not.toMatch(/m\.id\s*[<>]/);
});

it("verifies the entire deduplicated array before atomically inserting idempotent receipts for other authors", async () => {
  execute.mockResolvedValue({ rows: [{ valid: true }] });
  await expect(markProjectChatRead(3, 21, [44, 47, 44])).resolves.toBe(true);

  const { sql, args } = statement();
  expect(args).toEqual([3, 21, [44, 47]]);
  expect(sql).toContain("SELECT id, author_id FROM project_chat_messages WHERE project_id = $1 AND id = ANY($3::integer[])");
  expect(sql).toContain("COUNT(*) = cardinality($3::integer[]) AS valid FROM verified");
  expect(sql).toContain("INSERT INTO project_chat_reads (message_id, user_id)");
  expect(sql).toContain("WHERE (SELECT valid FROM validation) AND author_id IS DISTINCT FROM $2");
  expect(sql).toContain("ON CONFLICT (message_id, user_id) DO NOTHING");
  expect(sql).toMatch(/SELECT valid FROM validation$/);
});

it("reports failure for a batch with any missing or wrong-project ID", async () => {
  execute.mockResolvedValue({ rows: [{ valid: false }] });
  await expect(markProjectChatRead(3, 21, [44, 99])).resolves.toBe(false);
  expect(statement().args).toEqual([3, 21, [44, 99]]);
});
