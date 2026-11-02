import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { StudyPlan } from "../lib/types";
import { PlanSheet } from "./StudyPlanner";

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), close: vi.fn() }));
vi.mock("../lib/hooks", async (original) => ({
  ...await original<object>(),
  useGoogleStatus: () => ({ data: { connected: true } }),
  useInvalidateData: () => () => Promise.resolve(),
}));
vi.mock("../lib/api", async (original) => {
  const real = await original<{ api: object }>();
  return { ...real, api: { ...real.api, get: mocks.get, put: mocks.put, post: mocks.post } };
});

// O Sheet escolhe entre diálogo e gaveta pelo tamanho da tela.
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }),
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const plan: StudyPlan = {
  blocks: [
    { subject_id: "s1", subject: "Inglês", starts_at: "2026-11-03T22:00:00Z", ends_at: "2026-11-03T22:50:00Z", minutes: 50 },
    { subject_id: "s2", subject: "Cálculo", starts_at: "2026-11-03T23:00:00Z", ends_at: "2026-11-03T23:45:00Z", minutes: 45 },
  ],
  calendar_considered: true,
  calendar_fetched_at: "2026-11-03T12:00:00Z",
  windows: { "0": [["19:00", "22:00"]] },
  summary: "2 bloco(s), 95 min no total: Inglês 1× (50 min), Cálculo 1× (45 min).",
};

it("mostra a proposta, deixa tirar um bloco e confirma só os que ficaram", async () => {
  mocks.get.mockResolvedValue({ windows: { "0": [["19:00", "22:00"]] } });
  mocks.put.mockResolvedValue({});
  mocks.post.mockImplementation((path: string) => Promise.resolve(path === "/study/plan/preview" ? plan : []));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><PlanSheet onClose={mocks.close} /></MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByLabelText("Segunda: início")).toBeTruthy());
  expect((screen.getByLabelText("Segunda: início") as HTMLInputElement).value).toBe("19:00");

  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ver proposta" })));
  expect(mocks.put).toHaveBeenCalledWith("/study/plan/settings", { windows: { "0": [["19:00", "22:00"]] } });
  expect(screen.getByText(plan.summary)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: /Tirar bloco de Cálculo/ }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar 1 bloco" })));
  expect(mocks.post).toHaveBeenLastCalledWith("/study/blocks", {
    blocks: [{ subject_id: "s1", starts_at: "2026-11-03T22:00:00Z", ends_at: "2026-11-03T22:50:00Z" }],
  });
  expect(mocks.close).toHaveBeenCalled();
});
