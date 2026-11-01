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
