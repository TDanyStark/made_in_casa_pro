import React from "react";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import NavLinks from "@/components/dashboard/nav-links";
import { UserRole } from "@/lib/definitions";
import { get } from "@/lib/services/apiService";

let mockRole = UserRole.COLABORADOR;
jest.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
jest.mock("@/components/context/RoleContext", () => ({ useRole: () => mockRole }));
jest.mock("@/lib/services/apiService", () => ({ get: jest.fn() }));
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));

function mountNavLinks(isInternalCollaborator = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NavLinks isInternalCollaborator={isInternalCollaborator} /></QueryClientProvider>);
}

beforeEach(() => {
  mockRole = UserRole.COLABORADOR;
  jest.mocked(get).mockReset().mockResolvedValue({ ok: true, status: 200, data: { count: 3 } });
});

describe("NavLinks — Mis Cotizaciones", () => {
  it("shows Mis Cotizaciones and its badge to an external collaborator", async () => {
    mountNavLinks();

    expect(await within(screen.getByRole("link", { name: /Mis Cotizaciones/ })).findByText("3")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("my-quotes/count");
  });

  it("hides Mis Cotizaciones and skips the count request for an internal collaborator", () => {
    mountNavLinks(true);

    expect(screen.queryByText("Mis Cotizaciones")).not.toBeInTheDocument();
    expect(screen.getByText("Mis Tareas")).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith("my-quotes/count");
  });

  it("keeps hiding Mis Cotizaciones from non-collaborator roles", () => {
    mockRole = UserRole.ADMIN;
    mountNavLinks();

    expect(screen.queryByText("Mis Cotizaciones")).not.toBeInTheDocument();
    expect(screen.getByText("Usuarios")).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith("my-quotes/count");
  });
});

it("shows the personal unread count at the Chat link without requesting conversation bodies", async () => {
  mockRole = UserRole.ADMIN;
  mountNavLinks();

  const chat = await screen.findByRole("link", { name: "Chat, 3 sin leer" });
  expect(chat).toHaveAttribute("href", "/chat");
  expect(within(chat).getByText("3")).toBeVisible();
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("chat-inbox?view=count");
});

it("keeps Chat accessible without a badge when the unread count is zero", () => {
  mockRole = UserRole.ADMIN;
  jest.mocked(get).mockResolvedValue({ ok: true, status: 200, data: { count: 0 } });
  mountNavLinks();

  const chat = screen.getByRole("link", { name: "Chat" });
  expect(chat).toHaveAttribute("href", "/chat");
  expect(within(chat).queryByText("0")).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledWith("chat-inbox?view=count");
});

it("does not show Chat or request its count for an unauthorized role", () => {
  mockRole = UserRole.NO_AUTHENTICADO;
  mountNavLinks();

  expect(screen.queryByRole("link", { name: /Chat/ })).not.toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});
