import { UserRole } from "./definitions";

/**
 * Home dashboard metrics (see odd/tasks/dashboard-metrics.md). Each metric is one
 * box fed by its own endpoint, GET /api/dashboard/<id>, so boxes load independently.
 * This module is client-safe: it only describes the boxes, it does not query.
 */

export type MetricFormat = "number" | "money" | "date";
/** How a numeric list is drawn: shares of a whole (donut) or a ranking (horizontal bars). */
export type MetricChart = "donut" | "bar";
export type MetricItem = { label: string; value: number | string; detail?: string };
export type MetricData = { value: number } | { items: MetricItem[] };

type MetricDefinition = {
  id: string;
  title: string;
  description: string;
  kind: "stat" | "list";
  format: MetricFormat;
  /** Required for numeric and money lists; date lists and single values have none. */
  chart?: MetricChart;
  roles: readonly UserRole[];
  /** Only for external collaborators (internal ones have no quotes or collection accounts). */
  externalOnly?: boolean;
  href?: string;
};

const COLLABORATOR = [UserRole.COLABORADOR] as const;
const COMMERCIAL = [UserRole.COMERCIAL] as const;
const MANAGEMENT = [UserRole.ADMIN, UserRole.DIRECTIVO] as const;
const FINANCE = [UserRole.FINANCIERO] as const;
const ADMIN = [UserRole.ADMIN] as const;

export const DASHBOARD_METRICS = [
  // Colaborador
  { id: "my-active-tasks", title: "Mis tareas activas", description: "Tareas asignadas sin completar", kind: "stat", format: "number", roles: COLLABORATOR, href: "/my-tasks" },
  { id: "my-tasks-due-week", title: "Vencen esta semana", description: "Tareas de proyectos con entrega en los próximos 7 días", kind: "stat", format: "number", roles: COLLABORATOR, href: "/my-tasks" },
  { id: "my-overdue-tasks", title: "Tareas atrasadas", description: "Tareas de proyectos con la entrega vencida", kind: "stat", format: "number", roles: COLLABORATOR, href: "/my-tasks" },
  { id: "my-completed-month", title: "Completadas este mes", description: "Tareas que terminaste este mes", kind: "stat", format: "number", roles: COLLABORATOR },
  { id: "my-pending-quotes", title: "Cotizaciones por responder", description: "Invitaciones a cotizar sin respuesta", kind: "stat", format: "number", roles: COLLABORATOR, externalOnly: true, href: "/my-quotes" },
  { id: "my-collection-accounts", title: "Mis cuentas de cobro", description: "Monto por estado", kind: "list", format: "money", chart: "donut", roles: COLLABORATOR, externalOnly: true, href: "/collection-accounts" },

  // Comercial
  { id: "my-active-projects", title: "Mis proyectos activos", description: "Proyectos que creaste y siguen en curso", kind: "stat", format: "number", roles: COMMERCIAL, href: "/projects" },
  { id: "my-sales-month", title: "Mis ventas del mes", description: "Precio de venta de tus proyectos creados este mes", kind: "stat", format: "money", roles: COMMERCIAL },
  { id: "my-projects-overdue-tasks", title: "Tareas atrasadas", description: "Tareas sin completar en tus proyectos con entrega vencida", kind: "stat", format: "number", roles: COMMERCIAL, href: "/tasks" },
  { id: "my-waiting-tasks", title: "Tareas por activar", description: "Tareas en espera en tus proyectos", kind: "stat", format: "number", roles: COMMERCIAL, href: "/tasks" },
  { id: "unread-chat", title: "Mensajes sin leer", description: "Mensajes de chat de proyectos pendientes por leer", kind: "stat", format: "number", roles: [UserRole.COMERCIAL, UserRole.COLABORADOR], href: "/chat" },
  { id: "my-upcoming-deliveries", title: "Entregas próximas", description: "Tus proyectos con entrega en los próximos 14 días", kind: "list", format: "date", roles: COMMERCIAL, href: "/projects" },

  // Dirección (admin y directivo)
  { id: "active-projects", title: "Proyectos activos", description: "Proyectos en curso o en ajustes", kind: "stat", format: "number", roles: MANAGEMENT, href: "/projects" },
  { id: "sales-month", title: "Ventas del mes", description: "Precio de venta de los proyectos creados este mes", kind: "stat", format: "money", roles: MANAGEMENT },
  { id: "margin-month", title: "Margen del mes", description: "Venta menos costos y horas de los proyectos creados este mes", kind: "stat", format: "money", roles: MANAGEMENT },
  { id: "projects-at-risk", title: "Proyectos en riesgo", description: "Con tareas pendientes y entrega vencida o en 3 días", kind: "stat", format: "number", roles: MANAGEMENT, href: "/projects" },
  { id: "workload-top", title: "Carga por colaborador", description: "Los 5 con más tareas abiertas", kind: "list", format: "number", chart: "bar", roles: MANAGEMENT, href: "/tasks" },
  { id: "top-clients", title: "Clientes por venta", description: "Los 5 con más venta este año", kind: "list", format: "money", chart: "bar", roles: MANAGEMENT, href: "/clients" },
  { id: "projects-by-commercial", title: "Proyectos por comercial", description: "Proyectos activos por quien los creó", kind: "list", format: "number", chart: "bar", roles: MANAGEMENT, href: "/projects" },

  // Financiero
  { id: "collection-pending", title: "Cuentas de cobro pendientes", description: "Por aprobar y por pagar", kind: "list", format: "money", chart: "donut", roles: FINANCE, href: "/collection-accounts" },
  { id: "costs-month", title: "Costos asociados del mes", description: "Costos de proyecto registrados este mes", kind: "stat", format: "money", roles: FINANCE },
  { id: "internal-hours-cost-month", title: "Costo interno de horas", description: "Horas internas de tareas completadas este mes", kind: "stat", format: "money", roles: FINANCE },
  { id: "worst-margins", title: "Menor margen", description: "Los 5 proyectos activos con menor margen", kind: "list", format: "money", chart: "bar", roles: FINANCE, href: "/projects" },

  // Admin
  { id: "users-by-role", title: "Usuarios activos por rol", description: "Usuarios con acceso habilitado", kind: "list", format: "number", chart: "donut", roles: ADMIN, href: "/users" },
  { id: "notification-failures", title: "Notificaciones fallidas", description: "Correos que no se pudieron entregar", kind: "list", format: "number", chart: "donut", roles: ADMIN, href: "/settings" },
  { id: "drive-failures", title: "Fallos de acceso a Drive", description: "Permisos de carpeta que no se pudieron dar", kind: "stat", format: "number", roles: ADMIN },
  { id: "broken-email-connections", title: "Correos desconectados", description: "Conexiones de Gmail que dejaron de ser válidas", kind: "stat", format: "number", roles: ADMIN, href: "/users" },
] as const satisfies readonly MetricDefinition[];

export type MetricId = (typeof DASHBOARD_METRICS)[number]["id"];
export type DashboardMetric = MetricDefinition & { id: MetricId };

export function findDashboardMetric(id: string): DashboardMetric | undefined {
  return DASHBOARD_METRICS.find((metric) => metric.id === id);
}

/** Boxes a user sees, in display order. */
export function metricsForUser(role: UserRole, isInternalCollaborator: boolean): DashboardMetric[] {
  return (DASHBOARD_METRICS as readonly DashboardMetric[]).filter(
    (metric) => metric.roles.includes(role) && !(metric.externalOnly && isInternalCollaborator)
  );
}
