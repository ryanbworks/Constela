import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookHeart, NotebookPen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useToast } from "../components/overlays";
import { TagInput } from "../components/TagInput";
import { Button, ErrorState, Field, Input, PageHeader, Panel, Skeleton, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { keys, useSelfProfile } from "../lib/hooks";
import type { SelfProfile } from "../lib/types";

const VALUE_SUGGESTIONS = ["Honestidade", "Família", "Liberdade", "Saúde", "Aprendizado", "Generosidade", "Coragem", "Disciplina", "Criatividade", "Fé", "Segurança", "Autenticidade"];
const LIFE_AREAS = ["Saúde", "Carreira", "Finanças", "Relacionamentos", "Família", "Amizades", "Aprendizado", "Lazer", "Espiritualidade", "Casa"];

export function SelfPage() {
  const { data, isLoading, error, refetch } = useSelfProfile();
  const [draft, setDraft] = useState<SelfProfile | null>(null);
  const client = useQueryClient();
  const toast = useToast();
  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const save = useMutation({
    mutationFn: (body: SelfProfile) => api.put<SelfProfile>("/self", body),
    onSuccess: (saved) => {
      client.setQueryData(keys.self, saved);
      toast({ title: "Perfil salvo", description: "A IA usa estas respostas como contexto no diário e nas revisões." });
    },
  });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !draft) return <Skeleton className="h-96 max-w-3xl" />;
  const set = <K extends keyof SelfProfile>(key: K, value: SelfProfile[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const dirty = JSON.stringify(draft) !== JSON.stringify(data);

  return (
    <div className="max-w-[1080px]">
      <PageHeader
        title={draft.display_name ? `Eu · ${draft.display_name}` : "Eu"}
        subtitle="A estrela central do seu céu. O que você escrever aqui orienta as perguntas do diário e as revisões da IA. Deixe em branco o que ainda não sabe."
        actions={
          <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(draft)}>
            Salvar perfil
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft);
          }}
        >
          <Block title="Quem sou">
            <Field label="Como quer ser chamado">{(id) => <Input id={id} value={draft.display_name} onChange={(e) => set("display_name", e.target.value)} maxLength={100} />}</Field>
            <Field label="Missão ou propósito" hint="Uma ou duas frases sobre o que dá sentido à sua vida agora.">
              {(id) => <Textarea id={id} value={draft.mission} onChange={(e) => set("mission", e.target.value)} rows={2} maxLength={1000} />}
            </Field>
            <Field label="Sobre mim" hint="Momento de vida, contexto, o que está mudando.">
              {(id) => <Textarea id={id} value={draft.about} onChange={(e) => set("about", e.target.value)} rows={4} maxLength={4000} />}
            </Field>
          </Block>
          <Block title="Valores e forças">
            <TagInput label="Valores" value={draft.values} onChange={(v) => set("values", v)} suggestions={VALUE_SUGGESTIONS} placeholder="O que é inegociável para você?" />
            <TagInput label="Pontos fortes" value={draft.strengths} onChange={(v) => set("strengths", v)} placeholder="Ex.: escuta, organização" />
            <TagInput label="Quero desenvolver" value={draft.growth_areas} onChange={(v) => set("growth_areas", v)} placeholder="Ex.: paciência, falar em público" />
          </Block>
          <Block title="Áreas da vida">
            <TagInput label="Áreas que você quer acompanhar" value={draft.life_areas} onChange={(v) => set("life_areas", v)} suggestions={LIFE_AREAS} hint="Viram filtros nas metas e projetos." />
          </Block>
          {save.error && <p className="text-danger text-[14px]">{save.error.message}</p>}
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={!dirty} loading={save.isPending}>
              Salvar perfil
            </Button>
          </div>
        </form>
        <aside className="flex flex-col gap-4">
          <Panel className="p-4 flex flex-col gap-2">
            <h2 className="catalog mb-1">Atalhos</h2>
            <Link to="/diario" className="flex items-center gap-2.5 rounded-ctl -mx-2 px-2 py-2 hover:bg-surface-2 text-[15px]">
              <NotebookPen className="size-4 text-text-2" aria-hidden /> Escrever no diário
            </Link>
            <Link to="/notas?tipo=reflection" className="flex items-center gap-2.5 rounded-ctl -mx-2 px-2 py-2 hover:bg-surface-2 text-[15px]">
              <BookHeart className="size-4 text-text-2" aria-hidden /> Minhas reflexões
            </Link>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel className="p-4 sm:p-5 flex flex-col gap-4">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children}
    </Panel>
  );
}
