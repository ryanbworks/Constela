import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { keys } from "../lib/hooks";
import type { AuthStatus } from "../lib/types";
import { StarField } from "../components/StarField";
import { Button, Field, Input } from "../components/ui";

// Logo: as estrelas acendem (a dourada primeiro) e as linhas da constelação se desenham.
const LOGO_LINES = [
  [19, 22, 32, 35],
  [40, 17, 32, 35],
  [32, 35, 17, 45],
  [32, 35, 47, 44],
  [19, 22, 40, 17],
];
const LOGO_STARS: [number, number, number, string][] = [
  [32, 35, 5.2, "var(--gold)"],
  [19, 22, 3.2, "var(--star)"],
  [40, 17, 2.6, "var(--star)"],
  [47, 44, 3, "var(--star)"],
  [17, 45, 2.2, "var(--star)"],
];

export function LoginPage({ status }: { status: AuthStatus }) {
  const client = useQueryClient();
  const setup = status.setup_required;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      setup
        ? api.post("/auth/setup", { username, password, setup_code: status.setup_code_required ? code : undefined })
        : api.post("/auth/login", { username, password }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.auth }),
    onError: (e: Error) => setError(e.message),
  });

  const mismatch = setup && confirm.length > 0 && confirm !== password;

  return (
    <main className="relative min-h-dvh grid place-items-center px-4 py-10 overflow-hidden">
      <StarField className="fixed inset-0 size-full pointer-events-none" meteors="often" interactive warp />
      <div className="relative w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-start gap-4">
          <svg viewBox="0 0 64 64" className="size-12" aria-hidden>
            <g stroke="var(--friend)" strokeOpacity=".6" strokeWidth="1.6">
              {LOGO_LINES.map(([x1, y1, x2, y2], i) => (
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="line-draw" style={{ animationDelay: `${380 + i * 90}ms` }} />
              ))}
            </g>
            {LOGO_STARS.map(([cx, cy, r, fill], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill={fill}
                className="star-ignite"
                style={{ animationDelay: `${i * 90}ms`, transformOrigin: `${cx}px ${cy}px`, transformBox: "view-box" }}
              />
            ))}
          </svg>
          <div>
            <h1 className="text-[34px] font-semibold leading-none">Constela</h1>
            <p className="text-text-2 mt-2">
              {setup ? "Crie a conta do dono deste Segundo Cérebro. Só você terá acesso." : "Seu segundo cérebro. Entre para continuar."}
            </p>
          </div>
        </div>

        <form
          className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5 sm:p-6 shadow-float"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            if (mismatch) return;
            submit.mutate();
          }}
        >
          <Field label="Usuário">
            {(id) => (
              <Input id={id} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required autoFocus />
            )}
          </Field>
          <Field label="Senha" hint={setup ? "Mínimo de 8 caracteres." : undefined}>
            {(id) => (
              <Input
                id={id}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={setup ? "new-password" : "current-password"}
                minLength={setup ? 8 : undefined}
                required
              />
            )}
          </Field>
          {setup && (
            <Field label="Repita a senha" error={mismatch ? "As senhas não são iguais." : null}>
              {(id) => <Input id={id} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />}
            </Field>
          )}
          {setup && status.setup_code_required && (
            <Field label="Código de configuração" hint="Aparece no terminal do computador onde o Constela está rodando.">
              {(id) => <Input id={id} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" className="tabular tracking-[0.3em]" required />}
            </Field>
          )}
          {error && (
            <p role="alert" className="text-danger text-[14.5px]">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" loading={submit.isPending} className="mt-1">
            {setup ? "Criar conta e entrar" : "Entrar"}
          </Button>
        </form>
        <p className="mt-5 text-[13px] text-text-3">
          Seus dados ficam no seu computador. A IA roda localmente e nada é enviado para serviços externos.
        </p>
      </div>
    </main>
  );
}
