// Spec: odd/tasks/delete-brands-projects.md — S6
const mockTransaction = {
  execute: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
};

jest.mock("@/lib/db", () => ({
  db: {
    execute: jest.fn(),
    transaction: jest.fn(() => Promise.resolve(mockTransaction)),
  },
}));

import { db } from "@/lib/db";
import { changeProjectBrand } from "@/lib/queries/changeProjectBrand";

type Query = { sql: string; args: unknown[] };
const project = { brand_id: 3, client_id: 11 };
const currentBrand = { id: 3, client_id: 11, manager_id: 17 };
const newBrand = { id: 5, client_id: 11, manager_id: 19 };

beforeEach(() => {
  jest.clearAllMocks();
  mockTransaction.execute.mockReset().mockResolvedValue({ rows: [] });
  mockTransaction.commit.mockResolvedValue(undefined);
  mockTransaction.rollback.mockResolvedValue(undefined);
});

function mockRows(brands = [currentBrand, newBrand], lockedProject = project) {
  mockTransaction.execute
    .mockResolvedValueOnce({ rows: [lockedProject] })
    .mockResolvedValueOnce({ rows: brands });
}

function transactionQueries(): Query[] {
  expect(db.transaction).toHaveBeenCalledTimes(1);
  expect(db.transaction).toHaveBeenCalledWith("write");
  expect(db.execute).not.toHaveBeenCalled();
  return mockTransaction.execute.mock.calls.map(([query]) => {
    const { sql, args } = query as Query;
    return { sql: sql.trim().replace(/\s+/g, " "), args };
  });
}

const lockProject = {
  sql: expect.stringMatching(/\bFROM projects WHERE id = \$1 FOR (?:NO KEY )?UPDATE$/i),
  args: [9],
};
const lockBrands = {
  sql: expect.stringMatching(/\bFROM brands WHERE id IN \(\$1, \$2\) ORDER BY id FOR (?:SHARE|(?:NO KEY )?UPDATE)$/i),
  args: [3, 5],
};
const updatePrincipal = {
  sql: expect.stringMatching(/^UPDATE projects SET brand_id = \$1, updated_at = CURRENT_TIMESTAMP WHERE id = \$2$/i),
  args: [5, 9],
};
const unlinkPromotedBrand = {
  sql: expect.stringMatching(/^DELETE FROM project_brands WHERE project_id = \$1 AND brand_id = \$2$/i),
  args: [9, 5],
};

function expectRollback() {
  expect(mockTransaction.commit).not.toHaveBeenCalled();
  expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
}

function expectDomainError(result: Promise<void>, code: string, message: string) {
  return expect(result).rejects.toMatchObject({ name: "DomainError", code, message });
}

it("locks the project and both brands, promotes only the requested brand and audits the effective manager change", async () => {
  mockRows();

  await expect(changeProjectBrand(9, 5, 7, 3)).resolves.toBeUndefined();

  expect(transactionQueries()).toEqual([
    lockProject,
    lockBrands,
    updatePrincipal,
    unlinkPromotedBrand,
    {
      sql: expect.stringMatching(/^INSERT INTO project_manager_history \(project_id, previous_manager_id, new_manager_id, changed_by[,)]/i),
      args: [9, 17, 19, 7],
    },
  ]);
  expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
  expect(mockTransaction.commit.mock.invocationCallOrder[0]).toBeGreaterThan(
    mockTransaction.execute.mock.invocationCallOrder[4],
  );
  expect(mockTransaction.rollback).not.toHaveBeenCalled();
});

it("can change brands without an expected ID and does not audit when the manager stays the same", async () => {
  mockRows([currentBrand, { ...newBrand, manager_id: currentBrand.manager_id }]);

  await expect(changeProjectBrand(9, 5, 7)).resolves.toBeUndefined();

  expect(transactionQueries()).toEqual([lockProject, lockBrands, updatePrincipal, unlinkPromotedBrand]);
  expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
  expect(mockTransaction.rollback).not.toHaveBeenCalled();
});

it("rejects a missing project without any writes", async () => {
  await expectDomainError(changeProjectBrand(9, 5, 7), "PROJECT_NOT_FOUND", "Proyecto no encontrado");
  expect(transactionQueries()).toEqual([lockProject]);
  expectRollback();
});

it("rejects a stale expected brand even if another actor already chose the requested brand", async () => {
  mockRows([], { ...project, brand_id: 5 });

  await expectDomainError(changeProjectBrand(9, 5, 7, 3), "PROJECT_BRAND_CHANGED", "La marca principal ha cambiado");
  expect(transactionQueries()).toEqual([lockProject]);
  expectRollback();
});

it("rejects a missing destination brand without any writes", async () => {
  mockRows([currentBrand]);

  await expectDomainError(changeProjectBrand(9, 5, 7), "BRAND_NOT_FOUND", "La marca especificada no existe");
  expect(transactionQueries()).toEqual([lockProject, lockBrands]);
  expectRollback();
});

it.each([
  { kind: "current", currentClientId: 22, historicalClientId: 11 },
  { kind: "historical", currentClientId: 11, historicalClientId: 22 },
])("rejects a brand of a different $kind client without any writes", async ({ currentClientId, historicalClientId }) => {
  mockRows([{ ...currentBrand, client_id: currentClientId }, newBrand], { ...project, client_id: historicalClientId });

  await expectDomainError(
    changeProjectBrand(9, 5, 7), "BRAND_CLIENT_MISMATCH", "Todas las marcas del proyecto deben pertenecer al mismo cliente",
  );
  expect(transactionQueries()).toEqual([lockProject, lockBrands]);
  expectRollback();
});

it("rolls back the brand change and the unlink if the manager audit fails", async () => {
  const error = new Error("audit insert failed");
  mockRows();
  mockTransaction.execute
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockRejectedValueOnce(error);

  await expect(changeProjectBrand(9, 5, 7)).rejects.toBe(error);

  const queries = transactionQueries();
  expect(queries.slice(0, 4)).toEqual([lockProject, lockBrands, updatePrincipal, unlinkPromotedBrand]);
  expect(queries[4].sql).toContain("INSERT INTO project_manager_history");
  expectRollback();
});
