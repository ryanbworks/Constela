import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { pendingLinkQuery } from "../components/LinkEditor";
import { normalizeName, parseBlocks, RichText } from "./richtext";

describe("normalizeName", () => {
  it("remove acentos, maiúsculas e espaços extras como o servidor", () => {
    expect(normalizeName("  Ána   Sôuza ")).toBe("ana souza");
  });
});

describe("parseBlocks", () => {
  it("separa títulos, listas, tarefas, citações e parágrafos", () => {
    const blocks = parseBlocks("# Título\n- um\n- [x] feito\n\n1. primeiro\n> citação\ntexto\nmais texto");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "list", "list", "quote", "paragraph"]);
    expect(blocks[1]).toMatchObject({ ordered: false, items: [{ text: "um" }, { text: "feito", checked: true }] });
    expect(blocks[4]).toMatchObject({ lines: ["texto", "mais texto"] });
  });
});

describe("RichText", () => {
  it("transforma [[links]] resolvidos em links e marca os não encontrados", () => {
    render(
      <MemoryRouter>
        <RichText
          text={"Falei com [[Aninha|a Ana]] e [[Carla]] sobre **planos** em https://exemplo.com."}
          targets={{ aninha: { id: "1", type: "person", type_label: "Pessoa", name: "Ana Souza", href: "/pessoas/1" } }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "a Ana" })).toHaveProperty("pathname", "/pessoas/1");
    expect(screen.getByTitle("Nada com esse nome foi encontrado").textContent).toBe("Carla");
    expect(screen.getByText("planos").tagName).toBe("STRONG");
    const external = screen.getByRole("link", { name: "https://exemplo.com" });
    expect(external.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("não interpreta HTML do texto", () => {
    const { container } = render(
      <MemoryRouter>
        <RichText text={'<img src=x onerror="alert(1)">'} />
      </MemoryRouter>,
    );
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("pendingLinkQuery", () => {
  it("detecta o trecho depois de [[ até o cursor", () => {
    const text = "Café com [[Mar";
    expect(pendingLinkQuery(text, text.length)).toEqual({ start: 9, query: "Mar" });
  });
  it("ignora links já fechados e quebras de linha", () => {
    expect(pendingLinkQuery("[[Ana]] e", 9)).toBeNull();
    expect(pendingLinkQuery("[[Ana\nB", 7)).toBeNull();
  });
});
