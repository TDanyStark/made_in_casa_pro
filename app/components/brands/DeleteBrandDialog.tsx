"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { Icons } from "@/components/icons";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { del, get, patch } from "@/lib/services/apiService";

interface DeletionCheck {
  projects: { id: number; title: string }[];
  replacements: { id: number; name: string }[];
}

function errorDetail(error: unknown) {
  return typeof error === "string" && error ? ` ${error}` : "";
}

export default function DeleteBrandDialog({ brandId, brandName }: { brandId: number; brandName: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState<DeletionCheck | null>(null);
  const [replacementId, setReplacementId] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const endpoint = `brands/${brandId}`;
  const busy = Boolean(progress);
  const hasProjects = Boolean(check?.projects.length);
  const replacement = check?.replacements.find((brand) => String(brand.id) === replacementId);
  const canDelete = Boolean(check && (!hasProjects || replacement));

  async function loadCheck() {
    setCheck(null);
    setReplacementId("");
    setError("");
    setProgress("Comprobando proyectos asociados…");

    const { ok, data, error } = await get<DeletionCheck>(`${endpoint}/deletion-check`);
    if (ok && data && Array.isArray(data.projects) && Array.isArray(data.replacements)) {
      setCheck(data);
    } else {
      setError(`No se pudieron comprobar los proyectos.${errorDetail(error)} Vuelve a comprobar antes de eliminar la marca.`);
    }
    setProgress("");
  }

  function handleOpenChange(nextOpen: boolean) {
    if (busy) return;
    setOpen(nextOpen);
    if (nextOpen) void loadCheck();
  }

  function reportMutationError(message: string, detail: unknown) {
    // A fresh check, not the old list, determines which projects still need moving.
    setCheck(null);
    setError(`${message}${errorDetail(detail)} Las reasignaciones ya realizadas se conservan. Vuelve a comprobar antes de continuar.`);
  }

  async function handleDelete() {
    if (busy || !check || !canDelete) return;

    let reassigned = 0;
    try {
      if (replacement) {
        for (const project of check.projects) {
          setProgress(`Reasignando proyecto ${reassigned + 1} de ${check.projects.length}: ${project.title}…`);
          const result = await patch(`projects/${project.id}/brand`, {
            brand_id: replacement.id,
            expected_brand_id: brandId,
          });
          if (!result.ok) {
            reportMutationError(`No se pudo reasignar «${project.title}».`, result.error);
            return;
          }
          reassigned++;
          void queryClient.invalidateQueries({ queryKey: ["project", project.id] });
        }
      }

      setProgress("Eliminando la marca…");
      const result = await del(endpoint);
      if (!result.ok) {
        reportMutationError("No se pudo eliminar la marca.", result.error);
        return;
      }

      void queryClient.invalidateQueries({ queryKey: ["brands"] });
      setOpen(false);
      router.replace("/brands");
    } finally {
      if (reassigned > 0) void queryClient.invalidateQueries({ queryKey: ["projects"] });
      setProgress("");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive">Eliminar marca</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar {brandName}</AlertDialogTitle>
          <AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription>
        </AlertDialogHeader>

        <div role="status" className="flex items-center gap-2 text-sm">
          {progress && <><Icons.spinner aria-hidden="true" className="size-4 shrink-0 animate-spin" />{progress}</>}
        </div>
        {error && <p role="alert" className="text-destructive text-sm">{error}</p>}

        {check && hasProjects && (
          <div className="space-y-3 text-sm">
            <p>Asigna otra marca a estos proyectos antes de eliminar esta marca.</p>
            <ul tabIndex={0} aria-label="Proyectos asociados" className="max-h-40 list-disc overflow-y-auto ps-5">
              {check.projects.map((project) => <li key={project.id}>{project.title}</li>)}
            </ul>
            {check.replacements.length > 0 ? (
              <Select value={replacementId} onValueChange={setReplacementId} disabled={busy}>
                <SelectTrigger aria-label="Marca de reemplazo">
                  <SelectValue placeholder="Selecciona una marca del mismo cliente" />
                </SelectTrigger>
                <SelectContent>
                  {check.replacements.map((brand) => (
                    <SelectItem key={brand.id} value={String(brand.id)}>{brand.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p>No hay otra marca de este cliente. Crea una marca para el mismo cliente y vuelve a comprobar.</p>
            )}
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          {!busy && (error || (hasProjects && !check?.replacements.length)) && (
            <Button type="button" variant="outline" onClick={loadCheck}>Volver a comprobar</Button>
          )}
          <Button type="button" variant="destructive" disabled={busy || !canDelete} onClick={handleDelete}>
            {hasProjects ? "Reasignar y eliminar" : "Eliminar marca"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
