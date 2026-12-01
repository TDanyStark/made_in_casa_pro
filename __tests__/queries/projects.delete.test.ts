jest.mock("@/lib/db", () => ({
  db: { execute: jest.fn(), transaction: jest.fn() },
}));

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { DbTransaction } from "@/lib/db/types";
import { deleteProject } from "@/lib/queries/projects";

const tx: jest.Mocked<DbTransaction> = {
  execute: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
};

const projectId = 42;
const archived = { status: "archived", sale_price: null };

beforeEach(() => {
  jest.clearAllMocks();
  tx.execute.mockReset();
  // Keep RED on the missing behavior rather than a mock/setup failure.
  jest.mocked(db.execute).mockResolvedValue({ rows: [] });
  jest.mocked(db.transaction).mockResolvedValue(tx);
});

function mockLockedProject(project: typeof archived | { status: string; sale_price: string } | null) {
  tx.execute.mockResolvedValueOnce({ rows: project ? [project] : [] });
}

function mockEligibility(blocked: boolean) {
  tx.execute
    .mockResolvedValueOnce({ rows: [{ id: 11 }] }) // generated V1
    .mockResolvedValueOnce({ rows: [{ id: 12 }] }) // task lock
    .mockResolvedValueOnce({ rows: [{ blocked }] });
}

function expectNoDelete() {
  expect(tx.execute.mock.calls).not.toEqual(
    expect.arrayContaining([ [expect.objectContaining({ sql: expect.stringMatching(/\bDELETE\b/) })] ]),
  );
  expect(tx.commit).not.toHaveBeenCalled();
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(db.execute).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

it("reports missing projects without deleting anything (S2)", async () => {
  mockLockedProject(null);

  await expect(deleteProject(projectId)).rejects.toMatchObject({
    code: "PROJECT_NOT_FOUND",
    message: "Proyecto no encontrado",
  });
  expectNoDelete();
});

it.each(["active", "paused", "completed", "in_adjustments"])(
  "does not delete a project in status %s (S2)",
  async (status) => {
    mockLockedProject({ status, sale_price: null });

    await expect(deleteProject(projectId)).rejects.toMatchObject({
      code: "PROJECT_DELETE_CONFLICT",
      message: "El proyecto debe estar archivado para eliminarlo",
    });
    expectNoDelete();
  },
);

it("preserves a recorded sale price even if it is zero (S2)", async () => {
  mockLockedProject({ status: "archived", sale_price: "0.00" });
  mockEligibility(false);

  await expect(deleteProject(projectId)).rejects.toMatchObject({
    code: "PROJECT_DELETE_CONFLICT",
    message: "No se puede eliminar un proyecto con trabajo o dinero asociado",
  });
  expectNoDelete();
});

it.each([
  ["a started, paused or completed task", "pt.status IN ('in_progress', 'paused', 'completed')"],
  ["a historical work transition", "tt.from_status IN ('in_progress', 'paused', 'completed')"],
  ["a transition into work", "tt.to_status IN ('in_progress', 'paused', 'completed')"],
  ["a recorded completion", "pt.completed_at IS NOT NULL"],
  ["previously reported progress", "pt.progress_percent > 0"],
  ["previously logged time", "pt.progress_minutes > 0"],
  ["a recorded delivery", "pt.delivery_url IS NOT NULL"],
  ["a recorded task cost", "pt.completion_cost IS NOT NULL"],
  ["the original task cost", "pt.completion_cost_original IS NOT NULL"],
  ["a frozen hourly rate", "pt.completion_hourly_rate IS NOT NULL"],
  ["a frozen monthly salary", "pt.completion_monthly_salary IS NOT NULL"],
  ["a saved quote of any status", "JOIN task_quotes tq ON tq.task_id = pt.id"],
  ["an associated project cost", "FROM project_costs WHERE project_id = $1"],
  ["a collection-account item even without an active claim", "JOIN collection_account_items cai ON cai.task_id = pt.id"],
  ["a non-base adjustment", "FROM project_adjustments WHERE project_id = $1 AND version_number <> 1"],
])("preserves an archived project with %s (S2)", async (_case, sqlFragment) => {
  mockLockedProject(archived);
  mockEligibility(true);

  await expect(deleteProject(projectId)).rejects.toMatchObject({
    code: "PROJECT_DELETE_CONFLICT",
    message: "No se puede eliminar un proyecto con trabajo o dinero asociado",
  });
  expect(tx.execute).toHaveBeenNthCalledWith(4, {
    sql: expect.stringContaining(sqlFragment),
    args: [projectId],
  });
  expectNoDelete();
});

it("deletes an eligible project (generated V1 and pending tasks allowed) and its notification history atomically (S2–S3)", async () => {
  mockLockedProject(archived);
  mockEligibility(false);
  tx.execute.mockResolvedValue({ rows: [] });

  await expect(deleteProject(projectId)).resolves.toBeUndefined();

  expect(db.execute).not.toHaveBeenCalled();
  expect(db.transaction).toHaveBeenCalledWith("write");
  // Separate reads: wait out child writers before the eligibility snapshot,
  // and hold the FK targets locked through notification deletion and cascade.
  expect(tx.execute).toHaveBeenNthCalledWith(1, { sql: expect.stringMatching(/FROM projects WHERE id = \$1 FOR UPDATE/), args: [projectId] });
  expect(tx.execute).toHaveBeenNthCalledWith(2, { sql: expect.stringMatching(/FROM project_adjustments WHERE project_id = \$1 ORDER BY id FOR UPDATE/), args: [projectId] });
  expect(tx.execute).toHaveBeenNthCalledWith(3, { sql: expect.stringMatching(/FROM project_tasks WHERE project_id = \$1 ORDER BY id FOR UPDATE/), args: [projectId] });
  const notificationQuery = tx.execute.mock.calls[4][0];
  expect(notificationQuery).toEqual({
    sql: expect.stringMatching(/DELETE FROM notification_events\s+WHERE project_id = \$1\s+OR task_id IN \(SELECT id FROM project_tasks WHERE project_id = \$1\)\s+OR adjustment_id IN \(SELECT id FROM project_adjustments WHERE project_id = \$1\)/),
    args: [projectId],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(6, { sql: "DELETE FROM projects WHERE id = $1", args: [projectId] });
  expect(tx.execute).toHaveBeenCalledTimes(6);
  expect(tx.rollback).not.toHaveBeenCalled();
  expect(tx.commit).toHaveBeenCalledTimes(1);
  expect(tx.execute.mock.invocationCallOrder[5]).toBeLessThan(tx.commit.mock.invocationCallOrder[0]);
  expect(tx.commit.mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(revalidatePath).mock.invocationCallOrder[0]);
  expect(revalidatePath).toHaveBeenCalledWith("/projects");
});

it("rolls back notification deletion when deleting the project fails (S3)", async () => {
  mockLockedProject(archived);
  mockEligibility(false);
  tx.execute
    .mockResolvedValueOnce({ rows: [] })
    .mockRejectedValueOnce(new Error("project deletion failed"));

  await expect(deleteProject(projectId)).rejects.toThrow("project deletion failed");
  expect(tx.execute).toHaveBeenNthCalledWith(5, { sql: expect.stringContaining("DELETE FROM notification_events"), args: [projectId] });
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});
