// Spec: odd/tasks/delete-brands-projects.md — S4
jest.mock("@/lib/db", () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));

import { db } from "@/lib/db";
import type { DbTransaction } from "@/lib/db/types";
import { deleteBrand, getBrandDeletionCheck } from "@/lib/queries/brandDeletion";

const execute = jest.mocked(db.execute);
const transaction = jest.mocked(db.transaction);
const tx: jest.Mocked<DbTransaction> = {
  execute: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
};

const brand = { client_id: 7 };
const active = { id: 10, title: "Proyecto activo" };
const archived = { id: 11, title: "Proyecto archivado" };

beforeEach(() => {
  jest.resetAllMocks();
  transaction.mockResolvedValue(tx);
});

describe("getBrandDeletionCheck", () => {
  it("lists principal projects regardless of status and other brands of the same client", async () => {
    const replacement = { id: 6, name: "Otra marca del cliente" };
    execute
      .mockResolvedValueOnce({ rows: [brand] })
      .mockResolvedValueOnce({ rows: [active, archived] })
      .mockResolvedValueOnce({ rows: [replacement] });

    await expect(getBrandDeletionCheck(5)).resolves.toEqual({
      projects: [active, archived],
      replacements: [replacement],
    });
    expect(execute).toHaveBeenCalledTimes(3);
    expect(execute).toHaveBeenNthCalledWith(1, {
      sql: "SELECT client_id FROM brands WHERE id = $1",
      args: [5],
    });
    expect(execute).toHaveBeenNthCalledWith(2, {
      sql: "SELECT id, title FROM projects WHERE brand_id = $1 ORDER BY id",
      args: [5],
    });
    expect(execute).toHaveBeenNthCalledWith(3, {
      sql: "SELECT id, name FROM brands WHERE client_id = $1 AND id <> $2 ORDER BY name, id",
      args: [7, 5],
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("does not read projects or replacements for a missing brand", async () => {
    execute.mockResolvedValueOnce({ rows: [] });
    await expect(getBrandDeletionCheck(5)).rejects.toMatchObject({
      code: "BRAND_NOT_FOUND",
      message: "La marca no existe",
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe("deleteBrand", () => {
  it.each([active, archived])("leaves all links intact when blocked by $title", async (project) => {
    tx.execute
      .mockResolvedValueOnce({ rows: [brand] })
      .mockResolvedValueOnce({ rows: [project] });

    await expect(deleteBrand(5)).rejects.toMatchObject({
      code: "BRAND_HAS_PROJECTS",
      message: "Debes asignar otra marca a los proyectos antes de eliminar esta marca",
    });
    expect(transaction).toHaveBeenCalledWith("write");
    expect(tx.execute.mock.calls).toEqual([
      [{ sql: "SELECT client_id FROM brands WHERE id = $1 FOR UPDATE", args: [5] }],
      [{ sql: "SELECT id, title FROM projects WHERE brand_id = $1 ORDER BY id", args: [5] }],
    ]);
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("removes only the brand's additional links before deleting the brand in one transaction", async () => {
    tx.execute
      .mockResolvedValueOnce({ rows: [brand] })
      .mockResolvedValue({ rows: [] });

    await expect(deleteBrand(5)).resolves.toBe(7);
    expect(tx.execute.mock.calls).toEqual([
      [{ sql: "SELECT client_id FROM brands WHERE id = $1 FOR UPDATE", args: [5] }],
      [{ sql: "SELECT id, title FROM projects WHERE brand_id = $1 ORDER BY id", args: [5] }],
      [{ sql: "DELETE FROM project_brands WHERE brand_id = $1", args: [5] }],
      [{ sql: "DELETE FROM brands WHERE id = $1", args: [5] }],
    ]);
    expect(tx.commit).toHaveBeenCalledTimes(1);
    expect(tx.commit.mock.invocationCallOrder[0]).toBeGreaterThan(tx.execute.mock.invocationCallOrder[3]);
    expect(tx.rollback).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("rolls back the link cleanup if the brand delete fails", async () => {
    const failure = new Error("Delete failed");
    tx.execute
      .mockResolvedValueOnce({ rows: [brand] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(failure);

    await expect(deleteBrand(5)).rejects.toBe(failure);
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("does not touch project links when the brand is missing", async () => {
    tx.execute.mockResolvedValueOnce({ rows: [] });
    await expect(deleteBrand(5)).rejects.toMatchObject({
      code: "BRAND_NOT_FOUND",
      message: "La marca no existe",
    });
    expect(tx.execute).toHaveBeenCalledTimes(1);
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
});
