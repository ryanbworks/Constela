import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { ATTRIBUTE_LABELS, formatBirth } from "../lib/format";
import type { OrganizedPerson, PersonInput } from "../lib/types";
import { AIProgress } from "./AIProgress";
import { Button, Checkbox, Stamp } from "./ui";

export type OrganizationPatch = Pick<PersonInput, "occupation" | "description" | "birth" | "nicknames" | "categories" | "attributes"> & { originalText?: string };
type FieldName = "occupation" | "description" | "birth" | "nicknames" | "categories";
interface Choice { id: string; label: string; value: string; checked: boolean; field?: FieldName; index?: number }

export function PersonOrganizer({ name, text, occupation, hasBirthday, onApply, onBusyChange, onPreviewChange, disabled = false }: {
  name: string; text: string; occupation: string; hasBirthday: boolean;
  onApply: (patch: OrganizationPatch) => boolean; onBusyChange: (busy: boolean) => void;
  onPreviewChange: (pending: boolean) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OrganizedPerson | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const current = useRef({ occupation, hasBirthday });
  current.current = { occupation, hasBirthday };
  useEffect(() => { abort.current?.abort(); abort.current = null; setBusy(false); onBusyChange(false); onPreviewChange(false); setResult(null); setError(null); }, [name, text, onBusyChange, onPreviewChange]);
  useEffect(() => () => { abort.current?.abort(); onBusyChange(false); onPreviewChange(false); }, [onBusyChange, onPreviewChange]);

  const organize = async () => {
    if (busy || disabled || !name.trim() || !text.trim()) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); onBusyChange(true); onPreviewChange(false); setError(null); setResult(null);
    try {
      const data = await request<OrganizedPerson>("POST", "/ai/organize-person", { name, text }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const next: Choice[] = [];
      if (data.description) next.push({ id: "description", field: "description", label: "Resumo para a descrição", value: data.description, checked: true });
      if (data.occupation) next.push({ id: "occupation", field: "occupation", label: "Ocupação", value: data.occupation, checked: !current.current.occupation.trim() || current.current.occupation.trim().toLowerCase() === data.occupation.toLowerCase() });
      if (data.birth) next.push({ id: "birth", field: "birth", label: "Aniversário", value: formatBirth(data.birth) ?? "", checked: !current.current.hasBirthday });
      if (data.nicknames.length) next.push({ id: "nicknames", field: "nicknames", label: "Apelidos", value: data.nicknames.join(", "), checked: true });
      if (data.categories.length) next.push({ id: "categories", field: "categories", label: "Categorias", value: data.categories.join(", "), checked: true });
      data.attributes.forEach((attr, index) => next.push({ id: `attribute-${index}`, index, label: ATTRIBUTE_LABELS[attr.kind], value: attr.value, checked: true }));
      setChoices(next); setKeepOriginal(true); setResult(data); onPreviewChange(true);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Não foi possível organizar o texto. Tente novamente.");
    } finally {
      if (abort.current === controller) { abort.current = null; setBusy(false); onBusyChange(false); }
    }
  };

  const apply = () => {
    if (!result) return;
    const fields = new Set(choices.filter((c) => c.checked && c.field).map((c) => c.field));
    const patch: OrganizationPatch = {
      ...(fields.has("description") ? { description: result.description } : {}),
      ...(fields.has("occupation") ? { occupation: result.occupation } : {}),
      ...(fields.has("birth") ? { birth: result.birth } : {}),
      ...(fields.has("nicknames") ? { nicknames: result.nicknames } : {}),
      ...(fields.has("categories") ? { categories: result.categories } : {}),
      attributes: choices.filter((c) => c.checked && c.index !== undefined).map((c) => result.attributes[c.index!]),
      ...(keepOriginal ? { originalText: text } : {}),
    };
    if (onApply(patch)) { setResult(null); onPreviewChange(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={organize} disabled={!name.trim() || !text.trim() || busy || disabled} loading={busy} icon={<Sparkles className="size-4" aria-hidden />}>Organizar descrição com IA</Button>
        <span className="text-[13px] text-text-3">Prepara o cadastro. Não cria memória.</span>
      </div>
      {!name.trim() && <p className="text-[13px] text-text-3">Preencha o nome para a IA saber de quem é o texto.</p>}
      {busy && <AIProgress label="A IA está organizando o cadastro…" hint="Separando os campos e os detalhes do perfil. Nada foi salvo ainda." />}
      {error && <p role="alert" className="text-[14px] text-danger">{error} Seu texto continua no formulário.</p>}
      {result && (
        <section aria-label="Organização sugerida pela IA" className="rounded-ctl border border-line p-4">
          <h3 className="font-semibold text-[16px]">Confira a organização</h3>
          <p className="mt-1 text-[13px] text-text-2">Desmarque o que não quiser. Ocupação e aniversário já preenchidos ficam preservados. Confira o resumo antes de aplicar.</p>
          <div className="mt-3 flex flex-col gap-3">
            {choices.map((choice) => (
              <Checkbox key={choice.id} checked={choice.checked} onChange={(checked) => setChoices((all) => all.map((c) => c.id === choice.id ? { ...c, checked } : c))} label={
                <span className="text-[14px] leading-relaxed"><span className="font-medium">{choice.label}:</span> {choice.value}{choice.index !== undefined && result.attributes[choice.index].status !== "confirmed" && <span className="ml-2"><Stamp status={result.attributes[choice.index].status} /></span>}</span>
              } />
            ))}
            {!choices.length && <p className="text-[14px] text-text-2">Não encontrei campos para separar. Você pode ajustar o texto e tentar novamente.</p>}
            {result.warnings.map((warning, index) => <p key={index} className="text-[13px] text-text-2">{warning}</p>)}
            <Checkbox checked={keepOriginal} onChange={setKeepOriginal} label="Guardar o texto original nas anotações" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={apply}>Aplicar ao formulário</Button>
            <Button variant="ghost" onClick={() => { setResult(null); onPreviewChange(false); }}>Descartar sugestões</Button>
          </div>
          <p className="mt-2 text-[13px] text-text-3">Aplique ou descarte as sugestões para liberar o cadastro. Depois, use Cadastrar ou Salvar alterações para gravar o perfil.</p>
        </section>
      )}
    </div>
  );
}
