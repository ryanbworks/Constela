import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PersonQuestions } from "./PersonQuestions";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../lib/api", () => ({ request: mocks.request }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const questions = ["Quais animes ela mais gosta?", "Quando é o aniversário dela?"];

it("só gera perguntas a pedido e envia apenas as respostas preenchidas após ação explícita", async () => {
  mocks.request.mockResolvedValue({ questions });
  const useAnswers = vi.fn<(text: string) => boolean>(() => true);
  render(<PersonQuestions personId="p1" onUseAnswers={useAnswers} />);
  expect(mocks.request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  await screen.findByLabelText(questions[0]);
  expect(mocks.request.mock.calls[0].slice(0, 3)).toEqual(["POST", "/ai/suggest-person-questions", { person_id: "p1", name: "", context: "" }]);
  expect(useAnswers).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Usar respostas na descrição" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(questions[0]), { target: { value: "Ela adora One Piece." } });
  expect((screen.getByRole("button", { name: "Sugerir perguntas com IA" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Usar respostas na descrição" }));
  expect(useAnswers).toHaveBeenCalledExactlyOnceWith(`Pergunta: ${questions[0]}\nMinha resposta: Ela adora One Piece.`);
  expect(useAnswers.mock.calls[0][0]).not.toContain(questions[1]);
  expect(mocks.request).toHaveBeenCalledOnce();
});

it("preserva as respostas quando o formulário não consegue recebê-las", async () => {
  mocks.request.mockResolvedValue({ questions });
  render(<PersonQuestions onUseAnswers={() => false} />);
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  fireEvent.change(await screen.findByLabelText(questions[0]), { target: { value: "One Piece" } });
  fireEvent.click(screen.getByRole("button", { name: "Usar respostas na descrição" }));
  expect((screen.getByLabelText(questions[0]) as HTMLTextAreaElement).value).toBe("One Piece");
});

it("mostra carregamento e erro; permite tentar novamente sem inventar perguntas", async () => {
  let reject!: (error: Error) => void;
  mocks.request.mockImplementationOnce(() => new Promise((_, rejectPromise) => { reject = rejectPromise; }));
  render(<PersonQuestions onUseAnswers={() => true} />);
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  expect(screen.getByRole("status").textContent).toContain("Preparando perguntas");
  await act(async () => reject(new Error("IA indisponível")));
  expect(screen.getByRole("alert").textContent).toBe("IA indisponível");
  expect(screen.queryByRole("textbox")).toBeNull();
  mocks.request.mockResolvedValueOnce({ questions });
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  expect(await screen.findByLabelText(questions[0])).toBeTruthy();
});

it("cancela a requisição ao sair do perfil", () => {
  mocks.request.mockImplementation(() => new Promise(() => {}));
  const { unmount } = render(<PersonQuestions onUseAnswers={() => true} />);
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  const signal = mocks.request.mock.calls[0][3].signal as AbortSignal;
  unmount();
  expect(signal.aborted).toBe(true);
});
