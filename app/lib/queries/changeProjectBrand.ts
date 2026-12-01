import { revalidatePath } from "next/cache";
import { db } from "../db";
import { DomainError } from "../errors";

export async function changeProjectBrand(
  projectId: number,
  brandId: number,
  actorId: number,
  expectedBrandId?: number,
): Promise<void> {
  const tx = await db.transaction("write");
  try {
    const { rows: [project] } = await tx.execute({
      sql: `SELECT brand_id, client_id FROM projects WHERE id = $1 FOR UPDATE`,
      args: [projectId],
    });
    if (!project) {
      throw new DomainError("PROJECT_NOT_FOUND", "Proyecto no encontrado");
    }
    const currentBrandId = Number(project.brand_id);
    if (expectedBrandId !== undefined && expectedBrandId !== currentBrandId) {
      throw new DomainError("PROJECT_BRAND_CHANGED", "La marca principal ha cambiado");
    }

    // Freeze both brands' client and manager IDs until the change and audit commit.
    const { rows: brands } = await tx.execute({
      sql: `SELECT id, client_id, manager_id FROM brands WHERE id IN ($1, $2) ORDER BY id FOR SHARE`,
      args: [currentBrandId, brandId],
    });
    const currentBrand = brands.find((brand) => Number(brand.id) === currentBrandId);
    const newBrand = brands.find((brand) => Number(brand.id) === brandId);
    if (!currentBrand || !newBrand) {
      throw new DomainError("BRAND_NOT_FOUND", "La marca especificada no existe");
    }
    const newClientId = Number(newBrand.client_id);
    if (newClientId !== Number(currentBrand.client_id) || newClientId !== Number(project.client_id)) {
      throw new DomainError(
        "BRAND_CLIENT_MISMATCH",
        "Todas las marcas del proyecto deben pertenecer al mismo cliente",
      );
    }

    // The effective manager follows the principal brand; creation fields stay fixed.
    await tx.execute({
      sql: `UPDATE projects SET brand_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      args: [brandId, projectId],
    });
    await tx.execute({
      sql: `DELETE FROM project_brands WHERE project_id = $1 AND brand_id = $2`,
      args: [projectId, brandId],
    });
    const previousManagerId = Number(currentBrand.manager_id);
    const newManagerId = Number(newBrand.manager_id);
    if (previousManagerId !== newManagerId) {
      await tx.execute({
        sql: `INSERT INTO project_manager_history (project_id, previous_manager_id, new_manager_id, changed_by)
              VALUES ($1, $2, $3, $4)`,
        args: [projectId, previousManagerId, newManagerId, actorId],
      });
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
}
