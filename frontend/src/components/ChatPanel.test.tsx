import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StreamHandlers } from "../lib/api";
import type { SaveMode } from "../lib/types";
import { ChatPanel } from "./ChatPanel";

const mocks = vi.hoisted(() => ({ stream: vi.fn(), invalidate: vi.fn() }));
beforeEach(() => Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() }));
vi.mock("../lib/api", async (original) => ({ ...await original<object>(), streamChat: mocks.stream }));
vi.mock("../lib/hooks", async (original) => ({
  ...await original<object>(),
  useAIStatus: () => ({ data: { available: true, model_installed: true, ready: true, active: "normal" } }),
  useConversation: () => ({ data: undefined, isLoading: false }),
  useConversations: () => ({ data: [] }),
  usePerson: () => ({ data: undefined }),
  useInvalidateData: () => mocks.invalidate,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openChat(initialSaveMode?: SaveMode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ChatPanel variant="page" initialSaveMode={initialSaveMode} /></MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Mensagem para a IA" }), { target: { value: "Oi" } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

it("mostra espera antes do primeiro token, acompanha etapas e continua visível enquanto escreve", async () => {
  let handlers!: StreamHandlers;
  let finish!: () => void;
  mocks.stream.mockImplementation((_body, received) => {
    handlers = received;
    return new Promise<void>((resolve) => { finish = resolve; });
  });
  openChat();
  expect(screen.getByRole("status").textContent).toContain("Aguardando a IA");
  act(() => handlers.onStatus?.({ message: "A IA está preparando a resposta…" }));
  expect(screen.getByRole("status").textContent).toContain("preparando a resposta");
  act(() => handlers.onToken?.("Olá!"));
  expect(screen.getByText("Olá!")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("escrevendo");
  await act(async () => {
    handlers.onDone?.({ message_id: "m1", data_changed: true });
    finish();
  });
  expect(screen.queryByRole("status")).toBeNull();
  expect(mocks.invalidate).toHaveBeenCalledOnce();
});

it("envia o modo de atualização do perfil e explica que nenhuma memória será criada", async () => {
  mocks.stream.mockResolvedValue(undefined);
  openChat("profile");
  await act(async () => {});
  expect(mocks.stream.mock.calls[0][0].save_mode).toBe("profile");
  expect(screen.getByRole("combobox", { name: "Onde registrar as informações" }).getAttribute("disabled")).toBeNull();
  expect(screen.getByText("Adiciona detalhes e conexões, sem criar uma memória.")).toBeTruthy();
});

it("começa em perfil mesmo quando nenhum modo foi informado", async () => {
  mocks.stream.mockResolvedValue(undefined);
  openChat();
  await act(async () => {});
  expect(mocks.stream.mock.calls[0][0].save_mode).toBe("profile");
});

it("interromper a resposta encerra o indicador e mostra o que aconteceu", async () => {
  mocks.stream.mockImplementation((_body, _handlers, signal: AbortSignal) => new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve());
  }));
  openChat();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Parar resposta" })));
  expect(screen.getByRole("status").textContent).toBe("Você interrompeu a resposta.");
  expect(screen.getByRole("button", { name: "Enviar" })).toBeTruthy();
});

it("mostra qual IA está atendendo, o tempo da resposta e sugestões para continuar", async () => {
  let handlers!: StreamHandlers;
  let finish!: () => void;
  mocks.stream.mockImplementation((_body, received) => {
    handlers = received;
    return new Promise<void>((resolve) => { finish = resolve; });
  });
  openChat();
  act(() => handlers.onAI?.({ kind: "boost", label: "Boost", model: "qwen3.5:9b-texto", loaded: false }));
  act(() => handlers.onStatus?.({ message: "Carregando qwen3.5:9b-texto no Boost…", detail: "O modelo estava parado." }));
  const status = screen.getByRole("status").textContent ?? "";
  expect(status).toContain("Carregando qwen3.5:9b-texto no Boost");
  expect(status).toContain("Boost");
  expect(status).toContain("O modelo estava parado.");
  act(() => handlers.onToken?.("Oi! Quer anotar algo?"));
  await act(async () => {
    handlers.onDone?.({
      message_id: "m1",
      data_changed: false,
      meta: { ai: "boost", label: "Boost", model: "qwen3.5:9b-texto", path: "chat", total_ms: 3400, first_token_ms: 300, load_ms: 14000, tokens: 40, tokens_per_s: 33.2, suggestions: ["Anota uma ideia que eu tive"] },
    });
    finish();
  });
  expect(screen.getByText("3,4s")).toBeTruthy();
  expect(screen.getByText("33,2 tok/s")).toBeTruthy();
  expect(screen.getByText("carregou o modelo em 14s")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Anota uma ideia que eu tive" }));
  expect(mocks.stream.mock.calls[1][0].message).toBe("Anota uma ideia que eu tive");
});
