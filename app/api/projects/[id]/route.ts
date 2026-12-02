import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/session";
import { UserRole } from "@/lib/definitions";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { domainErrorResponse } from "@/lib/services/api-errors";
import { getProjectDetail, updateProject, deleteProject, userCanAccessProject } from "@/lib/queries/projects";
import {
  DELETION_ROLES,
  hasAnyRole,
  OPERATIONS_ROLES,
  PROJECT_EDIT_ROLES,
  canEditProjectCc,
  PROJECT_SALE_PRICE_VIEW_ROLES,
  PROJECT_VIEW_ROLES,
} from "@/lib/role-groups";
import {
  isSupportedProjectDateTime,
  normalizeOptionalProjectText,
  normalizeProjectDateTime,
} from "@/lib/utils/project-date-time";
import { parseDriveFolderId } from "@/lib/utils/drive-url";

const projectDateTimeSchema = z
  .string()
  .trim()
  .refine(isSupportedProjectDateTime, "Formato de fecha y hora inválido")
  .transform(normalizeProjectDateTime);

const nullableTextSchema = z
  .string()
  .optional()
  .nullable()
  .transform(normalizeOptionalProjectText);

/**
 * Un string vacío se trata como "desvincular" (ver PATCH handler, que además
 * limpia drive_folder_id). Un string no vacío debe pertenecer a
 * drive.google.com; el `.refine` va ANTES de `.nullable().optional()` para
 * que null/undefined no lo ejecuten (comportamiento existente intacto).
 */
const driveFolderUrlSchema = z
  .string()
  .refine((value) => {
    if (value === "") return true;
    try {
      return new URL(value).hostname.endsWith("drive.google.com");
    } catch {
      return false;
    }
  }, "La URL debe pertenecer a drive.google.com")
  .nullable()
  .optional();

const patchSchema = z.object({
  cc_user_ids: z.array(z.number().int().positive()).optional(),
  title: z.string().min(1).max(300).optional(),
  /** Marcas adicionales del mismo cliente; en PATCH reemplaza el conjunto completo */
  additional_brand_ids: z.array(z.coerce.number().int().positive()).max(50).optional(),
  campaign_id: z.coerce.number().int().positive().nullable().optional(),
  drive_folder_id: z.string().nullable().optional(),
  drive_folder_url: driveFolderUrlSchema,
  notes: z.string().nullable().optional(),
  ideal_delivery_at: projectDateTimeSchema.optional().nullable(),
  oc: nullableTextSchema,
  billing_closed_at: projectDateTimeSchema.optional().nullable(),
  status: z.enum(["active", "paused", "completed", "archived", "in_adjustments"]).optional(),
  progress: z.coerce.number().int().min(0).max(100).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const methodValidation = validateHttpMethod(request, ["GET"]);
  if (!methodValidation.isValidMethod) return methodValidation.response;

  const roleValidation = await validateApiRole(request, PROJECT_VIEW_ROLES);
  if (!roleValidation.isAuthorized) return roleValidation.response;

  const { id } = await params;
  const projectId = parseInt(id);

  // Roles fuera de operaciones (colaborador) solo ven proyectos donde tienen acceso.
  if (!hasAnyRole(roleValidation.userRole, OPERATIONS_ROLES)) {
    const cookie = (await cookies()).get("session")?.value;
    const session = cookie ? await decrypt(cookie) : null;
    const allowed = session?.id
      ? await userCanAccessProject(projectId, Number(session.id), roleValidation.userRole)
      : false;
    if (!allowed) {
      return NextResponse.json({ error: "No tienes acceso a este proyecto" }, { status: 403 });
    }
  }

  const project = await getProjectDetail(projectId);
  if (!project) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  if (await canViewSalePrice(roleValidation.userRole, project.created_by)) {
    return NextResponse.json(project);
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sale_price, ...withoutSalePrice } = project;
  return NextResponse.json(withoutSalePrice);
}

/** Dirección ve el precio de venta; el comercial, solo en los proyectos que creó. */
async function canViewSalePrice(userRole: UserRole, createdBy: number | null | undefined) {
  if (!hasAnyRole(userRole, PROJECT_SALE_PRICE_VIEW_ROLES)) return false;
  if (userRole !== UserRole.COMERCIAL) return true;
  const cookie = (await cookies()).get("session")?.value;
  const session = cookie ? await decrypt(cookie) : null;
  return session?.id != null && createdBy != null && Number(createdBy) === Number(session.id);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const methodValidation = validateHttpMethod(request, ["PATCH"]);
  if (!methodValidation.isValidMethod) return methodValidation.response;

  const roleValidation = await validateApiRole(request, PROJECT_EDIT_ROLES);
  if (!roleValidation.isAuthorized) return roleValidation.response;

  try {
    const { id } = await params;
    const body = await request.json();
    // El gerente del proyecto es siempre el de su marca principal: se cambia
    // reasignando la marca (PATCH /api/brands/[id]), nunca aquí.
    if (body && typeof body === "object" && "manager_id" in body) {
      return NextResponse.json(
        { error: "El gerente del proyecto se cambia reasignando su marca" },
        { status: 400 }
      );
    }
    const validation = patchSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Datos inválidos", details: validation.error.format() },
        { status: 400 }
      );
    }
    const data = { ...validation.data };
    const projectId = parseInt(id);
    if (data.cc_user_ids !== undefined) {
      if (!/^[1-9]\d*$/.test(id) || projectId > 2_147_483_647) {
        return NextResponse.json({ error: "ID de proyecto inválido" }, { status: 400 });
      }
      const cookie = (await cookies()).get("session")?.value;
      const session = cookie ? await decrypt(cookie) : null;
      const project = await getProjectDetail(projectId);
      if (!project) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
      if (project.status === "completed" && Object.keys(data).length > 1) {
        return NextResponse.json({ error: "En proyectos completados, guarda las copias sin modificar otros campos" }, { status: 403 });
      }
      if (!canEditProjectCc(roleValidation.userRole, session?.id, project.created_by)) {
        return NextResponse.json({ error: "Solo administración, dirección o el comercial que creó el proyecto pueden configurar las copias" }, { status: 403 });
      }
    }
    if (typeof data.drive_folder_url === "string") {
      if (data.drive_folder_url === "") {
        // Desvincular: limpiar ambos campos, sin tocar Drive.
        data.drive_folder_url = null;
        data.drive_folder_id = null;
      } else {
        const parsedId = parseDriveFolderId(data.drive_folder_url);
        if (!parsedId) {
          return NextResponse.json(
            { error: "No se pudo extraer el id de la carpeta desde la URL" },
            { status: 400 }
          );
        }
        data.drive_folder_id = parsedId;
      }
    }

    const updated = await updateProject(projectId, data);
    if (!updated) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error) {
    const domain = domainErrorResponse(error);
    if (domain) return domain;
    console.error("Error updating project:", error);
    return NextResponse.json({ error: "Error al actualizar proyecto" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const methodValidation = validateHttpMethod(request, ["DELETE"]);
  if (!methodValidation.isValidMethod) return methodValidation.response;

  const roleValidation = await validateApiRole(request, DELETION_ROLES);
  if (!roleValidation.isAuthorized) return roleValidation.response;

  try {
    const { id } = await params;
    const projectId = Number(id);
    // projects.id is a PostgreSQL SERIAL (signed 32-bit integer).
    if (!/^[1-9]\d*$/.test(id) || projectId > 2_147_483_647) {
      return NextResponse.json({ error: "ID de proyecto inválido" }, { status: 400 });
    }
    await deleteProject(projectId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const domain = domainErrorResponse(error);
    if (domain) return domain;
    console.error("Error deleting project:", error);
    return NextResponse.json({ error: "Error al eliminar proyecto" }, { status: 500 });
  }
}
