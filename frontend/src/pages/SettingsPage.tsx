import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Download, HardDriveDownload, Monitor, Moon, RefreshCw, Smartphone, Sun, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GoogleCalendarSettings } from "../components/GoogleCalendarSettings";
import { ConfirmDialog, useToast } from "../components/overlays";
import { Button, Checkbox, ErrorState, Field, Input, PageHeader, Panel, Select, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { formatBytes, formatDateTime, relativeTime } from "../lib/format";
import { keys, useAISettings, useAIStatus, useBackups, useDashboard, useInvalidateData, useSemanticStatus, useSessions } from "../lib/hooks";
import { useTheme, type ThemeChoice } from "../lib/theme";
import type { AISettings, BackupInfo, SemanticStatus } from "../lib/types";

function Section({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Panel className="p-4 sm:p-6" aria-labelledby={id}>
      <h2 id={id} className="text-[18px] font-semibold">
        {title}
      </h2>
      {description && <p className="text-text-2 text-[14.5px] mt-1 max-w-[65ch]">{description}</p>}
      <div className="mt-5">{children}</div>
    </Panel>
  );
}

export function SettingsPage() {
  return (
    <div className="stagger max-w-[860px] flex flex-col gap-5">
      <PageHeader title="Configurações" />
      <Appearance />
      <AISection />
      <SemanticSection />
      <Section
        id="s-google"
        title="Google Agenda"
        description="Opcional. Os blocos de estudo que você planejar viram eventos, e seus compromissos aparecem no Painel e ficam fora do plano."
      >
        <GoogleCalendarSettings />
      </Section>
      <InstallSection />
      <SecuritySection />
      <DataSection />
    </div>
  );
}

// ---------------------------------------------------------------- aparência
function Appearance() {
  const { choice, setChoice } = useTheme();
  const options: { value: ThemeChoice; label: string; icon: ReactNode }[] = [
    { value: "dark", label: "Noturno", icon: <Moon className="size-4" aria-hidden /> },
    { value: "light", label: "Impresso", icon: <Sun className="size-4" aria-hidden /> },
    { value: "system", label: "Do sistema", icon: <Monitor className="size-4" aria-hidden /> },
  ];
  return (
    <Section id="s-look" title="Aparência" description="O modo noturno é o padrão. O modo impresso lembra um atlas celeste em papel.">
      <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2 max-w-md">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name="theme" className="peer sr-only" checked={choice === o.value} onChange={() => setChoice(o.value)} />
            <span className="flex h-11 items-center justify-center gap-2 rounded-ctl border border-line text-[14.5px] cursor-pointer peer-checked:border-gold-fg peer-checked:bg-gold-soft peer-focus-visible:outline-2 peer-focus-visible:outline-gold-fg">
              {o.icon}
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------- IA
function AISection() {
  const status = useAIStatus();
  const settings = useAISettings();
  const client = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<AISettings | null>(null);
  useEffect(() => {
    if (settings.data) setDraft(settings.data);
  }, [settings.data]);

  const saved = (value: AISettings, message: string) => {
    client.setQueryData(keys.aiSettings, value);
    client.invalidateQueries({ queryKey: keys.aiStatus });
    toast({ title: message });
  };
  const save = useMutation({
    mutationFn: (body: AISettings) => api.put<AISettings>("/ai/settings", body),
    onSuccess: (value) => saved(value, "Configurações da IA salvas"),
  });
  // O liga/desliga do Boost salva na hora, sem passar pelo formulário.
  const toggleBoost = useMutation({
    mutationFn: (enabled: boolean) => api.put<AISettings>("/ai/settings", { ...settings.data, boost_enabled: enabled }),
    onSuccess: (value) => {
      saved(value, value.boost_enabled ? "Boost ligado" : "Boost desligado: usando a IA normal");
      setDraft((d) => (d ? { ...d, boost_enabled: value.boost_enabled } : d));
    },
  });

  const s = status.data;
  const set = <K extends keyof AISettings>(key: K, value: AISettings[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const boostConfigured = Boolean(settings.data?.boost_url);

  return (
    <Section
      id="s-ai"
      title="Inteligência artificial"
      description="Duas IAs no Ollama: a Normal fica sempre disponível (ex.: o homelab) e o Boost é a mais rápida (ex.: a GPU do PC). Com o Boost ligado e respondendo, ele atende; se o PC estiver desligado, a Normal assume sozinha. Os celulares só conversam com a API, nunca com o modelo."
    >
      <div className="rounded-ctl border border-line-soft mb-5 divide-y divide-line-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <p className="text-[14.5px]" aria-live="polite">
            {status.isFetching && !s ? (
              <span className="text-text-3">Verificando…</span>
            ) : s?.active === "boost" ? (
              <>
                Atendendo agora: <span className="font-semibold text-gold-fg">⚡ Boost</span>
              </>
            ) : s?.active === "normal" ? (
              <>
                Atendendo agora: <span className="font-semibold">Normal</span>
              </>
            ) : (
              <span className="text-danger">Nenhuma IA disponível agora</span>
            )}
          </p>
          <Button size="sm" variant="ghost" onClick={() => status.refetch()} loading={status.isFetching} icon={<RefreshCw className="size-3.5" aria-hidden />}>
            Testar conexão
          </Button>
        </div>
        <AIRow
          label="⚡ Boost"
          active={s?.active === "boost"}
          configured={boostConfigured}
          state={!s?.boost_url ? "none" : !s.boost_enabled ? "off" : s.boost_available && s.boost_model_installed ? "ok" : "error"}
          model={s?.boost_model ?? settings.data?.boost_model ?? null}
          url={s?.boost_url ?? null}
          error={s?.boost_available === false ? "PC desligado ou Ollama fechado" : s?.boost_error ?? null}
          action={
            boostConfigured && (
              <label className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.data?.boost_enabled ?? true}
                  disabled={toggleBoost.isPending}
                  onChange={(e) => toggleBoost.mutate(e.target.checked)}
                  className="size-4 accent-[var(--gold-fg)]"
                />
                {settings.data?.boost_enabled ? "Ligado" : "Desligado"}
              </label>
            )
          }
        />
        <AIRow
          label="Normal"
          active={s?.active === "normal"}
          configured
          state={!s ? "none" : s.available && s.model_installed ? "ok" : "error"}
          model={s?.model ?? settings.data?.model ?? null}
          url={s?.ollama_url ?? null}
          error={s && !(s.available && s.model_installed) ? s.error : null}
        />
      </div>

      {settings.error && <ErrorState error={settings.error} />}
      {!draft ? (
        <Spinner />
      ) : (
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft);
          }}
        >
          <fieldset className="sm:col-span-2 grid gap-4 sm:grid-cols-2 rounded-ctl border border-line-soft px-4 pt-2 pb-4">
            <legend className="px-1 text-[14px] font-semibold text-gold-fg">⚡ Boost (opcional, o mais rápido)</legend>
            <Field label="Endereço do Boost" hint="Ex.: http://127.0.0.1:11434 se o Constela roda no próprio PC. Vazio = sem Boost.">
              {(id) => <Input id={id} value={draft.boost_url ?? ""} onChange={(e) => set("boost_url", e.target.value || null)} placeholder="http://…:11434" className="tabular" />}
            </Field>
            <Field label="Modelo do Boost" hint={s?.boost_models.length ? "Modelos instalados no Boost." : "Ex.: qwen3.5:9b"}>
              {(id) => <ModelPicker id={id} value={draft.boost_model ?? ""} models={s?.boost_models ?? []} onChange={(v) => set("boost_model", v || null)} placeholder={draft.model} />}
            </Field>
          </fieldset>

          <fieldset className="sm:col-span-2 grid gap-4 sm:grid-cols-2 rounded-ctl border border-line-soft px-4 pt-2 pb-4">
            <legend className="px-1 text-[14px] font-semibold">Normal (sempre disponível)</legend>
            <Field label="Endereço da Normal">{(id) => <Input id={id} value={draft.ollama_url} onChange={(e) => set("ollama_url", e.target.value)} className="tabular" />}</Field>
            <Field label="Modelo da Normal" hint={s?.models.length ? "Modelos instalados na Normal." : "Ex.: qwen3:4b (instale com: ollama pull qwen3:4b)"}>
              {(id) => <ModelPicker id={id} value={draft.model} models={s?.models ?? []} onChange={(v) => set("model", v)} />}
            </Field>
            <Field label="Threads do processador" hint="Só para a Normal (o Boost usa a GPU). Vazio = automático.">
              {(id) => (
                <Input id={id} inputMode="numeric" value={draft.num_thread ?? ""} onChange={(e) => set("num_thread", e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null)} className="tabular" />
              )}
            </Field>
          </fieldset>

          <Field label="Contexto (tokens)" hint="Mais contexto = mais memórias por pergunta, porém mais lento e mais memória.">
            {(id) => (
              <Select id={id} value={draft.num_ctx} onChange={(e) => set("num_ctx", Number(e.target.value))}>
                {[2048, 4096, 6144, 8192].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Temperatura" hint="Baixa = respostas mais fiéis aos dados.">
            {(id) => <Input id={id} type="number" min={0} max={1.5} step={0.1} value={draft.temperature} onChange={(e) => set("temperature", Number(e.target.value))} className="tabular" />}
          </Field>
          <Field label="Tempo limite (segundos)">
            {(id) => <Input id={id} type="number" min={10} max={3600} value={draft.request_timeout} onChange={(e) => set("request_timeout", Number(e.target.value))} className="tabular" />}
          </Field>
          <div className="sm:col-span-2 flex flex-col gap-3">
            <Checkbox checked={draft.think} onChange={(v) => set("think", v)} label="Modo de raciocínio do Qwen (mais preciso em perguntas difíceis, bem mais lento)" />
            <Checkbox
              checked={draft.allow_remote}
              onChange={(v) => set("allow_remote", v)}
              label="Permitir Ollama em outro computador (autoriza enviar trechos das suas memórias para esses endereços)"
            />
          </div>
          {save.error && <p className="sm:col-span-2 text-danger text-[14.5px]">{save.error.message}</p>}
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" loading={save.isPending}>
              Salvar configurações da IA
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

function AIRow({ label, active, configured, state, model, url, error, action }: {
  label: string;
  active: boolean;
  configured: boolean;
  state: "ok" | "off" | "error" | "none";
  model: string | null;
  url: string | null;
  error: string | null;
  action?: ReactNode;
}) {
  const stateLabel = { ok: "pronto", off: "desligado", error: "indisponível", none: configured ? "verificando…" : "não configurado" }[state];
  return (
    <div className={clsx("flex flex-wrap items-center gap-3 px-4 py-3", active && "bg-surface-2")}>
      <span className={clsx("size-2.5 rounded-full shrink-0", state === "ok" ? "bg-ok" : state === "error" ? "bg-danger" : "bg-text-3")} aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="text-[14.5px]">
          <span className="font-semibold">{label}</span>
          {model && configured && <span className="text-text-2"> · {model}</span>}
          <span className="text-text-3"> · {stateLabel}</span>
        </p>
        {url && <p className="tabular text-[12.5px] text-text-3 truncate">{url}</p>}
        {error && state === "error" && <p className="text-[12.5px] text-danger">{error}</p>}
      </div>
      {action}
    </div>
  );
}

function ModelPicker({ id, value, models, onChange, placeholder }: { id: string; value: string; models: string[]; onChange: (value: string) => void; placeholder?: string }) {
  if (!models.length) return <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />;
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {value && !models.includes(value) && <option value={value}>{value} (não instalado)</option>}
      {!value && <option value="">{placeholder ? `Mesmo da Normal (${placeholder})` : "Escolha um modelo"}</option>}
      {models.map((m) => (
        <option key={m} value={m}>
          {m}
        </option>
      ))}
    </Select>
  );
}

// ------------------------------------------------------ busca semântica
function SemanticSection() {
  const status = useSemanticStatus();
  const settings = useAISettings();
  const ai = useAIStatus();
  const client = useQueryClient();
  const toast = useToast();
  const [model, setModel] = useState("");
  useEffect(() => {
    if (settings.data) setModel(settings.data.embed_model);
  }, [settings.data]);

  const saveSettings = useMutation({
    mutationFn: (changes: Partial<AISettings>) => api.put<AISettings>("/ai/settings", { ...settings.data, ...changes }),
    onSuccess: (saved) => {
      client.setQueryData(keys.aiSettings, saved);
      client.invalidateQueries({ queryKey: keys.semanticStatus });
      toast({ title: "Busca por significado atualizada" });
    },
  });
  const reindex = useMutation({
    mutationFn: (rebuild: boolean) => api.post<SemanticStatus>(`/semantic/reindex${rebuild ? "?rebuild=true" : ""}`),
    onSuccess: (data) => client.setQueryData(keys.semanticStatus, data),
  });

  const s = status.data;
  const enabled = settings.data?.semantic_enabled ?? true;
  const percent = s && s.total ? Math.round((s.indexed / s.total) * 100) : 0;
  const installed = ai.data?.models ?? [];

  return (
    <Section
      id="s-semantic"
      title="Busca por significado"
      description="Encontra notas, memórias e entradas do diário pelo assunto, mesmo sem as mesmas palavras (“mudar de emprego” acha “trocar de área”). Os vetores são gerados pelo Ollama neste computador e ficam no seu banco."
    >
      {status.error && <ErrorState error={status.error} />}
      {s && (
        <div className="flex flex-col gap-4">
          <div className="rounded-ctl border border-line-soft px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className={clsx("size-2.5 rounded-full", !enabled ? "bg-text-3" : s.model_installed ? "bg-ok" : "bg-danger")} aria-hidden />
              <p className="flex-1 min-w-0 text-[14.5px]">
                {!enabled ? (
                  "Desativada: o Constela usa só a busca por palavras."
                ) : s.model_installed ? (
                  <>
                    <span className="tabular">{s.indexed}</span> de <span className="tabular">{s.total}</span> itens indexados com <span className="font-medium">{s.model}</span>
                    {s.running && <span className="text-text-3"> · indexando…</span>}
                  </>
                ) : (
                  <span className="text-danger">
                    Modelo “{s.model}” não instalado. No computador do servidor, execute: <code className="font-mono text-[13px]">ollama pull {s.model}</code>
                  </span>
                )}
              </p>
            </div>
            {enabled && s.model_installed && (
              <div className="mt-3 h-1.5 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Cobertura do índice">
                <div className="h-full bg-gold transition-[width] duration-500" style={{ width: `${percent}%` }} />
              </div>
            )}
            {Object.keys(s.by_type).length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-text-3">
                {Object.entries(s.by_type).map(([type, c]) => (
                  <li key={type} className="tabular">
                    {c.label}: {c.indexed}/{c.total}
                  </li>
                ))}
              </ul>
            )}
            {s.last_error && s.model_installed && <p className="mt-2 text-[13.5px] text-danger">{s.last_error}</p>}
            {s.last_run && <p className="mt-1 text-[12.5px] text-text-3">Última rodada {relativeTime(s.last_run)}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] items-end">
            <Field label="Modelo de embeddings" hint="Recomendado: nomic-embed-text (leve, ótimo em CPU) ou bge-m3 (multilíngue, mais pesado). Ao trocar, reconstrua o índice.">
              {(id) =>
                installed.length ? (
                  <Select id={id} value={model} onChange={(e) => setModel(e.target.value)}>
                    {!installed.some((m) => m === model || m === `${model}:latest`) && <option value={model}>{model} (não instalado)</option>}
                    {installed.map((m) => (
                      <option key={m} value={m.replace(/:latest$/, "")}>
                        {m}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} />
                )
              }
            </Field>
            <Button onClick={() => saveSettings.mutate({ embed_model: model })} disabled={!settings.data || model === settings.data.embed_model} loading={saveSettings.isPending}>
              Usar este modelo
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Checkbox checked={enabled} onChange={(v) => saveSettings.mutate({ semantic_enabled: v })} label="Ativar busca por significado" className="mr-auto" />
            <Button size="sm" onClick={() => reindex.mutate(false)} disabled={!enabled || !s.model_installed || s.running} loading={reindex.isPending} icon={<RefreshCw className="size-3.5" aria-hidden />}>
              Indexar agora
            </Button>
            <Button size="sm" variant="ghost" onClick={() => reindex.mutate(true)} disabled={!enabled || !s.model_installed || s.running}>
              Reconstruir índice
            </Button>
          </div>
          {(saveSettings.error || reindex.error) && <p className="text-danger text-[14px]">{(saveSettings.error ?? reindex.error)?.message}</p>}
        </div>
      )}
      {!s && !status.error && <Spinner />}
    </Section>
  );
}

// --------------------------------------------------------------- instalar
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

function InstallSection() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const standalone = typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches;
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return (
    <Section id="s-install" title="Instalar como app" description="Adicione o Constela à tela inicial do celular ou ao computador. Ele abre em janela própria, como um aplicativo.">
      {standalone ? (
        <p className="text-[15px] text-ok">O Constela já está instalado neste dispositivo.</p>
      ) : promptEvent ? (
        <Button variant="primary" onClick={() => promptEvent.prompt()} icon={<Smartphone className="size-4" aria-hidden />}>
          Instalar o Constela
        </Button>
      ) : (
        <ul className="text-[14.5px] text-text-2 flex flex-col gap-1.5 list-disc pl-5 max-w-[65ch]">
          {ios ? (
            <li>No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.</li>
          ) : (
            <>
              <li>Android (Chrome): menu ⋮ → “Instalar app” ou “Adicionar à tela inicial”.</li>
              <li>iPhone (Safari): Compartilhar → “Adicionar à Tela de Início”.</li>
              <li>Computador (Chrome/Edge): ícone de instalação na barra de endereço.</li>
            </>
          )}
          <li className="text-text-3">
            Pela rede local sem HTTPS, alguns navegadores só oferecem “Adicionar à tela inicial” (atalho). Para instalação completa, use o acesso com HTTPS descrito no README.
          </li>
        </ul>
      )}
      <p className="mt-4 text-[13.5px] text-text-3">
        Endereço atual: <span className="tabular text-text-2">{window.location.origin}</span>
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------- segurança
function SecuritySection() {
  const sessions = useSessions();
  const client = useQueryClient();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const change = useMutation({
    mutationFn: () => api.post("/auth/password", { current_password: current, new_password: next }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      client.invalidateQueries({ queryKey: keys.sessions });
      toast({ title: "Senha alterada", description: "Os outros dispositivos precisarão entrar de novo." });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.sessions }),
  });

  return (
    <Section id="s-sec" title="Segurança" description="Senha armazenada com hash scrypt. Cada dispositivo tem sua própria sessão, que você pode encerrar a qualquer momento.">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end"
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate();
        }}
      >
        <Field label="Senha atual">{(id) => <Input id={id} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />}</Field>
        <Field label="Nova senha">{(id) => <Input id={id} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />}</Field>
        <Button type="submit" loading={change.isPending} className="h-11">
          Alterar senha
        </Button>
      </form>
      {change.error && <p className="mt-2 text-danger text-[14.5px]">{change.error.message}</p>}

      <h3 className="catalog mt-7 mb-2">Dispositivos conectados</h3>
      {sessions.isLoading && <Spinner />}
      <ul className="flex flex-col">
        {sessions.data?.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-3 border-b border-line-soft last:border-0">
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] truncate">
                {describeAgent(s.user_agent)}
                {s.current && <span className="ml-2 text-[12.5px] text-ok">este dispositivo</span>}
              </p>
              <p className="text-[12.5px] text-text-3 tabular">
                {s.ip ?? "IP desconhecido"} · ativo {relativeTime(s.last_seen_at)}
              </p>
            </div>
            {!s.current && (
              <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>
                Encerrar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function describeAgent(agent: string | null): string {
  if (!agent) return "Dispositivo desconhecido";
  const os = /android/i.test(agent) ? "Android" : /iphone|ipad/i.test(agent) ? "iPhone/iPad" : /windows/i.test(agent) ? "Windows" : /mac os/i.test(agent) ? "macOS" : /linux/i.test(agent) ? "Linux" : "";
  const browser = /edg\//i.test(agent) ? "Edge" : /firefox/i.test(agent) ? "Firefox" : /chrome/i.test(agent) ? "Chrome" : /safari/i.test(agent) ? "Safari" : "Navegador";
  return os ? `${browser} · ${os}` : browser;
}

// --------------------------------------------------------------------- dados
function DataSection() {
  const backups = useBackups();
  const { data: dashboard } = useDashboard();
  const client = useQueryClient();
  const invalidate = useInvalidateData();
  const toast = useToast();
  const uploadRef = useRef<HTMLInputElement>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null);
  const [demoClearOpen, setDemoClearOpen] = useState(false);

  const refreshBackups = () => client.invalidateQueries({ queryKey: keys.backups });
  const create = useMutation({ mutationFn: () => api.post<BackupInfo>("/backups"), onSuccess: () => (refreshBackups(), toast({ title: "Backup criado" })) });
  const remove = useMutation({ mutationFn: (name: string) => api.delete(`/backups/${name}`), onSuccess: refreshBackups });
  const restore = useMutation({
    mutationFn: (name: string) => api.post(`/backups/${name}/restore`),
    onSuccess: async () => {
      setRestoreTarget(null);
      await client.invalidateQueries();
      toast({ title: "Backup restaurado", description: "Um backup do estado anterior foi guardado por segurança." });
    },
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.post<BackupInfo>("/backups/upload", form);
    },
    onSuccess: (info) => (refreshBackups(), toast({ title: "Backup enviado", description: `Use “Restaurar” em ${info.name} para aplicá-lo.` })),
    onError: (e: Error) => toast({ title: "Arquivo recusado", description: e.message, tone: "error" }),
  });
  const loadDemo = useMutation({ mutationFn: () => api.post("/demo"), onSuccess: () => (invalidate(), toast({ title: "Dados de demonstração carregados" })) });
  const clearDemo = useMutation({
    mutationFn: () => api.delete("/demo"),
    onSuccess: () => (setDemoClearOpen(false), invalidate(), toast({ title: "Dados de demonstração removidos" })),
  });

  return (
    <Section
      id="s-data"
      title="Dados e backups"
      description="Backups incluem o banco e as fotos. Um backup automático é feito a cada 24 horas no servidor. Guarde cópias fora do computador de vez em quando."
    >
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => create.mutate()} loading={create.isPending} icon={<HardDriveDownload className="size-4" aria-hidden />}>
          Criar backup agora
        </Button>
        <Button onClick={() => uploadRef.current?.click()} loading={upload.isPending} icon={<Upload className="size-4" aria-hidden />}>
          Enviar backup
        </Button>
        <a href="/api/export" className="inline-flex h-10 items-center gap-2 rounded-ctl border border-line bg-surface-2 px-4 text-[15px] hover:bg-surface-3" download>
          <Download className="size-4" aria-hidden /> Exportar JSON
        </a>
        <input
          ref={uploadRef}
          type="file"
          accept=".zip,application/zip"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload.mutate(file);
            e.target.value = "";
          }}
        />
      </div>

      {backups.error && <ErrorState error={backups.error} className="mt-4" />}
      <ul className="mt-4 flex flex-col">
        {backups.data?.length === 0 && <li className="text-text-3 text-[14.5px]">Nenhum backup ainda.</li>}
        {backups.data?.map((b) => (
          <li key={b.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 border-b border-line-soft last:border-0">
            <div className="min-w-0 flex-1">
              <p className="tabular text-[13.5px] truncate">{b.name}</p>
              <p className="text-[12.5px] text-text-3">
                {formatDateTime(b.created_at)} · {formatBytes(b.size)}
                {b.automatic && " · automático"}
              </p>
            </div>
            <a href={`/api/backups/${b.name}/download`} className="inline-flex h-8 items-center rounded-ctl px-3 text-[13.5px] text-text-2 hover:text-text hover:bg-surface-2" download>
              Baixar
            </a>
            <Button size="sm" variant="ghost" onClick={() => setRestoreTarget(b)}>
              Restaurar
            </Button>
            <button type="button" onClick={() => remove.mutate(b.name)} className="grid size-8 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-surface-2" aria-label={`Excluir backup ${b.name}`}>
              <Trash2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <h3 className="catalog mt-7 mb-2">Dados de demonstração</h3>
      <p className="text-[14.5px] text-text-2 mb-3 max-w-[65ch]">
        Pessoas e memórias fictícias, marcadas como “Demonstração”, para explorar o app. Elas nunca se misturam com seus dados reais e saem com um clique.
      </p>
      {dashboard?.has_demo_data ? (
        <Button variant="danger" onClick={() => setDemoClearOpen(true)}>
          Remover dados de demonstração
        </Button>
      ) : (
        <Button onClick={() => loadDemo.mutate()} loading={loadDemo.isPending}>
          Carregar dados de demonstração
        </Button>
      )}

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => !open && setRestoreTarget(null)}
        title="Restaurar este backup?"
        description={
          <>
            Todos os dados atuais serão substituídos pelo conteúdo de <span className="tabular">{restoreTarget?.name}</span>. Antes disso, um backup do estado atual é criado automaticamente. Sua conta e suas sessões são mantidas.
          </>
        }
        confirmLabel="Restaurar"
        loading={restore.isPending}
        onConfirm={() => restoreTarget && restore.mutate(restoreTarget.name)}
      >
        {restore.error && <p className="mt-3 text-danger text-[14px]">{restore.error.message}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={demoClearOpen}
        onOpenChange={setDemoClearOpen}
        title="Remover os dados de demonstração?"
        description="Só as pessoas e memórias marcadas como demonstração serão apagadas. Seus dados reais não são afetados."
        confirmLabel="Remover"
        loading={clearDemo.isPending}
        onConfirm={() => clearDemo.mutate()}
      />
    </Section>
  );
}
