import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { StudyTimer, Subject } from "../lib/types";
import { FocusPanel, formatClock } from "./FocusTimer";

const mocks = vi.hoisted(() => ({ timer: { active: null } as StudyTimer, post: vi.fn() }));
vi.mock("../lib/hooks", async (original) => ({
  ...await original<object>(),
  useStudyTimer: () => ({ data: mocks.timer }),
  useInvalidateData: () => () => Promise.resolve(),
}));
vi.mock("../lib/api", async (original) => {
  const real = await original<{ api: object }>();
  return { ...real, api: { ...real.api, post: mocks.post } };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.timer = { active: null };
  mocks.post.mockReset();
});

const subject = { id: "s1", name: "Inglês" } as Subject;

function renderPanel() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><FocusPanel subjects={[subject]} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

it("formata o relógio em minutos e horas", () => {
  expect(formatClock(7)).toBe("0:07");
  expect(formatClock(24 * 60 + 13)).toBe("24:13");
  expect(formatClock(3600 + 2 * 60 + 45)).toBe("1:02:45");
});

it("começa o timer da matéria escolhida", async () => {
  mocks.post.mockResolvedValue({ active: null });
  renderPanel();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Começar" })));
  expect(mocks.post).toHaveBeenCalledWith("/study/timer/start", { subject_id: "s1" });
});

it("mostra o tempo correndo e avisa ao fechar um bloco de 25 minutos", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T10:30:00Z"));
  mocks.timer = { active: { id: "x", subject: { id: "s1", name: "Inglês" }, started_at: "2026-11-02T10:04:30Z", running: true } as StudyTimer["active"] };
  renderPanel();
  expect(screen.getByText("25:30")).toBeTruthy();
  expect(screen.getByText(/Bloco de 25 min concluído/)).toBeTruthy();
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByText("25:32")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Parar e salvar" })).toBeTruthy();
});
