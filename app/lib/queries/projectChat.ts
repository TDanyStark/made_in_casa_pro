import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import { projectImageDescriptor, type ProjectImage } from "@/lib/project-images";

export type ChatPerson = { id: number; name: string; email: string };
export type ChatMessage = { id: number; author_id: number | null; author_name: string; body: string; created_at: string; reply_to: number | null; images: ProjectImage[] };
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
    sql: `SELECT m.id, m.author_id, m.author_name, m.body, m.created_at, m.reply_to,
            COALESCE((SELECT json_agg(i.id ORDER BY i.id) FROM project_images i
                      WHERE i.project_id = m.project_id AND i.chat_message_id = m.id), '[]'::json) AS image_ids
          FROM project_chat_messages m WHERE m.project_id = $1 ORDER BY m.id`,
    args: [projectId],
  });
  return (rows as unknown as (Omit<ChatMessage, 'images'> & { image_ids: number[] })[])
    .map(({ image_ids, ...message }) => ({
      ...message,
      images: image_ids.map(id => projectImageDescriptor(projectId, id)),
    }));
}

export async function claimChatImages(projectId: number, userId: number, messageId: number, imageIds: number[], tx: Pick<typeof db, 'execute'>) {
  const { rows } = await tx.execute({
    sql: `UPDATE project_images SET chat_message_id = $3
          WHERE project_id = $1 AND user_id = $2 AND purpose = 'chat'
            AND chat_message_id IS NULL AND upload_token_hash IS NULL AND id = ANY($4::integer[])
          RETURNING id`,
    args: [projectId, userId, messageId, imageIds],
  });
  return rows.length === imageIds.length;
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
