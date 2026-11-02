import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ChevronRight, Cpu, History, Plus, Send, Sparkles, Square, Trash2, X, Zap } from "lucide-react";
import { Popover } from "radix-ui";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api, streamChat } from "../lib/api";
import { formatDuration, relativeTime } from "../lib/format";
import { keys, useAIStatus, useChatSuggestions, useConversation, useConversations, useInvalidateData, usePerson } from "../lib/hooks";
import type { AIKind, AIWarmup, ChatAI, ChatFact, ChatMessage, ChatMeta, SaveMode } from "../lib/types";
import { Button, IconButton, Select, Spinner } from "./ui";
import { AIProgress } from "./AIProgress";

interface LiveMessage {
  role: "user" | "assistant";
  content: string;
  facts: ChatFact[] | null;
  error?: string;
  streaming?: boolean;
  status?: string;
  detail?: string;
  stopped?: boolean;
  /** Qual IA está atendendo (chega antes do texto). */
  ai?: ChatAI;
  /** Qual IA respondeu, tempos e próximas sugestões (chega no fim). */
  meta?: ChatMeta | null;
}

export function ChatPanel({
  variant,
  initialPersonId,
  initialPrompt,
  initialConversationId,
  initialSaveMode = "profile",
  onClose,
  onConversationChange,
}: {
  variant: "panel" | "page";
  initialPersonId?: string;
  initialPrompt?: string;
  initialConversationId?: string | null;
  initialSaveMode?: SaveMode;
  onClose?: () => void;
  onConversationChange?: (id: string | null) => void;
}) {
  const client = useQueryClient();
  const invalidateData = useInvalidateData();
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId ?? null);
  const [personId, setPersonId] = useState<string | undefined>(initialPersonId);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [input, setInput] = useState(initialPrompt ?? "");
  const [saveMode, setSaveMode] = useState<SaveMode>(initialSaveMode);
  const [showHistory, setShowHistory] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { data: person } = usePerson(personId);
  const { data: conversation, isLoading: loadingConversation } = useConversation(conversationId);
  const { data: ai } = useAIStatus();
  const { data: suggested } = useChatSuggestions(personId);
  const streaming = messages.some((m) => m.streaming);
  const aiOff = Boolean(ai && !ai.ready);
  const [warm, setWarm] = useState<AIWarmup | null>(null);

  // Começa a carregar o modelo assim que o chat abre: quando a mensagem sair, a IA já está pronta.
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let tries = 0;
    const check = () => {
      api.post<AIWarmup>("/ai/warmup")
        .then((result) => {
          if (!alive) return;
          setWarm(result);
          if (result.loading && tries++ < 45) timer = window.setTimeout(check, 4000);
        })
        .catch(() => {});
    };
    check();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  // Carrega o histórico ao abrir uma conversa existente.
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (conversation && loadedRef.current !== conversation.id && !streaming) {
      loadedRef.current = conversation.id;
      setMessages(conversation.messages.map((m: ChatMessage) => ({ role: m.role, content: m.content, facts: m.context, meta: m.meta })));
      setPersonId(conversation.entity_id ?? undefined);
    }
  }, [conversation, streaming]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const selectConversation = (id: string | null) => {
    abortRef.current?.abort();
    abortRef.current = null;
    loadedRef.current = null;
    setConversationId(id);
    setMessages([]);
    setShowHistory(false);
    if (!id) setPersonId(undefined);
    onConversationChange?.(id);
  };

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || streaming || abortRef.current) return;
    setInput("");
    const controller = new AbortController();
    abortRef.current = controller;
    setMessages((m) => [...m, { role: "user", content: message, facts: null }, { role: "assistant", content: "", facts: null, streaming: true }]);
    const patchLast = (fn: (m: LiveMessage) => LiveMessage) => {
      if (abortRef.current !== controller) return;
      setMessages((all) => {
        if (all.length === 0) return all;
        const next = [...all];
        next[next.length - 1] = fn(next[next.length - 1]);
        return next;
      });
    };

    await streamChat(
      { message, conversation_id: conversationId, person_id: conversationId ? undefined : personId, save_mode: saveMode },
      {
        onStatus: ({ message: status, detail }) => patchLast((m) => ({ ...m, status, detail })),
        onAI: (info) => {
          patchLast((m) => ({ ...m, ai: info }));
          setWarm({ ai: info.kind, model: info.model, loaded: info.loaded !== false, loading: info.loaded === false, error: null });
        },
        onMeta: ({ conversation_id, facts }) => {
          if (abortRef.current !== controller) return;
          if (conversation_id !== conversationId) {
            loadedRef.current = conversation_id;
            setConversationId(conversation_id);
            onConversationChange?.(conversation_id);
          }
          patchLast((m) => ({ ...m, facts }));
        },
        onToken: (t) => patchLast((m) => ({ ...m, content: m.content + t })),
        onDone: ({ data_changed, meta }) => {
          patchLast((m) => ({ ...m, streaming: false, meta: meta ?? null }));
          if (meta) setWarm({ ai: meta.ai, model: meta.model, loaded: true, loading: false, error: null });
          if (data_changed) void invalidateData();
        },
        onError: (e) => patchLast((m) => ({ ...m, streaming: false, error: e.message })),
      },
      controller.signal,
    );
    patchLast((m) => ({ ...m, streaming: false, stopped: controller.signal.aborted }));
    if (abortRef.current === controller) abortRef.current = null;
    client.invalidateQueries({ queryKey: keys.conversations });
    inputRef.current?.focus();
  };

  // Pergunta inicial (ex.: "Perguntar à IA" no perfil) é enviada automaticamente uma vez.
  const sentInitial = useRef(false);
  useEffect(() => {
    if (initialPrompt && !sentInitial.current && !initialConversationId) {
      sentInitial.current = true;
      send(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const deleteConversation = async () => {
    if (!conversationId) return;
    await api.delete(`/ai/conversations/${conversationId}`);
    client.invalidateQueries({ queryKey: keys.conversations });
    selectConversation(null);
  };

  // Sugestões vêm do servidor (aniversários, prazos, hábitos, decisões…); as fixas só cobrem a espera.
  const suggestions = suggested?.length
    ? suggested
    : person
      ? [`O que eu sei sobre ${person.name}?`, `Me recomenda um presente para ${person.name}`]
      : ["O que pede minha atenção hoje?", "Anota uma ideia que eu tive"];

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex items-center gap-2 px-4 h-14 shrink-0 border-b border-line-soft">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-[15.5px]">{conversation?.title ?? (person ? `Sobre ${person.name}` : "Nova conversa")}</p>
          {(person || warm?.ai) && (
            <p className="flex min-w-0 items-center gap-2 text-[12.5px] text-text-3">
              {person && (
                <span className="truncate">
                  Foco: <Link to={`/pessoas/${person.id}`} className="text-text-2 hover:underline">{person.name}</Link>
                </span>
              )}
              {warm?.ai && warm.model && <WarmBadge kind={warm.ai} model={warm.model} loading={warm.loading} />}
            </p>
          )}
        </div>
        {variant === "panel" && (
          <IconButton label="Conversas anteriores" size="sm" variant={showHistory ? "secondary" : "ghost"} onClick={() => setShowHistory((v) => !v)}>
            <History className="size-4" aria-hidden />
          </IconButton>
        )}
        {conversationId && (
          <IconButton label="Apagar esta conversa" size="sm" onClick={deleteConversation}>
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        )}
        <IconButton label="Nova conversa" size="sm" onClick={() => selectConversation(null)}>
          <Plus className="size-4" aria-hidden />
        </IconButton>
        {onClose && (
          <IconButton label="Fechar chat" size="sm" onClick={onClose}>
            <X className="size-4" aria-hidden />
          </IconButton>
        )}
      </div>

      <div className="shrink-0 border-b border-line-soft px-4 py-3">
        <label className="flex items-center gap-3 text-[13px] text-text-2">
          <span className="shrink-0">Ao registrar</span>
          <Select aria-label="Onde registrar as informações" value={saveMode} disabled={streaming} onChange={(e) => setSaveMode(e.target.value as SaveMode)} className="min-w-0 flex-1 !h-9 !text-[13px]">
            <option value="auto">Automático</option>
            <option value="profile">Só atualizar perfis (padrão)</option>
            <option value="memory">Registrar memória</option>
          </Select>
        </label>
        <p className="mt-1.5 text-[12.5px] text-text-3">
          {saveMode === "profile" ? "Adiciona detalhes e conexões, sem criar uma memória." : saveMode === "memory" ? "Salva o relato como memória e organiza os perfis." : "Detalhes vão para o perfil; acontecimentos viram memórias."}
        </p>
      </div>

      {showHistory && variant === "panel" ? (
        <ConversationList activeId={conversationId} onSelect={selectConversation} className="flex-1 overflow-y-auto p-2" />
      ) : (
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
          {loadingConversation && <Spinner />}
          {!loadingConversation && messages.length === 0 && (
            <div className="flex flex-col gap-4 pt-2">
              <p className="text-text-2 text-[15px] max-w-[52ch]">
                {saveMode === "profile"
                  ? "Conte um gosto, uma preferência, um cuidado ou uma conexão. A IA organiza as informações no perfil, sem criar uma memória. Você também pode consultar o que já registrou."
                  : "Conte sobre alguém ou um acontecimento: a IA organiza os perfis e suas memórias por aqui. Você também pode consultar o que já registrou, com as fontes de cada informação."}
              </p>
              {aiOff && (
                <div role="alert" className="rounded-ctl border border-danger/40 bg-danger-soft px-4 py-3 text-[14.5px]">
                  <p className="font-medium">{ai?.available ? "O modelo de IA não está instalado no servidor." : "A IA está desligada no servidor."}</p>
                  <p className="text-text-2 mt-0.5">
                    Abra o Ollama no computador do Constela e use{" "}
                    <Link to="/configuracoes" className="text-gold-fg underline">
                      Configurações → Testar conexão
                    </Link>
                    .
                  </p>
                </div>
              )}
              <SuggestionChips items={suggestions} disabled={aiOff} onPick={send} />
            </div>
          )}
          <ol className="flex flex-col gap-4">
            {messages.map((m, i) => (
              <li key={i} className={clsx("msg-in flex", m.role === "user" ? "justify-end" : "justify-start")}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] rounded-[14px] rounded-br-[4px] bg-surface-3 px-3.5 py-2 text-[15px] whitespace-pre-wrap">{m.content}</div>
                ) : (
                  <div className="max-w-[95%] text-[15px] leading-relaxed">
                    {m.content && <RichAnswer text={m.content} facts={m.facts ?? []} />}
                    {m.streaming && (
                      <div className={m.content ? "mt-3" : undefined}>
                        <AIProgress
                          label={m.content ? "A IA está escrevendo…" : m.status ?? "Aguardando a IA…"}
                          hint={m.content ? undefined : m.detail ?? "Sua mensagem foi enviada. Você pode interromper a resposta pelo botão abaixo."}
                          source={m.ai ? <AIName kind={m.ai.kind} label={m.ai.label} model={m.ai.model} /> : undefined}
                        />
                      </div>
                    )}
                    {!m.streaming && m.meta && <AnswerMeta meta={m.meta} />}
                    {m.stopped && <p role="status" className="mt-2 text-text-3 text-[14px]">Você interrompeu a resposta.</p>}
                    {m.error && <p role="alert" className="mt-1 text-danger text-[14px]">{m.error}</p>}
                    {!m.streaming && m.facts && m.facts.length > 1 && (
                      <details className="group mt-2 text-[13px] text-text-3">
                        <summary className="inline-flex items-center gap-1 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden">
                          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
                          {m.facts.length} fatos consultados
                        </summary>
                        <ul className="mt-1.5 flex flex-col gap-1">
                          {m.facts.map((f) => (
                            <li key={f.label}>
                              <span className="font-mono text-gold-fg">{f.label}</span> {f.text}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {i === messages.length - 1 && !m.streaming && !m.error && !m.stopped && m.meta?.suggestions?.length ? (
                      <SuggestionChips items={m.meta.suggestions} disabled={aiOff} onPick={send} className="mt-3" />
                    ) : null}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      <form
        className="shrink-0 border-t border-line-soft p-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:pb-3 flex items-end gap-2 bg-ground/60"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <label htmlFor={`chat-input-${variant}`} className="sr-only">
          Mensagem para a IA
        </label>
        <textarea
          id={`chat-input-${variant}`}
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={1}
          placeholder={person ? `Conte ou pergunte algo sobre ${person.name}…` : "Conte uma memória ou faça uma pergunta…"}
          className="flex-1 max-h-40 min-h-11 resize-none rounded-ctl border border-line bg-surface px-3 py-2.5 text-base sm:text-[15px] placeholder:text-text-3 focus:outline-none focus:border-gold-fg [field-sizing:content]"
          enterKeyHint="send"
        />
        {streaming ? (
          <IconButton label="Parar resposta" variant="secondary" onClick={() => abortRef.current?.abort()} className="h-11 w-11">
            <Square className="size-4" aria-hidden />
          </IconButton>
        ) : (
          <IconButton label="Enviar" type="submit" variant="primary" disabled={!input.trim() || aiOff} className="h-11 w-11">
            <Send className="size-4" aria-hidden />
          </IconButton>
        )}
      </form>
    </div>
  );
}

// ------------------------------------------------- qual IA, tempos e sugestões
const AI_ICON: Record<AIKind, typeof Zap> = { boost: Zap, normal: Cpu };

function AIName({ kind, label, model }: { kind: AIKind; label: string; model: string }) {
  const Icon = AI_ICON[kind];
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Icon className={clsx("size-3.5 shrink-0", kind === "boost" ? "text-gold-fg" : "text-text-3")} aria-hidden />
      <span className="shrink-0">{label}</span>
      <span aria-hidden="true">·</span>
      <span className="truncate font-mono text-[11.5px]">{model}</span>
    </span>
  );
}

/** Cabeçalho: qual IA vai atender e se o modelo ainda está sendo carregado. */
function WarmBadge({ kind, model, loading }: { kind: AIKind; model: string; loading: boolean }) {
  const label = kind === "boost" ? "Boost" : "IA Normal";
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={loading ? "Carregando o modelo na memória" : "Modelo pronto"}>
      <span
        aria-hidden="true"
        className={clsx("size-1.5 shrink-0 rounded-full", loading ? "bg-gold-fg animate-pulse motion-reduce:animate-none" : "bg-ok")}
      />
      <AIName kind={kind} label={label} model={model} />
      {loading && <span className="shrink-0">carregando…</span>}
    </span>
  );
}

/** Rodapé da resposta: quem respondeu, quanto tempo levou e a velocidade. */
function AnswerMeta({ meta }: { meta: ChatMeta }) {
  const details: string[] = [formatDuration(meta.total_ms)];
  if (meta.first_token_ms != null && meta.path !== "action" && meta.total_ms - meta.first_token_ms > 500) {
    details.push(`1ª palavra em ${formatDuration(meta.first_token_ms)}`);
  }
  if (meta.tokens_per_s) details.push(`${String(meta.tokens_per_s).replace(".", ",")} tok/s`);
  if (meta.load_ms && meta.load_ms >= 1000) details.push(`carregou o modelo em ${formatDuration(meta.load_ms)}`);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-text-3">
      <span className="sr-only">Respondido por</span>
      <AIName kind={meta.ai} label={meta.label} model={meta.model} />
      {details.map((d) => (
        <span key={d} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{d}</span>
        </span>
      ))}
    </p>
  );
}

function SuggestionChips({ items, onPick, disabled, className }: { items: string[]; onPick: (text: string) => void; disabled?: boolean; className?: string }) {
  return (
    <div className={clsx("flex flex-col items-start gap-2", className)}>
      {items.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          className="inline-flex items-start gap-2 rounded-ctl border border-line px-3 py-2 text-left text-[14.5px] text-text-2 hover:text-text hover:border-text-3 disabled:opacity-50 disabled:pointer-events-none"
        >
          <Sparkles className="mt-[3px] size-3.5 shrink-0 text-gold-fg" aria-hidden />
          {s}
        </button>
      ))}
    </div>
  );
}

export function ConversationList({ activeId, onSelect, className }: { activeId: string | null; onSelect: (id: string | null) => void; className?: string }) {
  const { data, isLoading } = useConversations();
  return (
    <div className={className}>
      {isLoading && <Spinner className="p-3" />}
      {data && data.length === 0 && <p className="p-3 text-[14px] text-text-3">Nenhuma conversa ainda.</p>}
      <ul className="flex flex-col gap-0.5">
        {data?.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onSelect(c.id)}
              aria-current={c.id === activeId}
              className={clsx("w-full text-left rounded-ctl px-3 py-2.5 hover:bg-surface-2", c.id === activeId && "bg-surface-2")}
            >
              <span className="block truncate text-[14.5px]">{c.title}</span>
              <span className="block text-[12.5px] text-text-3">
                {c.entity_name ? `${c.entity_name} · ` : ""}
                {relativeTime(c.updated_at)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" className="mt-2" onClick={() => onSelect(null)} icon={<Plus className="size-4" aria-hidden />}>
        Nova conversa
      </Button>
    </div>
  );
}

// ------------------------------------------------- resposta com citações
function RichAnswer({ text, facts }: { text: string; facts: ChatFact[] }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={i} className="flex flex-col gap-1 pl-4 list-disc marker:text-text-3">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ""), facts)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {inline(block, facts)}
          </p>
        );
      })}
    </div>
  );
}

function inline(text: string, facts: ChatFact[]): ReactNode[] {
  // Negrito (**x**) e citações [F3] / [F3, F4].
  const parts = text.split(/(\*\*[^*]+\*\*|\[F\d+(?:\s*,\s*F\d+)*\])/g);
  return parts.map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const cite = part.match(/^\[(F\d+(?:\s*,\s*F\d+)*)\]$/);
    if (cite) {
      return (
        <Fragment key={i}>
          {cite[1].split(/\s*,\s*/).map((label) => (
            <Citation key={label} label={label} fact={facts.find((f) => f.label === label)} />
          ))}
        </Fragment>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Citation({ label, fact }: { label: string; fact?: ChatFact }) {
  if (!fact) return <span className="font-mono text-[11px] text-text-3 align-super">{label}</span>;
  return (
    <Popover.Root>
      <Popover.Trigger
        className="mx-0.5 inline-flex items-center rounded-[5px] border border-gold-fg/50 px-1 font-mono text-[11px] leading-[18px] text-gold-fg align-[1px] hover:bg-gold-soft"
        aria-label={`Fonte ${label}: ${fact.text}`}
      >
        {label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-[60] max-w-xs rounded-ctl border border-line bg-surface p-3 text-[14px] shadow-float">
          <p className="catalog mb-1">Fato {label}</p>
          <p>{fact.text}</p>
          <Popover.Arrow className="fill-[var(--line)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
