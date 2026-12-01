import { db } from "../db";
import type { DbTransaction } from "../db/types";
import { DomainError } from "../errors";

type BrandDeletionCheck = {
  projects: { id: number; title: string }[];
  replacements: { id: number; name: string }[];
};

async function listPrincipalProjects(
  executor: Pick<DbTransaction, "execute">,
  brandId: number
): Promise<BrandDeletionCheck["projects"]> {
  const { rows } = await executor.execute({
    sql: "SELECT id, title FROM projects WHERE brand_id = $1 ORDER BY id",
    args: [brandId],
  });
  return rows as BrandDeletionCheck["projects"];
}

export async function getBrandDeletionCheck(brandId: number): Promise<BrandDeletionCheck> {
  const { rows: [brand] } = await db.execute({
    sql: "SELECT client_id FROM brands WHERE id = $1",
    args: [brandId],
  });
  if (!brand) throw new DomainError("BRAND_NOT_FOUND", "La marca no existe");

  const projects = await listPrincipalProjects(db, brandId);
  const { rows: replacements } = await db.execute({
    sql: "SELECT id, name FROM brands WHERE client_id = $1 AND id <> $2 ORDER BY name, id",
    args: [brand.client_id, brandId],
  });
  return { projects, replacements: replacements as BrandDeletionCheck["replacements"] };
}

export async function deleteBrand(brandId: number): Promise<number> {
  const tx = await db.transaction("write");
  try {
    // Lock the brand before checking references so new FK references cannot be added during deletion.
    const { rows: [brand] } = await tx.execute({
      sql: "SELECT client_id FROM brands WHERE id = $1 FOR UPDATE",
      args: [brandId],
    });
    if (!brand) throw new DomainError("BRAND_NOT_FOUND", "La marca no existe");

    const projects = await listPrincipalProjects(tx, brandId);
    if (projects.length > 0) {
      throw new DomainError(
        "BRAND_HAS_PROJECTS",
        "Debes asignar otra marca a los proyectos antes de eliminar esta marca"
      );
    }

    await tx.execute({ sql: "DELETE FROM project_brands WHERE brand_id = $1", args: [brandId] });
    await tx.execute({ sql: "DELETE FROM brands WHERE id = $1", args: [brandId] });
    await tx.commit();
    return Number(brand.client_id);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
