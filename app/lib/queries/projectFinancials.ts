import { db } from "../db";
import { revalidatePath } from "next/cache";
import {
  computeProjectFinancials,
  type ProjectFinancialRow,
  type ProjectFinancials,
} from "../project-financials";
import { withCurrentHourlyRates, type SalaryRateFields } from "../internal-rate";
import { WEEKLY_WORK_HOURS_SQL } from "./settings";
import { getProjectCostsTotal } from "./projectCosts";

// Task columns the cost rules read (alias pt for the task, u for its assignee).
const FINANCIAL_TASK_COLUMNS = `
        pt.assigned_user_id,
        u.name           AS assigned_user_name,
        u.is_internal    AS assignee_is_internal,
        u.monthly_salary AS assignee_monthly_salary,
        ${WEEKLY_WORK_HOURS_SQL} AS weekly_work_hours,
        pt.status,
        pt.progress_minutes,
        pt.completion_hourly_rate,
        pt.completion_cost,
        (
          SELECT tq.price FROM task_quotes tq
          WHERE tq.task_id = pt.id AND tq.status = 'accepted'
          ORDER BY tq.updated_at DESC
          LIMIT 1
        ) AS accepted_quote_price`;

export interface ProjectVersion {
  id: number;
  version_number: number;
}

/** Financials plus the project versions and the version filter applied (null = all). */
export interface ProjectFinancialsView extends ProjectFinancials {
  versions: ProjectVersion[];
  adjustment_id: number | null;
}

/**
 * Sale price plus hours and money invested; null when the project does not exist.
 * With adjustmentId only that version's tasks and associated costs count. The
 * sale price is for the whole project, so a filtered summary returns margin null.
 */
export async function getProjectFinancials(
  projectId: number,
  adjustmentId: number | null = null
): Promise<ProjectFinancialsView | null> {
  const project = await db.execute({
    sql: `SELECT sale_price FROM projects WHERE id = $1`,
    args: [projectId],
  });
  if (project.rows.length === 0) return null;

  const versions = await db.execute({
    sql: `SELECT id, version_number FROM project_adjustments WHERE project_id = $1 ORDER BY version_number ASC, id ASC`,
    args: [projectId],
  });

  const tasks = await db.execute({
    sql: `
      SELECT
        ${FINANCIAL_TASK_COLUMNS}
      FROM project_tasks pt
      LEFT JOIN users u ON u.id = pt.assigned_user_id
      WHERE pt.project_id = $1${adjustmentId === null ? "" : " AND pt.adjustment_id = $2"}
    `,
    args: adjustmentId === null ? [projectId] : [projectId, adjustmentId],
  });

  const associated = await getProjectCostsTotal(projectId, adjustmentId);

  const financials = computeProjectFinancials(
    withCurrentHourlyRates(tasks.rows as unknown as (ProjectFinancialRow & SalaryRateFields)[]),
    (project.rows[0] as { sale_price: number | string | null }).sale_price,
    associated
  );
  return {
    ...financials,
    margin: adjustmentId === null ? financials.margin : null,
    versions: (versions.rows as unknown as { id: number | string; version_number: number | string }[]).map(
      (v) => ({ id: Number(v.id), version_number: Number(v.version_number) })
    ),
    adjustment_id: adjustmentId,
  };
}

export interface ProjectMargin {
  project_id: number;
  title: string;
  margin: number;
}

/**
 * Margin of every project with a sale price that matches projectFilter, in two
 * queries instead of one getProjectFinancials per project. projectFilter is a
 * trusted SQL condition on alias p (a constant of the caller, never user input).
 */
export async function getProjectMargins(projectFilter: string): Promise<ProjectMargin[]> {
  const where = `p.sale_price IS NOT NULL AND ${projectFilter}`;
  const projects = await db.execute({
    sql: `
      SELECT p.id, p.title, p.sale_price,
        COALESCE((SELECT SUM(pc.amount) FROM project_costs pc WHERE pc.project_id = p.id), 0) AS associated_cost
      FROM projects p
      WHERE ${where}
      ORDER BY p.id ASC
    `,
    args: [],
  });
  if (projects.rows.length === 0) return [];

  const tasks = await db.execute({
    sql: `
      SELECT
        pt.project_id,
        ${FINANCIAL_TASK_COLUMNS}
      FROM project_tasks pt
      JOIN projects p ON p.id = pt.project_id
      LEFT JOIN users u ON u.id = pt.assigned_user_id
      WHERE ${where}
    `,
    args: [],
  });

  type TaskRow = ProjectFinancialRow & SalaryRateFields & { project_id: number | string };
  const tasksByProject = new Map<number, TaskRow[]>();
  for (const row of withCurrentHourlyRates(tasks.rows as unknown as TaskRow[])) {
    const projectId = Number(row.project_id);
    tasksByProject.set(projectId, [...(tasksByProject.get(projectId) ?? []), row]);
  }

  type ProjectRow = { id: number | string; title: string; sale_price: number | string; associated_cost: number | string };
  return (projects.rows as unknown as ProjectRow[]).map((project) => {
    const id = Number(project.id);
    const financials = computeProjectFinancials(tasksByProject.get(id) ?? [], project.sale_price, {
      total: Number(project.associated_cost),
      by_category: [],
    });
    return { project_id: id, title: project.title, margin: financials.margin ?? 0 };
  });
}

/** Sets (or clears with null) the sale price; false when the project does not exist. */
export async function updateProjectSalePrice(projectId: number, salePrice: number | null): Promise<boolean> {
  const result = await db.execute({
    sql: `UPDATE projects SET sale_price = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id`,
    args: [projectId, salePrice],
  });
  if (result.rows.length === 0) return false;
  revalidatePath(`/projects/${projectId}`);
  return true;
}
