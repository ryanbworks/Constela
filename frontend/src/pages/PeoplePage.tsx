import clsx from "clsx";
import { Search, Star, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PersonForm } from "../components/PersonForm";
import { PersonPortal } from "../components/PersonPortal";
import { Avatar, Button, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from "../components/ui";
import { daysUntilLabel, formatDay, magnitude } from "../lib/format";
import { useCategories, useDebounced, usePeople, usePrefetchPerson } from "../lib/hooks";

export function PeoplePage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const category = params.get("categoria") ?? "";
  const sort = params.get("ordem") ?? "name";
  const favorites = params.get("favoritas") === "1";
  const debounced = useDebounced(query, 200);
  const { data: people, isLoading, error, refetch, isFetching } = usePeople({ q: debounced || undefined, category: category || undefined, sort, favorites: favorites || undefined });
  const { data: categories = [] } = useCategories();
  const prefetch = usePrefetchPerson();
  const [formOpen, setFormOpen] = useState(false);
  const navigate = useNavigate();
  const maxCount = Math.max(1, ...categories.map((c) => c.count));

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const today = new Date();

  return (
    <div className="max-w-[1280px]">
      <PageHeader
        title="Pessoas"
        subtitle={people ? `${people.length} ${people.length === 1 ? "pessoa" : "pessoas"}${category || debounced || favorites ? " neste filtro" : " no seu céu"}` : undefined}
        actions={
          <Button variant="primary" onClick={() => setFormOpen(true)} icon={<UserPlus className="size-4" aria-hidden />}>
            Nova pessoa
          </Button>
        }
      />

      <div className="flex flex-col gap-3 mb-5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-3" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setParam("q", e.target.value || null);
              }}
              placeholder="Buscar por nome, apelido ou ocupação"
              aria-label="Buscar pessoas"
              className="pl-9"
              enterKeyHint="search"
            />
          </div>
          <Select aria-label="Ordenar" value={sort} onChange={(e) => setParam("ordem", e.target.value === "name" ? null : e.target.value)} className="sm:!w-auto">
            <option value="name">Nome</option>
            <option value="recent">Recém-adicionadas</option>
            <option value="updated">Atualizadas</option>
          </Select>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap" role="group" aria-label="Filtrar por categoria">
          <FilterChip active={!category && !favorites} onClick={() => setParams(query ? { q: query } : {}, { replace: true })}>
            Todas
          </FilterChip>
          <FilterChip active={favorites} onClick={() => setParam("favoritas", favorites ? null : "1")}>
            <Star className="size-3.5" aria-hidden /> Favoritas
          </FilterChip>
          {categories.map((c) => (
            <FilterChip key={c.name} active={category.toLowerCase() === c.name.toLowerCase()} onClick={() => setParam("categoria", category === c.name ? null : c.name)}>
              {c.name}
              <span className="tabular text-[11.5px] text-text-3">{c.count}</span>
              {/* extensão proporcional da categoria */}
              <span aria-hidden className="h-[3px] rounded-full bg-text-3/50" style={{ width: 4 + (c.count / maxCount) * 20 }} />
            </FilterChip>
          ))}
        </div>
      </div>

      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      {isLoading && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      )}
      {people && people.length === 0 && (
        <EmptyState
          title={debounced || category || favorites ? "Ninguém encontrado com esse filtro" : "Nenhuma pessoa cadastrada"}
          action={
            <Button variant="primary" onClick={() => setFormOpen(true)} icon={<UserPlus className="size-4" aria-hidden />}>
              Cadastrar pessoa
            </Button>
          }
        >
          {debounced ? `Nada corresponde a “${debounced}”.` : "Cadastre alguém ou registre uma memória: a IA pode criar o perfil para você."}
        </EmptyState>
      )}

      {people && people.length > 0 && (
        <div className={clsx("rounded-panel border border-line-soft bg-surface overflow-hidden transition-opacity", isFetching && "opacity-80")}>
          <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_96px_80px] gap-4 px-4 py-2.5 border-b border-line-soft catalog">
            <span>Pessoa</span>
            <span>Categorias</span>
            <span>Aniversário</span>
            <span className="text-right">Memórias</span>
            <span className="text-right">Magnitude</span>
          </div>
          <ul className="stagger">
            {people.map((p) => {
              const nextDays = p.next_birthday ? Math.round((new Date(`${p.next_birthday}T00:00:00`).getTime() - new Date(today.toDateString()).getTime()) / 86400000) : null;
              return (
                <li key={p.id} className={clsx("border-b border-line-soft last:border-0", Date.now() - new Date(p.created_at).getTime() < 20_000 && "just-added")}>
                  <Link
                    to={`/pessoas/${p.id}`}
                    viewTransition
                    state={{ name: p.name, photo: p.photo_url }}
                    onPointerEnter={() => prefetch(p.id)}
                    onPointerDown={() => prefetch(p.id)}
                    className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_96px_80px] items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 focus-visible:bg-surface-2"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <PersonPortal personId={p.id}>
                        <Avatar name={p.name} photoUrl={p.photo_url} size={42} memoryCount={p.memory_count} />
                      </PersonPortal>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[15.5px] font-medium">{p.name}</span>
                          {p.is_favorite && <Star className="size-3.5 text-gold-fg fill-current shrink-0" aria-label="Favorita" />}
                          {p.source === "demo" && <span className="catalog !text-[9.5px] border border-line rounded px-1">demo</span>}
                        </span>
                        <span className="block truncate text-[13.5px] text-text-3">
                          {[p.nicknames.length ? `“${p.nicknames.join("”, “")}”` : null, p.occupation].filter(Boolean).join(" · ") || " "}
                        </span>
                      </span>
                    </span>
                    <span className="hidden md:flex flex-wrap gap-1 min-w-0">
                      {p.categories.map((c) => (
                        <span key={c} className="rounded-[6px] bg-surface-2 px-1.5 text-[13px] text-text-2">
                          {c}
                        </span>
                      ))}
                    </span>
                    <span className="hidden md:block text-[14px] text-text-2">
                      {p.next_birthday ? (
                        <>
                          {formatDay(p.next_birthday, false)}
                          {nextDays !== null && nextDays <= 30 && <span className="text-gold-fg"> · {daysUntilLabel(nextDays)}</span>}
                        </>
                      ) : (
                        <span className="text-text-3">—</span>
                      )}
                    </span>
                    <span className="tabular text-right text-[13.5px] text-text-2">
                      <span className="md:hidden text-text-3">{p.memory_count} mem.</span>
                      <span className="hidden md:inline">{p.memory_count}</span>
                    </span>
                    <span className="hidden md:block tabular text-right text-[13.5px] text-text-3">{magnitude(p.memory_count)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <PersonForm open={formOpen} onOpenChange={setFormOpen} onSaved={(p) => navigate(`/pessoas/${p.id}`)} />
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        "inline-flex shrink-0 items-center gap-1.5 h-9 rounded-full border px-3.5 text-[14px] transition-colors",
        active ? "border-gold-fg bg-gold-soft text-text" : "border-line text-text-2 hover:text-text hover:border-text-3",
      )}
    >
      {children}
    </button>
  );
}
