import clsx from "clsx";
import { ArrowLeft, Camera, Gift as GiftIcon, MessageCircle, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { Tabs } from "radix-ui";
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useAppActions } from "../components/app-context";
import { MemoryDetail } from "../components/MemoryDetail";
import { MemoryRow } from "../components/MemoryRow";
import { ConfirmDialog, useToast } from "../components/overlays";
import { PeoplePicker } from "../components/PeoplePicker";
import { PersonForm } from "../components/PersonForm";
import { PersonQuestions } from "../components/PersonQuestions";
import { PersonPortal } from "../components/PersonPortal";
import { BacklinksPanel } from "../components/Backlinks";
import { ContactPanel } from "../components/ContactPanel";
import { RecommendSheet } from "../components/RecommendSheet";
import { RelatedItems } from "../components/RelatedItems";
import { Avatar, Button, Checkbox, EmptyState, ErrorState, Input, Panel, Select, Skeleton, Spinner, Stamp, Tag, Textarea } from "../components/ui";
import { api } from "../lib/api";
import {
  ATTRIBUTE_LABELS,
  ATTRIBUTE_ORDER,
  ATTRIBUTE_SINGULAR,
  daysUntilLabel,
  formatBirth,
  formatAge,
  formatDay,
  todayISO,
  magnitude,
  RELATIONSHIP_COLOR,
  RELATIONSHIP_LABELS,
  RELATIONSHIP_TYPES,
  SOURCE_LABELS,
} from "../lib/format";
import { useDataMutation, useMemories, usePerson, useTimeline } from "../lib/hooks";
import type { AttributeKind, PersonDetail, RelationshipType } from "../lib/types";

const TABS = [
  { id: "geral", label: "Visão geral" },
  { id: "memorias", label: "Memórias" },
  { id: "linha", label: "Linha do tempo" },
  { id: "presentes", label: "Presentes" },
  { id: "conexoes", label: "Conexões" },
];

export function PersonPage() {
  const { id = "" } = useParams();
  const { data: person, isLoading, error, refetch } = usePerson(id);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const tab = params.get("aba") ?? "geral";
  const { openCapture, openChat } = useAppActions();
  const [editOpen, setEditOpen] = useState(false);
  const [giftsOpen, setGiftsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMemories, setDeleteMemories] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const toast = useToast();

  const uploadPhoto = useDataMutation((file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/people/${id}/photo`, form);
  });
  const removePhoto = useDataMutation(() => api.delete(`/people/${id}/photo`));
  const remove = useDataMutation(() => api.delete(`/people/${id}?delete_memories=${deleteMemories}`));
  const toggleFavorite = useDataMutation(() => api.patch(`/people/${id}`, { is_favorite: !person?.is_favorite }));

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !person) {
    const preview = (location.state ?? null) as { name?: string; photo?: string | null } | null;
    return (
      <div className="flex flex-col gap-4 max-w-[1180px]">
        <div className="h-[22px] mb-4" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start mb-2">
          <PersonPortal personId={id}>
            {preview?.name ? <Avatar name={preview.name} photoUrl={preview.photo} size={96} /> : <Skeleton className="size-24 !rounded-full" />}
          </PersonPortal>
          <div className="flex-1 flex flex-col gap-3">
            {preview?.name ? <h1 className="text-[28px] sm:text-[34px] font-semibold leading-tight">{preview.name}</h1> : <Skeleton className="h-10 w-2/3" />}
            <Skeleton className="h-5 w-1/3" />
          </div>
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const mag = magnitude(person.memory_count);
  const birth = formatBirth(person.birth);

  return (
    <div className="max-w-[1180px]">
      <Link to="/pessoas" viewTransition className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text mb-4">
        <ArrowLeft className="size-4" aria-hidden /> Pessoas
      </Link>

      <header className="flex flex-col gap-5 sm:flex-row sm:items-start mb-6">
        <div className="relative self-start">
          <PersonPortal personId={person.id}>
            <Avatar name={person.name} photoUrl={person.photo_url} size={96} memoryCount={person.memory_count} />
          </PersonPortal>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="absolute -left-1 -bottom-1 grid size-9 place-items-center rounded-full border border-line bg-surface hover:bg-surface-2"
            aria-label={person.photo_url ? "Trocar foto" : "Adicionar foto"}
            title={person.photo_url ? "Trocar foto" : "Adicionar foto"}
          >
            {uploadPhoto.isPending ? <Spinner label="" /> : <Camera className="size-4" aria-hidden />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadPhoto.mutate(file, { onError: (err) => toast({ title: "Não foi possível enviar a foto", description: err.message, tone: "error" }) });
              e.target.value = "";
            }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h1 className="text-[28px] sm:text-[34px] font-semibold leading-tight break-words">{person.name}</h1>
            <button
              type="button"
              onClick={() => toggleFavorite.mutate(undefined)}
              aria-pressed={person.is_favorite}
              aria-label={person.is_favorite ? "Remover dos favoritos" : "Marcar como favorita"}
              className="mt-2 grid size-9 place-items-center rounded-ctl hover:bg-surface-2"
            >
              <Star className={clsx("size-5", person.is_favorite ? "text-gold-fg fill-current" : "text-text-3")} aria-hidden />
            </button>
          </div>
          <p className="text-text-2 mt-1">
            {[person.nicknames.length ? `“${person.nicknames.join("”, “")}”` : null, person.occupation].filter(Boolean).join(" · ") || (
              <span className="text-text-3">Sem apelidos ou ocupação registrados</span>
            )}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {person.categories.map((c) => (
              <Link key={c} to={`/pessoas?categoria=${encodeURIComponent(c)}`} className="rounded-[7px] bg-surface-2 px-2 py-0.5 text-[13.5px] hover:bg-surface-3">
                {c}
              </Link>
            ))}
            <span className="tabular text-[12.5px] text-text-3" title="Magnitude: quanto mais memórias, mais brilhante (1 é o máximo)">
              mag {mag} · {person.memory_count} memórias · {person.relationship_count} conexões
            </span>
            {person.source !== "manual" && person.source !== "demo" && <span className="text-[12.5px] text-text-3">· {SOURCE_LABELS[person.source] ?? person.source}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end sm:max-w-[340px]">
          <Button variant="primary" onClick={() => openCapture({ personIds: [person.id] })} icon={<Plus className="size-4" aria-hidden />}>
            Registrar
          </Button>
          <Button onClick={() => openChat({ personId: person.id })} icon={<MessageCircle className="size-4" aria-hidden />}>
            Perguntar à IA
          </Button>
          <Button onClick={() => setGiftsOpen(true)} icon={<GiftIcon className="size-4" aria-hidden />}>
            Sugerir presente
          </Button>
          <Button variant="ghost" onClick={() => setEditOpen(true)} icon={<Pencil className="size-4" aria-hidden />}>
            Editar
          </Button>
        </div>
      </header>

      {person.open_conflicts > 0 && (
        <Link to="/revisar" className="mb-5 flex items-center gap-2 rounded-ctl border border-danger/40 bg-danger-soft px-4 py-2.5 text-[14.5px]">
          <Stamp status="conflict" /> {person.open_conflicts} informação(ões) contraditória(s) esperando sua decisão.
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <Tabs.Root className="min-w-0" value={tab} onValueChange={(v) => setParams(v === "geral" ? {} : { aba: v }, { replace: true })}>
          <Tabs.List aria-label="Seções do perfil" className="flex gap-1 overflow-x-auto border-b border-line-soft mb-5 -mx-4 px-4 sm:mx-0 sm:px-0">
            {TABS.map((t) => (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className="shrink-0 h-11 px-3 text-[15px] text-text-2 border-b-2 border-transparent -mb-px data-[state=active]:border-gold-fg data-[state=active]:text-text hover:text-text"
              >
                {t.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="geral">
            <Overview person={person} />
          </Tabs.Content>
          <Tabs.Content value="memorias">
            <PersonMemories person={person} />
          </Tabs.Content>
          <Tabs.Content value="linha">
            <Timeline personId={person.id} />
          </Tabs.Content>
          <Tabs.Content value="presentes">
            <Gifts person={person} onSuggest={() => setGiftsOpen(true)} />
          </Tabs.Content>
          <Tabs.Content value="conexoes">
            <Connections person={person} />
          </Tabs.Content>
        </Tabs.Root>

        <aside className="flex flex-col gap-4">
          <Panel className="p-4">
            <h2 className="catalog mb-3">Ficha</h2>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[14.5px]">
              <dt className="text-text-3">Aniversário</dt>
              <dd>
                {birth ?? <span className="text-text-3">não registrado</span>}
                {person.next_birthday && (
                  <span className="block text-[13px] text-text-3">
                    próximo: {formatDay(person.next_birthday)} ({daysUntilLabel(Math.round((new Date(`${person.next_birthday}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000))})
                  </span>
                )}
              </dd>
              <dt className="text-text-3">Idade atual</dt>
              <dd>
                {person.current_age != null ? formatAge(person.current_age) : <>
                  <span className="text-text-3">não calculada</span>
                  <span className="block text-[13px] text-text-3">Preencha dia, mês e ano de nascimento em Editar.</span>
                </>}
              </dd>
              <dt className="text-text-3">{person.next_birthday === todayISO() ? (person.current_age === 0 ? "Nascimento" : "Completa hoje") : "Vai completar"}</dt>
              <dd>{person.next_birthday_age != null ? (person.next_birthday_age === 0 ? "hoje" : formatAge(person.next_birthday_age)) : <span className="text-text-3">não calculado</span>}</dd>
              <dt className="text-text-3">Ocupação</dt>
              <dd>{person.occupation ?? <span className="text-text-3">não registrada</span>}</dd>
              <dt className="text-text-3">Cadastro</dt>
              <dd className="tabular text-[13.5px]">{formatDay(person.created_at.slice(0, 10))}</dd>
            </dl>
          </Panel>
          <ContactPanel person={person} />
          <BacklinksPanel entityId={person.id} className="px-1" />
          <RelatedItems type="person" id={person.id} className="px-1" />
          {person.photo_url && (
            <Button variant="ghost" size="sm" onClick={() => removePhoto.mutate(undefined)} icon={<X className="size-3.5" aria-hidden />}>
              Remover foto
            </Button>
          )}
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)} icon={<Trash2 className="size-3.5" aria-hidden />} className="self-start">
            Excluir pessoa
          </Button>
        </aside>
      </div>

      <PersonForm open={editOpen} onOpenChange={setEditOpen} person={person} />
      <RecommendSheet person={person} open={giftsOpen} onOpenChange={setGiftsOpen} />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Excluir ${person.name}?`}
        description="O perfil, as informações, os presentes e as conexões desta pessoa serão apagados definitivamente."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast({ title: `${person.name} foi excluída` });
              navigate("/pessoas");
            },
          })
        }
      >
        <div className="mt-4">
          <Checkbox checked={deleteMemories} onChange={setDeleteMemories} label="Excluir também as memórias que só falam desta pessoa" />
        </div>
      </ConfirmDialog>
    </div>
  );
}

// ------------------------------------------------------------- visão geral
const MAIN_KINDS: AttributeKind[] = ["like", "dislike", "interest", "preference"];

function Overview({ person }: { person: PersonDetail }) {
  const { openCapture, openChat } = useAppActions();
  const [adding, setAdding] = useState<AttributeKind | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useDataMutation((vars: { kind: AttributeKind; value: string }) => api.post(`/people/${person.id}/attributes`, vars));
  const remove = useDataMutation((attrId: string) => api.delete(`/attributes/${attrId}`));
  const confirm = useDataMutation((attrId: string) => api.patch(`/attributes/${attrId}`, { status: "confirmed" }));

  const kinds = ATTRIBUTE_ORDER.filter((k) => MAIN_KINDS.includes(k) || person.attributes.some((a) => a.kind === k));

  const submit = () => {
    if (!adding || !value.trim()) return;
    add.mutate(
      { kind: adding, value },
      {
        onSuccess: () => {
          setValue("");
          setError(null);
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {person.description && <p className="text-[16px] leading-relaxed max-w-[65ch] whitespace-pre-wrap">{person.description}</p>}
      <PersonQuestions key={person.id} personId={person.id} actionLabel="Organizar respostas no perfil" onUseAnswers={(text) => {
        openChat({ personId: person.id, saveMode: "profile", prompt: `Adicione somente ao perfil de ${person.name}, sem criar memória. As perguntas são lembretes; registre apenas os fatos das minhas respostas, respeitando negações e incertezas.\n\n${text}` });
        return true;
      }} />

      <div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => openChat({ personId: person.id, saveMode: "profile" })} icon={<MessageCircle className="size-4" aria-hidden />}>Adicionar informações com IA</Button>
          <Button variant="ghost" onClick={() => openCapture({ personIds: [person.id] })} icon={<Plus className="size-4" aria-hidden />}>Registrar memória</Button>
        </div>
        <p className="mt-2 text-[13px] text-text-3">Gostos e detalhes ficam no perfil. Use memórias para guardar acontecimentos.</p>
      </div>

      <dl className="stagger flex flex-col">
        {kinds.map((kind) => {
          const items = person.attributes.filter((a) => a.kind === kind);
          return (
            <div key={kind} className="grid gap-2 sm:grid-cols-[150px_minmax(0,1fr)] py-3 border-b border-line-soft">
              <dt className="text-[14px] text-text-3 pt-1">{ATTRIBUTE_LABELS[kind]}</dt>
              <dd className="flex flex-wrap items-center gap-1.5">
                {items.length === 0 && <span className="text-text-3 text-[14.5px] mr-1">não registrado</span>}
                {items.map((a) => (
                  <Tag key={a.id} tone={kind === "dislike" ? "dislike" : "default"} className="group pr-1">
                    {a.value}
                    {a.status !== "confirmed" && (
                      <button type="button" onClick={() => confirm.mutate(a.id)} title="Confirmar como fato" className="rounded-[5px]">
                        <Stamp status={a.status} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove.mutate(a.id)}
                      className="grid size-6 place-items-center rounded text-text-3 hover:text-danger hover:bg-surface-3"
                      aria-label={`Remover ${a.value}`}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </Tag>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setAdding(kind);
                    setValue("");
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 h-8 rounded-[7px] px-2 text-[13.5px] text-text-3 hover:text-text hover:bg-surface-2"
                  aria-label={`Adicionar em ${ATTRIBUTE_LABELS[kind]}`}
                >
                  <Plus className="size-3.5" aria-hidden /> adicionar
                </button>
                {adding === kind && (
                  <form
                    className="flex w-full gap-2 mt-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit();
                    }}
                  >
                    <Input
                      autoFocus
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder={`${ATTRIBUTE_SINGULAR[kind]}…`}
                      aria-label={`Novo item em ${ATTRIBUTE_LABELS[kind]}`}
                      onKeyDown={(e) => e.key === "Escape" && setAdding(null)}
                      className="!h-10"
                    />
                    <Button type="submit" variant="primary" loading={add.isPending} disabled={!value.trim()}>
                      Adicionar
                    </Button>
                  </form>
                )}
                {adding === kind && error && <p className="w-full text-[13.5px] text-danger">{error}</p>}
              </dd>
            </div>
          );
        })}
        <div className="py-3">
          <Select
            aria-label="Adicionar outro tipo de informação"
            value=""
            onChange={(e) => e.target.value && setAdding(e.target.value as AttributeKind)}
            className="!w-auto !h-9 text-[14px]"
          >
            <option value="">+ Outro tipo de informação</option>
            {ATTRIBUTE_ORDER.filter((k) => !kinds.includes(k)).map((k) => (
              <option key={k} value={k}>
                {ATTRIBUTE_LABELS[k]}
              </option>
            ))}
          </Select>
          {adding && !kinds.includes(adding) && (
            <form
              className="flex gap-2 mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={`${ATTRIBUTE_SINGULAR[adding]}…`} aria-label={`Novo item em ${ATTRIBUTE_LABELS[adding]}`} />
              <Button type="submit" variant="primary" loading={add.isPending} disabled={!value.trim()}>
                Adicionar
              </Button>
            </form>
          )}
        </div>
      </dl>

      {person.notes && (
        <section>
          <h2 className="catalog mb-2">Anotações</h2>
          <p className="text-[15px] text-text-2 leading-relaxed max-w-[65ch] whitespace-pre-wrap">{person.notes}</p>
        </section>
      )}
    </div>
  );
}

// --------------------------------------------------------------- memórias
function PersonMemories({ person }: { person: PersonDetail }) {
  const [limit, setLimit] = useState(30);
  const { data, isLoading, error } = useMemories({ person_id: person.id, limit });
  const [open, setOpen] = useState<string | null>(null);
  const { openCapture } = useAppActions();
  if (error) return <ErrorState error={error} />;
  if (isLoading || !data) return <Spinner />;
  if (data.total === 0) {
    return (
      <EmptyState title="Nenhuma memória ainda" action={<Button variant="primary" onClick={() => openCapture({ personIds: [person.id] })}>Registrar memória</Button>}>
        Conte algo que aconteceu com {person.name.split(" ")[0]} ou algo que você descobriu.
      </EmptyState>
    );
  }
  return (
    <div>
      {data.items.map((m) => (
        <MemoryRow key={m.id} memory={m} onOpen={() => setOpen(m.id)} />
      ))}
      {data.total > data.items.length && (
        <Button variant="ghost" className="mt-3" onClick={() => setLimit((l) => l + 30)}>
          Carregar mais ({data.total - data.items.length})
        </Button>
      )}
      <MemoryDetail memoryId={open} onClose={() => setOpen(null)} />
    </div>
  );
}

// ---------------------------------------------------------- linha do tempo
function Timeline({ personId }: { personId: string }) {
  const { data, isLoading, error } = useTimeline(personId);
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <ErrorState error={error} />;
  if (isLoading || !data) return <Spinner />;
  let lastYear = "";
  return (
    <>
      <ol className="stagger relative ml-2 border-l border-line pl-6 flex flex-col">
        {data.map((item) => {
          const year = item.date.slice(0, 4);
          const showYear = year !== lastYear;
          lastYear = year;
          return (
            <li key={`${item.type}-${item.id}`} className="relative pb-5">
              {showYear && <p className="tabular -ml-6 mb-3 -translate-x-1/2 inline-block bg-ground px-1 text-[12.5px] text-text-3">{year}</p>}
              <span
                aria-hidden
                className={clsx(
                  "absolute -left-[30px] top-[7px] rounded-full",
                  item.type === "memory" ? "size-2.5 bg-star" : item.type === "gift" ? "size-2.5 bg-gold" : "size-2 border border-text-3 bg-ground",
                )}
              />
              <p className="tabular text-[12.5px] text-text-3">
                {formatDay(item.date)}
                {item.date_is_record && item.type === "memory" && " · data do registro"}
              </p>
              {item.type === "memory" ? (
                <button type="button" onClick={() => setOpen(item.id)} className="text-left text-[15px] leading-relaxed hover:underline decoration-text-3 max-w-[65ch]">
                  {item.detail}
                </button>
              ) : (
                <p className="text-[15px]">
                  {item.title}
                  {item.detail && <span className="text-text-3"> · {item.detail}</span>}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <MemoryDetail memoryId={open} onClose={() => setOpen(null)} />
    </>
  );
}

// --------------------------------------------------------------- presentes
function Gifts({ person, onSuggest }: { person: PersonDetail; onSuggest: () => void }) {
  const [adding, setAdding] = useState(false);
  const [description, setDescription] = useState("");
  const [direction, setDirection] = useState<"given" | "received">("given");
  const [occasion, setOccasion] = useState("");
  const [date, setDate] = useState("");
  const [reaction, setReaction] = useState("");
  const add = useDataMutation(() =>
    api.post(`/people/${person.id}/gifts`, { description, direction, occasion: occasion || null, given_on: date || null, reaction: reaction || null }),
  );
  const remove = useDataMutation((giftId: string) => api.delete(`/gifts/${giftId}`));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onSuggest} icon={<GiftIcon className="size-4" aria-hidden />}>
          Sugerir presente com IA
        </Button>
        <Button onClick={() => setAdding((v) => !v)} icon={<Plus className="size-4" aria-hidden />}>
          Registrar presente
        </Button>
      </div>
      {adding && (
        <form
          className="grid gap-3 sm:grid-cols-2 rounded-ctl border border-line-soft p-4"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(undefined, {
              onSuccess: () => {
                setAdding(false);
                setDescription("");
                setOccasion("");
                setDate("");
                setReaction("");
              },
            });
          }}
        >
          <Input aria-label="Presente" placeholder="O que foi?" value={description} onChange={(e) => setDescription(e.target.value)} required className="sm:col-span-2" />
          <Select aria-label="Direção" value={direction} onChange={(e) => setDirection(e.target.value as "given" | "received")}>
            <option value="given">Eu dei</option>
            <option value="received">Eu recebi</option>
          </Select>
          <Input aria-label="Ocasião" placeholder="Ocasião (opcional)" value={occasion} onChange={(e) => setOccasion(e.target.value)} />
          <Input aria-label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input aria-label="Reação" placeholder="Reação (opcional)" value={reaction} onChange={(e) => setReaction(e.target.value)} />
          {add.error && <p className="text-danger text-[14px] sm:col-span-2">{add.error.message}</p>}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={add.isPending} disabled={!description.trim()}>
              Salvar
            </Button>
          </div>
        </form>
      )}
      {person.gifts.length === 0 ? (
        <p className="text-text-2 text-[15px]">Nenhum presente registrado. Registrar presentes ajuda a IA a não sugerir repetidos.</p>
      ) : (
        <ul className="flex flex-col">
          {person.gifts.map((g) => (
            <li key={g.id} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-start gap-3 py-3 border-b border-line-soft">
              <span className="tabular text-[12.5px] text-text-3 pt-0.5">{g.given_on ? formatDay(g.given_on) : "sem data"}</span>
              <span className="min-w-0">
                <span className="block text-[15px]">{g.description}</span>
                <span className="block text-[13px] text-text-3">
                  {g.direction === "given" ? "Eu dei" : "Eu recebi"}
                  {g.occasion && ` · ${g.occasion}`}
                  {g.reaction && ` · ${g.reaction}`}
                </span>
              </span>
              <button type="button" onClick={() => remove.mutate(g.id)} className="grid size-8 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-surface-2" aria-label={`Excluir ${g.description}`}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- conexões
function Connections({ person }: { person: PersonDetail }) {
  const [other, setOther] = useState<string[]>([]);
  const [type, setType] = useState<RelationshipType>("friendship");
  const [label, setLabel] = useState("");
  const [notes, setNotes] = useState("");
  const add = useDataMutation(() =>
    api.post("/relationships", { source_id: person.id, target_id: other[0], type, label: label || null, notes: notes || null }),
  );
  const remove = useDataMutation((relId: string) => api.delete(`/relationships/${relId}`));
  const update = useDataMutation((vars: { id: string; type: RelationshipType }) => api.patch(`/relationships/${vars.id}`, { type: vars.type }));

  return (
    <div className="flex flex-col gap-5">
      {person.relationships.length === 0 ? (
        <p className="text-text-2 text-[15px]">Nenhuma conexão registrada.</p>
      ) : (
        <ul className="flex flex-col">
          {person.relationships.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3 border-b border-line-soft">
              <span aria-hidden className="h-8 w-[3px] rounded-full" style={{ background: RELATIONSHIP_COLOR[r.type] }} />
              <Link to={`/pessoas/${r.person.id}`} className="flex items-center gap-2.5 min-w-0 flex-1 hover:underline">
                <Avatar name={r.person.name} photoUrl={r.person.photo_url} size={34} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{r.person.name}</span>
                  <span className="block truncate text-[13px] text-text-3">
                    {RELATIONSHIP_LABELS[r.type]}
                    {r.label && ` · ${r.label}`}
                  </span>
                </span>
              </Link>
              {r.status !== "confirmed" && <Stamp status={r.status} />}
              <Select
                aria-label={`Tipo de relação com ${r.person.name}`}
                value={r.type}
                onChange={(e) => update.mutate({ id: r.id, type: e.target.value as RelationshipType })}
                className="!w-auto !h-9 hidden sm:block"
              >
                {RELATIONSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RELATIONSHIP_LABELS[t]}
                  </option>
                ))}
              </Select>
              <button type="button" onClick={() => remove.mutate(r.id)} className="grid size-9 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-surface-2" aria-label={`Remover conexão com ${r.person.name}`}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-col gap-3 rounded-ctl border border-line-soft p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!other.length) return;
          add.mutate(undefined, {
            onSuccess: () => {
              setOther([]);
              setLabel("");
              setNotes("");
            },
          });
        }}
      >
        <h3 className="font-semibold text-[15.5px]">Nova conexão</h3>
        <PeoplePicker value={other} onChange={setOther} label="Com quem?" exclude={[person.id]} single />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select aria-label="Tipo de relação" value={type} onChange={(e) => setType(e.target.value as RelationshipType)}>
            {RELATIONSHIP_TYPES.map((t) => (
              <option key={t} value={t}>
                {RELATIONSHIP_LABELS[t]}
              </option>
            ))}
          </Select>
          <Input aria-label="Descrição curta" placeholder="Ex.: irmã, colega de faculdade" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <Textarea aria-label="Observações" placeholder="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="min-h-0" />
        {add.error && <p className="text-danger text-[14px]">{add.error.message}</p>}
        <Button type="submit" variant="primary" loading={add.isPending} disabled={!other.length} className="self-end">
          Conectar
        </Button>
      </form>
    </div>
  );
}
