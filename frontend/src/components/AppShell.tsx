import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  BookOpen,
  CalendarRange,
  CircleUserRound,
  FolderKanban,
  Goal,
  GraduationCap,
  House,
  Inbox,
  LogOut,
  Menu,
  MessageCircle,
  NotebookPen,
  Orbit,
  PanelRightClose,
  Plus,
  Scale,
  Search,
  Settings,
  Signpost,
  StickyNote,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../lib/api";
import { useAIStatus, useAuthStatus, useDashboard, useInboxCount, useIsDesktop } from "../lib/hooks";
import { AppActionsContext, type AppActions, type CaptureOptions } from "./app-context";
import { ChatPanel } from "./ChatPanel";
import { CommandSearch } from "./CommandSearch";
import { ConstellationBurst } from "./ConstellationBurst";
import { TimerPill } from "./FocusTimer";
import { MemoryCapture } from "./MemoryCapture";
import { PageEnter } from "./PageEnter";
import { Sheet } from "./overlays";
import { IconButton } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: "review" | "inbox";
}

// Grupos da navegação: pessoas (o núcleo original), o segundo cérebro e o desenvolvimento pessoal.
const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [{ to: "/", label: "Painel", icon: House, end: true }] },
  {
    label: "Pessoas",
    items: [
      { to: "/pessoas", label: "Pessoas", icon: Users },
      { to: "/memorias", label: "Memórias", icon: BookOpen },
      { to: "/mapa", label: "Mapa do céu", icon: Orbit },
    ],
  },
  {
    label: "Segundo cérebro",
    items: [
      { to: "/entrada", label: "Caixa de entrada", icon: Inbox, badge: "inbox" },
      { to: "/notas", label: "Notas", icon: StickyNote },
      { to: "/projetos", label: "Projetos e tarefas", icon: FolderKanban },
    ],
  },
  {
    label: "Você",
    items: [
      { to: "/eu", label: "Eu", icon: CircleUserRound },
      { to: "/diario", label: "Diário", icon: NotebookPen },
      { to: "/metas", label: "Metas e hábitos", icon: Goal },
      { to: "/estudos", label: "Estudos", icon: GraduationCap },
      { to: "/decisoes", label: "Decisões", icon: Signpost },
      { to: "/revisoes", label: "Revisões", icon: CalendarRange },
    ],
  },
  {
    label: null,
    items: [
      { to: "/chat", label: "Chat com IA", icon: MessageCircle },
      { to: "/revisar", label: "Revisar", icon: Scale, badge: "review" },
      { to: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

function Brand({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="size-7 shrink-0" aria-hidden>
        <g stroke="var(--friend)" strokeOpacity=".6" strokeWidth="2">
          <line x1="19" y1="22" x2="32" y2="35" />
          <line x1="40" y1="17" x2="32" y2="35" />
          <line x1="32" y1="35" x2="17" y2="45" />
          <line x1="32" y1="35" x2="47" y2="44" />
          <line x1="19" y1="22" x2="40" y2="17" />
        </g>
        <circle cx="19" cy="22" r="3.2" fill="var(--star)" />
        <circle cx="40" cy="17" r="2.6" fill="var(--star)" />
        <circle cx="32" cy="35" r="5.2" fill="var(--gold)" />
        <circle cx="17" cy="45" r="2.2" fill="var(--star)" />
        <circle cx="47" cy="44" r="3" fill="var(--star)" />
      </svg>
      <span className="leading-none">
        <span className="block text-[20px] font-semibold tracking-[-0.01em]">Constela</span>
        {!compact && <span className="catalog block mt-1 !text-[10px]">Segundo Cérebro</span>}
      </span>
    </span>
  );
}

function AIStatusDot() {
  const { data } = useAIStatus();
  if (!data) return null;
  const ok = data.ready;
  const boost = data.active === "boost";
  const label = boost ? `⚡ Boost · ${data.boost_model}` : `IA normal · ${data.model}`;
  return (
    <span
      className={clsx("inline-flex items-center gap-2 text-[13px]", boost ? "text-gold-fg" : "text-text-3")}
      title={ok ? `Atendendo: ${label}` : data.error ?? "IA indisponível"}
    >
      <span className={clsx("size-2 rounded-full", ok ? (boost ? "bg-gold" : "bg-ok") : "bg-danger")} aria-hidden />
      <span className="hidden xl:inline">{ok ? label : "IA indisponível"}</span>
      <span className="sr-only xl:hidden">{ok ? `IA pronta: ${label}` : "IA indisponível"}</span>
    </span>
  );
}

export function AppShell() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const { data: auth } = useAuthStatus();
  const { data: dashboard } = useDashboard();
  const reviewCount = (dashboard?.open_conflicts ?? 0) + (dashboard?.pending_extractions ?? 0);
  const { data: inbox } = useInboxCount();
  const inboxCount = inbox?.open ?? 0;

  const [capture, setCapture] = useState<{ open: boolean; options: CaptureOptions }>({ open: false, options: {} });
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [chat, setChat] = useState<{ open: boolean; personId?: string; prompt?: string; saveMode?: "auto" | "profile" | "memory"; key: number }>({ open: false, key: 0 });

  const actions: AppActions = useMemo(
    () => ({
      openCapture: (options = {}) => setCapture({ open: true, options }),
      openSearch: () => setSearchOpen(true),
      openChat: (options = {}) => {
        if (desktop) setChat((c) => ({ open: true, personId: options.personId, prompt: options.prompt, saveMode: options.saveMode, key: c.key + 1 }));
        else {
          const params = new URLSearchParams();
          if (options.personId) params.set("pessoa", options.personId);
          if (options.prompt) params.set("pergunta", options.prompt);
          if (options.saveMode) params.set("modo", options.saveMode);
          navigate(`/chat${params.size ? `?${params}` : ""}`);
        }
      },
    }),
    [desktop, navigate],
  );

  // Atalhos: Ctrl/⌘+K busca; "n" registra uma memória (fora de campos de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      const target = e.target as HTMLElement;
      const typing = target.closest("input, textarea, select, [contenteditable=true]");
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "n") {
        e.preventDefault();
        setCapture({ open: true, options: {} });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setMoreOpen(false), [location.pathname]);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      client.clear();
      await client.invalidateQueries({ queryKey: ["auth"] });
    }
  }, [client]);

  const onChatPage = location.pathname.startsWith("/chat");
  const chatPanelVisible = desktop && chat.open && !onChatPage;

  return (
    <AppActionsContext.Provider value={actions}>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:z-[80] focus:top-2 focus:left-2 focus:bg-gold focus:text-gold-ink focus:px-3 focus:py-2 focus:rounded-ctl">
        Pular para o conteúdo
      </a>
      <div className={clsx("min-h-dvh lg:grid", chatPanelVisible ? "lg:grid-cols-[240px_minmax(0,1fr)_400px]" : "lg:grid-cols-[240px_minmax(0,1fr)]")}>
        {/* Trilho lateral (computador) */}
        <aside className="hidden lg:flex sticky top-0 h-dvh flex-col bg-rail border-r border-line-soft px-3 py-5">
          <div className="px-2 mb-6">
            <Brand />
          </div>
          <button
            type="button"
            onClick={() => actions.openCapture()}
            className="mb-5 mx-1 flex h-11 items-center justify-center gap-2 rounded-ctl bg-gold text-gold-ink font-semibold hover:brightness-105"
          >
            <Plus className="size-[18px]" aria-hidden /> Registrar memória
            <kbd className="ml-1 rounded border border-gold-ink/25 px-1 font-mono text-[11px] opacity-70">N</kbd>
          </button>
          <nav aria-label="Principal" className="flex flex-col gap-0.5 overflow-y-auto -mx-1 px-1 min-h-0">
            {NAV_GROUPS.map((group, gi) => (
              <div key={gi} className={clsx("flex flex-col gap-0.5", gi > 0 && "mt-3")}>
                {group.label && <p className="catalog px-3 mb-1 !text-[10px]">{group.label}</p>}
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    viewTransition
                    className={({ isActive }) =>
                      clsx(
                        "flex items-center gap-3 rounded-ctl px-3 h-10 text-[15px] transition-colors",
                        isActive ? "bg-surface-2 text-text font-medium" : "text-text-2 hover:text-text hover:bg-surface",
                      )
                    }
                  >
                    <item.icon className="size-[18px] shrink-0" aria-hidden />
                    <span className="flex-1">{item.label}</span>
                    {item.badge === "review" && reviewCount > 0 && (
                      <span className="tabular text-[12px] rounded-full bg-gold-soft text-gold-fg px-2 py-px" aria-label={`${reviewCount} itens para revisar`}>
                        {reviewCount}
                      </span>
                    )}
                    {item.badge === "inbox" && inboxCount > 0 && (
                      <span className="tabular text-[12px] rounded-full bg-surface-3 text-text-2 px-2 py-px" aria-label={`${inboxCount} itens na caixa de entrada`}>
                        {inboxCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="mt-auto flex items-center justify-between gap-2 px-2 pt-4 border-t border-line-soft">
            <span className="text-[14px] text-text-2 truncate">{auth?.user?.username}</span>
            <IconButton label="Sair" size="sm" onClick={logout}>
              <LogOut className="size-4" aria-hidden />
            </IconButton>
          </div>
        </aside>

        <div className="min-w-0 flex flex-col">
          {/* Barra superior */}
          <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line-soft bg-ground/90 backdrop-blur-md px-4 lg:px-8 h-14 pt-[env(safe-area-inset-top)] box-content">
            <span className="lg:hidden">
              <Brand compact />
            </span>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="ml-auto lg:ml-0 hidden sm:flex h-10 w-full max-w-md items-center gap-2.5 rounded-ctl border border-line bg-surface px-3 text-text-3 hover:border-text-3 text-[15px]"
            >
              <Search className="size-4" aria-hidden />
              <span className="flex-1 text-left">Buscar pessoas, memórias e notas</span>
              <kbd className="font-mono text-[11px] border border-line rounded px-1.5">Ctrl K</kbd>
            </button>
            <IconButton label="Buscar" className="ml-auto sm:hidden" onClick={() => setSearchOpen(true)}>
              <Search className="size-5" aria-hidden />
            </IconButton>
            <TimerPill className="shrink-0" />
            <div className="hidden lg:flex ml-auto items-center gap-3">
              <AIStatusDot />
              {!onChatPage && (
                <IconButton
                  label={chat.open ? "Fechar chat" : "Abrir chat com a IA"}
                  variant={chat.open ? "secondary" : "ghost"}
                  onClick={() => setChat((c) => ({ ...c, open: !c.open, personId: undefined, prompt: undefined }))}
                >
                  {chat.open ? <PanelRightClose className="size-5" aria-hidden /> : <MessageCircle className="size-5" aria-hidden />}
                </IconButton>
              )}
            </div>
            <IconButton label="Mais opções" className="lg:hidden relative" onClick={() => setMoreOpen(true)}>
              <Menu className="size-5" aria-hidden />
              {reviewCount > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-gold" aria-hidden />}
            </IconButton>
          </header>

          <main id="conteudo" className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-5 lg:pt-7 pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-10">
            <PageEnter key={location.pathname}>
              <Outlet />
            </PageEnter>
          </main>
        </div>

        {chatPanelVisible && (
          <aside aria-label="Chat com a IA" className="hidden lg:flex sticky top-0 h-dvh flex-col border-l border-line-soft bg-rail">
            <ChatPanel key={chat.key} variant="panel" initialPersonId={chat.personId} initialPrompt={chat.prompt} initialSaveMode={chat.saveMode} onClose={() => setChat((c) => ({ ...c, open: false }))} />
          </aside>
        )}
      </div>

      {/* Navegação inferior (celular e tablet) */}
      <nav aria-label="Principal" hidden={onChatPage} className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-line-soft bg-rail/95 backdrop-blur-md safe-bottom">
        <div className="grid grid-cols-5 h-16 max-w-xl mx-auto">
          <BottomLink to="/" end icon={<House className="size-[22px]" aria-hidden />} label="Início" />
          <BottomLink to="/pessoas" icon={<Users className="size-[22px]" aria-hidden />} label="Pessoas" />
          <div className="grid place-items-center">
            <button
              type="button"
              onClick={() => actions.openCapture()}
              aria-label="Registrar memória"
              className="grid size-[52px] -mt-5 place-items-center rounded-full bg-gold text-gold-ink shadow-float active:scale-95 transition-transform"
            >
              <Plus className="size-7" aria-hidden />
            </button>
          </div>
          <BottomLink to="/diario" icon={<NotebookPen className="size-[22px]" aria-hidden />} label="Diário" />
          <BottomLink to="/chat" icon={<MessageCircle className="size-[22px]" aria-hidden />} label="Chat" />
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="Menu">
        <nav aria-label="Mais opções" className="flex flex-col">
          {NAV_GROUPS.map((group, gi) => (
            <div key={gi} className={clsx("flex flex-col", gi > 0 && "mt-2 pt-2 border-t border-line-soft")}>
              {group.label && <p className="catalog px-2 pt-1 pb-0.5 !text-[10px]">{group.label}</p>}
              {group.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} viewTransition className="flex items-center gap-3 h-12 px-2 rounded-ctl text-[16px] hover:bg-surface-2">
                  <item.icon className="size-5 text-text-2" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {item.badge === "review" && reviewCount > 0 && <span className="tabular text-[13px] rounded-full bg-gold-soft text-gold-fg px-2">{reviewCount}</span>}
                  {item.badge === "inbox" && inboxCount > 0 && <span className="tabular text-[13px] rounded-full bg-surface-3 text-text-2 px-2">{inboxCount}</span>}
                </NavLink>
              ))}
            </div>
          ))}
          <button type="button" onClick={logout} className="flex items-center gap-3 h-12 px-2 rounded-ctl text-[16px] text-left hover:bg-surface-2">
            <LogOut className="size-5 text-text-2" aria-hidden /> Sair ({auth?.user?.username})
          </button>
        </nav>
      </Sheet>

      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <ConstellationBurst />
      <MemoryCapture
        open={capture.open}
        options={capture.options}
        onOpenChange={(open) => setCapture((c) => ({ ...c, open }))}
      />
    </AppActionsContext.Provider>
  );
}

function BottomLink({ to, icon, label, end }: { to: string; icon: ReactNode; label: string; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      viewTransition
      className={({ isActive }) =>
        clsx("flex flex-col items-center justify-center gap-0.5 text-[11.5px] font-medium", isActive ? "text-gold-fg" : "text-text-3")
      }
    >
      {icon}
      {label}
    </NavLink>
  );
}
