import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Inbox } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Button, ErrorState, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { useInvalidateData } from "../lib/hooks";
import type { InboxItem } from "../lib/types";

/**
 * Destino do "Compartilhar" do celular (Web Share Target do PWA). O sistema abre
 * /compartilhar?title=…&text=…&url=… e o conteúdo vai direto para a caixa de entrada.
 */
export function SharePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const invalidate = useInvalidateData();
  const sent = useRef(false);
  const title = params.get("title") ?? "";
  const text = params.get("text") ?? "";
  const url = params.get("url") ?? "";
  const empty = !title.trim() && !text.trim() && !url.trim();

  const save = useMutation({
    mutationFn: () => api.post<InboxItem>("/inbox", { source: "share", title: title || null, content: text, url: url || null }),
    onSuccess: async () => {
      await invalidate();
      // Tira os parâmetros do endereço: recarregar a página não duplica o item.
      navigate("/compartilhar?ok=1", { replace: true });
    },
  });

  useEffect(() => {
    if (!empty && !sent.current) {
      sent.current = true;
      save.mutate();
    }
  }, [empty, save]);

  const done = params.get("ok") === "1";

  return (
    <div className="max-w-md mx-auto pt-10 flex flex-col items-start gap-4">
      {save.isPending && <Spinner label="Guardando na caixa de entrada" />}
      {save.error && <ErrorState error={save.error} onRetry={() => save.mutate()} />}
      {done && (
        <>
          <CheckCircle2 className="size-10 text-ok" aria-hidden />
          <h1 className="text-[24px] font-semibold">Guardado na caixa de entrada</h1>
          <p className="text-text-2">Quando tiver um tempo, decida se vira nota, tarefa, diário ou memória sobre alguém.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => navigate("/entrada")} icon={<Inbox className="size-4" aria-hidden />}>
              Abrir caixa de entrada
            </Button>
            <Link to="/" className="inline-flex items-center h-10 px-4 rounded-ctl text-text-2 hover:text-text">
              Painel
            </Link>
          </div>
        </>
      )}
      {empty && !done && !save.isPending && (
        <>
          <h1 className="text-[24px] font-semibold">Nada para guardar</h1>
          <p className="text-text-2">Use “Compartilhar” em outro app e escolha o Constela para mandar links e textos para cá.</p>
          <Link to="/entrada" className="text-gold-fg hover:underline">
            Ir para a caixa de entrada
          </Link>
        </>
      )}
    </div>
  );
}
