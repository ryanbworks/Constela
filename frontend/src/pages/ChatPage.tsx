import { useSearchParams } from "react-router";
import { ChatPanel, ConversationList } from "../components/ChatPanel";
import { useIsDesktop } from "../lib/hooks";

/** Chat em tela cheia: no celular ocupa toda a área (o teclado virtual empurra só o campo de texto). */
export function ChatPage() {
  const [params, setParams] = useSearchParams();
  const desktop = useIsDesktop();
  const conversationId = params.get("conversa");
  const personId = params.get("pessoa") ?? undefined;
  const prompt = params.get("pergunta") ?? undefined;
  const saveMode = params.get("modo") === "auto" ? "auto" : params.get("modo") === "memory" ? "memory" : "profile";
  const key = `${conversationId ?? "nova"}-${personId ?? ""}-${prompt ?? ""}`;

  const select = (id: string | null) => setParams(id ? { conversa: id } : {}, { replace: true });

  const panel = (
    <ChatPanel
      key={key}
      variant="page"
      initialConversationId={conversationId}
      initialPersonId={personId}
      initialPrompt={prompt}
      initialSaveMode={saveMode}
      onConversationChange={(id) => {
        // Mantém a URL em sincronia sem recriar o painel no meio da conversa.
        const next = new URLSearchParams();
        if (id) next.set("conversa", id);
        window.history.replaceState(null, "", `/chat${next.toString() ? `?${next}` : ""}`);
      }}
    />
  );

  if (desktop) {
    return (
      <div className="-mx-8 -mt-7 -mb-10 grid grid-cols-[280px_minmax(0,1fr)] h-[calc(100dvh-57px)]">
        <aside aria-label="Conversas" className="border-r border-line-soft overflow-y-auto p-3">
          <h1 className="catalog px-3 pt-2 pb-3">Conversas</h1>
          <ConversationList activeId={conversationId} onSelect={select} />
        </aside>
        <div className="min-h-0 max-w-3xl w-full mx-auto">{panel}</div>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 top-[calc(56px+env(safe-area-inset-top))] z-20 bg-ground flex flex-col">
      <h1 className="sr-only">Chat com a IA</h1>
      {panel}
    </div>
  );
}
