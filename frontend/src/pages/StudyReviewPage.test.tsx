import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { Flashcard } from "../lib/types";
import { StudyReviewPage } from "./StudyReviewPage";

function card(id: string, front: string, back: string): Flashcard {
  return {
    id, front, back, subject: { id: "s", type: "subject", type_label: "Matéria", name: "Inglês", href: "/estudos" },
    source_type: "manual", source_id: null, source_quote: "", suspended: false, due: "2026-11-02",
    interval_days: 0, reps: 0, lapses: 0, last_reviewed_at: null, created_at: "2026-11-02T00:00:00Z",
    next_intervals: { again: 0, hard: 1, good: 1, easy: 3 },
  };
}

const mocks = vi.hoisted(() => ({ cards: [] as Flashcard[], post: vi.fn() }));
vi.mock("../lib/hooks", async (original) => ({
  ...await original<object>(),
  useFlashcards: () => ({ data: mocks.cards, isLoading: false }),
  useInvalidateData: () => () => Promise.resolve(),
}));
vi.mock("../lib/api", async (original) => {
  const real = await original<{ api: object }>();
  return { ...real, api: { ...real.api, post: mocks.post } };
});

afterEach(() => {
  cleanup();
  mocks.post.mockReset();
});

function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><StudyReviewPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

it("vira com Espaço, responde com 1–4 e devolve ao fim da fila o card que errou", async () => {
  mocks.cards = [card("a", "to borrow", "pegar emprestado"), card("b", "to lend", "emprestar")];
  mocks.post.mockResolvedValue({});
  open();
  expect(screen.getByRole("heading", { name: "to borrow" })).toBeTruthy();
  expect(screen.queryByText("pegar emprestado")).toBeNull();

  fireEvent.keyDown(window, { key: " " });
  expect(screen.getByText("pegar emprestado")).toBeTruthy();
  await act(async () => fireEvent.keyDown(window, { key: "1" }));
  expect(mocks.post).toHaveBeenLastCalledWith("/flashcards/a/review", { grade: "again" });

  // Errou: o próximo é o "b"; o "a" volta depois.
  expect(screen.getByRole("heading", { name: "to lend" })).toBeTruthy();
  fireEvent.keyDown(window, { key: " " });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Bom/ })));
  expect(mocks.post).toHaveBeenLastCalledWith("/flashcards/b/review", { grade: "good" });
  expect(screen.getByRole("heading", { name: "to borrow" })).toBeTruthy();

  fireEvent.keyDown(window, { key: " " });
  await act(async () => fireEvent.keyDown(window, { key: "3" }));
  expect(screen.getByText("Revisão concluída")).toBeTruthy();
  expect(screen.getByText(/Você respondeu 3 cards/)).toBeTruthy();
});

it("os atalhos não disparam enquanto digita a resposta", () => {
  mocks.cards = [card("a", "to borrow", "pegar emprestado")];
  open();
  const field = screen.getByLabelText("Sua resposta (opcional)");
  fireEvent.keyDown(field, { key: " " });
  expect(screen.queryByText("pegar emprestado")).toBeNull();
});
