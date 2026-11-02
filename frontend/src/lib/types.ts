// Tipos espelhando os esquemas da API (backend/app/schemas).

export type AttributeKind = "interest" | "like" | "dislike" | "preference" | "trait" | "skill" | "care" | "other";
export type SaveMode = "auto" | "profile" | "memory";
export type FactStatus = "confirmed" | "interpretation" | "suggestion";
export type RelationshipType = "friendship" | "family" | "work" | "romantic" | "acquaintance" | "other";
export type MemoryKind = "note" | "event" | "fact";

export interface User {
  id: string;
  username: string;
  created_at: string;
}

export interface AuthStatus {
  setup_required: boolean;
  setup_code_required: boolean;
  authenticated: boolean;
  user: User | null;
}

export interface SessionInfo {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export interface BirthDate {
  day: number | null;
  month: number | null;
  year: number | null;
}

export interface PersonRef {
  id: string;
  name: string;
  photo_url: string | null;
}

export interface Attribute {
  id: string;
  kind: AttributeKind;
  value: string;
  status: FactStatus;
  source: string;
  memory_id: string | null;
  created_at: string;
}

export interface Gift {
  id: string;
  person_id: string;
  description: string;
  direction: "given" | "received";
  occasion: string | null;
  given_on: string | null;
  price: number | null;
  reaction: string | null;
  memory_id: string | null;
  created_at: string;
}

export interface PersonConnection {
  id: string;
  person: PersonRef;
  type: RelationshipType;
  label: string | null;
  direction: "outgoing" | "incoming" | "mutual";
  status: FactStatus;
  notes: string | null;
}

export interface PersonSummary {
  id: string;
  name: string;
  nicknames: string[];
  categories: string[];
  occupation: string | null;
  photo_url: string | null;
  is_favorite: boolean;
  birth: BirthDate | null;
  next_birthday: string | null;
  memory_count: number;
  relationship_count: number;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface PersonDetail extends PersonSummary {
  current_age: number | null;
  next_birthday_age: number | null;
  description: string | null;
  notes: string | null;
  attributes: Attribute[];
  relationships: PersonConnection[];
  gifts: Gift[];
  open_conflicts: number;
  contact_every_days: number | null;
  last_contact: string | null;
  days_since_contact: number | null;
  contact_overdue_days: number | null;
}

export interface PersonInput {
  name?: string;
  nicknames?: string[];
  categories?: string[];
  description?: string | null;
  occupation?: string | null;
  birth?: BirthDate | null;
  notes?: string | null;
  is_favorite?: boolean;
  attributes?: { kind: AttributeKind; value: string; status: FactStatus }[];
}

export interface OrganizedPerson {
  occupation: string | null;
  description: string | null;
  nicknames: string[];
  categories: string[];
  birth: BirthDate | null;
  attributes: { kind: AttributeKind; value: string; status: FactStatus }[];
  warnings: string[];
}

export interface CategoryCount {
  name: string;
  count: number;
}

export interface DuplicateCandidate {
  id: string;
  name: string;
  nicknames: string[];
  photo_url: string | null;
  reason: string;
}

export interface MemoryRevision {
  id: string;
  change_type: string;
  changed_by: string;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface Memory {
  id: string;
  content: string;
  kind: MemoryKind;
  structured: Record<string, unknown> | null;
  occurred_on: string | null;
  occurred_text: string | null;
  source: string;
  status: FactStatus;
  important: boolean;
  people: PersonRef[];
  created_at: string;
  updated_at: string;
}

export interface MemoryDetail extends Memory {
  revisions: MemoryRevision[];
}

export interface MemoryPage {
  items: Memory[];
  total: number;
}

export interface MemoryInput {
  content?: string;
  person_ids?: string[];
  kind?: MemoryKind;
  occurred_on?: string | null;
  occurred_text?: string | null;
  important?: boolean;
  status?: FactStatus;
}

export interface TimelineItem {
  type: "memory" | "gift" | "relationship" | "person_created";
  id: string;
  date: string;
  date_is_record: boolean;
  title: string;
  detail: string | null;
  memory: Memory | null;
}

export interface Relationship {
  id: string;
  source: PersonRef;
  target: PersonRef;
  type: RelationshipType;
  label: string | null;
  directed: boolean;
  status: FactStatus;
  origin: string;
  notes: string | null;
  created_at: string;
}

export interface Conflict {
  id: string;
  entity: PersonRef;
  field: "occupation" | "description" | "birth_date" | "attribute";
  existing_value: Record<string, unknown> | null;
  proposed_value: Record<string, unknown>;
  memory_id: string | null;
  status: "open" | "resolved";
  resolution: string | null;
  created_at: string;
}

export interface BirthdayItem {
  person: PersonRef;
  date: string;
  days_until: number;
  turning: number | null;
}

export interface Dashboard {
  people_count: number;
  memory_count: number;
  relationship_count: number;
  recent_memories: Memory[];
  recent_people: PersonSummary[];
  upcoming_birthdays: BirthdayItem[];
  highlights: Memory[];
  open_conflicts: number;
  pending_extractions: number;
  has_demo_data: boolean;
}

export interface SearchResult {
  people: PersonSummary[];
  memories: Memory[];
}

export interface GraphNode {
  id: string;
  type: string;
  name: string;
  nicknames: string[];
  categories: string[];
  occupation: string | null;
  photo_url: string | null;
  is_favorite: boolean;
  x: number | null;
  y: number | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: RelationshipType;
  label: string | null;
  directed: boolean;
  status: FactStatus;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// ------------------------------------------------------------------ IA
export interface ProposalField {
  include: boolean;
  value?: string | null;
  day?: number | null;
  month?: number | null;
  year?: number | null;
  text?: string;
  state: "new" | "same" | "conflict";
  existing?: unknown;
  grounded?: boolean;
}

export interface ProposalAttribute {
  kind: AttributeKind;
  value: string;
  include: boolean;
  status: FactStatus;
  grounded?: boolean;
  state: "new" | "known" | "conflict";
  conflict_with?: { attribute_id: string; kind: string; value: string } | null;
}

export interface ProposalGift {
  description: string;
  direction: "given" | "received";
  occasion: string | null;
  include: boolean;
}

export interface Candidate {
  id: string;
  name: string;
  nicknames: string[];
  photo_url: string | null;
  occupation: string | null;
  exact: boolean;
}

export interface ProposalPerson {
  key: string;
  name: string;
  action: "create" | "link" | "ambiguous";
  match_id: string | null;
  candidates: Candidate[];
  include: boolean;
  nicknames: string[];
  relation_to_user?: string;
  categories: string[];
  fields: Record<string, ProposalField>;
  attributes: ProposalAttribute[];
  gifts: ProposalGift[];
}

export interface ProposalRelationship {
  a: string;
  b: string;
  type: RelationshipType;
  label: string | null;
  include: boolean;
  state: "new" | "known";
  status?: FactStatus;
}

export interface Proposal {
  save_memory?: boolean;
  memory: {
    content: string;
    kind: MemoryKind;
    summary: string | null;
    occurred_text: string | null;
    occurred_on: string | null;
    important: boolean;
  };
  people: ProposalPerson[];
  relationships: ProposalRelationship[];
  uncertain: string[];
  warnings: string[];
}

export interface Extraction {
  id: string;
  input_text: string;
  status: "pending" | "applied" | "discarded" | "failed";
  model: string | null;
  error: string | null;
  proposal: Proposal | null;
  memory_id: string | null;
  created_at: string;
}

export interface ApplyResult {
  memory_id: string | null;
  created_people: { id: string; name: string }[];
  linked_people: { id: string; name: string }[];
  conflicts: number;
}

export interface ChatFact {
  label: string;
  ref: string;
  text: string;
  person_ids: string[];
}

export type AIKind = "boost" | "normal";

/** Qual IA atendeu a resposta e quanto tempo levou. */
export interface ChatMeta {
  ai: AIKind;
  label: string;
  model: string;
  /** chat = conversa curta; query = consulta aos registros; action = registro/ação. */
  path: "chat" | "query" | "action";
  total_ms: number;
  first_token_ms?: number | null;
  load_ms?: number | null;
  tokens?: number | null;
  tokens_per_s?: number | null;
  suggestions?: string[];
}

export interface ChatAI {
  kind: AIKind;
  label: string;
  model: string;
  loaded: boolean | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context: ChatFact[] | null;
  meta?: ChatMeta | null;
  created_at: string;
}

export interface AIWarmup {
  ai: AIKind | null;
  model: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

export interface Conversation {
  id: string;
  title: string;
  entity_id: string | null;
  entity_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: ChatMessage[];
}

export interface Recommendation {
  title: string;
  reason: string;
  facts: { label: string; text: string }[];
}

export interface RecommendResponse {
  person_id: string;
  budget: number | null;
  suggestions: Recommendation[];
  message: string | null;
  disclaimer: string;
}

export interface AIStatus {
  available: boolean;
  model: string;
  model_installed: boolean;
  models: string[];
  version: string | null;
  error: string | null;
  ollama_url: string;
  is_local: boolean;
  boost_url: string | null;
  boost_model: string | null;
  boost_enabled: boolean;
  boost_available: boolean | null;
  boost_model_installed: boolean | null;
  boost_models: string[];
  boost_error: string | null;
  /** Quem atende agora: o Boost, a Normal ou nenhuma. */
  active: "boost" | "normal" | null;
  /** Alguma IA está pronta para responder. */
  ready: boolean;
}

export interface AISettings {
  ollama_url: string;
  model: string;
  temperature: number;
  top_p: number;
  num_ctx: number;
  num_predict: number;
  num_thread: number | null;
  keep_alive: string;
  think: boolean;
  request_timeout: number;
  allow_remote: boolean;
  semantic_enabled: boolean;
  embed_model: string;
  boost_url: string | null;
  boost_model: string | null;
  boost_enabled: boolean;
}

export interface SemanticCoverage {
  label: string;
  indexed: number;
  total: number;
}

export interface SemanticStatus {
  enabled: boolean;
  model: string;
  model_installed: boolean;
  indexed: number;
  total: number;
  by_type: Record<string, SemanticCoverage>;
  running: boolean;
  last_run: string | null;
  last_error: string | null;
}

/** Item encontrado pela busca por significado (qualquer tipo: memória, pessoa, nota...). */
export interface RelatedItem {
  type: string;
  type_label: string;
  id: string;
  score: number;
  title: string;
  snippet: string;
  href: string;
  date: string | null;
}

export interface BackupInfo {
  name: string;
  size: number;
  created_at: string;
  automatic: boolean;
}

// ------------------------------------------------------------ segundo cérebro
export type NoteKind = "note" | "idea" | "reference" | "reflection";

export interface EntityRef {
  id: string;
  type: string;
  type_label: string;
  name: string;
  href: string;
}

export interface Backlink {
  source_type: string;
  type_label: string;
  id: string;
  title: string;
  snippet: string;
  href: string;
  date: string | null;
}

export interface NoteSummary {
  id: string;
  title: string;
  kind: NoteKind;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  excerpt: string;
  source_url: string | null;
  source: string;
  backlink_count: number;
  created_at: string;
  updated_at: string;
}

export interface NoteDetail extends NoteSummary {
  body: string;
  links: EntityRef[];
  link_targets: Record<string, EntityRef>;
  missing_links: string[];
  backlinks: Backlink[];
}

export interface NotePage {
  items: NoteSummary[];
  total: number;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface JournalEntry {
  id: string;
  day: string;
  content: string;
  mood: number | null;
  energy: number | null;
  prompt: string | null;
  tags: string[];
  links: EntityRef[];
  link_targets: Record<string, EntityRef>;
  missing_links: string[];
  created_at: string;
  updated_at: string;
}

export interface JournalPage {
  items: JournalEntry[];
  total: number;
}

export interface JournalStats {
  days: number;
  series: { day: string; mood: number | null; energy: number | null; has_entry: boolean }[];
  entries: number;
  streak: number;
  mood_avg: number | null;
  energy_avg: number | null;
  total_entries: number;
}

export interface JournalPrompt {
  prompt: string;
  source: "curated" | "ai";
}

export interface SelfProfile {
  display_name: string;
  about: string;
  mission: string;
  values: string[];
  strengths: string[];
  growth_areas: string[];
  life_areas: string[];
}

// --------------------------------------------------------- caixa de entrada
export type InboxType = "note" | "idea" | "reference" | "reflection" | "journal" | "memory" | "task";

export interface InboxSuggestion {
  type: InboxType;
  title: string;
  tags: string[];
  reason: string;
  people: { id: string; name: string }[];
}

export interface InboxItem {
  id: string;
  content: string;
  title: string | null;
  url: string | null;
  source: "manual" | "share";
  status: "open" | "processed";
  suggestion: InboxSuggestion | null;
  processed_type: string | null;
  processed_id: string | null;
  created_at: string;
  processed_at: string | null;
}

// ------------------------------------------------- metas, hábitos e projetos
export type ProjectKind = "project" | "area";
export type ProjectStatus = "active" | "paused" | "done" | "archived";
export type GoalStatus = "active" | "paused" | "achieved" | "abandoned";

export interface ProjectSummary {
  id: string;
  name: string;
  kind: ProjectKind;
  status: ProjectStatus;
  life_area: string | null;
  due_on: string | null;
  open_tasks: number;
  done_tasks: number;
  goal_count: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  project: EntityRef | null;
  due_on: string | null;
  done: boolean;
  done_at: string | null;
  source: string;
  created_at: string;
}

export interface GoalSummary {
  id: string;
  name: string;
  status: GoalStatus;
  life_area: string | null;
  target_date: string | null;
  progress: number;
  project: EntityRef | null;
  habit_count: number;
  created_at: string;
  updated_at: string;
  achieved_at: string | null;
}

export interface ProjectDetail extends ProjectSummary {
  description: string;
  link_targets: Record<string, EntityRef>;
  tasks: Task[];
  goals: GoalSummary[];
  backlinks: Backlink[];
}

export interface Habit {
  id: string;
  name: string;
  description: string;
  cadence: "daily" | "weekly";
  target: number;
  goal: EntityRef | null;
  active: boolean;
  streak: number;
  done_today: boolean;
  period_done: number;
  period_target: number;
  completion_rate: number;
  recent: { day: string; done: boolean }[];
  total_checks: number;
  created_at: string;
  /** build: algo a fazer; avoid: algo a evitar (o check-in é uma recaída). */
  kind: "build" | "avoid";
  last_slip: string | null;
}

export interface GoalDetail extends GoalSummary {
  description: string;
  why: string;
  link_targets: Record<string, EntityRef>;
  habits: Habit[];
  backlinks: Backlink[];
}

export interface ReconnectItem {
  person: PersonRef;
  contact_every_days: number;
  last_contact: string | null;
  days_since_contact: number | null;
  contact_overdue_days: number;
}

// ------------------------------------------------ decisões, revisões e hoje
export type OutcomeRating = "better" | "as_expected" | "worse";

export interface DecisionSummary {
  id: string;
  title: string;
  status: "open" | "reviewed";
  decided_on: string;
  review_on: string | null;
  due: boolean;
  days_until_review: number | null;
  outcome_rating: OutcomeRating | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface Decision extends DecisionSummary {
  context: string;
  options: string;
  choice: string;
  reasoning: string;
  expected: string;
  outcome: string;
  lesson: string;
  links: EntityRef[];
  link_targets: Record<string, EntityRef>;
  missing_links: string[];
  updated_at: string;
}

export type ReviewPeriod = "week" | "month";
export type ReviewStatus = "pending" | "ready" | "stats_only" | "failed" | "preview";

export interface ReviewSummary {
  id: string;
  period: ReviewPeriod;
  start: string;
  end: string;
  status: ReviewStatus;
  journal_entries: number;
  mood_avg: number | null;
  habit_rate: number | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewStats {
  days: number;
  journal_entries: number;
  mood_avg: number | null;
  energy_avg: number | null;
  mood_series: { day: string; mood: number | null; energy: number | null }[];
  habits: { id: string; name: string; cadence: "daily" | "weekly"; done: number; expected: number; rate: number }[];
  habit_rate: number | null;
  notes_created: number;
  memories_created: number;
  tasks_done: number;
  decisions_made: number;
  decisions_reviewed: number;
  goals_achieved: string[];
  people_contacted: { id: string; name: string }[];
  people_contacted_count: number;
  has_activity: boolean;
}

export interface ReviewFact {
  label: string;
  ref: string;
  text: string;
  href: string | null;
}

export interface Review extends ReviewSummary {
  stats: ReviewStats;
  content: string;
  facts: ReviewFact[];
  error: string | null;
  model: string | null;
}

export interface OnThisDayItem {
  type: "journal" | "memory";
  id: string;
  title: string;
  snippet: string;
  href: string;
  date: string;
  years_ago: number;
  people: { id: string; name: string }[];
}

export interface RediscoverItem {
  id: string;
  title: string;
  kind: NoteKind;
  snippet: string;
  href: string;
  pinned: boolean;
  created_at: string;
  age_days: number;
}

export interface TodayPanel {
  date: string;
  journal_written: boolean;
  prompt: string;
  habits: Habit[];
  tasks_due: Task[];
  decisions_due: DecisionSummary[];
  reconnect: ReconnectItem[];
  birthdays: BirthdayItem[];
  on_this_day: OnThisDayItem[];
  rediscover: RediscoverItem | null;
  latest_review: ReviewSummary | null;
}

// ------------------------------------------------------------------ estudos
export interface Subject {
  id: string;
  name: string;
  description: string;
  goal: EntityRef | null;
  weekly_target_minutes: number;
  exam_date: string | null;
  archived: boolean;
  week_minutes: number;
  week_sessions: number;
  remaining_minutes: number;
  last_studied: string | null;
  created_at: string;
  cards_total: number;
  cards_due: number;
}

export interface StudySession {
  id: string;
  subject: EntityRef;
  started_at: string;
  ended_at: string | null;
  minutes: number;
  source: "timer" | "chat" | "manual" | "calendar";
  focus: number | null;
  notes: string;
  auto_closed: boolean;
  running: boolean;
}

export interface SubjectDetail extends Subject {
  sessions: StudySession[];
  total_minutes: number;
  backlinks: Backlink[];
}

export interface StudyTimer {
  active: StudySession | null;
  finished?: StudySession | null;
  auto_closed?: StudySession | null;
}

export interface StudySummary {
  week_start: string;
  week_end: string;
  total_minutes: number;
  target_minutes: number;
  streak: number;
  days_studied: string[];
  subjects: Subject[];
  today: StudySession[];
  active: StudySession | null;
  cards_due: number;
}

export type CardGrade = "again" | "hard" | "good" | "easy";

export interface Flashcard {
  id: string;
  subject: EntityRef;
  front: string;
  back: string;
  source_type: "manual" | "note" | "text" | "chat";
  source_id: string | null;
  source_quote: string;
  suspended: boolean;
  due: string;
  interval_days: number;
  reps: number;
  lapses: number;
  last_reviewed_at: string | null;
  created_at: string;
  next_intervals: Record<CardGrade, number>;
}

export interface AIUsed {
  kind: "boost" | "normal";
  label: string;
  model: string;
}

export interface CardCheck {
  grade: CardGrade;
  feedback: string;
  ai: AIUsed | null;
}

export interface GeneratedCard {
  front: string;
  back: string;
  quote: string;
}

export interface CardGeneration {
  cards: GeneratedCard[];
  dropped: number;
  ai: AIUsed | null;
}

// ------------------------------------------------------ blocos e Google Agenda
export interface StudyBlock {
  id: string;
  subject: EntityRef;
  starts_at: string;
  ends_at: string;
  minutes: number;
  status: "planned" | "done" | "skipped";
  on_google: boolean;
}

export interface PlannedBlock {
  subject_id: string;
  subject: string;
  starts_at: string;
  ends_at: string;
  minutes: number;
}

/** Janelas de estudo por dia da semana ("0" = segunda … "6" = domingo), em "HH:MM". */
export type StudyWindows = Partial<Record<"0" | "1" | "2" | "3" | "4" | "5" | "6", [string, string][]>>;

export interface StudyPlan {
  blocks: PlannedBlock[];
  calendar_considered: boolean;
  calendar_fetched_at: string | null;
  windows: StudyWindows;
  summary: string;
}

export interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  account: string | null;
  calendar_id: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  client_id: string | null;
  redirect_uri: string;
}

export interface CalendarEvent {
  id: string | null;
  summary: string;
  start: string;
  end: string;
  all_day: boolean;
}

export interface CalendarEvents {
  fetched_at: string | null;
  events: CalendarEvent[];
}
