import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, ApiError, qs } from "./api";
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
  Decision,
  DecisionSummary,
  DuplicateCandidate,
  Extraction,
  Backlink,
  EntityRef,
  GoalDetail,
  GoalSummary,
  Graph,
  Habit,
  InboxItem,
  JournalEntry,
  JournalPage,
  JournalPrompt,
  JournalStats,
  NoteDetail,
  NotePage,
  SelfProfile,
  TagCount,
  MemoryDetail,
  MemoryPage,
  PersonDetail,
  PersonSummary,
  ProjectDetail,
  ProjectSummary,
  ReconnectItem,
  Review,
  ReviewPeriod,
  ReviewSummary,
  CalendarEvents,
  Flashcard,
  GoogleStatus,
  StudyBlock,
  StudySummary,
  StudyTimer,
  Subject,
  SubjectDetail,
  Task,
  TodayPanel,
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
  notes: (params?: object) => ["notes", params ?? {}] as const,
  note: (id: string) => ["note", id] as const,
  noteTags: ["note-tags"] as const,
  backlinks: (id: string) => ["backlinks", id] as const,
  lookup: (q: string) => ["lookup", q] as const,
  journal: (params?: object) => ["journal", params ?? {}] as const,
  journalEntry: (day: string) => ["journal-entry", day] as const,
  journalStats: (days: number) => ["journal-stats", days] as const,
  journalPrompt: (day: string) => ["journal-prompt", day] as const,
  self: ["self"] as const,
  inbox: (status: string) => ["inbox", status] as const,
  inboxCount: ["inbox-count"] as const,
  decisions: (params?: object) => ["decisions", params ?? {}] as const,
  decision: (id: string) => ["decision", id] as const,
  reviews: (params?: object) => ["reviews", params ?? {}] as const,
  review: (id: string) => ["review", id] as const,
  reviewPreview: (period: string) => ["review-preview", period] as const,
  today: ["today"] as const,
  inboxTypes: ["inbox-types"] as const,
  projects: (params?: object) => ["projects", params ?? {}] as const,
  project: (id: string) => ["project", id] as const,
  tasks: (params?: object) => ["tasks", params ?? {}] as const,
  goals: (params?: object) => ["goals", params ?? {}] as const,
  goal: (id: string) => ["goal", id] as const,
  habits: (params?: object) => ["habits", params ?? {}] as const,
  reconnect: ["reconnect"] as const,
  chatSuggestions: (personId?: string) => ["chat-suggestions", personId ?? ""] as const,
  subjects: (params?: object) => ["subjects", params ?? {}] as const,
  subject: (id: string) => ["subject", id] as const,
  studySummary: ["study-summary"] as const,
  studyTimer: ["study-timer"] as const,
  flashcards: (params?: object) => ["flashcards", params ?? {}] as const,
  studyBlocks: (day?: string) => ["study-blocks", day ?? ""] as const,
  googleStatus: ["google-status"] as const,
  calendarEvents: ["calendar-events"] as const,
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

/** Sugestões para começar a conversa, tiradas do que pede atenção nos seus dados. */
export function useChatSuggestions(personId?: string) {
  return useQuery({
    queryKey: keys.chatSuggestions(personId),
    queryFn: () => api.get<{ suggestions: string[] }>(`/ai/suggestions${personId ? `?person_id=${personId}` : ""}`),
    select: (data) => data.suggestions,
    staleTime: 60_000,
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

// ------------------------------------------------------------ segundo cérebro
export function useNotes(params: { q?: string; kind?: string; tag?: string; pinned?: boolean; archived?: boolean; limit?: number }) {
  return useQuery({
    queryKey: keys.notes(params),
    queryFn: () => api.get<NotePage>(`/notes${qs(params)}`),
    placeholderData: keepPreviousData,
  });
}

export function useNote(id: string | undefined) {
  return useQuery({ queryKey: keys.note(id ?? ""), queryFn: () => api.get<NoteDetail>(`/notes/${id}`), enabled: Boolean(id) });
}

export function useNoteTags() {
  return useQuery({ queryKey: keys.noteTags, queryFn: () => api.get<TagCount[]>("/notes/tags") });
}

export function useBacklinks(entityId: string | undefined) {
  return useQuery({
    queryKey: keys.backlinks(entityId ?? ""),
    queryFn: () => api.get<Backlink[]>(`/backlinks/${entityId}`),
    enabled: Boolean(entityId),
  });
}

/** Autocompletar de [[links]]: pessoas, notas, projetos e metas. */
export function useEntityLookup(q: string | null) {
  const debounced = useDebounced(q ?? "", 120);
  return useQuery({
    queryKey: keys.lookup(debounced),
    queryFn: () => api.get<EntityRef[]>(`/entities/lookup${qs({ q: debounced, limit: 6 })}`),
    enabled: q !== null,
    placeholderData: keepPreviousData,
  });
}

export function useJournal(params: { q?: string; from?: string; to?: string; limit?: number }) {
  return useQuery({
    queryKey: keys.journal(params),
    queryFn: () => api.get<JournalPage>(`/journal${qs(params)}`),
    placeholderData: keepPreviousData,
  });
}

/** Entrada de um dia. ``null`` quando ainda não há nada escrito nesse dia. */
export function useJournalEntry(day: string) {
  return useQuery({
    queryKey: keys.journalEntry(day),
    queryFn: async () => {
      try {
        return await api.get<JournalEntry>(`/journal/${day}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

export function useJournalStats(days = 30) {
  return useQuery({ queryKey: keys.journalStats(days), queryFn: () => api.get<JournalStats>(`/journal/stats${qs({ days })}`) });
}

export function useJournalPrompt(day: string) {
  return useQuery({
    queryKey: keys.journalPrompt(day),
    queryFn: () => api.get<JournalPrompt>(`/journal/prompt${qs({ day })}`),
    staleTime: Infinity,
  });
}

export function useSelfProfile() {
  return useQuery({ queryKey: keys.self, queryFn: () => api.get<SelfProfile>("/self") });
}

// --------------------------------------------------------- caixa de entrada
export function useInbox(status: "open" | "processed" = "open") {
  return useQuery({ queryKey: keys.inbox(status), queryFn: () => api.get<InboxItem[]>(`/inbox${qs({ status })}`) });
}

export function useInboxCount() {
  return useQuery({ queryKey: keys.inboxCount, queryFn: () => api.get<{ open: number }>("/inbox/count"), refetchOnWindowFocus: true });
}

/** Destinos disponíveis para itens da caixa de entrada (dependem dos módulos ativos). */
export function useInboxTypes() {
  return useQuery({ queryKey: keys.inboxTypes, queryFn: () => api.get<{ types: string[] }>("/inbox/types"), staleTime: Infinity });
}

// ------------------------------------------------- metas, hábitos e projetos
export function useProjects(params: { kind?: string; status?: string } = {}) {
  return useQuery({ queryKey: keys.projects(params), queryFn: () => api.get<ProjectSummary[]>(`/projects${qs(params)}`) });
}

export function useProject(id: string | undefined) {
  return useQuery({ queryKey: keys.project(id ?? ""), queryFn: () => api.get<ProjectDetail>(`/projects/${id}`), enabled: Boolean(id) });
}

export function useTasks(params: { project_id?: string; loose?: boolean; done?: boolean; due_until?: string; limit?: number } = {}) {
  return useQuery({ queryKey: keys.tasks(params), queryFn: () => api.get<Task[]>(`/tasks${qs(params)}`) });
}

export function useGoals(params: { status?: string } = {}) {
  return useQuery({ queryKey: keys.goals(params), queryFn: () => api.get<GoalSummary[]>(`/goals${qs(params)}`) });
}

export function useGoal(id: string | null | undefined) {
  return useQuery({ queryKey: keys.goal(id ?? ""), queryFn: () => api.get<GoalDetail>(`/goals/${id}`), enabled: Boolean(id) });
}

export function useHabits(params: { active?: boolean } = { active: true }) {
  return useQuery({ queryKey: keys.habits(params), queryFn: () => api.get<Habit[]>(`/habits${qs(params)}`) });
}

export function useSubjects(params: { archived?: boolean } = {}) {
  return useQuery({ queryKey: keys.subjects(params), queryFn: () => api.get<Subject[]>(`/subjects${qs(params)}`) });
}

export function useSubject(id: string | null | undefined) {
  return useQuery({ queryKey: keys.subject(id ?? ""), queryFn: () => api.get<SubjectDetail>(`/subjects/${id}`), enabled: Boolean(id) });
}

export function useStudySummary() {
  return useQuery({ queryKey: keys.studySummary, queryFn: () => api.get<StudySummary>("/study/summary"), refetchOnWindowFocus: true });
}

/** Timer de estudo: vive no servidor; confere de tempos em tempos (outro dispositivo pode ter parado). */
export function useStudyTimer() {
  return useQuery({ queryKey: keys.studyTimer, queryFn: () => api.get<StudyTimer>("/study/timer"), refetchInterval: 60_000, refetchOnWindowFocus: true });
}

export function useFlashcards(params: { subject_id?: string; due?: boolean } = {}, enabled = true) {
  return useQuery({ queryKey: keys.flashcards(params), queryFn: () => api.get<Flashcard[]>(`/flashcards${qs(params)}`), enabled });
}

export function useStudyBlocks(day?: string) {
  return useQuery({ queryKey: keys.studyBlocks(day), queryFn: () => api.get<StudyBlock[]>(`/study/blocks${qs({ day })}`) });
}

export function useGoogleStatus() {
  return useQuery({ queryKey: keys.googleStatus, queryFn: () => api.get<GoogleStatus>("/google/status") });
}

export function useCalendarEvents(enabled = true) {
  return useQuery({ queryKey: keys.calendarEvents, queryFn: () => api.get<CalendarEvents>("/google/events"), enabled, staleTime: 60_000 });
}

export function useReconnect() {
  return useQuery({ queryKey: keys.reconnect, queryFn: () => api.get<ReconnectItem[]>("/people-reconnect") });
}

// ------------------------------------------------ decisões, revisões e hoje
export function useDecisions(params: { status?: "open" | "reviewed" | "due"; q?: string } = {}) {
  return useQuery({ queryKey: keys.decisions(params), queryFn: () => api.get<DecisionSummary[]>(`/decisions${qs(params)}`), placeholderData: keepPreviousData });
}

export function useDecision(id: string | null | undefined) {
  return useQuery({ queryKey: keys.decision(id ?? ""), queryFn: () => api.get<Decision>(`/decisions/${id}`), enabled: Boolean(id) });
}

export function useReviews(params: { period?: ReviewPeriod } = {}) {
  return useQuery({
    queryKey: keys.reviews(params),
    queryFn: () => api.get<ReviewSummary[]>(`/reviews${qs(params)}`),
    // A reflexão é gerada em segundo plano: atualiza a lista enquanto houver alguma pendente.
    refetchInterval: (query) => (query.state.data?.some((r) => r.status === "pending") ? 5000 : false),
  });
}

export function useReview(id: string | null | undefined) {
  return useQuery({
    queryKey: keys.review(id ?? ""),
    queryFn: () => api.get<Review>(`/reviews/${id}`),
    enabled: Boolean(id),
    refetchInterval: (query) => (query.state.data?.status === "pending" ? 4000 : false),
  });
}

/** Números do período atual até agora (nada é salvo). */
export function useReviewPreview(period: ReviewPeriod, enabled = true) {
  return useQuery({ queryKey: keys.reviewPreview(period), queryFn: () => api.get<Review>(`/reviews/preview${qs({ period })}`), enabled });
}

export function useToday() {
  return useQuery({ queryKey: keys.today, queryFn: () => api.get<TodayPanel>("/today"), refetchOnWindowFocus: true });
}

/** Invalida tudo que depende de pessoas/memórias depois de uma alteração. */
export function useInvalidateData() {
  const client = useQueryClient();
  return () => {
    const roots = ["dashboard", "people", "person", "categories", "memories", "memory", "timeline", "graph", "conflicts", "relationships", "search", "extractions", "related", "semantic-search", "notes", "note", "note-tags", "backlinks", "lookup", "journal", "journal-entry", "journal-stats", "self", "inbox", "inbox-count", "projects", "project", "tasks", "goals", "goal", "habits", "reconnect", "decisions", "decision", "reviews", "review", "review-preview", "today", "chat-suggestions", "subjects", "subject", "study-summary", "study-timer", "flashcards", "study-blocks", "google-status", "calendar-events"];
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
