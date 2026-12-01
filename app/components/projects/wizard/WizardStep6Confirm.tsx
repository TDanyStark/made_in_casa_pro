"use client";

import { useState } from "react";
import { parseCopAmount } from "@/lib/utils/cop-amount";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { post, patch, get, del } from "@/lib/services/apiService";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Loader2 } from "lucide-react";
import { ProjectNotificationCc } from "../ProjectNotificationCc";
import { WizardState } from "@/hooks/useProjectWizard";
import { DriveSyncWarning, ProjectType, ProjectTaskType } from "@/lib/definitions";
import { parseDriveFolderId } from "@/lib/utils/drive-url";
import {
  normalizeOptionalProjectText,
  normalizeProjectDateTime,
} from "@/lib/utils/project-date-time";

const RichTextEditor = dynamic(
  () => import("@/components/clients/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[250px] w-full rounded-md" />,
  }
);

interface DriveResult {
  projectFolderId: string;
  projectFolderUrl: string;
  /**
   * Present only when the folder itself was created/found successfully but
   * some recipients could not be synced (best-effort sharing). This must
   * NOT abort project creation — only real folder-creation failures do.
   */
  driveWarning?: DriveSyncWarning;
}

interface Props {
  state: WizardState;
  onBack: () => void;
  ccIds: number[];
  onCcChange: (ids: number[]) => void;
}

export function WizardStep6Confirm({ state, onBack, ccIds, onCcChange }: Props) {
  const router = useRouter();
  const [notes, setNotes] = useState(state.notes);
  const [submitting, setSubmitting] = useState(false);
  const [currentAction, setCurrentAction] = useState("");

  // Optional manual Drive folder URL. Left empty → the automatic creation
  // flow below runs unchanged. Filled with a valid URL → skip creation and
  // persist the pasted folder instead.
  const [driveUrlInput, setDriveUrlInput] = useState("");
  const trimmedDriveUrl = driveUrlInput.trim();
  const parsedDriveFolderId = trimmedDriveUrl ? parseDriveFolderId(trimmedDriveUrl) : null;
  const driveUrlInvalid = trimmedDriveUrl.length > 0 && !parsedDriveFolderId;

  const handleConfirm = async () => {
    if (!state.brand_id || !state.manager_id || !state.title || !state.product) {
      toast.error("Faltan datos obligatorios");
      return;
    }

    if (driveUrlInvalid) {
      toast.error("La URL de Drive no es válida");
      return;
    }

    setSubmitting(true);
    try {
      let drive: DriveResult;

      if (trimmedDriveUrl && parsedDriveFolderId) {
        // User pasted an existing Drive folder URL — skip creation entirely.
        drive = { projectFolderId: parsedDriveFolderId, projectFolderUrl: trimmedDriveUrl };
      } else {
        // 1. Create Drive folder (mandatory) — unchanged from original flow.
        setCurrentAction("Creando carpeta en Drive...");

        const driveRes = await post<DriveResult>("drive/create-folder", {
          clientName: state.client_name,
          brandName: state.brand_name,
          projectTitle: state.title,
        });

        if (!driveRes.ok || !driveRes.data) {
          throw new Error(driveRes.error ?? "Error al crear la carpeta en Drive");
        }

        drive = driveRes.data as unknown as DriveResult;

        // The folder chain was created/found successfully, but sharing it
        // with one or more recipients failed. This is a best-effort step —
        // it must NOT block project creation, just warn the user.
        if (drive.driveWarning) {
          toast.warning(
            `La carpeta de Drive se creó, pero no se pudieron sincronizar todos los accesos: ${drive.driveWarning.message}`
          );
        }
      }

      // 2. Create the project
      setCurrentAction("Creando proyecto...");
      const projectRes = await post<ProjectType>("projects", {
        title: state.title,
        ...(ccIds.length ? { cc_user_ids: ccIds } : {}),
        brand_id: state.brand_id,
        additional_brand_ids: state.additional_brands.map((brand) => brand.id),
        manager_id: state.manager_id,
        campaign_id: state.campaign_id ?? null,
        drive_folder_id: drive.projectFolderId,
        drive_folder_url: drive.projectFolderUrl,
        notes: notes || null,
        ideal_delivery_at: state.ideal_delivery_at
          ? normalizeProjectDateTime(state.ideal_delivery_at)
          : null,
        oc: normalizeOptionalProjectText(state.oc),
        billing_closed_at: state.billing_closed_at
          ? normalizeProjectDateTime(state.billing_closed_at)
          : null,
        // Validado en el paso 1; vacío significa "sin registrar".
        sale_price: parseCopAmount(state.sale_price ?? "") ?? null,
      });

      if (!projectRes.ok || !projectRes.data) {
        throw new Error(projectRes.error ?? "Error al crear el proyecto");
      }
      const project = projectRes.data as unknown as ProjectType;

      // 3. Add co-managers
      if (state.co_manager_ids.length > 0) {
        setCurrentAction("Asignando co-responsables...");
        for (const managerId of state.co_manager_ids) {
          await post(`projects/${project.id}/managers`, { manager_id: managerId });
        }
      }

      // 4. Add product (auto-instantiates tasks from templates)
      if (state.product) {
        setCurrentAction("Agregando producto...");
        const productResult = await post<ProjectType & { driveWarning?: DriveSyncWarning }>(`projects/${project.id}/products`, {
          product_id: state.product.id,
        });
        if (productResult?.data?.driveWarning) {
          toast.warning(`Proyecto creado, pero Drive no pudo sincronizar accesos: ${productResult.data.driveWarning.message}`);
        }
      }

      // 5. Apply task customizations
      if (
        state.task_overrides.length > 0 ||
        state.removed_template_ids.length > 0 ||
        state.extra_tasks.length > 0
      ) {
        setCurrentAction("Configurando tareas...");

        // Fetch the created project tasks (instantiated from product)
        const tasksRes = await get<ProjectTaskType[]>(`projects/${project.id}/tasks`);
        const createdTasks = tasksRes.ok ? (tasksRes.data ?? []) : [];

        // B. Handle DELETIONS (removed template tasks)
        if (state.removed_template_ids.length > 0) {
          for (const templateId of state.removed_template_ids) {
            const taskToDelete = createdTasks.find(
              (t) => t.template_id === templateId
            );
            if (taskToDelete) {
              await del(`projects/${project.id}/tasks/${taskToDelete.id}?notify=false`);
            }
          }
        }

        // C. Handle UPDATES (task_overrides)
        for (const override of state.task_overrides) {
          const createdTask = createdTasks.find(
            (t) => t.template_id === override.template_id
          );
          if (!createdTask) continue;

          const hasChanges =
            override.title !== undefined || 
            override.assigned_user_id !== undefined ||
            override.assign_to_commercial !== undefined;

          if (hasChanges) {
            await patch(`projects/${project.id}/tasks/${createdTask.id}?notify=false`, {
              ...(override.title !== undefined && { title: override.title }),
              ...(override.assigned_user_id !== undefined && {
                assigned_user_id: override.assigned_user_id,
              }),
              ...(override.assign_to_commercial !== undefined && {
                assign_to_commercial: override.assign_to_commercial,
              }),
            });
          }
        }

        // D. Handle EXTRA TASKS (ad-hoc)
        const extraTaskMap = new Map<number, number>();
        if (state.extra_tasks.length > 0) {
          for (const extra of state.extra_tasks) {
            const res = await post<ProjectTaskType>(`projects/${project.id}/tasks?notify=false`, {
              title: extra.title,
              assigned_user_id: extra.assigned_user_id,
              assign_to_commercial: extra.assign_to_commercial,
              area_id: extra.area_id,
              task_type: extra.task_type,
            });
            if (res.ok && res.data) {
              const createdExtra = res.data as unknown as ProjectTaskType;
              extraTaskMap.set(extra.localId, createdExtra.id);
            }
          }
        }

        // E. Handle FINAL REORDER
        const finalOrderedList = [
          ...state.task_overrides.map((o) => ({
            id: createdTasks.find((t) => t.template_id === o.template_id)?.id,
            order_index: o.order_index ?? 0,
          })),
          ...state.extra_tasks.map((e) => ({
            id: extraTaskMap.get(e.localId),
            order_index: e.order_index,
          })),
        ];

        const orderedIds = finalOrderedList
          .sort((a, b) => a.order_index - b.order_index)
          .map((item) => item.id)
          .filter((id): id is number => id !== undefined);

        if (orderedIds.length > 1) {
          await post(`projects/${project.id}/tasks/reorder?notify=false`, {
            orderedIds,
          });
        }
      }

      // 6. Notify collaborators once the final task list exists. The task
      // requests above are silenced (?notify=false) so nobody gets an email for a
      // task that later moves or changes assignee. A failure here never blocks
      // the already-created project.
      setCurrentAction("Notificando a los colaboradores...");
      try {
        const notifyRes = await post(`projects/${project.id}/tasks/notify-created`, {});
        if (!notifyRes?.ok) {
          throw new Error(notifyRes?.error ?? "Error desconocido");
        }
      } catch (notifyError) {
        const notifyMsg = notifyError instanceof Error ? notifyError.message : "Error desconocido";
        console.error("Error notifying created tasks:", notifyError);
        toast.warning(`Proyecto creado, pero no se pudieron enviar los correos a los colaboradores: ${notifyMsg}`);
      }

      toast.success("¡Proyecto creado exitosamente!");
      router.push(`/projects/${project.id}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Error desconocido";
      toast.error(msg);
      setSubmitting(false);
      setCurrentAction("");
    }
  };

  return (
    <div className="space-y-6">
      <ProjectNotificationCc ownerId={state.created_by} value={ccIds} onChange={onCcChange} disabled={submitting} />
      {/* Optional manual Drive folder URL */}
      <div className="space-y-2">
        <label htmlFor="drive-folder-url" className="text-sm font-medium">
          ¿Ya existe una carpeta de Drive para este proyecto?{" "}
          <span className="text-muted-foreground font-normal">(opcional)</span>
        </label>
        <Input
          id="drive-folder-url"
          value={driveUrlInput}
          onChange={(e) => setDriveUrlInput(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/..."
          disabled={submitting}
        />
        <p className="text-xs text-muted-foreground">
          Si dejas este campo vacío, la carpeta se creará automáticamente al confirmar.
        </p>
        {driveUrlInvalid && (
          <p className="text-xs text-destructive">
            La URL debe pertenecer a drive.google.com y contener un id de carpeta válido.
          </p>
        )}
      </div>

      {/* Notes */}
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Notas del proyecto{" "}
          <span className="text-muted-foreground font-normal">(opcional)</span>
        </label>
        <div className={submitting ? "opacity-50 pointer-events-none" : ""}>
          <RichTextEditor
            value={notes}
            onChange={setNotes}
            placeholder="Describe los objetivos, alcance y notas relevantes..."
            expandable={true}
            title="Notas del proyecto"
          />
        </div>
      </div>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Atrás
        </Button>
        <Button
          type="button"
          onClick={handleConfirm}
          disabled={submitting || driveUrlInvalid}
          className="min-w-44"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              {currentAction || "Procesando..."}
            </>
          ) : (
            "Crear proyecto"
          )}
        </Button>
      </div>
    </div>
  );
}
