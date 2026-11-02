import { useMutation } from "@tanstack/react-query";
import { CalendarSync, ExternalLink, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api, ApiError } from "../lib/api";
import { relativeTime } from "../lib/format";
import { useGoogleStatus, useInvalidateData } from "../lib/hooks";
import type { GoogleStatus } from "../lib/types";
import { ConfirmDialog, useToast } from "./overlays";
import { Button, Field, Input, Spinner } from "./ui";

const STEPS = [
  <>Em <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="text-gold-fg hover:underline">console.cloud.google.com</a>, crie um projeto (ex.: “Constela”).</>,
  <>Em <b>APIs e serviços → Biblioteca</b>, ative a <b>Google Calendar API</b>.</>,
  <>Em <b>Tela de consentimento OAuth</b>, escolha “Externo”, preencha o nome e o seu e-mail e clique em <b>Publicar app</b>. Em modo de teste o Google desliga o acesso a cada 7 dias.</>,
  <>Em <b>Credenciais → Criar credenciais → ID do cliente OAuth</b>, escolha o tipo <b>App para computador</b>.</>,
  <>Cole abaixo o ID do cliente e a chave secreta, salve e clique em <b>Conectar</b> neste PC.</>,
];

/** Google Agenda: guia de configuração, conexão (OAuth), estado da sincronização e desconexão. */
export function GoogleCalendarSettings() {
  const { data: status, isLoading } = useGoogleStatus();
  const [params, setParams] = useSearchParams();
  const toast = useToast();

  // Retorno do Google (/configuracoes?google=ok|erro&mensagem=...).
  useEffect(() => {
    const result = params.get("google");
    if (!result) return;
    if (result === "ok") toast({ title: "Google Agenda conectado", description: "A agenda “Constela · Estudos” foi criada e sincronizada." });
    else toast({ title: "Não foi possível conectar", description: params.get("mensagem") ?? undefined, tone: "error" });
    const next = new URLSearchParams(params);
    next.delete("google");
    next.delete("mensagem");
    setParams(next, { replace: true });
  }, [params, setParams, toast]);

  if (isLoading || !status) return <Spinner />;
  return status.connected ? <Connected status={status} /> : <Setup status={status} />;
}

function Setup({ status }: { status: GoogleStatus }) {
  const [editing, setEditing] = useState(!status.configured);
  const [clientId, setClientId] = useState(status.client_id ?? "");
  const [secret, setSecret] = useState("");
  const invalidate = useInvalidateData();
  const save = useMutation({
    mutationFn: () => api.put<GoogleStatus>("/google/credentials", { client_id: clientId, client_secret: secret }),
    onSuccess: async () => {
      setSecret("");
      setEditing(false);
      await invalidate();
    },
  });
  const connect = useMutation({
    mutationFn: () => api.post<{ url: string }>("/google/connect"),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
  });
  const loopbackHint = connect.error instanceof ApiError && connect.error.code === "google_needs_loopback";

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14.5px] text-text-2 max-w-[65ch]">
        Vai para o Google só o que você planejar como bloco de estudo (nome da matéria e horário), numa agenda separada chamada
        “Constela · Estudos”. O Constela lê seus compromissos para não marcar estudo em cima deles e nunca altera outros eventos.
      </p>
      {editing ? (
        <>
          <ol className="flex flex-col gap-2 pl-5 list-decimal marker:text-text-3 text-[14.5px] leading-relaxed max-w-[65ch]">
            {STEPS.map((step, i) => <li key={i}>{step}</li>)}
          </ol>
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <Field label="ID do cliente">{(id) => <Input id={id} value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="123…apps.googleusercontent.com" autoComplete="off" />}</Field>
            <Field label="Chave secreta do cliente" hint="Fica guardada só no servidor do Constela e não aparece na exportação.">
              {(id) => <Input id={id} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />}
            </Field>
            {save.error && <p role="alert" className="text-[13.5px] text-danger">{save.error.message}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={clientId.trim().length < 10 || secret.trim().length < 6} loading={save.isPending}>Salvar credenciais</Button>
              {status.configured && <Button variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>}
            </div>
          </form>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={connect.isPending} onClick={() => connect.mutate()} icon={<ExternalLink className="size-4" aria-hidden />}>
              Conectar com o Google
            </Button>
            <Button variant="ghost" onClick={() => setEditing(true)}>Trocar credenciais</Button>
          </div>
          {connect.error && (
            <p role="alert" className="text-[14px] text-danger max-w-[65ch]">
              {connect.error.message}
              {loopbackHint && " Depois de conectar, o celular passa a ver tudo normalmente."}
            </p>
          )}
          {status.last_error && <p className="text-[14px] text-danger max-w-[65ch]">{status.last_error}</p>}
          <p className="text-[13px] text-text-3">Endereço de retorno: <span className="font-mono">{status.redirect_uri}</span></p>
        </div>
      )}
    </div>
  );
}

function Connected({ status }: { status: GoogleStatus }) {
  const [confirming, setConfirming] = useState(false);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const sync = useMutation({
    mutationFn: () => api.post<GoogleStatus>("/google/sync"),
    onSuccess: async (result) => {
      await invalidate();
      toast(result.last_error ? { title: "A sincronização falhou", description: result.last_error, tone: "error" } : { title: "Agenda sincronizada" });
    },
  });
  const disconnect = useMutation({
    mutationFn: () => api.post("/google/disconnect"),
    onSuccess: async () => {
      setConfirming(false);
      await invalidate();
      toast({ title: "Google Agenda desconectado", description: "Os blocos continuam no Constela." });
    },
  });
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr] text-[14.5px]">
        <dt className="text-text-3">Conta</dt>
        <dd>{status.account ?? "conectada"}</dd>
        <dt className="text-text-3">Agenda dos blocos</dt>
        <dd>Constela · Estudos</dd>
        <dt className="text-text-3">Última sincronização</dt>
        <dd className="tabular">{status.last_sync_at ? relativeTime(status.last_sync_at) : "ainda não"}</dd>
      </dl>
      {status.last_error && (
        <p role="alert" className="rounded-ctl border border-danger/40 bg-danger-soft px-3 py-2 text-[14px]">{status.last_error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button loading={sync.isPending} onClick={() => sync.mutate()} icon={<CalendarSync className="size-4" aria-hidden />}>Sincronizar agora</Button>
        <Button variant="ghost" onClick={() => setConfirming(true)} icon={<LogOut className="size-4" aria-hidden />}>Desconectar</Button>
      </div>
      <p className="text-[13px] text-text-3 max-w-[65ch]">Sincroniza sozinho a cada 15 minutos e sempre que você muda um bloco. Mover ou apagar um bloco no Google também muda aqui.</p>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Desconectar o Google Agenda?"
        description="O acesso é revogado no Google. A agenda “Constela · Estudos” fica na sua conta (apague por lá se quiser) e os blocos continuam no Constela."
        confirmLabel="Desconectar"
        loading={disconnect.isPending}
        onConfirm={() => disconnect.mutate()}
      />
    </div>
  );
}
