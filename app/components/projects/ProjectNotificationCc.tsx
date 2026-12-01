"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { get } from "@/lib/services/apiService";

type Option = { id: number; name: string };

export function ProjectNotificationCc({ ownerId, value, onChange, disabled }: {
  ownerId: number | null;
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Option[]>();
  const [error, setError] = useState("");

  async function toggle() {
    setOpen(!open);
    if (open || options) return;
    setError("");
    const res = await get<{ data: Option[] }>("projects/cc-options");
    if (!res.ok || !res.data) setError(res.error ?? "No se pudieron cargar los usuarios.");
    else setOptions(res.data.data.filter(user => user.id !== ownerId));
  }

  return (
    <fieldset disabled={disabled} className="space-y-2">
      <Button type="button" variant="outline" onClick={toggle} aria-expanded={open}>
        Copias de correo (CC) · {value.length}
      </Button>
      <p className="text-xs text-muted-foreground">Quienes selecciones recibirán copia de los correos dirigidos al dueño de este proyecto.</p>
      {open && (error ? <p role="alert">{error}</p> : !options ? <p role="status">Cargando usuarios…</p> : (
        <div className="max-h-52 space-y-2 overflow-y-auto rounded-md border p-3">
          {options.length === 0 && !value.length && <p>No hay usuarios disponibles.</p>}
          {options.concat(value.filter(id => !options.some(user => user.id === id)).map(id => ({ id, name: `Usuario no disponible (${id})` }))).map(user => (
            <label key={user.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={value.includes(user.id)} onCheckedChange={checked => onChange(checked === true ? [...value, user.id] : value.filter(id => id !== user.id))} />
              {user.name}
            </label>
          ))}
        </div>
      ))}
    </fieldset>
  );
}
