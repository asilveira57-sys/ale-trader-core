import { describe, it, expect } from "vitest";
import { avaliarFiltroLateral } from "./b3-filtro-lateral";
const now = Date.parse("2026-11-27T18:00:30Z");
const serie = (fn: (i: number) => number, n = 100) => Array.from({ length: n }, (_, i) => {
  const t = new Date(now - (n - i) * 60000).toISOString(); const c = fn(i);
  return { minute_ts: t, candle_high: c + 10, candle_low: c - 10, candle_close: c };
});
describe("filtro lateral", () => {
  it("tendência limpa não barra", () => {
    const r = avaliarFiltroLateral({ candles: serie((i) => 170000 + i * 20), nowMs: now, side: "buy", preco: 172000, stopPts: 280 });
    expect(r.lateral).toBe(false);
  });
  it("vai e volta barra pela eficiência", () => {
    const r = avaliarFiltroLateral({ candles: serie((i) => 170000 + (i % 2 ? 60 : 0)), nowMs: now, side: "buy", preco: 170030, stopPts: 280 });
    expect(r.lateral).toBe(true);
  });
  it("faixa estreita com compra no topo barra; no meio não", () => {
    const base = serie((i) => 170000 + Math.round(300 * Math.sin(i / 8)) + Math.floor(i / 30) * 40);
    const topo = avaliarFiltroLateral({ candles: base, nowMs: now, side: "buy", preco: 170330, stopPts: 280, cfg: { erMin: 0 } });
    expect(topo.lateral).toBe(true);
    const meio = avaliarFiltroLateral({ candles: base, nowMs: now, side: "buy", preco: 170050, stopPts: 280, cfg: { erMin: 0 } });
    expect(meio.lateral).toBe(false);
  });
  it("sem candles suficientes não barra", () => {
    const r = avaliarFiltroLateral({ candles: serie((i) => 170000, 10), nowMs: now, side: "sell", preco: 170000, stopPts: 280 });
    expect(r.lateral).toBe(false);
  });
});
