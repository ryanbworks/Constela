import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { useCategories, useDuplicates, useInvalidateData } from "../lib/hooks";
import type { PersonDetail, PersonInput } from "../lib/types";
import { Sheet, useToast } from "./overlays";
import { TagInput } from "./TagInput";
import { Avatar, Button, Checkbox, Field, Input, Select, Stamp, Textarea } from "./ui";
import { PersonOrganizer, type OrganizationPatch } from "./PersonOrganizer";
import { PersonQuestions } from "./PersonQuestions";
import { ATTRIBUTE_LABELS } from "../lib/format";

const DEFAULT_CATEGORIES = ["Família", "Amigos", "Trabalho", "Estudos", "Vizinhança"];
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Cadastro e edição de pessoa. Campos desconhecidos podem (e devem) ficar vazios. */
export function PersonForm({
  open,
  onOpenChange,
  person,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person?: PersonDetail;
  onSaved?: (person: PersonDetail) => void;
}) {
  const editing = Boolean(person);
  const [name, setName] = useState("");
  const [nicknames, setNicknames] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [occupation, setOccupation] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [favorite, setFavorite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [suggestingQuestions, setSuggestingQuestions] = useState(false);
  const [pendingAnswers, setPendingAnswers] = useState(false);
  const [reviewingOrganization, setReviewingOrganization] = useState(false);
  const [attributes, setAttributes] = useState<NonNullable<PersonInput["attributes"]>>([]);
  const [organized, setOrganized] = useState(false);
  const { data: existingCategories = [] } = useCategories();
  const { data: duplicates = [] } = useDuplicates(editing ? "" : name, person?.id);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const initialized = useRef<string | null>(null);

  useEffect(() => {
    if (!open) { initialized.current = null; return; }
    const identity = person?.id ?? "new";
    if (initialized.current === identity) return;
    initialized.current = identity;
    setName(person?.name ?? "");
    setNicknames(person?.nicknames ?? []);
    setCategories(person?.categories ?? []);
    setOccupation(person?.occupation ?? "");
    setDay(person?.birth?.day ? String(person.birth.day) : "");
    setMonth(person?.birth?.month ? String(person.birth.month) : "");
    setYear(person?.birth?.year ? String(person.birth.year) : "");
    setDescription(person?.description ?? "");
    setNotes(person?.notes ?? "");
    setFavorite(person?.is_favorite ?? false);
    setError(null);
    setOrganizing(false); setReviewingOrganization(false); setAttributes([]); setOrganized(false);
  }, [open, person]);

  const save = useMutation({
    mutationFn: () => {
      const hasBirth = day || month || year;
      const body: PersonInput = {
        name,
        nicknames,
        categories,
        occupation: occupation.trim() || null,
        description: description.trim() || null,
        notes: notes.trim() || null,
        is_favorite: favorite,
        birth: hasBirth ? { day: day ? Number(day) : null, month: month ? Number(month) : null, year: year ? Number(year) : null } : null,
        ...(attributes.length ? { attributes } : {}),
      };
      return editing ? api.patch<PersonDetail>(`/people/${person!.id}`, body) : api.post<PersonDetail>("/people", body);
    },
    onSuccess: async (saved) => {
      await invalidate();
      toast({ title: editing ? "Perfil atualizado" : `${saved.name} foi adicionada ao seu céu` });
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (e: Error) => setError(e.message),
  });

  const categorySuggestions = Array.from(new Set([...existingCategories.map((c) => c.name), ...DEFAULT_CATEGORIES]));
  const applyOrganization = (patch: OrganizationPatch) => {
    const original = patch.originalText?.trim();
    const nextNotes = original && !notes.includes(original) ? [notes.trim(), original].filter(Boolean).join("\n\n") : notes;
    if (nextNotes.length > 20000) { setError("As anotações ficariam longas demais. Desmarque guardar o texto original ou reduza as anotações."); return false; }
    if (patch.description != null) setDescription(patch.description);
    if (patch.occupation != null) setOccupation(patch.occupation);
    if (patch.birth) { setDay(patch.birth.day ? String(patch.birth.day) : ""); setMonth(patch.birth.month ? String(patch.birth.month) : ""); setYear(patch.birth.year ? String(patch.birth.year) : ""); }
    setNicknames((all) => Array.from(new Set([...all, ...(patch.nicknames ?? [])])));
    setCategories((all) => Array.from(new Set([...all, ...(patch.categories ?? [])])));
    setAttributes((all) => [...all, ...(patch.attributes ?? [])].filter((a, i, list) => list.findIndex((b) => b.kind === a.kind && b.value.toLowerCase() === a.value.toLowerCase()) === i));
    setNotes(nextNotes); setError(null); setOrganized(true);
    return true;
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Editar ${person!.name}` : "Nova pessoa"}
      description="Preencha só o que você sabe. Campos vazios continuam vazios: nada é inventado."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} loading={save.isPending} disabled={!name.trim() || organizing || suggestingQuestions || pendingAnswers || reviewingOrganization}>
            {editing ? "Salvar alterações" : "Cadastrar"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !organizing && !suggestingQuestions && !pendingAnswers && !reviewingOrganization && !save.isPending) save.mutate();
        }}
      >
        <Field label="Nome">
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoFocus={!editing} autoComplete="off" disabled={organizing} />}
        </Field>
        {!editing && duplicates.length > 0 && (
          <div role="status" className="rounded-ctl border border-dashed border-gold-fg/60 bg-gold-soft px-3 py-2.5 text-[14.5px]">
            <p className="font-medium">Já existe alguém parecido. É a mesma pessoa?</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {duplicates.map((d) => (
                <li key={d.id}>
                  <Link to={`/pessoas/${d.id}`} onClick={() => onOpenChange(false)} className="inline-flex items-center gap-2 hover:underline">
                    <Avatar name={d.name} photoUrl={d.photo_url} size={24} />
                    {d.name}
                    <span className="text-text-3">({d.reason.toLowerCase()})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Field label="Descrição" hint="Escreva tudo o que sabe agora: quem é, gostos, profissão, aniversário e cuidados. A IA pode separar os detalhes para você conferir.">
          {(id) => <Textarea id={id} value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={20000} disabled={organizing} placeholder="Ex.: É minha amiga da faculdade, trabalha com design, gosta de animes e café e faz aniversário em 3 de maio…" />}
        </Field>
        <PersonQuestions key={person?.id ?? "new"} name={name} context={JSON.stringify({ aniversário: { dia: day, mês: month, ano: year }, ocupação: occupation, apelidos: nicknames, categorias: categories, detalhes: [...(person?.attributes ?? []), ...attributes].map(({ kind, value, status }) => ({ kind, value, status })), descrição: description.slice(0, 7000), anotações: notes.slice(0, 3000) }).slice(0, 20000)} disabled={organizing || reviewingOrganization || save.isPending} onBusyChange={setSuggestingQuestions} onPendingChange={setPendingAnswers} onUseAnswers={(text) => {
          const next = [description.trim(), text].filter(Boolean).join("\n\n");
          if (next.length > 20000) { setError("As respostas ultrapassariam o limite da descrição. Reduza o texto antes de usá-las."); return false; }
          setDescription(next); setError(null); return true;
        }} />
        {pendingAnswers && <p className="text-[13px] text-text-2">Use as respostas na descrição ou limpe-as antes de organizar e salvar o cadastro.</p>}
        <PersonOrganizer name={name} text={description} occupation={occupation} hasBirthday={Boolean(day || month || year)} onApply={applyOrganization} onBusyChange={setOrganizing} onPreviewChange={setReviewingOrganization} disabled={suggestingQuestions || pendingAnswers || save.isPending} />
        {organized && <p role="status" className="text-[14px] text-text-2">Organização aplicada ao formulário. Confira os campos e salve quando estiver pronto.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TagInput label="Apelidos" value={nicknames} onChange={setNicknames} placeholder="Ex.: Mari" />
          <Field label="Ocupação">
            {(id) => <Input id={id} value={occupation} onChange={(e) => setOccupation(e.target.value)} maxLength={200} placeholder="Ex.: designer" />}
          </Field>
        </div>
        <TagInput label="Categorias" value={categories} onChange={setCategories} suggestions={categorySuggestions} placeholder="Ex.: Amigos" />
        <fieldset>
          <legend className="text-[13.5px] font-medium text-text-2 mb-1.5">Aniversário</legend>
          <div className="grid grid-cols-[88px_minmax(0,1fr)_104px] gap-2">
            <Input aria-label="Dia" inputMode="numeric" placeholder="Dia" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))} />
            <Select aria-label="Mês" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">Mês</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
            <Input aria-label="Ano (opcional)" inputMode="numeric" placeholder="Ano" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          </div>
          <p className="text-[13px] text-text-3 mt-1.5">Preencha dia, mês e ano para calcular a idade atual e quantos anos fará. Se não souber o ano, o aniversário ainda pode ser salvo.</p>
        </fieldset>
        {attributes.length > 0 && <section aria-label="Informações preparadas para o perfil" className="flex flex-col gap-2">
          <h3 className="text-[14px] font-medium">Informações preparadas para o perfil</h3>
          {attributes.map((attr, index) => <div key={`${attr.kind}-${attr.value}`} className="flex flex-wrap items-center gap-2 text-[14px]">
            <span>{ATTRIBUTE_LABELS[attr.kind]}: {attr.value}</span>{attr.status !== "confirmed" && <Stamp status={attr.status} />}
            <Button size="sm" variant="ghost" onClick={() => setAttributes((all) => all.filter((_, i) => i !== index))} aria-label={`Remover sugestão ${attr.value}`}>Remover</Button>
          </div>)}
        </section>}
        <Field label="Anotações">
          {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={20000} />}
        </Field>
        <Checkbox checked={favorite} onChange={setFavorite} label="Favorita (aparece primeiro nos filtros)" />
        {error && (
          <p role="alert" className="text-danger text-[14.5px]">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
