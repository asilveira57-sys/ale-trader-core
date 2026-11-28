// Filtro de mercado lateral do indicador (dono 28/11/2026, livreto 159).
// Simulação 11–27/11 (WIN, 12 pregões, por 1 contrato): +R$ 441 com os dias de
// tendência intactos. Barra a entrada quando:
//  (a) eficiência direcional dos últimos `erJanela` candles M1 fechados < `erMin`
//      (preço foi e voltou sem sair do lugar), OU
//  (b) a faixa dos últimos `faixaJanela` candles é estreita (< `faixaStops` × stop)
//      e a compra está no topo dela / a venda no fundo (borda `bordaPct`).
// Só usa candles FECHADOS. Sem candles suficientes, não barra.
export type Candle = { minute_ts: string; candle_open?: number; candle_high: number; candle_low: number; candle_close: number };
export type FiltroLateralCfg = { erJanela: number; erMin: number; faixaJanela: number; faixaStops: number; bordaPct: number };
export const FILTRO_LATERAL_PADRAO: FiltroLateralCfg = { erJanela: 30, erMin: 0.10, faixaJanela: 90, faixaStops: 3, bordaPct: 0.90 };

export function avaliarFiltroLateral(params: {
  candles: Candle[]; nowMs: number; side: "buy" | "sell"; preco: number; stopPts: number; cfg?: Partial<FiltroLateralCfg>;
}): { lateral: boolean; motivo: string | null; eficiencia: number | null; faixa_pts: number | null; posicao: number | null } {
  const cfg = { ...FILTRO_LATERAL_PADRAO, ...(params.cfg ?? {}) };
  const minutoAtual = Math.floor(params.nowMs / 60000) * 60000;
  const fechados = params.candles
    .filter((c) => new Date(c.minute_ts).getTime() < minutoAtual)
    .sort((a, b) => new Date(a.minute_ts).getTime() - new Date(b.minute_ts).getTime());
  let eficiencia: number | null = null;
  if (fechados.length >= cfg.erJanela + 1) {
    const cl = fechados.slice(-(cfg.erJanela + 1)).map((c) => Number(c.candle_close));
    let caminho = 0;
    for (let i = 1; i < cl.length; i++) caminho += Math.abs(cl[i] - cl[i - 1]);
    eficiencia = caminho > 0 ? Math.abs(cl[cl.length - 1] - cl[0]) / caminho : 0;
  }
  let faixa: number | null = null, posicao: number | null = null;
  if (fechados.length >= cfg.faixaJanela) {
    const jan = fechados.slice(-cfg.faixaJanela);
    const hi = Math.max(...jan.map((c) => Number(c.candle_high)));
    const lo = Math.min(...jan.map((c) => Number(c.candle_low)));
    faixa = hi - lo;
    posicao = faixa > 0 ? (params.preco - lo) / faixa : 0.5;
  }
  if (eficiencia != null && eficiencia < cfg.erMin) {
    return { lateral: true, motivo: `mercado lateral: eficiência ${eficiencia.toFixed(2)} < ${cfg.erMin} em ${cfg.erJanela} min`, eficiencia, faixa_pts: faixa, posicao };
  }
  if (faixa != null && posicao != null && params.stopPts > 0 && faixa < cfg.faixaStops * params.stopPts) {
    const noTopo = params.side === "buy" && posicao >= cfg.bordaPct;
    const noFundo = params.side === "sell" && posicao <= 1 - cfg.bordaPct;
    if (noTopo || noFundo) {
      return { lateral: true, motivo: `faixa de ${Math.round(faixa)} pts em ${cfg.faixaJanela} min (< ${cfg.faixaStops} stops) e ${noTopo ? "compra no topo" : "venda no fundo"} (posição ${(posicao * 100).toFixed(0)}%)`, eficiencia, faixa_pts: faixa, posicao };
    }
  }
  return { lateral: false, motivo: null, eficiencia, faixa_pts: faixa, posicao };
}
