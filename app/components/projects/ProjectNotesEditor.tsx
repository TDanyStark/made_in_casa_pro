"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SafeHtml } from "@/components/ui/safe-html";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { patch } from "@/lib/services/apiService";
import { uploadProjectImage } from "@/lib/services/uploadProjectImage";
import { validateImageFile } from "@/lib/project-image-files";
import { useQueryClient } from "@tanstack/react-query";

const RichTextEditor = dynamic(
  () => import("@/components/clients/RichTextEditor").then((mod) => mod.RichTextEditor),
  { loading: () => <Skeleton className="h-[300px] w-full" />, ssr: false }
);

interface Props {
  projectId: number;
  initialContent: string;
  canEdit?: boolean;
  readOnly?: boolean;
}

export function ProjectNotesEditor({ projectId, initialContent, canEdit = true, readOnly = false }: Props) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState(initialContent);
  const [originalContent, setOriginalContent] = useState(initialContent);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const requestPending = useRef(false);
  const [syncedInitialContent, setSyncedInitialContent] = useState(initialContent);
  const [editorRevision, setEditorRevision] = useState(0);
  const canEditProject = canEdit && !readOnly;
  const isChanged = content !== originalContent;

  // No remonta el editor durante una carga ni reemplaza un borrador con datos del servidor.
  if (!isUploading && initialContent !== syncedInitialContent) {
    setSyncedInitialContent(initialContent);
    if (!isChanged && content !== initialContent) {
      setContent(initialContent);
      setOriginalContent(initialContent);
      setEditorRevision((revision) => revision + 1);
    }
  }

  const uploadImage = async (file: File, insert: (url: unknown) => boolean) => {
    if (requestPending.current) {
      toast.error("Espera a que termine la operación y vuelve a adjuntar la imagen.");
      return;
    }
    const error = validateImageFile(file);
    if (error) {
      toast.error(error);
      return;
    }

    requestPending.current = true;
    setIsUploading(true);
    try {
      const { url } = await uploadProjectImage(projectId, "notes", file);
      if (!insert(url)) throw new Error("No se pudo adjuntar la imagen");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo adjuntar la imagen");
    } finally {
      requestPending.current = false;
      setIsUploading(false);
    }
  };

  const handleSave = async () => {
    if (!isChanged || requestPending.current) return;
    requestPending.current = true;
    setIsSubmitting(true);
    try {
      const res = await patch(`projects/${projectId}`, { notes: content });
      if (!res.ok) throw new Error(res.error ?? "Error al guardar");
      setOriginalContent(content);
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      toast.success("Notas guardadas");
    } catch (error) {
      toast.error(`Error: ${error instanceof Error ? error.message : "desconocido"}`);
    } finally {
      requestPending.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Notas del proyecto</h3>
        {canEditProject && isChanged && (
          <Button onClick={handleSave} disabled={isSubmitting || isUploading} size="sm" className="gap-2">
            {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isSubmitting ? "Guardando..." : "Guardar cambios"}
          </Button>
        )}
      </div>
      {canEditProject && isUploading && (
        <p role="status" className="text-sm text-muted-foreground">Subiendo imagen...</p>
      )}
      {canEditProject ? (
        <RichTextEditor
          key={`${projectId}:${editorRevision}`}
          value={content}
          onChange={setContent}
          placeholder="Agrega notas, objetivos o contexto del proyecto..."
          noBorder={true}
          expandable={true}
          title="Notas del proyecto"
          projectImages={{ projectId, upload: uploadImage, disabled: isSubmitting || isUploading }}
        />
      ) : (
        content ? (
          <SafeHtml
            className="prose prose-sm dark:prose-invert max-w-none rounded-md border bg-muted/20 p-4 text-sm"
            html={content}
            projectId={projectId}
          />
        ) : (
          <div className="p-4 rounded-md border bg-muted/20 text-sm">
            <span className="text-muted-foreground italic">Sin notas</span>
          </div>
        )
      )}
    </div>
  );
}
