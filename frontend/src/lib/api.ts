// Cliente HTTP da API. Sempre usa caminhos relativos (/api/...): funciona igual no PC,
// no celular pela rede local e atrás de um proxy HTTPS, sem nenhum "localhost" fixo.

const CSRF_HEADER = { "X-SC-CSRF": "1" };

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/** Avisado quando a sessão expira, para a interface voltar à tela de login. */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function describe(status: number, body: unknown): { message: string; code?: string } {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return { message: detail };
    if (detail && typeof detail === "object" && "message" in detail) {
      const d = detail as { message: string; code?: string };
      return { message: d.message, code: d.code };
    }
    if (Array.isArray(detail) && detail.length) {
      // Erro de validação do FastAPI: mostra o primeiro campo inválido.
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? first.loc.filter((p) => p !== "body").join(".") : "";
      const msg = (first.msg || "valor inválido").replace(/^Value error, /, "");
      return { message: field ? `${msg} (${field})` : msg };
    }
  }
  if (status === 0) return { message: "Sem conexão com o servidor. Verifique se o computador do Constela está ligado." };
  if (status >= 500) return { message: "O servidor encontrou um erro. Tente novamente em instantes." };
  return { message: `Erro ${status}` };
}

export async function request<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") Object.assign(headers, CSRF_HEADER);
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: payload, credentials: "same-origin", ...init });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, describe(0, null).message);
  }
  if (response.status === 401 && !path.startsWith("/auth/")) {
    unauthorizedListeners.forEach((listener) => listener());
  }
  if (!response.ok) {
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      /* corpo vazio ou não-JSON */
    }
    const { message, code } = describe(response.status, data);
    throw new ApiError(response.status, message, code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string, init?: RequestInit) => request<T>("GET", path, undefined, init),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export interface StreamHandlers {
  onStatus?: (data: { message: string; detail?: string }) => void;
  onMeta?: (data: { conversation_id: string; facts: import("./types").ChatFact[] }) => void;
  onAI?: (data: import("./types").ChatAI) => void;
  onToken?: (text: string) => void;
  onDone?: (data: {
    message_id: string | null;
    data_changed?: boolean;
    meta?: import("./types").ChatMeta | null;
    suggestions?: string[];
  }) => void;
  onError?: (error: { code?: string; message: string }) => void;
}

/** Lê a resposta do chat em Server-Sent Events, token por token. */
export async function streamChat(body: unknown, handlers: StreamHandlers, signal?: AbortSignal): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...CSRF_HEADER },
      body: JSON.stringify(body),
      credentials: "same-origin",
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    handlers.onError?.({ message: describe(0, null).message });
    return;
  }
  if (!response.ok || !response.body) {
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      /* ignora */
    }
    if (response.status === 401) unauthorizedListeners.forEach((listener) => listener());
    handlers.onError?.(describe(response.status, data));
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        let event = "message";
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event: ")) event = line.slice(7);
          else if (line.startsWith("data: ")) data += line.slice(6);
        }
        if (!data) continue;
        const parsed = JSON.parse(data);
        if (event === "meta") handlers.onMeta?.(parsed);
        else if (event === "status") handlers.onStatus?.(parsed);
        else if (event === "ai") handlers.onAI?.(parsed);
        else if (event === "token") handlers.onToken?.(parsed.t);
        else if (event === "done") handlers.onDone?.(parsed);
        else if (event === "error") handlers.onError?.(parsed);
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    handlers.onError?.({ message: "A conexão com o servidor caiu durante a resposta." });
  }
}
