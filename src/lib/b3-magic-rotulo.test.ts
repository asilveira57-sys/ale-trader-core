import { describe, expect, it } from "vitest";
import { rotuloMagic } from "./b3-magic-rotulo";

const nick = (m: string) => ({ agressivo: "Alexandre", equilibrado: "Camila", semi_agressivo: "Davi", enoir: "Enoir", cauteloso: "Amanda" } as Record<string, string>)[m] ?? m;

describe("rotuloMagic", () => {
  it("WIN price action", () => {
    expect(rotuloMagic(2503, nick)?.texto).toBe("WIN PA Camila");
    expect(rotuloMagic(2504, nick)?.texto).toBe("WIN PA Davi");
    expect(rotuloMagic(2505, nick)?.texto).toBe("WIN PA Alexandre");
  });
  it("WIN indicador e PA SC", () => {
    expect(rotuloMagic(2006, nick)?.texto).toBe("WIN IND Amanda");
    const sc = rotuloMagic(2708, nick)!;
    expect(sc.texto).toBe("WIN PA SC Enoir");
    expect(sc.mode).toBe("enoir_sc");
  });
  it("outros ativos e inválidos", () => {
    expect(rotuloMagic(1503, nick)?.texto).toBe("WDO PA Camila");
    expect(rotuloMagic(8001)?.ativo).toBe("BIT");
    expect(rotuloMagic(null)).toBeNull();
    expect(rotuloMagic(2509)).toBeNull();
    expect(rotuloMagic(13001)).toBeNull();
  });
});

import { abertaEmBrt } from "./b3-real-cockpit.server";
describe("abertaEmBrt", () => {
  it("relógio da XP rotulado como UTC vira -03:00", () => {
    const agora = Date.parse("2026-12-02T13:10:00Z");
    expect(abertaEmBrt("2026-12-02T10:07:16Z", agora)).toBe("2026-12-02T13:07:16.000Z");
  });
  it("não mexe se ficaria no futuro ou vazio", () => {
    const agora = Date.parse("2026-12-02T13:10:00Z");
    expect(abertaEmBrt("2026-12-02T13:07:16Z", agora)).toBe("2026-12-02T13:07:16Z");
    expect(abertaEmBrt(null, agora)).toBeNull();
  });
});
