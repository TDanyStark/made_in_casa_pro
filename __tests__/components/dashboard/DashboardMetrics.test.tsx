import React from "react";
import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/react";
import { DashboardMetrics } from "@/components/dashboard/metrics/DashboardMetrics";
import { findDashboardMetric, type DashboardMetric } from "@/lib/dashboard-metrics";
import { get } from "@/lib/services/apiService";
import { renderWithQueryClient } from "../queryTestUtils";

jest.mock("@/lib/services/apiService", () => ({ get: jest.fn() }));
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));

const mockGet = jest.mocked(get);
const metric = (id: string) => findDashboardMetric(id) as DashboardMetric;
const ok = (data: unknown) => ({ ok: true, status: 200, data });
const box = (title: string) => screen.getByRole("heading", { name: title }).closest("[data-slot='card']") as HTMLElement;

beforeEach(() => mockGet.mockReset());

describe("DashboardMetrics", () => {
  it("requests one endpoint per box", () => {
    mockGet.mockReturnValue(new Promise(() => {}));

    renderWithQueryClient(<DashboardMetrics metrics={[metric("active-projects"), metric("sales-month")]} />);

    expect(mockGet.mock.calls.map(([url]) => url)).toEqual(["dashboard/active-projects", "dashboard/sales-month"]);
  });

  it("shows each box as soon as its own endpoint answers, while the others keep loading", async () => {
    mockGet.mockImplementation((url: string) =>
      url === "dashboard/active-projects" ? Promise.resolve(ok({ value: 12 })) : new Promise(() => {})
    );

    renderWithQueryClient(<DashboardMetrics metrics={[metric("active-projects"), metric("sales-month")]} />);

    expect(await within(box("Proyectos activos")).findByText("12")).toBeInTheDocument();
    expect(within(box("Ventas del mes")).getByRole("status", { name: "Cargando" })).toBeInTheDocument();
  });

  it("formats money values in COP", async () => {
    mockGet.mockResolvedValue(ok({ value: 2500000 }));

    renderWithQueryClient(<DashboardMetrics metrics={[metric("sales-month")]} />);

    expect(await within(box("Ventas del mes")).findByText(/2\.500\.000/)).toBeInTheDocument();
  });

  it("renders a list with its labels, values and details", async () => {
    mockGet.mockResolvedValue(ok({ items: [{ label: "En revisión", value: 90000, detail: "1 cuenta" }] }));

    renderWithQueryClient(<DashboardMetrics metrics={[metric("collection-pending")]} />);

    const card = box("Cuentas de cobro pendientes");
    expect(await within(card).findByText("En revisión")).toBeInTheDocument();
    expect(within(card).getByText(/90\.000/)).toBeInTheDocument();
    expect(within(card).getByText("1 cuenta")).toBeInTheDocument();
  });

  it("says so when a list has no rows", async () => {
    mockGet.mockResolvedValue(ok({ items: [] }));

    renderWithQueryClient(<DashboardMetrics metrics={[metric("workload-top")]} />);

    expect(await within(box("Carga por colaborador")).findByText("Sin datos por ahora")).toBeInTheDocument();
  });

  it("shows the error only in the failed box and retries it", async () => {
    mockGet.mockImplementation((url: string) =>
      Promise.resolve(url === "dashboard/sales-month" ? { ok: false, status: 500, error: "Error interno" } : ok({ value: 3 }))
    );

    renderWithQueryClient(<DashboardMetrics metrics={[metric("active-projects"), metric("sales-month")]} />);

    const failed = box("Ventas del mes");
    expect(await within(failed).findByText("No se pudo cargar")).toBeInTheDocument();
    expect(await within(box("Proyectos activos")).findByText("3")).toBeInTheDocument();

    mockGet.mockResolvedValue(ok({ value: 700 }));
    await userEvent.click(within(failed).getByRole("button", { name: "Reintentar" }));

    expect(await within(failed).findByText(/700/)).toBeInTheDocument();
  });

  it("links the box to its section when it has one", () => {
    mockGet.mockReturnValue(new Promise(() => {}));

    renderWithQueryClient(<DashboardMetrics metrics={[metric("active-projects"), metric("sales-month")]} />);

    expect(within(box("Proyectos activos")).getByRole("link", { name: "Ver Proyectos activos" })).toHaveAttribute("href", "/projects");
    expect(within(box("Ventas del mes")).queryByRole("link")).toBeNull();
  });

  it("explains an empty dashboard", () => {
    renderWithQueryClient(<DashboardMetrics metrics={[]} />);
    expect(screen.getByText("No hay métricas para tu rol todavía.")).toBeInTheDocument();
  });
});
