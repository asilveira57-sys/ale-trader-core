import { describe, it, expect } from "vitest";
import { eventoNaJanela } from "./b3-janela-noticia";

const payroll = { evento: "Payroll EUA", inicio_utc: "2026-12-04T13:30:00Z", antes_min: 10, depois_min: 5 };

describe("eventoNaJanela", () => {
  it("barra de 10 min antes até 5 min depois", () => {
    expect(eventoNaJanela([payroll], Date.parse("2026-12-04T13:19:59Z"))).toBeNull();
    expect(eventoNaJanela([payroll], Date.parse("2026-12-04T13:20:00Z"))?.evento).toBe("Payroll EUA");
    expect(eventoNaJanela([payroll], Date.parse("2026-12-04T13:22:00Z"))).not.toBeNull(); // entrada de 04/12 10:22
    expect(eventoNaJanela([payroll], Date.parse("2026-12-04T13:34:59Z"))).not.toBeNull();
    expect(eventoNaJanela([payroll], Date.parse("2026-12-04T13:35:00Z"))).toBeNull();
  });
  it("ignora evento desativado ou com data inválida", () => {
    expect(eventoNaJanela([{ ...payroll, ativo: false }], Date.parse("2026-12-04T13:30:00Z"))).toBeNull();
    expect(eventoNaJanela([{ ...payroll, inicio_utc: "x" }], Date.parse("2026-12-04T13:30:00Z"))).toBeNull();
  });
});
