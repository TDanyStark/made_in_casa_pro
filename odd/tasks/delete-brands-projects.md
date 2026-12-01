# delete-brands-projects

Let admins and directivos delete brands and (empty, archived) projects, and change a
project's principal brand. Branch: `feat/delete-brands-projects`.

## Specs

- **S1 — Roles.** "poder borrar marcas, y proyectos solo directivos y admis". Confirmed (L4): only
  `ADMIN` and `DIRECTIVO`; `FINANCIERO` loses project deletion and gets none of the new actions.
- **S2 — Project deletion rule.** "para borrar un proyecto deberia estar archivado primero" and
  "si un proyecto se creo pro erro y no tiene nada asociado que si se pueda borrar si no solo archivar".
  "Nothing associated" (L4) = "Sin trabajo ni dinero": no task started or completed, no quotes,
  no costs, no adjustments, no collection-account items. Pending tasks, chat and notifications
  are deleted with the project.
- **S3 — Irreversible notice and cleanup.** "si se borra un proyecto es irremplazable pon esa
  notificacion y deberia limpiar todo, menos la carpeta de drive no deberia borrarla".
  Notification history of the project is deleted too (L3). The Drive folder is never touched.
- **S4 — Brand deletion blocked by projects.** "una marca si tiene proyectos activos deberia decirme
  que debo asignarle a esos proyectos otra marca antes de borrar". Any project (every status) whose
  principal brand is this one blocks the deletion (L3).
- **S5 — Reassign in the same dialog.** "reasignar en el mismo dialogo": the delete dialog lists the
  projects, the user picks another brand of the same client, the system reassigns and then deletes.
- **S6 — Change brand from a project.** "los mismoadmins y directivos pueden ir a un proyecto y
  cambiar la marca". Same client only; the project's manager becomes the new brand's manager; the
  new brand leaves the additional-brands list; Drive is not touched (L4).
- **S7 — Progress feedback.** "si esto es un proceso que carga debe mostrarme el feedback de lo que
  esta cargando con el loader y diciendome que esta haciendo".

## Tasks

- [ ] T1 — S1 S2 S3 — backend: `DELETION_ROLES`, guarded `deleteProject`, `DELETE /api/projects/[id]`, tests — worker — commit:
- [ ] T2 — S1 S6 — backend: `changeProjectBrand`, `PATCH /api/projects/[id]/brand`, tests — worker + parent — commit:
- [ ] T3 — S1 S4 — backend: `deleteBrand`, deletion-check, `DELETE /api/brands/[id]`, tests — worker — commit:
- [ ] T4 — S2 S3 S6 S7 — UI: project delete dialog and change-brand control — worker — commit:
- [ ] T5 — S4 S5 S7 — UI: brand delete dialog with reassignment steps — worker + parent — commit:
- [ ] T6 — all — README-RESUME.md, independent verification (Risk items 1, 2) — verify — commit:

## Log

- **L1** (user, original request, verbatim): "necesito que 2.⁠ ⁠poder borrar marcas, y proyectos solo directivos y admis

  si se borra un proyecto es irremplazable pon esa notificacion y deberia limpiar todo, menos la carpeta de drive no deberia borrarla

  y una marca si tiene proyectos activos deberia decirme que debo asignarle a esos proyectos otra marca antes de borrar, si esto es un proceso que carga debe mostrarme el feedback de lo que esta cargando con el loader y diciendome que esta haciendo"
- **L2** (evidence): `DELETE /api/projects/[id]` already existed for `LEADERSHIP_ROLES` (includes
  financiero) with a plain `DELETE FROM projects`; no UI called it. No brand DELETE existed.
  `projects.brand_id` and `project_brands.brand_id` are `ON DELETE RESTRICT`. `notification_events`
  is `ON DELETE SET NULL`; `collection_account_*` store `task_id` snapshots without FK. No code
  deletes Drive folders.
- **L3** (user answers, verbatim): reassign — "reasignar en el mismo dialogo y los mismoadmins y directivos pueden ir a un proyecto y cambiar la marca, que implica esto?"; what blocks — "Cualquier proyecto (recomendado)"; collection accounts — "uy claro esto puede traer bugs, creo que va a tocar recahahr esta funcion que mas bien se archiven, a no ser que no tenga nada, si un proyecto se creo pro erro y no tiene nada asociado que si se pueda borrar si no solo archivar, de hecho ara borrar un proyecto deberia estar archivado primero"; notifications — "Borrarlo también (recomendado)".
- **L4** (user answers, verbatim): empty project — "Sin trabajo ni dinero (recomendado)"; brand change — "Sí, mismo cliente (recomendado)"; financiero — "Sí, solo admin y directivo".
- **L5** (decision): the brand-delete dialog drives the steps from the client (one
  `PATCH /api/projects/[id]/brand` per project, then `DELETE /api/brands/[id]`) so each step is real
  progress (S7). A partial run leaves valid state and can be retried.
