import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, qs, streamChat } from "./api";

afterEach(() => vi.restoreAllMocks());

function mockFetch(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

describe("request", () => {
  it("usa caminho relativo e envia o cabeçalho anti-CSRF em escritas", async () => {
    const spy = mockFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await api.post("/people", { name: "Ana" });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("/api/people");
    expect((init!.headers as Record<string, string>)["X-SC-CSRF"]).toBe("1");
  });

  it("transforma erros do FastAPI em mensagens legíveis", async () => {
    mockFetch(new Response(JSON.stringify({ detail: "Pessoa não encontrada." }), { status: 404 }));
    await expect(api.get("/people/x")).rejects.toMatchObject({ status: 404, message: "Pessoa não encontrada." });

    mockFetch(new Response(JSON.stringify({ detail: [{ loc: ["body", "name"], msg: "Value error, Campo obrigatório" }] }), { status: 422 }));
    await expect(api.post("/people", {})).rejects.toMatchObject({ message: "Campo obrigatório (name)" });

    mockFetch(new Response(JSON.stringify({ detail: { code: "ai_unavailable", message: "Ollama indisponível." } }), { status: 503 }));
    const error = (await api.post("/ai/extract", {}).catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe("ai_unavailable");
  });

  it("sem conexão vira uma mensagem clara", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api.get("/dashboard")).rejects.toMatchObject({ status: 0 });
  });
});

describe("qs", () => {
  it("ignora valores vazios", () => {
    expect(qs({ q: "ana", category: "", limit: 10, x: undefined })).toBe("?q=ana&limit=10");
    expect(qs({})).toBe("");
  });
});

describe("streamChat", () => {
  it("lê eventos SSE mesmo quebrados entre pedaços", async () => {
    const body = 'event: meta\ndata: {"conversation_id":"c1","facts":[]}\n\nevent: status\ndata: {"message":"Preparando a resposta"}\n\nevent: token\ndata: {"t":"Olá"}\n\nevent: tok' + 'en\ndata: {"t":" mundo"}\n\nevent: done\ndata: {"message_id":"m1"}\n\n';
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < body.length; i += 7) controller.enqueue(encoder.encode(body.slice(i, i + 7)));
        controller.close();
      },
    });
    mockFetch(new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    let text = "";
    let conversation = "";
    let done = false;
    let status = "";
    await streamChat({ message: "oi" }, {
      onMeta: (m) => (conversation = m.conversation_id),
      onStatus: (s) => (status = s.message),
      onToken: (t) => (text += t),
      onDone: () => (done = true),
    });
    expect(conversation).toBe("c1");
    expect(text).toBe("Olá mundo");
    expect(done).toBe(true);
    expect(status).toBe("Preparando a resposta");
  });
});
