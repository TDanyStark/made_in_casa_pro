import { ITEMS_PER_PAGE } from "@/config/constants";
import {
  accountStatuses, collectionRoles, reviewRoles,
  type AccountActor, type AccountDetail, type AccountFilters, type AccountInbox,
  type AccountPerson, type AccountStatus, type AccountSubmission, type AccountSummary,
  type AccountTask, type AccountTransition,
} from "@/lib/collection-accounts";
import { db } from "@/lib/db";
import type { DbAdapter, DbTransaction } from "@/lib/db/types";
import { UserRole } from "@/lib/definitions";
import { LEADERSHIP_ROLES } from "@/lib/role-groups";

export class CollectionAccountError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "CollectionAccountError";
  }
}

const denied = () => new CollectionAccountError("No tienes permiso para acceder a cuentas de cobro.", 403);
const invalidRecipient = () => new CollectionAccountError("Selecciona a quién enviarle la cuenta.", 400);
const unavailableTasks = () => new CollectionAccountError("Selecciona tareas disponibles antes de enviar.", 409);
const invalidFlag = () => new CollectionAccountError("Selecciona una tarea de esta cuenta.", 400);
const idIsValid = (id: number) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647;

export async function isExternalAccountCollaborator(id: number): Promise<boolean> {
  const { rows } = await db.execute({
    sql: "SELECT id FROM users WHERE id = $1 AND rol_id = $2 AND is_active = 1 AND COALESCE(is_internal, 0) = 0",
    args: [id, UserRole.COLABORADOR],
  });
  return rows.length > 0;
}

// API callers supply the verified role; never let an external caller widen the owner scope.
function ownerScope(actor: AccountActor, ownerId?: number) {
  if (!idIsValid(actor.id) || !collectionRoles.includes(actor.role)) throw denied();
  return actor.role === UserRole.COLABORADOR ? actor.id : ownerId ?? null;
}

type AccountRow = {
  id: number; concept: string; owner_id: number; owner_name: string;
  recipient_id: number; recipient_name: string; status: AccountStatus; sent_at: Date | string;
  total: number | string; task_count: number | string;
};
type TaskRow = Omit<AccountTask, "amount"> & { amount: string | number };

const iso = (value: Date | string) => new Date(value).toISOString();
const toTask = (row: TaskRow): AccountTask => ({ ...row, amount: Number(row.amount) });
const toSummary = (row: AccountRow): AccountSummary => ({
  id: row.id, concept: row.concept, status: row.status, sentAt: iso(row.sent_at),
  owner: { id: row.owner_id, name: row.owner_name },
  recipient: { id: row.recipient_id, name: row.recipient_name },
  total: Number(row.total), taskCount: Number(row.task_count),
});

const itemTotals = `
  SELECT COALESCE(SUM(i.amount), 0) AS total, COUNT(*) AS task_count
  FROM collection_account_items i WHERE i.account_id = a.id
`;

// Same external cost precedence as computeTaskCost: the completed cost, then
// the accepted quote. Keep NULL in SQL (ineligible), and do not round or lose zero.
const effectiveCost = "COALESCE(pt.completion_cost, q.price)";
const availableTasksSql = `
  SELECT pt.id, pt.title, p.title AS project, ${effectiveCost} AS amount
  FROM project_tasks pt
  JOIN users u ON u.id = pt.assigned_user_id
  JOIN projects p ON p.id = pt.project_id
  LEFT JOIN task_quotes q ON q.task_id = pt.id AND q.user_id = pt.assigned_user_id AND q.status = 'accepted'
  WHERE pt.assigned_user_id = $1 AND ($2::integer[] IS NULL OR pt.id = ANY($2))
    AND u.rol_id = ${UserRole.COLABORADOR} AND u.is_active = 1 AND COALESCE(u.is_internal, 0) = 0
    AND pt.status = 'completed' AND pt.completion_hourly_rate IS NULL
    AND ${effectiveCost} >= 0 AND ${effectiveCost} < 'Infinity'::numeric
    AND NOT EXISTS (SELECT 1 FROM collection_account_claims c WHERE c.task_id = pt.id)
  ORDER BY pt.id
`;

async function eligibleRecipients(executor: Pick<DbAdapter, "execute">, id?: number): Promise<AccountPerson[]> {
  const result = await executor.execute({
    sql: `SELECT id, COALESCE(name, '') AS name FROM users
          WHERE is_active = 1 AND rol_id = ANY($1::integer[])
            AND ($3::integer IS NULL OR id = $3)
          ORDER BY CASE WHEN rol_id = $2 THEN 0 ELSE 1 END, name, id
          ${id === undefined ? "" : "FOR SHARE"}`,
    args: [LEADERSHIP_ROLES, UserRole.FINANCIERO, id ?? null],
  });
  return result.rows as unknown as AccountPerson[];
}

export async function listCollectionAccounts(actor: AccountActor, filters: AccountFilters): Promise<AccountInbox> {
  const external = actor.role === UserRole.COLABORADOR;
  const ownerId = ownerScope(actor, filters.ownerId);
  const { page, status } = filters;
  if ((ownerId !== null && !idIsValid(ownerId)) || !idIsValid(page) ||
      (status !== undefined && !accountStatuses.includes(status))) {
    throw new CollectionAccountError("Filtros de cuenta inválidos.", 400);
  }
  const history = await db.execute({
    sql: `WITH scoped AS (
            SELECT * FROM collection_accounts WHERE ($1::integer IS NULL OR owner_id = $1)
          ), filtered AS (
            SELECT * FROM scoped WHERE ($2::text IS NULL OR status = $2)
          ), history AS (
            SELECT * FROM filtered ORDER BY sent_at DESC, id DESC LIMIT $3 OFFSET $4
          )
          SELECT (SELECT COUNT(*) FROM filtered) AS total,
                 (SELECT COUNT(*) FROM scoped WHERE status = 'paid') AS paid_count,
                 COALESCE((SELECT SUM(i.amount)
                           FROM scoped a JOIN collection_account_items i ON i.account_id = a.id
                           WHERE a.status = 'paid'), 0) AS paid_total,
                 COALESCE((SELECT jsonb_agg(to_jsonb(a) || to_jsonb(t) ORDER BY a.sent_at DESC, a.id DESC)
                           FROM history a CROSS JOIN LATERAL (${itemTotals}) t), '[]'::jsonb) AS data`,
    args: [ownerId, status ?? null, ITEMS_PER_PAGE, (page - 1) * ITEMS_PER_PAGE],
  });
  const stats = history.rows[0] as unknown as {
    total: string; paid_count: string; paid_total: string; data: AccountRow[];
  };
  const total = Number(stats.total);
  const inbox: AccountInbox = {
    data: stats.data.map(toSummary), total, pageCount: Math.ceil(total / ITEMS_PER_PAGE), currentPage: page,
    paidCount: Number(stats.paid_count), paidTotal: Number(stats.paid_total),
    availableTasks: [], recipients: [], collaborators: [], notices: [],
  };

  if (external) {
    const [tasks, recipients] = await Promise.all([
      db.execute({ sql: availableTasksSql, args: [actor.id, null] }),
      eligibleRecipients(db),
    ]);
    inbox.availableTasks = (tasks.rows as unknown as TaskRow[]).map(toTask);
    inbox.recipients = recipients;
  } else {
    // Preserve filter options even for historical owners no longer in the users table.
    const [collaborators, notices] = await Promise.all([
      db.execute(`SELECT id, name FROM (
                    SELECT DISTINCT ON (owner_id) owner_id AS id, owner_name AS name
                    FROM collection_accounts ORDER BY owner_id, sent_at DESC, id DESC
                  ) owners ORDER BY name, id`),
      db.execute({
        sql: `SELECT id AS account_id, owner_name AS sender, sent_at FROM collection_accounts
              WHERE recipient_id = $1 ORDER BY sent_at DESC, id DESC`,
        args: [actor.id],
      }),
    ]);
    inbox.collaborators = collaborators.rows as unknown as AccountPerson[];
    inbox.notices = notices.rows.map((row) => ({
      accountId: row.account_id as number, sender: row.sender as string, sentAt: iso(row.sent_at as Date),
    }));
  }
  return inbox;
}

export async function getCollectionAccount(actor: AccountActor, id: number): Promise<AccountDetail | null> {
  const ownerId = ownerScope(actor);
  if (!idIsValid(id)) return null;
  const result = await db.execute({
    sql: `SELECT a.*, t.*,
                 (SELECT jsonb_agg(jsonb_build_object('id', i.task_id, 'title', i.title,
                           'project', i.project, 'amount', i.amount) ORDER BY i.task_id)
                  FROM collection_account_items i WHERE i.account_id = a.id) AS tasks,
                 (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id)
                  FROM collection_account_events e WHERE e.account_id = a.id) AS events
          FROM collection_accounts a CROSS JOIN LATERAL (${itemTotals}) t
          WHERE a.id = $1 AND ($2::integer IS NULL OR a.owner_id = $2)`,
    args: [id, ownerId],
  });
  const row = result.rows[0] as unknown as (AccountRow & {
    tasks: TaskRow[];
    events: { status: AccountStatus; actor_id: number; actor_name: string; occurred_at: string;
      reason: string | null; task_id: number | null }[];
  }) | undefined;
  if (!row) return null;
  return {
    ...toSummary(row), tasks: row.tasks.map(toTask),
    events: row.events.map((event) => ({
      status: event.status, actor: { id: event.actor_id, name: event.actor_name }, at: iso(event.occurred_at),
      reason: event.reason, taskId: event.task_id,
    })),
  };
}

async function inWriteTransaction<T>(write: (tx: DbTransaction) => Promise<T>): Promise<T> {
  const tx = await db.transaction("write");
  try {
    const result = await write(tx);
    await tx.commit();
    return result;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

async function currentWriter(tx: DbTransaction, actor: AccountActor): Promise<AccountPerson> {
  const result = await tx.execute({
    sql: `SELECT id, COALESCE(name, '') AS name FROM users
          WHERE id = $1 AND rol_id = $2 AND is_active = 1
            AND (rol_id <> ${UserRole.COLABORADOR} OR COALESCE(is_internal, 0) = 0) FOR SHARE`,
    args: [actor.id, actor.role],
  });
  if (!result.rows[0]) throw denied();
  return result.rows[0] as AccountPerson;
}

async function recordEvent(
  tx: DbTransaction, id: number, status: AccountStatus, actor: AccountPerson, reason: string | null, taskId: number | null
) {
  await tx.execute({
    sql: `INSERT INTO collection_account_events (account_id, status, actor_id, actor_name, reason, task_id, occurred_at)
          VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $2 = 'review' THEN CURRENT_TIMESTAMP ELSE statement_timestamp() END)`,
    args: [id, status, actor.id, actor.name, reason, taskId],
  });
}

export async function createCollectionAccount(actor: AccountActor, input: AccountSubmission): Promise<{ id: number }> {
  if (!idIsValid(actor.id) || actor.role !== UserRole.COLABORADOR) throw denied();
  const concept = input.concept.trim();
  if (!concept) throw new CollectionAccountError("Escribe el concepto de la cuenta.", 400);
  if (!idIsValid(input.recipientId)) throw invalidRecipient();
  const { taskIds } = input;
  if (!taskIds.length || !taskIds.every(idIsValid) || new Set(taskIds).size !== taskIds.length) throw unavailableTasks();

  return inWriteTransaction(async (tx) => {
    const owner = await currentWriter(tx, actor);
    const [recipient] = await eligibleRecipients(tx, input.recipientId);
    if (!recipient) throw invalidRecipient();

    // Lock in a consistent order across overlapping sets. Read eligibility in
    // the next statement, after any preceding submission or task edit commits.
    const locked = await tx.execute({
      sql: `SELECT id FROM project_tasks WHERE assigned_user_id = $1 AND id = ANY($2::integer[])
              AND status = 'completed' ORDER BY id FOR UPDATE`,
      args: [owner.id, taskIds],
    });
    if (locked.rows.length !== taskIds.length) throw unavailableTasks();
    const tasks = await tx.execute({ sql: availableTasksSql, args: [owner.id, taskIds] });
    if (tasks.rows.length !== taskIds.length) throw unavailableTasks();

    const account = await tx.execute({
      sql: `INSERT INTO collection_accounts (concept, owner_id, owner_name, recipient_id, recipient_name)
            VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      args: [concept, owner.id, owner.name, recipient.id, recipient.name],
    });
    const id = account.rows[0].id as number;
    await tx.execute({
      sql: `INSERT INTO collection_account_items (account_id, task_id, title, project, amount)
            SELECT $1, t.id, t.title, t.project, t.amount
            FROM jsonb_to_recordset($2::jsonb) AS t(id integer, title text, project text, amount numeric)`,
      args: [id, JSON.stringify(tasks.rows)],
    });
    const claims = await tx.execute({
      sql: `INSERT INTO collection_account_claims (account_id, task_id)
            SELECT $1, task_id FROM unnest($2::integer[]) AS task(task_id) ORDER BY task_id
            ON CONFLICT (task_id) DO NOTHING RETURNING task_id`,
      args: [id, taskIds],
    });
    if (claims.rows.length !== taskIds.length) throw unavailableTasks();
    await recordEvent(tx, id, "review", owner, null, null);
    return { id };
  });
}

export async function transitionCollectionAccount(
  actor: AccountActor, id: number, input: AccountTransition
): Promise<{ id: number }> {
  if (!idIsValid(actor.id) || !reviewRoles.some((role) => role === actor.role)) throw denied();
  const notFound = () => new CollectionAccountError("Cuenta de cobro no encontrada.", 404);
  if (!idIsValid(id)) throw notFound();
  const action = input.action;
  const reason = action === "cancel" ? input.reason.trim() : null;
  const taskId = action === "cancel" ? input.taskId ?? null : null;
  if (action === "cancel" && !reason) throw new CollectionAccountError("Escribe el motivo de la anulación.", 400);
  if (taskId !== null && !idIsValid(taskId)) throw invalidFlag();
  const status = action === "approve" ? "approved" : action === "pay" ? "paid" : "cancelled";

  return inWriteTransaction(async (tx) => {
    const reviewer = await currentWriter(tx, actor);
    const account = await tx.execute({ sql: "SELECT status FROM collection_accounts WHERE id = $1 FOR UPDATE", args: [id] });
    if (!account.rows[0]) throw notFound();
    if (account.rows[0].status !== (action === "pay" ? "approved" : "review")) {
      throw new CollectionAccountError("Esta acción no está disponible para la cuenta.", 409);
    }
    if (taskId !== null) {
      const task = await tx.execute({
        sql: "SELECT task_id FROM collection_account_items WHERE account_id = $1 AND task_id = $2",
        args: [id, taskId],
      });
      if (!task.rows.length) throw invalidFlag();
    }

    await tx.execute({ sql: "UPDATE collection_accounts SET status = $2 WHERE id = $1", args: [id, status] });
    await recordEvent(tx, id, status, reviewer, reason, taskId);
    if (action === "cancel") {
      await tx.execute({ sql: "DELETE FROM collection_account_claims WHERE account_id = $1", args: [id] });
    }
    return { id };
  });
}
