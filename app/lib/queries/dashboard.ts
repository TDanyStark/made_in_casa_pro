import { db } from "../db";
import { accountStatuses, statusLabels, type AccountStatus } from "../collection-accounts";
import type { MetricData, MetricId, MetricItem } from "../dashboard-metrics";
import type { UserRole } from "../definitions";
import { getChatInboxCount } from "./chatInbox";
import { MAX_RETRY_COUNT } from "./notificationDeliveries";
import { getProjectMargins } from "./projectFinancials";
import { getPendingQuoteInvitationsCount } from "./taskQuotes";

/**
 * Home dashboard metrics (odd/tasks/dashboard-metrics.md). One resolver per box;
 * scoping is decided here from the session user, never from the request.
 *
 * Proxies for data the schema does not store:
 *  - Tasks have no due date: "due" and "overdue" read the project's ideal_delivery_at.
 *  - A sale has no date: "this month" reads the project's created_at.
 */

export type MetricContext = { userId: number; role: UserRole };

const ZONE = "America/Bogota";
const local = (column: string) => `(${column} AT TIME ZONE '${ZONE}')`;
const startOf = (unit: "month" | "year") => `date_trunc('${unit}', NOW() AT TIME ZONE '${ZONE}')`;
const inMonth = (column: string) => `${local(column)} >= ${startOf("month")}`;

const ACTIVE_PROJECT = "p.status IN ('active', 'in_adjustments')";
// Same statuses as getMyTasks: work the assignee can still act on.
const OPEN_TASK = "pt.status IN ('in_progress', 'paused', 'not_started', 'blocked')";
const CREATED_THIS_MONTH = inMonth("p.created_at");
const TASKS_IN_PROJECTS = "FROM project_tasks pt JOIN projects p ON p.id = pt.project_id";
const TOP = 5;

async function scalar(sql: string, args: unknown[] = []): Promise<MetricData> {
  const result = await db.execute({ sql, args });
  const row = result.rows[0] as { value?: unknown } | undefined;
  return { value: Number(row?.value ?? 0) };
}

async function ranking(sql: string, args: unknown[] = []): Promise<MetricData> {
  const result = await db.execute({ sql, args });
  const rows = result.rows as unknown as { label: unknown; value: unknown }[];
  return { items: rows.map((row) => ({ label: String(row.label ?? ""), value: Number(row.value ?? 0) })) };
}

const count = (from: string, where: string, args: unknown[] = []) =>
  scalar(`SELECT COUNT(*) AS value ${from} WHERE ${where}`, args);

/** Account totals by status; ownerId scopes them to one collaborator. */
async function collectionAccountTotals(statuses: readonly AccountStatus[], ownerId?: number): Promise<MetricData> {
  const result = await db.execute({
    sql: `
      SELECT a.status, COUNT(*) AS count, COALESCE(SUM(t.total), 0) AS total
      FROM collection_accounts a
      LEFT JOIN LATERAL (
        SELECT SUM(i.amount) AS total FROM collection_account_items i WHERE i.account_id = a.id
      ) t ON TRUE
      WHERE a.status = ANY($1::text[])${ownerId === undefined ? "" : " AND a.owner_id = $2"}
      GROUP BY a.status
    `,
    args: ownerId === undefined ? [statuses] : [statuses, ownerId],
  });
  const byStatus = new Map(
    (result.rows as unknown as { status: string; count: unknown; total: unknown }[]).map((row) => [row.status, row])
  );
  return {
    items: statuses.map((status): MetricItem => {
      const accounts = Number(byStatus.get(status)?.count ?? 0);
      return {
        label: statusLabels[status],
        value: Number(byStatus.get(status)?.total ?? 0),
        detail: `${accounts} ${accounts === 1 ? "cuenta" : "cuentas"}`,
      };
    }),
  };
}

const activeProjects = (createdBy?: number) =>
  createdBy === undefined
    ? count("FROM projects p", ACTIVE_PROJECT)
    : count("FROM projects p", `${ACTIVE_PROJECT} AND p.created_by = $1`, [createdBy]);

const salesThisMonth = (createdBy?: number) =>
  scalar(
    `SELECT COALESCE(SUM(p.sale_price), 0) AS value FROM projects p
     WHERE ${CREATED_THIS_MONTH}${createdBy === undefined ? "" : " AND p.created_by = $1"}`,
    createdBy === undefined ? [] : [createdBy]
  );

const resolvers: Record<MetricId, (ctx: MetricContext) => Promise<MetricData>> = {
  // Colaborador
  "my-active-tasks": ({ userId }) =>
    count("FROM project_tasks pt", `pt.assigned_user_id = $1 AND ${OPEN_TASK}`, [userId]),
  "my-tasks-due-week": ({ userId }) =>
    count(
      TASKS_IN_PROJECTS,
      `pt.assigned_user_id = $1 AND ${OPEN_TASK} AND ${ACTIVE_PROJECT}
       AND p.ideal_delivery_at >= NOW() AND p.ideal_delivery_at < NOW() + INTERVAL '7 days'`,
      [userId]
    ),
  "my-overdue-tasks": ({ userId }) =>
    count(
      TASKS_IN_PROJECTS,
      `pt.assigned_user_id = $1 AND ${OPEN_TASK} AND ${ACTIVE_PROJECT} AND p.ideal_delivery_at < NOW()`,
      [userId]
    ),
  "my-completed-month": ({ userId }) =>
    count(
      "FROM project_tasks pt",
      `pt.assigned_user_id = $1 AND pt.status = 'completed' AND ${inMonth("pt.completed_at")}`,
      [userId]
    ),
  "my-pending-quotes": async ({ userId }) => ({ value: await getPendingQuoteInvitationsCount(userId) }),
  "my-collection-accounts": ({ userId }) =>
    collectionAccountTotals(accountStatuses.filter((status) => status !== "cancelled"), userId),

  // Comercial
  "my-active-projects": ({ userId }) => activeProjects(userId),
  "my-sales-month": ({ userId }) => salesThisMonth(userId),
  "my-projects-overdue-tasks": ({ userId }) =>
    count(
      TASKS_IN_PROJECTS,
      `pt.status <> 'completed' AND ${ACTIVE_PROJECT} AND p.ideal_delivery_at < NOW() AND p.created_by = $1`,
      [userId]
    ),
  "my-waiting-tasks": ({ userId }) =>
    count(TASKS_IN_PROJECTS, `pt.status = 'waiting' AND ${ACTIVE_PROJECT} AND p.created_by = $1`, [userId]),
  "unread-chat": async ({ userId, role }) => ({ value: await getChatInboxCount(userId, role) }),
  "my-upcoming-deliveries": async ({ userId }) => {
    const result = await db.execute({
      sql: `
        SELECT p.title AS label, p.ideal_delivery_at AS value FROM projects p
        WHERE ${ACTIVE_PROJECT} AND p.created_by = $1
          AND p.ideal_delivery_at >= NOW() AND p.ideal_delivery_at < NOW() + INTERVAL '14 days'
        ORDER BY p.ideal_delivery_at ASC LIMIT ${TOP}
      `,
      args: [userId],
    });
    const rows = result.rows as unknown as { label: string; value: Date | string }[];
    return { items: rows.map((row) => ({ label: row.label, value: new Date(row.value).toISOString() })) };
  },

  // Dirección
  "active-projects": () => activeProjects(),
  "sales-month": () => salesThisMonth(),
  "margin-month": async () => {
    const margins = await getProjectMargins(CREATED_THIS_MONTH);
    return { value: Math.round(margins.reduce((sum, project) => sum + project.margin, 0) * 100) / 100 };
  },
  "projects-at-risk": () =>
    count(
      "FROM projects p",
      `${ACTIVE_PROJECT} AND p.ideal_delivery_at < NOW() + INTERVAL '3 days'
       AND EXISTS (SELECT 1 FROM project_tasks pt WHERE pt.project_id = p.id AND pt.status <> 'completed')`
    ),
  "workload-top": () =>
    ranking(`
      SELECT u.name AS label, COUNT(*) AS value
      ${TASKS_IN_PROJECTS} JOIN users u ON u.id = pt.assigned_user_id
      WHERE ${OPEN_TASK} AND ${ACTIVE_PROJECT}
      GROUP BY u.id, u.name ORDER BY value DESC, u.name ASC LIMIT ${TOP}
    `),
  "top-clients": () =>
    ranking(`
      SELECT c.name AS label, SUM(p.sale_price) AS value
      FROM projects p JOIN clients c ON c.id = p.client_id
      WHERE p.sale_price IS NOT NULL AND ${local("p.created_at")} >= ${startOf("year")}
      GROUP BY c.id, c.name ORDER BY value DESC, c.name ASC LIMIT ${TOP}
    `),
  "projects-by-commercial": () =>
    ranking(`
      SELECT u.name AS label, COUNT(*) AS value
      FROM projects p JOIN users u ON u.id = p.created_by
      WHERE ${ACTIVE_PROJECT}
      GROUP BY u.id, u.name ORDER BY value DESC, u.name ASC LIMIT ${TOP}
    `),

  // Financiero
  "collection-pending": () => collectionAccountTotals(["review", "approved"]),
  "costs-month": () =>
    scalar(
      `SELECT COALESCE(SUM(pc.amount), 0) AS value FROM project_costs pc
       WHERE pc.incurred_at >= ${startOf("month")}::date`
    ),
  "internal-hours-cost-month": () =>
    scalar(
      `SELECT COALESCE(SUM(pt.progress_minutes / 60.0 * pt.completion_hourly_rate), 0) AS value
       FROM project_tasks pt
       WHERE pt.status = 'completed' AND pt.completion_hourly_rate IS NOT NULL AND ${inMonth("pt.completed_at")}`
    ),
  "worst-margins": async () => {
    const margins = await getProjectMargins(ACTIVE_PROJECT);
    return {
      items: [...margins]
        .sort((a, b) => a.margin - b.margin)
        .slice(0, TOP)
        .map((project) => ({ label: project.title, value: project.margin })),
    };
  },

  // Admin
  "users-by-role": () =>
    ranking(`
      SELECT INITCAP(r.role) AS label, COUNT(*) AS value
      FROM users u JOIN roles r ON r.id = u.rol_id
      WHERE u.is_active = 1
      GROUP BY r.id, r.role ORDER BY r.id ASC
    `),
  "notification-failures": async () => {
    const result = await db.execute({
      sql: `
        SELECT COUNT(*) FILTER (WHERE retry_count < $1) AS retrying,
               COUNT(*) FILTER (WHERE retry_count >= $1) AS exhausted
        FROM notification_deliveries WHERE status = 'failed'
      `,
      args: [MAX_RETRY_COUNT],
    });
    const row = result.rows[0] as { retrying?: unknown; exhausted?: unknown } | undefined;
    return {
      items: [
        { label: "En reintento", value: Number(row?.retrying ?? 0) },
        { label: "Sin reintentos", value: Number(row?.exhausted ?? 0) },
      ],
    };
  },
  "drive-failures": () => scalar("SELECT COUNT(*) AS value FROM project_drive_access_failures"),
  "broken-email-connections": () =>
    scalar("SELECT COUNT(*) AS value FROM user_email_connections WHERE status = 'invalid'"),
};

export function resolveDashboardMetric(id: MetricId, ctx: MetricContext): Promise<MetricData> {
  return resolvers[id](ctx);
}
