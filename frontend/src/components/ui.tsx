import clsx from "clsx";
import { LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { magnitude, initials, starSize, STATUS_LABELS } from "../lib/format";
import type { FactStatus } from "../lib/types";

// ------------------------------------------------------------------ botões
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-gold text-gold-ink hover:brightness-105 active:brightness-95 font-semibold disabled:bg-surface-2 disabled:text-text-3 disabled:!opacity-100",
  secondary: "bg-surface-2 text-text border border-line hover:bg-surface-3",
  ghost: "text-text-2 hover:text-text hover:bg-surface-2",
  danger: "bg-danger-soft text-danger border border-danger/30 hover:bg-danger/20",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[13.5px] gap-1.5",
  md: "h-10 px-4 text-[15px] gap-2",
  lg: "h-12 px-5 text-base gap-2",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, className, children, disabled, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center rounded-ctl whitespace-nowrap transition-[background-color,filter,color,scale] duration-150 active:scale-[0.97]",
        "disabled:opacity-50 disabled:pointer-events-none select-none",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export const IconButton = forwardRef<HTMLButtonElement, ButtonProps & { label: string }>(function IconButton(
  { label, variant = "ghost", size = "md", className, children, type = "button", ...props },
  ref,
) {
  const dim = size === "sm" ? "size-8" : size === "lg" ? "size-12" : "size-10";
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        "inline-flex items-center justify-center rounded-ctl shrink-0 transition-[background-color,color,scale] duration-150 active:scale-[0.94] disabled:opacity-50",
        VARIANTS[variant],
        dim,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});

// ---------------------------------------------------------------- campos
const fieldBase =
  "w-full rounded-ctl bg-surface border border-line text-text placeholder:text-text-3 px-3 transition-colors focus:outline-none focus:border-gold-fg focus-visible:outline-none focus:ring-2 focus:ring-gold-fg/25";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={clsx(fieldBase, "h-11 text-base sm:text-[15px]", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={clsx(fieldBase, "py-2.5 text-base sm:text-[15px] leading-relaxed resize-y min-h-24", className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={clsx(fieldBase, "h-11 text-base sm:text-[15px] pr-8 appearance-none bg-no-repeat", className)} style={{ backgroundImage: "linear-gradient(45deg, transparent 50%, var(--text-3) 50%), linear-gradient(135deg, var(--text-3) 50%, transparent 50%)", backgroundPosition: "calc(100% - 17px) 50%, calc(100% - 12px) 50%", backgroundSize: "5px 5px" }} {...props}>
      {children}
    </select>
  );
});

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13.5px] font-medium text-text-2">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-[13px] text-danger" role="alert">{error}</p>
      ) : hint ? (
        <p className="text-[13px] text-text-3">{hint}</p>
      ) : null}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; className?: string }) {
  return (
    <label className={clsx("inline-flex items-start gap-2.5 cursor-pointer select-none", className)}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-[3px] size-[18px] shrink-0 accent-[var(--gold-fg)] cursor-pointer"
      />
      <span className="text-[15px] text-text">{label}</span>
    </label>
  );
}

// ----------------------------------------------------- estrela e avatar
/** Ponto de estrela: o tamanho segue a magnitude (quanto se sabe da pessoa). */
export function StarDot({ count, className }: { count: number; className?: string }) {
  const mag = magnitude(count);
  const size = starSize(mag);
  return (
    <span
      aria-hidden
      className={clsx("inline-block rounded-full shrink-0", mag === 6 ? "border border-text-3" : "bg-star", className)}
      style={{ width: size, height: size }}
    />
  );
}

export function Avatar({
  name,
  photoUrl,
  size = 40,
  memoryCount,
  className,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  memoryCount?: number;
  className?: string;
}) {
  return (
    <span className={clsx("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      {photoUrl ? (
        <img src={photoUrl} alt="" className="size-full rounded-full object-cover bg-surface-3" loading="lazy" />
      ) : (
        <span
          aria-hidden
          className="size-full rounded-full bg-surface-3 text-text-2 grid place-items-center font-semibold"
          style={{ fontSize: Math.max(11, size * 0.36) }}
        >
          {initials(name)}
        </span>
      )}
      {memoryCount !== undefined && (
        <span className="absolute -right-0.5 -bottom-0.5 grid place-items-center rounded-full bg-ground p-[3px]">
          <StarDot count={memoryCount} />
        </span>
      )}
    </span>
  );
}

// ----------------------------------------------------------------- selos
/** Carimbo de estado do fato. Confirmado é discreto; interpretação e conflito chamam atenção. */
export function Stamp({ status, className }: { status: FactStatus | "conflict"; className?: string }) {
  const label = status === "conflict" ? "Conflito" : STATUS_LABELS[status];
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-[5px] px-1.5 py-[1px] font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] border whitespace-nowrap",
        status === "confirmed" && "border-line text-text-3",
        status === "interpretation" && "border-dashed border-gold-fg text-gold-fg",
        status === "suggestion" && "border-dashed border-friend text-friend",
        status === "conflict" && "border-danger text-danger",
        className,
      )}
    >
      {label}
    </span>
  );
}

export function Tag({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "dislike" | "muted"; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 text-[14px] leading-6",
        tone === "default" && "bg-surface-2 text-text",
        tone === "dislike" && "border border-dashed border-work/70 text-text",
        tone === "muted" && "bg-transparent border border-line text-text-2",
        className,
      )}
    >
      {children}
    </span>
  );
}

// ------------------------------------------------------- estados de tela
export function Spinner({ label = "Carregando", className }: { label?: string; className?: string }) {
  return (
    <span role="status" className={clsx("inline-flex items-center gap-2 text-text-3", className)}>
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      <span className="text-[14px]">{label}…</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("skeleton rounded-ctl", className)} />;
}

export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex flex-col items-start gap-3 rounded-panel border border-dashed border-line px-5 py-7", className)}>
      <div className="flex items-center gap-2.5" aria-hidden>
        <span className="size-1.5 rounded-full bg-text-3" />
        <span className="size-2.5 rounded-full border border-text-3" />
        <span className="size-1 rounded-full bg-text-3" />
      </div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {children && <div className="text-text-2 text-[15px] max-w-[60ch]">{children}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const message = error instanceof Error ? error.message : "Algo deu errado.";
  return (
    <div role="alert" className={clsx("flex flex-col items-start gap-3 rounded-panel border border-danger/40 bg-danger-soft px-5 py-5", className)}>
      <div className="flex items-start gap-2.5 text-danger">
        <TriangleAlert className="size-5 shrink-0 mt-0.5" aria-hidden />
        <p className="text-[15px] text-text">{message}</p>
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry} icon={<RefreshCw className="size-3.5" aria-hidden />}>
          Tentar de novo
        </Button>
      )}
    </div>
  );
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3">
      <h2 id={id} className="text-[17px] font-semibold">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-[26px] sm:text-[30px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="text-text-2 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ children, className, as: Tag = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "article"; "aria-labelledby"?: string }) {
  return (
    <Tag className={clsx("rounded-panel bg-surface border border-line-soft", className)} {...rest}>
      {children}
    </Tag>
  );
}
