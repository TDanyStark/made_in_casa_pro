"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import Select from "react-select";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { useDebouncedSearch } from "@/hooks/useDebouncedSearch";
import { useGetEndpointQueryClient } from "@/hooks/useGetEndpointQueryClient";
import type { BrandsAndManagersType, ProjectDetailType } from "@/lib/definitions";
import { del, patch } from "@/lib/services/apiService";

type ActionDialogProps = {
  project: ProjectDetailType;
  onClose: () => void;
};

function DeleteProjectDialog({ project, onClose }: ActionDialogProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string>();
  const canDelete = project.status === "archived" && !isDeleting;

  const handleDelete = async () => {
    if (!canDelete) return;
    setError(undefined);
    setIsDeleting(true);

    const res = await del(`projects/${project.id}`);
    if (!res.ok) {
      setError(res.error || "No se pudo eliminar el proyecto");
      setIsDeleting(false);
      return;
    }

    // Do not refetch a detail that no longer exists while leaving this page.
    void queryClient.invalidateQueries({ queryKey: ["project", project.id], refetchType: "none" });
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    toast.success("Proyecto eliminado");
    onClose();
    router.replace("/projects");
  };

  return (
    <AlertDialogContent onEscapeKeyDown={(event) => {
      if (isDeleting) event.preventDefault();
    }}>
      <AlertDialogHeader>
        <AlertDialogTitle>Eliminar proyecto</AlertDialogTitle>
        <AlertDialogDescription>
          Esta acción es irreversible. Se eliminarán el proyecto, sus tareas pendientes, el chat y el historial de notificaciones. La carpeta de Drive no se eliminará.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
        <Button type="button" variant="destructive" onClick={handleDelete} disabled={!canDelete}>
          {isDeleting && <Loader2 className="animate-spin" aria-hidden="true" />}
          <span aria-live="polite">{isDeleting ? "Eliminando proyecto…" : "Eliminar proyecto"}</span>
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

type BrandOption = { value: number; label: string };

function ChangeProjectBrandDialog({
  project,
  expectedBrandId,
  onClose,
}: ActionDialogProps & { expectedBrandId: number }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const { searchTerm, handleInputChange, resetSearch } = useDebouncedSearch();
  const [selected, setSelected] = useState<BrandOption | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();
  const brandChanged = project.brand_id !== expectedBrandId;

  const { data, isLoading, isError } = useGetEndpointQueryClient<BrandsAndManagersType>({
    endpoint: "brands",
    clientId: String(project.client_id),
    search: searchTerm,
  });
  const options = (data?.data ?? [])
    .filter((brand) => Number(brand.id) !== expectedBrandId)
    .map((brand) => ({ value: Number(brand.id), label: brand.brand_name }));

  const handleChange = async () => {
    if (!selected || isSaving || brandChanged) return;
    setError(undefined);
    setIsSaving(true);

    const res = await patch(`projects/${project.id}/brand`, {
      brand_id: selected.value,
      expected_brand_id: expectedBrandId,
    });

    if (!res.ok) {
      if (res.status === 409) {
        await queryClient.invalidateQueries({ queryKey: ["project", project.id] });
      }
      setError(res.error || "No se pudo cambiar la marca del proyecto");
      setIsSaving(false);
      return;
    }

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["project", project.id] }),
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
    ]);
    toast.success("Marca principal actualizada");
    onClose();
  };

  return (
    <AlertDialogContent onEscapeKeyDown={(event) => {
      if (isSaving) event.preventDefault();
    }}>
      <AlertDialogHeader>
        <AlertDialogTitle>Cambiar marca principal</AlertDialogTitle>
        <AlertDialogDescription>
          El gerente del proyecto pasará a ser el gerente de la nueva marca. Si la marca estaba entre las marcas asociadas, dejará de figurar allí. La carpeta de Drive no se modificará.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div className="space-y-2">
        <Label htmlFor={inputId}>Nueva marca principal</Label>
        <Select<BrandOption>
          inputId={inputId}
          value={selected}
          options={options}
          isLoading={isLoading}
          isDisabled={isSaving || brandChanged}
          placeholder="Selecciona una marca del mismo cliente"
          onChange={setSelected}
          onInputChange={handleInputChange}
          onBlur={resetSearch}
          filterOption={() => true}
          classNamePrefix="react-select"
          loadingMessage={() => "Cargando marcas…"}
          noOptionsMessage={() =>
            isError ? "Error al cargar las marcas" : "No hay más marcas de este cliente"
          }
        />
      </div>
      {(error || brandChanged) && (
        <p role="alert" className="text-sm text-destructive">
          {error ?? "La marca principal ha cambiado"}
          {brandChanged && ". Cierra este diálogo y vuelve a abrirlo para continuar."}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
        <Button type="button" onClick={handleChange} disabled={!selected || isSaving || brandChanged}>
          {isSaving && <Loader2 className="animate-spin" aria-hidden="true" />}
          <span aria-live="polite">{isSaving ? "Cambiando marca…" : "Cambiar marca"}</span>
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

export function ProjectLifecycleActions({ project }: { project: ProjectDetailType }) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [expectedBrandId, setExpectedBrandId] = useState<number | null>(null);
  const isArchived = project.status === "archived";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AlertDialog
        open={expectedBrandId !== null}
        onOpenChange={(open) => setExpectedBrandId(open ? project.brand_id : null)}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" variant="outline">Cambiar marca principal</Button>
        </AlertDialogTrigger>
        {expectedBrandId !== null && (
          <ChangeProjectBrandDialog
            project={project}
            expectedBrandId={expectedBrandId}
            onClose={() => setExpectedBrandId(null)}
          />
        )}
      </AlertDialog>
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" variant="destructive" disabled={!isArchived}>
            Eliminar proyecto
          </Button>
        </AlertDialogTrigger>
        {deleteOpen && <DeleteProjectDialog project={project} onClose={() => setDeleteOpen(false)} />}
      </AlertDialog>
      {!isArchived && (
        <p className="text-sm text-muted-foreground">
          Para eliminar el proyecto, primero cambia su estado a Archivado.
        </p>
      )}
    </div>
  );
}
