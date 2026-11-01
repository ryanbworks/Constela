import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AIProgress } from "./AIProgress";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("mostra o tempo e mantém a espera entre etapas, sem inventar progresso", () => {
  vi.useFakeTimers();
  const view = render(<AIProgress label="Analisando a mensagem…" />);
  expect(screen.getByRole("status").textContent).toContain("0s");
  act(() => vi.advanceTimersByTime(31_000));
  expect(screen.getByRole("status").textContent).toContain("Ainda aguardando a IA");
  view.rerender(<AIProgress label="Preparando a resposta…" />);
  act(() => vi.advanceTimersByTime(31_000));
  expect(screen.getByRole("status").textContent).toContain("1min 02s");
  expect(screen.getByRole("status").textContent).not.toContain("%");
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
