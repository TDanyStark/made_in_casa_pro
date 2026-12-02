/**
 * @jest-environment node
 */

jest.mock("@/lib/db", () => ({ db: { execute: jest.fn() } }));
jest.mock("@/lib/queries/chatInbox", () => ({ getChatInboxCount: jest.fn() }));
jest.mock("@/lib/queries/taskQuotes", () => ({ getPendingQuoteInvitationsCount: jest.fn() }));
jest.mock("@/lib/queries/projectFinancials", () => ({ getProjectMargins: jest.fn() }));

import { db } from "@/lib/db";
import { resolveDashboardMetric } from "@/lib/queries/dashboard";
import { getChatInboxCount } from "@/lib/queries/chatInbox";
import { getPendingQuoteInvitationsCount } from "@/lib/queries/taskQuotes";
import { getProjectMargins } from "@/lib/queries/projectFinancials";
import { DASHBOARD_METRICS, type MetricId } from "@/lib/dashboard-metrics";
import { UserRole } from "@/lib/definitions";

const mockExecute = db.execute as jest.Mock;
const ctx = { userId: 7, role: UserRole.COMERCIAL };
const lastCall = () => {
  const { sql, args } = mockExecute.mock.calls[0][0] as { sql: string; args: unknown[] };
  return { sql: sql.replace(/\s+/g, " "), args };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockExecute.mockResolvedValue({ rows: [{ value: "3" }] });
});

describe("resolveDashboardMetric: single values", () => {
  const cases: [MetricId, string[], unknown[]][] = [
    ["my-active-tasks", ["pt.assigned_user_id = $1", "pt.status IN ('in_progress', 'paused', 'not_started', 'blocked')"], [7]],
    ["my-tasks-due-week", ["pt.assigned_user_id = $1", "p.ideal_delivery_at >= NOW()", "INTERVAL '7 days'"], [7]],
    ["my-overdue-tasks", ["pt.assigned_user_id = $1", "p.ideal_delivery_at < NOW()", "p.status IN ('active', 'in_adjustments')"], [7]],
    ["my-completed-month", ["pt.assigned_user_id = $1", "pt.status = 'completed'", "pt.completed_at AT TIME ZONE 'America/Bogota'"], [7]],
    ["my-active-projects", ["p.status IN ('active', 'in_adjustments')", "p.created_by = $1"], [7]],
    ["my-sales-month", ["SUM(p.sale_price)", "p.created_at AT TIME ZONE 'America/Bogota'", "p.created_by = $1"], [7]],
    ["my-projects-overdue-tasks", ["pt.status <> 'completed'", "p.ideal_delivery_at < NOW()", "p.created_by = $1"], [7]],
    ["my-waiting-tasks", ["pt.status = 'waiting'", "p.created_by = $1"], [7]],
    ["active-projects", ["p.status IN ('active', 'in_adjustments')"], []],
    ["sales-month", ["SUM(p.sale_price)", "date_trunc('month'"], []],
    ["projects-at-risk", ["p.ideal_delivery_at < NOW() + INTERVAL '3 days'", "pt.status <> 'completed'"], []],
    ["costs-month", ["SUM(pc.amount)", "pc.incurred_at >="], []],
    ["internal-hours-cost-month", ["pt.progress_minutes / 60.0 * pt.completion_hourly_rate", "pt.completion_hourly_rate IS NOT NULL"], []],
    ["drive-failures", ["FROM project_drive_access_failures"], []],
    ["broken-email-connections", ["FROM user_email_connections", "status = 'invalid'"], []],
  ];

  it.each(cases)("%s", async (id, fragments, args) => {
    const data = await resolveDashboardMetric(id, ctx);

    expect(data).toEqual({ value: 3 });
    const call = lastCall();
    for (const fragment of fragments) expect(call.sql).toContain(fragment);
    expect(call.args).toEqual(args);
  });

  it("company-wide counts are not scoped to a creator", async () => {
    await resolveDashboardMetric("active-projects", ctx);
    expect(lastCall().sql).not.toContain("created_by");
  });

  it("returns 0 when the aggregate is null", async () => {
    mockExecute.mockResolvedValue({ rows: [{ value: null }] });
    expect(await resolveDashboardMetric("costs-month", ctx)).toEqual({ value: 0 });
  });

  it("unread-chat reuses the chat inbox count with the user's role", async () => {
    (getChatInboxCount as jest.Mock).mockResolvedValue(5);
    expect(await resolveDashboardMetric("unread-chat", ctx)).toEqual({ value: 5 });
    expect(getChatInboxCount).toHaveBeenCalledWith(7, UserRole.COMERCIAL);
  });

  it("my-pending-quotes reuses the pending invitations count", async () => {
    (getPendingQuoteInvitationsCount as jest.Mock).mockResolvedValue(2);
    expect(await resolveDashboardMetric("my-pending-quotes", ctx)).toEqual({ value: 2 });
    expect(getPendingQuoteInvitationsCount).toHaveBeenCalledWith(7);
  });
});

describe("resolveDashboardMetric: lists", () => {
  const cases: [MetricId, string[], unknown[]][] = [
    ["workload-top", ["GROUP BY u.id, u.name", "ORDER BY value DESC", "LIMIT 5"], []],
    ["top-clients", ["JOIN clients c ON c.id = p.client_id", "date_trunc('year'", "LIMIT 5"], []],
    ["projects-by-commercial", ["JOIN users u ON u.id = p.created_by", "LIMIT 5"], []],
    ["users-by-role", ["JOIN roles r ON r.id = u.rol_id", "u.is_active = 1"], []],
  ];

  it.each(cases)("%s maps rows to labelled numbers", async (id, fragments, args) => {
    mockExecute.mockResolvedValue({ rows: [{ label: "Ana", value: "4" }, { label: "Luis", value: "1" }] });

    const data = await resolveDashboardMetric(id, ctx);

    expect(data).toEqual({ items: [{ label: "Ana", value: 4 }, { label: "Luis", value: 1 }] });
    const call = lastCall();
    for (const fragment of fragments) expect(call.sql).toContain(fragment);
    expect(call.args).toEqual(args);
  });

  it("my-upcoming-deliveries lists the creator's next deliveries as ISO dates", async () => {
    mockExecute.mockResolvedValue({ rows: [{ label: "Campaña", value: new Date("2026-03-02T15:00:00Z") }] });

    const data = await resolveDashboardMetric("my-upcoming-deliveries", ctx);

    expect(data).toEqual({ items: [{ label: "Campaña", value: "2026-03-02T15:00:00.000Z" }] });
    const call = lastCall();
    expect(call.sql).toContain("p.created_by = $1");
    expect(call.sql).toContain("INTERVAL '14 days'");
    expect(call.sql).toContain("ORDER BY p.ideal_delivery_at ASC");
    expect(call.args).toEqual([7]);
  });

  it("my-collection-accounts totals the owner's accounts by status, zero-filled", async () => {
    mockExecute.mockResolvedValue({ rows: [{ status: "paid", count: "2", total: "500000.00" }] });

    const data = await resolveDashboardMetric("my-collection-accounts", ctx);

    expect(data).toEqual({
      items: [
        { label: "En revisión", value: 0, detail: "0 cuentas" },
        { label: "Aprobada", value: 0, detail: "0 cuentas" },
        { label: "Pagada", value: 500000, detail: "2 cuentas" },
      ],
    });
    const call = lastCall();
    expect(call.sql).toContain("a.owner_id = $2");
    expect(call.sql).toContain("FROM collection_account_items i");
    expect(call.args).toEqual([["review", "approved", "paid"], 7]);
  });

  it("collection-pending totals every owner's accounts in review and approved", async () => {
    mockExecute.mockResolvedValue({ rows: [{ status: "review", count: "1", total: "90000" }] });

    const data = await resolveDashboardMetric("collection-pending", ctx);

    expect(data).toEqual({
      items: [
        { label: "En revisión", value: 90000, detail: "1 cuenta" },
        { label: "Aprobada", value: 0, detail: "0 cuentas" },
      ],
    });
    const call = lastCall();
    expect(call.sql).not.toContain("owner_id");
    expect(call.args).toEqual([["review", "approved"]]);
  });

  it("notification-failures splits failed deliveries by remaining retries", async () => {
    mockExecute.mockResolvedValue({ rows: [{ retrying: "2", exhausted: "1" }] });

    const data = await resolveDashboardMetric("notification-failures", ctx);

    expect(data).toEqual({ items: [{ label: "En reintento", value: 2 }, { label: "Sin reintentos", value: 1 }] });
    const call = lastCall();
    expect(call.sql).toContain("status = 'failed'");
    expect(call.args).toEqual([3]);
  });
});

describe("resolveDashboardMetric: margins", () => {
  const margins = [
    { project_id: 1, title: "A", margin: 300 },
    { project_id: 2, title: "B", margin: -50 },
    { project_id: 3, title: "C", margin: 10 },
    { project_id: 4, title: "D", margin: 900 },
    { project_id: 5, title: "E", margin: 0 },
    { project_id: 6, title: "F", margin: 20 },
  ];
  beforeEach(() => (getProjectMargins as jest.Mock).mockResolvedValue(margins));

  it("margin-month adds the margins of the projects created this month", async () => {
    expect(await resolveDashboardMetric("margin-month", ctx)).toEqual({ value: 1180 });
    expect((getProjectMargins as jest.Mock).mock.calls[0][0]).toContain("p.created_at AT TIME ZONE 'America/Bogota'");
  });

  it("worst-margins lists the 5 active projects with the lowest margin", async () => {
    expect(await resolveDashboardMetric("worst-margins", ctx)).toEqual({
      items: [
        { label: "B", value: -50 }, { label: "E", value: 0 }, { label: "C", value: 10 },
        { label: "F", value: 20 }, { label: "A", value: 300 },
      ],
    });
    expect((getProjectMargins as jest.Mock).mock.calls[0][0]).toBe("p.status IN ('active', 'in_adjustments')");
  });
});

it("resolves every registered metric", async () => {
  (getProjectMargins as jest.Mock).mockResolvedValue([]);
  mockExecute.mockResolvedValue({ rows: [] });
  for (const metric of DASHBOARD_METRICS) {
    await expect(resolveDashboardMetric(metric.id, ctx)).resolves.toBeDefined();
  }
});
