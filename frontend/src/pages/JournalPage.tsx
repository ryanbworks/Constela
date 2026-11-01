import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Flame, Link2, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { LinkEditor, type LinkEditorHandle } from "../components/LinkEditor";
import { MoodChart } from "../components/MoodChart";
import { ConfirmDialog, useToast } from "../components/overlays";
import { TagInput } from "../components/TagInput";
import { Button, ErrorState, PageHeader, Panel, SectionTitle, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { ENERGY_LABELS, formatDay, MOOD_LABELS, plural, todayISO } from "../lib/format";
import { keys, useAIStatus, useInvalidateData, useJournal, useJournalEntry, useJournalPrompt, useJournalStats } from "../lib/hooks";
import { RichText } from "../lib/richtext";
import type { JournalEntry, JournalPrompt } from "../lib/types";

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function JournalPage() {
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const day = params.get("dia") && params.get("dia")! <= today ? params.get("dia")! : today;
  const setDay = (next: string) => setParams(next === today ? {} : { dia: next }, { replace: true });
  const stats = useJournalStats(30);
  const recent = useJournal({ limit: 12 });

  return (
    <div className="max-w-[1180px]">
      <PageHeader
        title="Diário"
        subtitle="Um lugar para pensar com calma. Só você lê; a IA só usa o que você escreveu, e cita a entrada quando usa."
        actions={
          stats.data && stats.data.streak > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 h-9 text-[14px]" title="Dias seguidos com entrada">
              <Flame className="size-4 text-gold-fg" aria-hidden />
              <span className="tabular">{plural(stats.data.streak, "dia seguido", "dias seguidos")}</span>
            </span>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <DayEditor key={day} day={day} today={today} onChangeDay={setDay} />
        <aside className="flex flex-col gap-5">
          <Panel className="p-4">
            <SectionTitle>Últimos 30 dias</SectionTitle>
            {stats.data ? <MoodChart stats={stats.data} onSelectDay={setDay} /> : <Skeleton className="h-36" />}
          </Panel>
          <Panel className="p-4">
            <SectionTitle>Entradas recentes</SectionTitle>
            {recent.data?.items.length ? (
              <ul className="flex flex-col">
                {recent.data.items.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setDay(entry.day)}
                      aria-current={entry.day === day ? "date" : undefined}
                      className={clsx("w-full text-left grid grid-cols-[52px_minmax(0,1fr)] gap-3 rounded-ctl -mx-2 px-2 py-2 hover:bg-surface-2", entry.day === day && "bg-surface-2")}
                    >
                      <span className="tabular text-[13px] text-text-3 pt-px">{formatDay(entry.day, false)}</span>
                      <span className="min-w-0 text-[14px] text-text-2 line-clamp-2">{entry.content.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? a) || (entry.mood ? `Humor: ${MOOD_LABELS[entry.mood]}` : "")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-3">Nenhuma entrada ainda.</p>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function DayEditor({ day, today, onChangeDay }: { day: string; today: string; onChangeDay: (day: string) => void }) {
  const entry = useJournalEntry(day);
  const prompt = useJournalPrompt(day);
  const { data: ai } = useAIStatus();
  const aiReady = Boolean(ai?.available && ai.model_installed);
  const [content, setContent] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [usedPrompt, setUsedPrompt] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState<JournalPrompt | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editor = useRef<LinkEditorHandle>(null);
  const invalidate = useInvalidateData();
  const client = useQueryClient();
  const toast = useToast();

  const load = (data: JournalEntry | null) => {
    setContent(data?.content ?? "");
    setMood(data?.mood ?? null);
    setEnergy(data?.energy ?? null);
    setTags(data?.tags ?? []);
    setUsedPrompt(data?.prompt ?? null);
  };
  useEffect(() => {
    if (entry.data !== undefined) {
      load(entry.data);
      setEditing(entry.data === null);
    }
  }, [entry.data]);

  const dirty = useMemo(() => {
    const e = entry.data;
    return (e?.content ?? "") !== content || (e?.mood ?? null) !== mood || (e?.energy ?? null) !== energy || JSON.stringify(e?.tags ?? []) !== JSON.stringify(tags) || (e?.prompt ?? null) !== usedPrompt;
  }, [entry.data, content, mood, energy, tags, usedPrompt]);

  const save = useMutation({
    mutationFn: () => api.put<JournalEntry>(`/journal/${day}`, { content, mood, energy, tags, prompt: usedPrompt }),
    onSuccess: async (saved) => {
      client.setQueryData(keys.journalEntry(day), saved);
      await invalidate();
      setEditing(false);
      toast({ title: "Diário salvo", description: saved.missing_links.length ? `Sem correspondência: ${saved.missing_links.join(", ")}` : undefined });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/journal/${day}`),
    onSuccess: async () => {
      client.setQueryData(keys.journalEntry(day), null);
      setConfirmDelete(false);
      await invalidate();
      toast({ title: "Entrada excluída definitivamente" });
    },
  });
  const askAI = useMutation({
    mutationFn: () => api.post<JournalPrompt>("/journal/prompt/ai"),
    onSuccess: setAiPrompt,
  });

  const currentPrompt = aiPrompt ?? prompt.data ?? null;
  const usePrompt = (text: string) => {
    setUsedPrompt(text);
    setEditing(true);
    requestAnimationFrame(() => editor.current?.focus());
  };
  const canSave = Boolean(content.trim() || mood || energy) && dirty;

  return (
    <section aria-labelledby="day-title" className="min-w-0 flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => onChangeDay(shiftDay(day, -1))} icon={<ChevronLeft className="size-4" aria-hidden />} aria-label="Dia anterior" />
        <h2 id="day-title" className="flex-1 min-w-0 text-[17px] font-semibold first-letter:uppercase truncate">
          {day === today ? "Hoje" : longDay(day)}
          {day === today && <span className="ml-2 font-normal text-text-3 text-[14px]">{longDay(day)}</span>}
        </h2>
        <input
          type="date"
          value={day}
          max={today}
          onChange={(e) => e.target.value && onChangeDay(e.target.value)}
          aria-label="Escolher dia"
          className="h-8 rounded-ctl border border-line bg-surface px-2 text-[13.5px] tabular text-text-2"
        />
        <Button size="sm" variant="ghost" disabled={day >= today} onClick={() => onChangeDay(shiftDay(day, 1))} icon={<ChevronRight className="size-4" aria-hidden />} aria-label="Próximo dia" />
      </div>

      {entry.error && <ErrorState error={entry.error} onRetry={() => entry.refetch()} />}
      {entry.isLoading && <Skeleton className="h-72" />}

      {entry.data !== undefined && (
        <>
          {editing && day === today && currentPrompt && usedPrompt !== currentPrompt.prompt && (
            <Panel className="p-4 border-dashed">
              <p className="catalog mb-1.5 flex items-center gap-1.5">
                {currentPrompt.source === "ai" ? <Sparkles className="size-3.5 text-gold-fg" aria-hidden /> : null}
                {currentPrompt.source === "ai" ? "Pergunta da IA" : "Pergunta do dia"}
              </p>
              <p className="text-[17px] leading-snug">{currentPrompt.prompt}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => usePrompt(currentPrompt.prompt)}>
                  Responder esta
                </Button>
                {aiReady && (
                  <Button size="sm" variant="ghost" loading={askAI.isPending} onClick={() => askAI.mutate()} icon={<Sparkles className="size-3.5" aria-hidden />}>
                    {aiPrompt ? "Outra pergunta da IA" : "Pedir uma pergunta à IA"}
                  </Button>
                )}
              </div>
              {askAI.error && <p className="mt-2 text-[13.5px] text-danger">{askAI.error.message}</p>}
              {askAI.isPending && <p className="mt-2 text-[13px] text-text-3">A IA está lendo seu perfil, metas e entradas recentes. Na CPU isso pode levar alguns segundos.</p>}
            </Panel>
          )}

          <ScalePicker label="Humor" value={mood} onChange={(v) => { setMood(v); setEditing(true); }} labels={MOOD_LABELS} />
          <ScalePicker label="Energia" value={energy} onChange={(v) => { setEnergy(v); setEditing(true); }} labels={ENERGY_LABELS} />

          {editing ? (
            <div className="flex flex-col gap-3">
              {usedPrompt && (
                <div className="flex items-start gap-2 rounded-ctl bg-surface-2 px-3 py-2 text-[14.5px]">
                  <span className="flex-1">{usedPrompt}</span>
                  <button type="button" className="text-[13px] text-text-3 hover:text-text" onClick={() => setUsedPrompt(null)}>
                    remover
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between">
                <label htmlFor="journal-text" className="text-[13.5px] font-medium text-text-2">
                  O que você quer registrar?
                </label>
                <Button size="sm" variant="ghost" onClick={() => editor.current?.insertLink()} icon={<Link2 className="size-3.5" aria-hidden />}>
                  Citar alguém
                </Button>
              </div>
              <LinkEditor
                id="journal-text"
                ref={editor}
                value={content}
                onChange={setContent}
                rows={12}
                className="min-h-64 text-[16px]"
                placeholder="Escreva como se fosse para você mesmo. Use [[Nome]] para citar pessoas, notas ou metas."
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSave) {
                    e.preventDefault();
                    save.mutate();
                  }
                }}
              />
              <TagInput label="Etiquetas" value={tags} onChange={setTags} placeholder="Ex.: trabalho, família, saúde" />
              {save.error && <p className="text-danger text-[14px]" role="alert">{save.error.message}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" disabled={!canSave} loading={save.isPending} onClick={() => save.mutate()}>
                  Salvar entrada
                </Button>
                {entry.data && (
                  <Button variant="ghost" onClick={() => { load(entry.data); setEditing(false); }}>
                    Cancelar
                  </Button>
                )}
                <span className="text-[12.5px] text-text-3 hidden sm:inline">Ctrl+Enter salva</span>
              </div>
            </div>
          ) : entry.data ? (
            <div className="flex flex-col gap-4">
              {entry.data.prompt && <p className="text-[14.5px] text-text-2 italic">{entry.data.prompt}</p>}
              {entry.data.content ? <RichText text={entry.data.content} targets={entry.data.link_targets} /> : <p className="text-text-3">Só humor/energia registrados neste dia.</p>}
              {entry.data.tags.length > 0 && <p className="text-[13px] text-text-3">{entry.data.tags.map((t) => `#${t}`).join(" ")}</p>}
              {entry.data.links.length > 0 && (
                <p className="text-[13.5px] text-text-3">
                  Cita:{" "}
                  {entry.data.links.map((l, i) => (
                    <span key={l.id}>
                      {i > 0 && ", "}
                      <Link to={l.href} className="text-text-2 hover:text-text hover:underline">
                        {l.name}
                      </Link>
                    </span>
                  ))}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setEditing(true)}>
                  Editar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
                  Excluir
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir a entrada deste dia?"
        description="O texto, o humor e a energia deste dia serão apagados definitivamente."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </section>
  );
}

function ScalePicker({ label, value, onChange, labels }: { label: string; value: number | null; onChange: (value: number | null) => void; labels: string[] }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[13.5px] font-medium text-text-2 mb-1.5">
        {label}
        {value ? <span className="font-normal text-text-3"> · {labels[value]}</span> : null}
      </legend>
      <div className="grid grid-cols-5 gap-1.5 max-w-md" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n}: ${labels[n]}`}
            title={labels[n]}
            onClick={() => onChange(value === n ? null : n)}
            className={clsx(
              "h-10 rounded-ctl border tabular text-[15px] transition-colors",
              value === n ? "border-gold-fg bg-gold-soft text-text font-semibold" : "border-line text-text-2 hover:text-text hover:bg-surface-2",
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
