import type { AttributeKind, BirthDate, FactStatus, GoalStatus, MemoryKind, NoteKind, OutcomeRating, ProjectStatus, RelationshipType } from "./types";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Converte "AAAA-MM-DD" em Date local (sem deslocamento de fuso). */
export function parseDay(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatDay(value: string | null | undefined, withYear = true): string {
  if (!value) return "";
  const date = parseDay(value);
  const base = `${String(date.getDate()).padStart(2, "0")} ${MONTHS[date.getMonth()]}`;
  return withYear ? `${base} ${date.getFullYear()}` : base;
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function relativeTime(value: string): string {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return formatDay(value.slice(0, 10));
}

export function daysUntilLabel(days: number): string {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  return `em ${days} dias`;
}

export function formatBirth(birth: BirthDate | null | undefined): string | null {
  if (!birth || !birth.day || !birth.month) return birth?.year ? `ano ${birth.year}` : null;
  const text = `${birth.day} de ${MONTHS_LONG[birth.month - 1]}`;
  return birth.year ? `${text} de ${birth.year}` : text;
}

export function formatAge(age: number): string {
  if (age === 0) return "menos de 1 ano";
  return `${age} ${age === 1 ? "ano" : "anos"}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * Magnitude da estrela: como na astronomia, número menor = mais brilhante.
 * Aqui o brilho é o quanto você sabe sobre a pessoa (memórias registradas).
 */
export function magnitude(memoryCount: number): number {
  if (memoryCount >= 20) return 1;
  if (memoryCount >= 10) return 2;
  if (memoryCount >= 5) return 3;
  if (memoryCount >= 2) return 4;
  if (memoryCount >= 1) return 5;
  return 6;
}

/** Diâmetro em px do ponto da estrela para cada magnitude. */
export function starSize(mag: number): number {
  return [0, 14, 12, 10, 8, 6.5, 6][mag] ?? 6;
}

export const ATTRIBUTE_LABELS: Record<AttributeKind, string> = {
  like: "Gosta de",
  dislike: "Não gosta de",
  interest: "Interesses",
  preference: "Preferências",
  trait: "Personalidade",
  skill: "Habilidades",
  care: "Restrições e cuidados",
  other: "Outras informações",
};

export const ATTRIBUTE_SINGULAR: Record<AttributeKind, string> = {
  like: "Gosto",
  dislike: "Desgosto",
  interest: "Interesse",
  preference: "Preferência",
  trait: "Traço",
  skill: "Habilidade",
  care: "Cuidado",
  other: "Outro",
};

export const ATTRIBUTE_ORDER: AttributeKind[] = ["like", "dislike", "interest", "preference", "care", "trait", "skill", "other"];

export const RELATIONSHIP_LABELS: Record<RelationshipType, string> = {
  friendship: "Amizade",
  family: "Família",
  work: "Trabalho",
  romantic: "Amor",
  acquaintance: "Conhecidos",
  other: "Outro",
};

export const RELATIONSHIP_TYPES: RelationshipType[] = ["friendship", "family", "work", "romantic", "acquaintance", "other"];

/** Cor espectral de cada tipo de relação (variável CSS). */
export const RELATIONSHIP_COLOR: Record<RelationshipType, string> = {
  friendship: "var(--friend)",
  family: "var(--family)",
  work: "var(--work)",
  romantic: "var(--romantic)",
  acquaintance: "var(--acquaint)",
  other: "var(--other)",
};

export const MEMORY_KIND_LABELS: Record<MemoryKind, string> = {
  note: "Anotação",
  event: "Acontecimento",
  fact: "Fato",
};

export const STATUS_LABELS: Record<FactStatus, string> = {
  confirmed: "Confirmado",
  interpretation: "Interpretação",
  suggestion: "Sugestão",
};

export const SOURCE_LABELS: Record<string, string> = {
  manual: "Registro manual",
  ai_extraction: "Interpretado pela IA e confirmado",
  demo: "Demonstração",
  chat: "Chat",
  import: "Importação",
};

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  note: "Nota",
  idea: "Ideia",
  reference: "Referência",
  reflection: "Reflexão",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: "Ativo",
  paused: "Pausado",
  done: "Concluído",
  archived: "Arquivado",
};

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "Ativa",
  paused: "Pausada",
  achieved: "Alcançada",
  abandoned: "Abandonada",
};

export const MOOD_LABELS = ["", "Muito mal", "Mal", "Neutro", "Bem", "Muito bem"];
export const ENERGY_LABELS = ["", "Esgotado", "Cansado", "Normal", "Disposto", "Elétrico"];

export const OUTCOME_LABELS: Record<OutcomeRating, string> = {
  better: "Melhor que o esperado",
  as_expected: "Como o esperado",
  worse: "Pior que o esperado",
};

/** Soma dias a uma data "AAAA-MM-DD" (meses também, para "revisar em 3 meses"). */
export function addToDay(value: string, { days = 0, months = 0 }: { days?: number; months?: number }): string {
  const date = parseDay(value);
  const day = date.getDate();
  date.setMonth(date.getMonth() + months, 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last) + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "02–08 nov 2026" ou "novembro de 2026". */
export function formatPeriod(period: "week" | "month", start: string, end: string): string {
  const a = parseDay(start);
  const b = parseDay(end);
  if (period === "month") return `${MONTHS_LONG[a.getMonth()]} de ${a.getFullYear()}`;
  const sameMonth = a.getMonth() === b.getMonth();
  const left = sameMonth ? String(a.getDate()).padStart(2, "0") : formatDay(start, false);
  return `${left}–${formatDay(end, false)} ${b.getFullYear()}`;
}

/** Duração curta em português: "0,4s", "12s", "1min 05s". */
export function formatDuration(ms: number): string {
  if (ms < 10_000) return `${(Math.max(ms, 0) / 1000).toFixed(1).replace(".", ",")}s`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}min ${String(seconds % 60).padStart(2, "0")}s`;
}
