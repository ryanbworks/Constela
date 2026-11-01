import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { PersonForm } from "./PersonForm";

const mocks = vi.hoisted(() => ({ request: vi.fn(), post: vi.fn(), patch: vi.fn(), invalidate: vi.fn(), toast: vi.fn() }));
vi.mock("../lib/api", async (original) => ({ ...await original<object>(), request: mocks.request, api: { post: mocks.post, patch: mocks.patch } }));
vi.mock("../lib/hooks", async (original) => ({ ...await original<object>(), useCategories: () => ({ data: [] }), useDuplicates: () => ({ data: [] }), useInvalidateData: () => mocks.invalidate }));
vi.mock("./overlays", () => ({ useToast: () => mocks.toast, Sheet: ({ open, title, children, footer }: { open: boolean; title: string; children: ReactNode; footer: ReactNode }) => open ? <div role="dialog" aria-label={title}>{children}{footer}</div> : null }));

const originalText = "Minha amiga da faculdade, trabalha com design, gosta de café e parece gostar de mim.";
const draft = {
  occupation: "designer", description: "Amiga da faculdade que trabalha com design.", nicknames: [], categories: ["Amigos"],
  birth: { day: 3, month: 5, year: null },
  attributes: [{ kind: "like", value: "café", status: "confirmed" }, { kind: "other", value: "parece gostar de mim", status: "interpretation" }], warnings: [],
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function open() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><PersonForm open onOpenChange={() => {}} /></MemoryRouter></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Marina" } });
  fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: originalText } });
}

it("organiza como rascunho e só grava os campos e atributos depois de Cadastrar", async () => {
  mocks.request.mockResolvedValue(draft);
  mocks.post.mockResolvedValue({ id: "p1", name: "Marina" });
  open();
  fireEvent.click(screen.getByRole("button", { name: "Organizar descrição com IA" }));
  await screen.findByRole("region", { name: "Organização sugerida pela IA" });
  expect(mocks.post).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Cadastrar" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Aplicar ao formulário" }));
  expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe(draft.description);
  expect((screen.getByLabelText("Ocupação") as HTMLInputElement).value).toBe("designer");
  expect((screen.getByLabelText("Anotações") as HTMLTextAreaElement).value).toContain(originalText);
  expect(mocks.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledOnce());
  expect(mocks.post.mock.calls[0][0]).toBe("/people");
  expect(mocks.post.mock.calls[0][1].attributes).toEqual(draft.attributes);
  expect(mocks.post.mock.calls[0][1].birth).toEqual(draft.birth);
});

it("preserva ocupação manual e permite excluir uma sugestão antes de aplicar", async () => {
  mocks.request.mockResolvedValue(draft);
  open();
  fireEvent.change(screen.getByLabelText("Ocupação"), { target: { value: "Arquiteta" } });
  fireEvent.click(screen.getByRole("button", { name: "Organizar descrição com IA" }));
  await screen.findByRole("region", { name: "Organização sugerida pela IA" });
  const occupation = screen.getByRole("checkbox", { name: "Ocupação: designer" }) as HTMLInputElement;
  expect(occupation.checked).toBe(false);
  fireEvent.click(screen.getByRole("checkbox", { name: "Gosta de: café" }));
  fireEvent.click(screen.getByRole("button", { name: "Aplicar ao formulário" }));
  expect((screen.getByLabelText("Ocupação") as HTMLInputElement).value).toBe("Arquiteta");
  expect(screen.queryByRole("button", { name: "Remover sugestão café" })).toBeNull();
  expect(screen.getByRole("button", { name: "Remover sugestão parece gostar de mim" })).toBeTruthy();
});

it("mantém o texto e mostra a espera enquanto a IA está lenta", async () => {
  let resolve!: (value: typeof draft) => void;
  mocks.request.mockImplementation(() => new Promise((r) => { resolve = r; }));
  open();
  fireEvent.click(screen.getByRole("button", { name: "Organizar descrição com IA" }));
  expect(screen.getByRole("status").textContent).toContain("A IA está organizando o cadastro");
  expect((screen.getByRole("button", { name: "Cadastrar" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe(originalText);
  await act(async () => resolve(draft));
  expect(mocks.post).not.toHaveBeenCalled();
});

it("falha da IA preserva a descrição e permite continuar o cadastro manual", async () => {
  mocks.request.mockRejectedValue(new Error("IA indisponível"));
  open();
  fireEvent.click(screen.getByRole("button", { name: "Organizar descrição com IA" }));
  await screen.findByRole("alert");
  expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe(originalText);
  expect((screen.getByRole("button", { name: "Cadastrar" }) as HTMLButtonElement).disabled).toBe(false);
  expect(mocks.post).not.toHaveBeenCalled();
});

it("usa respostas às sugestões sem apagar a descrição nem gravar antes de Cadastrar", async () => {
  mocks.request.mockResolvedValue({ questions: ["Quais animes ela gosta?", "Quando é o aniversário?"] });
  open();
  fireEvent.click(screen.getByRole("button", { name: "Sugerir perguntas com IA" }));
  fireEvent.change(await screen.findByLabelText("Quais animes ela gosta?"), { target: { value: "Gosta de One Piece" } });
  expect((screen.getByRole("button", { name: "Cadastrar" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Usar respostas na descrição" }));
  const text = (screen.getByLabelText("Descrição") as HTMLTextAreaElement).value;
  expect(text).toContain(originalText);
  expect(text).toContain("Minha resposta: Gosta de One Piece");
  expect(text).not.toContain("Quando é o aniversário?");
  expect(mocks.post).not.toHaveBeenCalled();
  expect(mocks.patch).not.toHaveBeenCalled();
});
