import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import { LEADERSHIP_ROLES } from "@/lib/role-groups";

export type ChatInboxConversation = {
  projectId: number;
  projectTitle: string;
  authorName: string;
  body: string;
  createdAt: string;
  unreadCount: number;
};

type ConversationRow = {
  project_id: number;
  project_title: string;
  author_name: string;
  body: string;
  created_at: Date;
  unread_count: string;
};

// Set-based equivalent of userCanAccessProject for project chat (no quote invitations).
const VISIBLE_CHAT_MESSAGES = `
  FROM projects p
  JOIN project_chat_messages m ON m.project_id = p.id
  LEFT JOIN project_chat_reads r ON r.message_id = m.id AND r.user_id = $1
  WHERE (
    $2 = ANY($3::integer[])
    OR ($2 = $4 AND p.created_by = $1)
    OR ($2 = $5 AND EXISTS (
      SELECT 1 FROM project_tasks t WHERE t.project_id = p.id AND t.assigned_user_id = $1
    ))
  )
`;

const IS_UNREAD = "m.author_id IS DISTINCT FROM $1 AND r.message_id IS NULL";
const visibilityArgs = (userId: number, role: UserRole) =>
  [userId, role, LEADERSHIP_ROLES, UserRole.COMERCIAL, UserRole.COLABORADOR];

export async function getChatInboxConversations(
  userId: number,
  role: UserRole,
  view: "unread" | "all",
): Promise<ChatInboxConversation[]> {
  const { rows } = await db.execute({
    sql: `WITH messages AS (
            SELECT p.id AS project_id, p.title AS project_title, m.id, m.author_name, m.body, m.created_at,
                   (${IS_UNREAD}) AS is_unread
            ${VISIBLE_CHAT_MESSAGES}
          ), conversations AS (
            SELECT DISTINCT ON (project_id) *,
                   COUNT(*) FILTER (WHERE is_unread) OVER (PARTITION BY project_id) AS unread_count
            FROM messages
            WHERE (NOT $6::boolean OR is_unread)
            ORDER BY project_id, created_at DESC, id DESC
          )
          SELECT project_id, project_title, author_name, body, created_at, unread_count
          FROM conversations
          ORDER BY created_at DESC, id DESC`,
    args: [...visibilityArgs(userId, role), view === "unread"],
  });

  return (rows as unknown as ConversationRow[]).map((row) => ({
    projectId: row.project_id,
    projectTitle: row.project_title,
    authorName: row.author_name,
    body: row.body,
    createdAt: row.created_at.toISOString(),
    unreadCount: Number(row.unread_count),
  }));
}

export async function getChatInboxCount(userId: number, role: UserRole): Promise<number> {
  const { rows } = await db.execute({
    sql: `SELECT COUNT(*) AS count ${VISIBLE_CHAT_MESSAGES} AND (${IS_UNREAD})`,
    args: visibilityArgs(userId, role),
  });
  return Number(rows[0]?.count ?? 0);
}

export async function markProjectChatRead(projectId: number, userId: number, messageIds: number[]): Promise<boolean> {
  const { rows } = await db.execute({
    sql: `WITH verified AS (
            SELECT id, author_id FROM project_chat_messages
            WHERE project_id = $1 AND id = ANY($3::integer[])
          ), validation AS (
            SELECT COUNT(*) > 0 AND COUNT(*) = cardinality($3::integer[]) AS valid
            FROM verified
          ), inserted AS (
            INSERT INTO project_chat_reads (message_id, user_id)
            SELECT id, $2::integer FROM verified
            WHERE (SELECT valid FROM validation) AND author_id IS DISTINCT FROM $2
            ORDER BY id
            ON CONFLICT (message_id, user_id) DO NOTHING
          )
          SELECT valid FROM validation`,
    args: [projectId, userId, [...new Set(messageIds)]],
  });
  return rows[0]?.valid === true;
}
