import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";

export type ChatPerson = { id: number; name: string; email: string };
export type ChatMessage = { id: number; author_id: number | null; author_name: string; body: string; created_at: string; reply_to: number | null };
export type ProjectChat = { messages: ChatMessage[]; people: ChatPerson[] };

export async function getChatPeople(projectId: number, tx: Pick<typeof db, 'execute'> = db): Promise<ChatPerson[]> {
  const { rows } = await tx.execute({
    sql: `SELECT u.id, u.name, u.email FROM users u JOIN projects p ON p.id = $1
          WHERE u.is_active = 1 AND (
            u.rol_id IN ($2,$3,$4) OR (u.rol_id = $5 AND p.created_by = u.id)
            OR (u.rol_id = $6 AND EXISTS (
              SELECT 1 FROM project_tasks t WHERE t.project_id = p.id AND t.assigned_user_id = u.id
            ))) ORDER BY u.name, u.id`,
    args: [projectId, UserRole.ADMIN, UserRole.DIRECTIVO, UserRole.FINANCIERO, UserRole.COMERCIAL, UserRole.COLABORADOR],
  });
  return rows as unknown as ChatPerson[];
}

export async function getChatMessages(projectId: number): Promise<ChatMessage[]> {
  const { rows } = await db.execute({
    sql: `SELECT id, author_id, author_name, body, created_at, reply_to FROM project_chat_messages
          WHERE project_id = $1 ORDER BY id`,
    args: [projectId],
  });
  return rows as unknown as ChatMessage[];
}

export async function addChatMessage(projectId: number, authorId: number, body: string, replyTo: number | null, tx: Pick<typeof db, 'execute'> = db) {
  const { rows } = await tx.execute({
    sql: `WITH parent AS (
            SELECT id, author_id FROM project_chat_messages parent WHERE parent.project_id = $1 AND parent.id = $4
          )
          INSERT INTO project_chat_messages (project_id, author_id, author_name, body, reply_to)
          SELECT $1, u.id, u.name, $3, $4 FROM users u
          WHERE u.id = $2 AND u.is_active = 1 AND ($4::integer IS NULL OR EXISTS (SELECT 1 FROM parent))
          RETURNING id, (SELECT author_id FROM parent) AS parent_author_id`,
    args: [projectId, authorId, body, replyTo],
  });
  return rows[0] as unknown as { id: number; parent_author_id: number | null } | undefined;
}
