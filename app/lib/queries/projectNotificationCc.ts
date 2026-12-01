import { db } from "../db";
import type { DbTransaction } from "../db/types";
import { DomainError } from "../errors";
import { PROJECT_CREATOR_ROLES } from "../role-groups";

// A single mailbox, never a list or a display-name/header supplied by the client.
const eligible = `u.is_active = 1 AND u.rol_id = ANY($1::int[])
  AND u.email ~ '^[[:alnum:]_%+.-]+@[[:alnum:].-]+[.][[:alpha:]]+$'`;

export async function getProjectCcOptions() {
  const { rows } = await db.execute({
    sql: `SELECT u.id, u.name FROM users u WHERE ${eligible} ORDER BY u.name, u.id`,
    args: [PROJECT_CREATOR_ROLES],
  });
  return rows;
}

export async function replaceProjectCc(tx: DbTransaction, projectId: number, ids: number[]) {
  await tx.execute({ sql: "DELETE FROM project_notification_cc WHERE project_id = $1", args: [projectId] });
  if (!ids.length) return;
  const unique = [...new Set(ids)];
  const { rows } = await tx.execute({
    sql: `INSERT INTO project_notification_cc (project_id, user_id)
          SELECT p.id, u.id FROM projects p JOIN users u ON u.id <> p.created_by
          WHERE p.id = $2 AND u.id = ANY($3::int[]) AND ${eligible} RETURNING user_id`,
    args: [PROJECT_CREATOR_ROLES, projectId, unique],
  });
  if (rows.length !== unique.length) {
    throw new DomainError("INVALID_PROJECT_CC", "Selecciona otros usuarios activos con correo de comercial, directivo o administrador.");
  }
}

export async function getProjectOwnerCcEmails(projectId: number, recipientUserId: number, to: string) {
  const { rows } = await db.execute({
    sql: `SELECT DISTINCT lower(u.email) AS email FROM project_notification_cc cc
          JOIN projects p ON p.id = cc.project_id
          JOIN users owner ON owner.id = p.created_by
          JOIN users u ON u.id = cc.user_id
          WHERE p.id = $2 AND owner.id = $3 AND lower(owner.email) = lower($4)
          AND lower(u.email) <> lower($4) AND ${eligible} ORDER BY email`,
    args: [PROJECT_CREATOR_ROLES, projectId, recipientUserId, to],
  });
  return rows.map(row => String(row.email));
}
