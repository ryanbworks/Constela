import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, qs } from "./api";
import type {
  AISettings,
  AIStatus,
  AuthStatus,
  BackupInfo,
  CategoryCount,
  Conflict,
  Conversation,
  ConversationDetail,
  Dashboard,
  DuplicateCandidate,
  Extraction,
  Graph,
  MemoryDetail,
  MemoryPage,
  PersonDetail,
  PersonSummary,
  RelatedItem,
  Relationship,
  SearchResult,
  SemanticStatus,
  SessionInfo,
  TimelineItem,
} from "./types";

export const keys = {
  auth: ["auth"] as const,
  dashboard: ["dashboard"] as const,
  people: (params?: object) => ["people", params ?? {}] as const,
  person: (id: string) => ["person", id] as const,
  categories: ["categories"] as const,
  memories: (params?: object) => ["memories", params ?? {}] as const,
  memory: (id: string) => ["memory", id] as const,
  timeline: (id: string) => ["timeline", id] as const,
  graph: ["graph"] as const,
  conflicts: (params?: object) => ["conflicts", params ?? {}] as const,
  extractions: ["extractions"] as const,
  conversations: ["conversations"] as const,
  conversation: (id: string) => ["conversation", id] as const,
  aiStatus: ["ai-status"] as const,
  aiSettings: ["ai-settings"] as const,
  sessions: ["sessions"] as const,
  backups: ["backups"] as const,
  search: (q: string) => ["search", q] as const,
  semanticSearch: (q: string) => ["semantic-search", q] as const,
  semanticStatus: ["semantic-status"] as const,
  related: (type: string, id: string) => ["related", type, id] as const,
};

export function useAuthStatus() {
  return useQuery({ queryKey: keys.auth, queryFn: () => api.get<AuthStatus>("/auth/status"), staleTime: 60_000 });
}

export function useDashboard() {
  return useQuery({ queryKey: keys.dashboard, queryFn: () => api.get<Dashboard>("/dashboard") });
}

export function usePeople(params: { q?: string; category?: string; sort?: string; favorites?: boolean } = {}) {
  return useQuery({
    queryKey: keys.people(params),
    queryFn: () => api.get<PersonSummary[]>(`/people${qs(params)}`),
    placeholderData: keepPreviousData,
  });
}

export function usePerson(id: string | undefined) {
  return useQuery({
    queryKey: keys.person(id ?? ""),
    queryFn: () => api.get<PersonDetail>(`/people/${id}`),
    enabled: Boolean(id),
  });
}

/** Começa a carregar o perfil antes do clique terminar (o portal precisa do avatar pronto). */
export function usePrefetchPerson() {
  const client = useQueryClient();
  return (id: string) =>
    client.prefetchQuery({ queryKey: keys.person(id), queryFn: () => api.get<PersonDetail>(`/people/${id}`), staleTime: 10_000 });
}

export function useCategories() {
  return useQuery({ queryKey: keys.categories, queryFn: () => api.get<CategoryCount[]>("/people/categories") });
}

export function useDuplicates(name: string, exclude?: string) {
  const debounced = useDebounced(name.trim(), 350);
  return useQuery({
    queryKey: ["duplicates", debounced, exclude],
    queryFn: () => api.get<DuplicateCandidate[]>(`/people/duplicates${qs({ name: debounced, exclude })}`),
    enabled: debounced.length >= 2,
  });
}

export function useMemories(params: {
  q?: string;
  person_id?: string;
  kind?: string;
  status?: string;
  important?: boolean;
  limit?: number;
  offset?: number;
}) {
  return useQuery({
    queryKey: keys.memories(params),
    queryFn: () => api.get<MemoryPage>(`/memories${qs(params)}`),
    placeholderData: keepPreviousData,
  });
}

export function useMemory(id: string | undefined) {
  return useQuery({
    queryKey: keys.memory(id ?? ""),
    queryFn: () => api.get<MemoryDetail>(`/memories/${id}`),
    enabled: Boolean(id),
  });
}

export function useTimeline(id: string) {
  return useQuery({ queryKey: keys.timeline(id), queryFn: () => api.get<TimelineItem[]>(`/people/${id}/timeline`) });
}

export function useRelationships(entityId?: string) {
  return useQuery({
    queryKey: ["relationships", entityId ?? ""],
    queryFn: () => api.get<Relationship[]>(`/relationships${qs({ entity_id: entityId })}`),
  });
}

export function useGraph() {
  return useQuery({ queryKey: keys.graph, queryFn: () => api.get<Graph>("/graph") });
}

export function useConflicts(params: { status?: string; person_id?: string } = {}) {
  return useQuery({ queryKey: keys.conflicts(params), queryFn: () => api.get<Conflict[]>(`/conflicts${qs(params)}`) });
}

export function useExtractions() {
  return useQuery({ queryKey: keys.extractions, queryFn: () => api.get<Extraction[]>("/ai/extractions") });
}

export function useConversations() {
  return useQuery({ queryKey: keys.conversations, queryFn: () => api.get<Conversation[]>("/ai/conversations") });
}

export function useConversation(id: string | null) {
  return useQuery({
    queryKey: keys.conversation(id ?? ""),
    queryFn: () => api.get<ConversationDetail>(`/ai/conversations/${id}`),
    enabled: Boolean(id),
  });
}

export function useAIStatus() {
  return useQuery({
    queryKey: keys.aiStatus,
    queryFn: () => api.get<AIStatus>("/ai/status"),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useAISettings() {
  return useQuery({ queryKey: keys.aiSettings, queryFn: () => api.get<AISettings>("/ai/settings") });
}

export function useSessions() {
  return useQuery({ queryKey: keys.sessions, queryFn: () => api.get<SessionInfo[]>("/auth/sessions") });
}

export function useBackups() {
  return useQuery({ queryKey: keys.backups, queryFn: () => api.get<BackupInfo[]>("/backups") });
}

export function useSearch(q: string) {
  const debounced = useDebounced(q.trim(), 200);
  return useQuery({
    queryKey: keys.search(debounced),
    queryFn: () => api.get<SearchResult>(`/search${qs({ q: debounced })}`),
    enabled: debounced.length >= 1,
    placeholderData: keepPreviousData,
  });
}

/** Busca por significado: espera o usuário parar de digitar (cada consulta usa o modelo de embeddings). */
export function useSemanticSearch(q: string) {
  const debounced = useDebounced(q.trim(), 450);
  return useQuery({
    queryKey: keys.semanticSearch(debounced),
    queryFn: () => api.get<RelatedItem[]>(`/semantic/search${qs({ q: debounced, limit: 6 })}`),
    enabled: debounced.length >= 3,
    staleTime: 60_000,
    retry: false,
  });
}

export function useSemanticStatus() {
  return useQuery({
    queryKey: keys.semanticStatus,
    queryFn: () => api.get<SemanticStatus>("/semantic/status"),
    refetchInterval: (query) => (query.state.data?.running ? 2000 : false),
  });
}

/** Itens parecidos com um item já indexado (não chama a IA: usa os vetores guardados). */
export function useRelated(type: string, id: string | null | undefined) {
  return useQuery({
    queryKey: keys.related(type, id ?? ""),
    queryFn: () => api.get<RelatedItem[]>(`/semantic/related${qs({ type, id })}`),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

/** Invalida tudo que depende de pessoas/memórias depois de uma alteração. */
export function useInvalidateData() {
  const client = useQueryClient();
  return () => {
    const roots = ["dashboard", "people", "person", "categories", "memories", "memory", "timeline", "graph", "conflicts", "relationships", "search", "extractions", "related", "semantic-search"];
    return Promise.all(roots.map((root) => client.invalidateQueries({ queryKey: [root] })));
  };
}

/** Mutação que invalida os dados ao terminar com sucesso. */
export function useDataMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const invalidate = useInvalidateData();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidate() });
}

export function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const listener = () => setMatches(media.matches);
    listener();
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [query]);
  return matches;
}

export const useIsDesktop = () => useMediaQuery("(min-width: 1024px)");
