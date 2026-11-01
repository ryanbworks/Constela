// Markdown leve e seguro para notas e diário: gera elementos React (nunca HTML cru).
// Suporta títulos (#), listas (-, *, 1.), tarefas (- [ ]), citações (>), **negrito**,
// *itálico*, `código`, links http(s) e links internos [[Nome]] / [[Nome|texto]].

import type { ReactNode } from "react";
import { Link } from "react-router";
import type { EntityRef } from "./types";

/** Mesma normalização do servidor: minúsculas, sem acentos, espaços colapsados. */
export function normalizeName(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const INLINE = /\[\[([^[\]|\n]{1,200})(?:\|([^[\]\n]{1,200}))?\]\]|\*\*([^*\n]+)\*\*|`([^`\n]+)`|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?"'])|(?<![\w*])\*([^*\n]+)\*(?![\w*])|(?<![\w_])_([^_\n]+)_(?![\w_])/g;

interface Options {
  targets: Record<string, EntityRef>;
  onNavigate?: () => void;
}

function inline(text: string, options: Options, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    const key = `${keyPrefix}-${index++}`;
    const [, linkName, linkLabel, bold, code, url, italicA, italicB] = match;
    if (linkName !== undefined) {
      const label = (linkLabel ?? linkName).trim();
      const target = options.targets[normalizeName(linkName)];
      nodes.push(
        target ? (
          <Link key={key} to={target.href} onClick={options.onNavigate} className="text-gold-fg underline decoration-gold-fg/40 underline-offset-2 hover:decoration-gold-fg" title={`${target.type_label}: ${target.name}`}>
            {label}
          </Link>
        ) : (
          <span key={key} className="border-b border-dashed border-text-3 text-text-2" title="Nada com esse nome foi encontrado">
            {label}
          </span>
        ),
      );
    } else if (bold !== undefined) {
      nodes.push(<strong key={key} className="font-semibold">{bold}</strong>);
    } else if (code !== undefined) {
      nodes.push(<code key={key} className="font-mono text-[0.9em] rounded bg-surface-2 px-1 py-px">{code}</code>);
    } else if (url !== undefined) {
      nodes.push(
        <a key={key} href={url} target="_blank" rel="noopener noreferrer" className="text-gold-fg underline underline-offset-2 break-all">
          {url}
        </a>,
      );
    } else {
      nodes.push(<em key={key}>{italicA ?? italicB}</em>);
    }
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; items: { text: string; checked?: boolean }[] }
  | { kind: "quote"; lines: string[] }
  | { kind: "paragraph"; lines: string[] };

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r/g, "").split("\n");
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "paragraph", lines: paragraph });
    paragraph = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const task = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    const previous = blocks[blocks.length - 1];
    if (!line.trim()) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
    } else if (task || bullet || ordered) {
      flush();
      const isOrdered = Boolean(ordered && !bullet);
      const item = task ? { text: task[2], checked: task[1].toLowerCase() === "x" } : { text: (bullet ?? ordered)![1] };
      if (previous?.kind === "list" && previous.ordered === isOrdered && !paragraph.length) previous.items.push(item);
      else blocks.push({ kind: "list", ordered: isOrdered, items: [item] });
    } else if (quote) {
      flush();
      if (previous?.kind === "quote") previous.lines.push(quote[1]);
      else blocks.push({ kind: "quote", lines: [quote[1]] });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

export function RichText({ text, targets = {}, onNavigate, className }: { text: string; targets?: Record<string, EntityRef>; onNavigate?: () => void; className?: string }) {
  const options = { targets, onNavigate };
  return (
    <div className={className ?? "flex flex-col gap-3 text-[16px] leading-relaxed max-w-[68ch]"}>
      {parseBlocks(text).map((block, i) => {
        const key = `b${i}`;
        if (block.kind === "heading") {
          const size = block.level === 1 ? "text-[21px]" : block.level === 2 ? "text-[18.5px]" : "text-[16.5px]";
          return (
            <h3 key={key} className={`${size} font-semibold mt-1`}>
              {inline(block.text, options, key)}
            </h3>
          );
        }
        if (block.kind === "list") {
          const Tag = block.ordered ? "ol" : "ul";
          return (
            <Tag key={key} className={block.ordered ? "list-decimal pl-6 flex flex-col gap-1" : "list-disc pl-6 flex flex-col gap-1 marker:text-text-3"}>
              {block.items.map((item, j) => (
                <li key={j} className={item.checked !== undefined ? "list-none -ml-6 flex items-start gap-2" : undefined}>
                  {item.checked !== undefined && (
                    <span aria-label={item.checked ? "feito" : "pendente"} className={`mt-[5px] grid size-4 shrink-0 place-items-center rounded-[4px] border ${item.checked ? "border-gold-fg bg-gold-fg text-gold-ink" : "border-text-3"} text-[10px]`}>
                      {item.checked ? "✓" : ""}
                    </span>
                  )}
                  <span className={item.checked ? "text-text-3 line-through" : undefined}>{inline(item.text, options, `${key}-${j}`)}</span>
                </li>
              ))}
            </Tag>
          );
        }
        if (block.kind === "quote") {
          return (
            <blockquote key={key} className="border-l-2 border-gold-fg/60 pl-3 text-text-2 italic">
              {block.lines.map((line, j) => (
                <p key={j}>{inline(line, options, `${key}-${j}`)}</p>
              ))}
            </blockquote>
          );
        }
        return (
          <p key={key} className="whitespace-pre-wrap">
            {block.lines.map((line, j) => (
              <span key={j}>
                {j > 0 && "\n"}
                {inline(line, options, `${key}-${j}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
