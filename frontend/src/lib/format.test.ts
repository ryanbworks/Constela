import { describe, expect, it } from "vitest";
import { addToDay, daysUntilLabel, formatAge, formatBirth, formatDay, formatDuration, formatPeriod, initials, magnitude, starSize } from "./format";

describe("magnitude", () => {
  it("é menor (mais brilhante) quanto mais memórias", () => {
    expect(magnitude(0)).toBe(6);
    expect(magnitude(1)).toBe(5);
    expect(magnitude(4)).toBe(4);
    expect(magnitude(7)).toBe(3);
    expect(magnitude(12)).toBe(2);
    expect(magnitude(50)).toBe(1);
  });

  it("estrelas mais brilhantes são maiores", () => {
    for (let mag = 1; mag < 6; mag++) expect(starSize(mag)).toBeGreaterThan(starSize(mag + 1));
  });
});

describe("datas", () => {
  it("mostra idade com singular, plural e menos de um ano", () => {
    expect(formatAge(0)).toBe("menos de 1 ano");
    expect(formatAge(1)).toBe("1 ano");
    expect(formatAge(24)).toBe("24 anos");
  });
  it("formata dia sem deslocamento de fuso", () => {
    expect(formatDay("2026-01-01")).toBe("01 jan 2026");
    expect(formatDay("2026-12-31", false)).toBe("31 dez");
  });

  it("descreve aniversários com e sem ano", () => {
    expect(formatBirth({ day: 3, month: 5, year: null })).toBe("3 de maio");
    expect(formatBirth({ day: 3, month: 5, year: 1990 })).toBe("3 de maio de 1990");
    expect(formatBirth(null)).toBeNull();
  });

  it("rótulos de dias", () => {
    expect(daysUntilLabel(0)).toBe("hoje");
    expect(daysUntilLabel(1)).toBe("amanhã");
    expect(daysUntilLabel(9)).toBe("em 9 dias");
  });
});

describe("initials", () => {
  it("usa primeiro e último nome", () => {
    expect(initials("Marina de Souza")).toBe("MS");
    expect(initials("ana")).toBe("A");
    expect(initials("  ")).toBe("?");
  });
});

describe("datas de revisão", () => {
  it("soma meses sem estourar o fim do mês", () => {
    expect(addToDay("2026-01-31", { months: 1 })).toBe("2026-02-28");
    expect(addToDay("2026-11-01", { months: 3 })).toBe("2027-02-01");
    expect(addToDay("2026-12-31", { days: 1 })).toBe("2027-01-01");
  });

  it("descreve semanas e meses", () => {
    expect(formatPeriod("week", "2026-11-02", "2026-11-08")).toBe("02–08 nov 2026");
    expect(formatPeriod("week", "2026-10-26", "2026-11-01")).toBe("26 out–01 nov 2026");
    expect(formatPeriod("month", "2026-11-01", "2026-11-30")).toBe("novembro de 2026");
  });
});

describe("formatDuration", () => {
  it("mostra décimos abaixo de 10 segundos e minutos acima de 60", () => {
    expect(formatDuration(420)).toBe("0,4s");
    expect(formatDuration(3_450)).toBe("3,5s");
    expect(formatDuration(41_200)).toBe("41s");
    expect(formatDuration(65_000)).toBe("1min 05s");
  });
});
