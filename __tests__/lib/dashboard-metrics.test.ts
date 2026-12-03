import { DASHBOARD_METRICS, findDashboardMetric, metricsForUser, type DashboardMetric } from "@/lib/dashboard-metrics";
import { UserRole } from "@/lib/definitions";

const ids = (role: UserRole, internal = false) => metricsForUser(role, internal).map((m) => m.id);

describe("dashboard metrics registry", () => {
  it("has unique ids", () => {
    const all = DASHBOARD_METRICS.map((m) => m.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("finds a metric by id and returns undefined for an unknown one", () => {
    expect(findDashboardMetric("sales-month")?.title).toBe("Ventas del mes");
    expect(findDashboardMetric("nope")).toBeUndefined();
  });

  it("gives an external collaborator their tasks, quotes and collection accounts", () => {
    expect(ids(UserRole.COLABORADOR)).toEqual([
      "my-active-tasks", "my-tasks-due-week", "my-overdue-tasks", "my-completed-month",
      "my-pending-quotes", "my-collection-accounts", "unread-chat",
    ]);
  });

  it("hides quotes and collection accounts from an internal collaborator", () => {
    expect(ids(UserRole.COLABORADOR, true)).toEqual([
      "my-active-tasks", "my-tasks-due-week", "my-overdue-tasks", "my-completed-month", "unread-chat",
    ]);
  });

  it("scopes the commercial boxes to their own projects", () => {
    expect(ids(UserRole.COMERCIAL)).toEqual([
      "my-active-projects", "my-sales-month", "my-projects-overdue-tasks", "my-waiting-tasks",
      "unread-chat", "my-upcoming-deliveries",
    ]);
  });

  it("gives the directivo the company-wide boxes", () => {
    expect(ids(UserRole.DIRECTIVO)).toEqual([
      "active-projects", "sales-month", "margin-month", "projects-at-risk",
      "workload-top", "top-clients", "projects-by-commercial",
    ]);
  });

  it("gives finance the money boxes", () => {
    expect(ids(UserRole.FINANCIERO)).toEqual([
      "collection-pending", "costs-month", "internal-hours-cost-month", "worst-margins",
    ]);
  });

  it("gives the admin the directivo boxes plus the system health ones", () => {
    expect(ids(UserRole.ADMIN)).toEqual([
      ...ids(UserRole.DIRECTIVO),
      "users-by-role", "notification-failures", "drive-failures", "broken-email-connections",
    ]);
  });

  it("draws every numeric or money list as a chart and keeps date lists and single values as they are", () => {
    for (const m of DASHBOARD_METRICS as readonly DashboardMetric[]) {
      const expected: (DashboardMetric["chart"])[] = m.kind === "list" && m.format !== "date" ? ["donut", "bar"] : [undefined];
      expect({ id: m.id, chart: expected.includes(m.chart) }).toEqual({ id: m.id, chart: true });
    }
  });
});
