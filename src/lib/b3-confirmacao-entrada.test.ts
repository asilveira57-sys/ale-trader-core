import { describe, expect, it } from "vitest";
import {
  CONFIRMACAO_PADRAO, avaliarConfirmacao, confirmacaoExigidaPts,
  confirmacaoNaAbertura, confirmacaoRegraTexto,
  confirmacaoArmada, avaliarPendente, criarPendente, motivoNaoConfirmou, ladoDoPendente, acaoDoPendenteNaPassada,
} from "./b3-confirmacao-entrada";

const abertura = "2026-09-23T13:00:00.000Z";
const t = (segundos: number) => new Date(abertura).getTime() + segundos * 1000;

describe("confirmação de entrada em sombra", () => {
  it("limiar é percentual do stop do próprio robô", () => {
    expect(confirmacaoExigidaPts(100, 50)).toBe(50);
    expect(confirmacaoExigidaPts(30, 50)).toBe(15);
    expect(confirmacaoExigidaPts(0, 50)).toBe(0);
    // sem percentual configurado cai no pré-preenchido
    expect(confirmacaoExigidaPts(100, null)).toBe(CONFIRMACAO_PADRAO.pct_stop);
  });

  it("abertura grava limiar e janela, com confirmação indefinida", () => {
    const f = confirmacaoNaAbertura({ confirmacao_pct_stop: 50, confirmacao_janela_s: 180 }, 200);
    expect(f.confirmacao_exigida_pts).toBe(100);
    expect(f.confirmacao_janela_s).toBe(180);
    expect(f.confirmou).toBeNull();
    expect(f.stop_recalculado).toBeNull();
  });

  const ordem = {
    side: "buy", entry_price: 140000, entry_time: abertura,
    stop_pts: 200, gain_pts: 300,
    confirmacao_exigida_pts: 100, confirmacao_janela_s: 180,
    confirmou: null as boolean | null,
  };

  it("confirma quando o preço anda o exigido a favor, e recalcula stop e alvo", () => {
    const p = avaliarConfirmacao(ordem, 140105, 5, t(60));
    expect(p?.confirmou).toBe(true);
    expect(p?.preco_confirmacao).toBe(140105);
    expect(p?.stop_recalculado).toBe(139905);
    expect(p?.alvo_recalculado).toBe(140405);
  });

  it("dentro da janela e sem andar o exigido, nada muda (sem gravação)", () => {
    expect(avaliarConfirmacao(ordem, 140040, 5, t(60))).toBeNull();
  });

  it("janela vencida sem andar o exigido fecha a medição como não confirmada", () => {
    expect(avaliarConfirmacao(ordem, 139900, 5, t(200))).toEqual({ confirmou: false });
  });

  it("venda mede na direção da venda", () => {
    const venda = { ...ordem, side: "sell" };
    expect(avaliarConfirmacao(venda, 139890, 5, t(60))?.confirmou).toBe(true);
    expect(avaliarConfirmacao(venda, 140110, 5, t(60))).toBeNull();
  });

  it("ordem já medida não é remedida", () => {
    expect(avaliarConfirmacao({ ...ordem, confirmou: true }, 141000, 5, t(60))).toBeNull();
    expect(avaliarConfirmacao({ ...ordem, confirmou: false }, 141000, 5, t(60))).toBeNull();
  });

  it("sem limiar (stop zerado na abertura) não há medição", () => {
    expect(avaliarConfirmacao({ ...ordem, confirmacao_exigida_pts: 0 }, 141000, 5, t(60))).toBeNull();
  });

  it("rótulo da regra em português", () => {
    expect(confirmacaoRegraTexto(50, 180)).toBe("50% do stop em 3 min");
    expect(confirmacaoRegraTexto(null, null)).toBe("50% do stop em 3 min");
    expect(confirmacaoRegraTexto(25, 30)).toBe("25% do stop em 30 s");
  });
});

// ── Regra LIGADA, dois lados: espera, confirmação e descarte ─────────────────
describe("regra ligada", () => {
  const cfg = {
    confirmacao_ativa_simulado: true, confirmacao_ativa_real: true,
    confirmacao_pct_stop: 50, confirmacao_janela_s: 180,
  };
  const ambos = { aguardaSimulado: true, aguardaReal: true };

  it("as duas chaves são independentes", () => {
    expect(confirmacaoArmada(cfg, "simulado")).toBe(true);
    expect(confirmacaoArmada(cfg, "real")).toBe(true);
    expect(confirmacaoArmada({ ...cfg, confirmacao_ativa_simulado: false }, "simulado")).toBe(false);
    expect(confirmacaoArmada({ ...cfg, confirmacao_ativa_simulado: false }, "real")).toBe(true);
    expect(confirmacaoArmada({ ...cfg, confirmacao_ativa_real: false }, "simulado")).toBe(true);
    expect(confirmacaoArmada({ ...cfg, confirmacao_ativa_real: false }, "real")).toBe(false);
    expect(confirmacaoArmada({ ...cfg, confirmacao_pct_stop: 0 }, "simulado")).toBe(false);
    expect(confirmacaoArmada({}, "simulado")).toBe(false);
  });

  it("aguarda, confirma e expira", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const pend = criarPendente({ side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0, ...ambos })!;
    expect(pend.exigido_pts).toBe(140);
    expect(avaliarPendente(pend, 100_034, t0 + 30_000).estado).toBe("aguardando");
    expect(avaliarPendente(pend, 100_140, t0 + 60_000).estado).toBe("confirmou");
    expect(avaliarPendente(pend, 100_034, t0 + 200_000).estado).toBe("expirou");
  });

  it("confirma por TOQUE: alcançou o limiar dentro da janela e recuou antes do tique seguinte", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const pend = criarPendente({ side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0, ...ambos })!;
    // O toque de 150 pts foi visto e gravado num tique; no tique seguinte o preço
    // já caiu abaixo do exigido (140). A regra é por toque → confirmou (07/10/2026).
    const av = avaliarPendente({ ...pend, melhor_janela_pts: 150, melhor_pts: 150 }, 100_060, t0 + 90_000);
    expect(av.estado).toBe("confirmou");
    expect(av.andou_pts).toBe(60);
    expect(av.melhor_janela_pts).toBe(150);
  });

  it("avanço que só veio DEPOIS da janela não confirma", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const pend = criarPendente({ side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0, ...ambos })!;
    const av = avaliarPendente({ ...pend, melhor_janela_pts: 20 }, 100_300, t0 + 200_000);
    expect(av.estado).toBe("expirou");
    expect(av.andou_pts).toBe(300);
    expect(av.melhor_janela_pts).toBe(20);
  });

  it("venda confirma quando o preço cai", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const pend = criarPendente({ side: "sell", precoSinal: 100_000, stopPtsFrozen: 200, gainPtsFrozen: 300, cfg, agoraMs: t0, ...ambos })!;
    expect(avaliarPendente(pend, 99_890, t0 + 10_000).estado).toBe("confirmou");
    expect(avaliarPendente(pend, 100_050, t0 + 10_000).estado).toBe("aguardando");
  });

  it("sem lado esperando não existe espera", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    expect(criarPendente({
      side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400,
      cfg, agoraMs: t0, aguardaSimulado: false, aguardaReal: false,
    })).toBeNull();
  });

  it("o lado do descarte sai do que estava esperando", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const base = { side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0 };
    expect(ladoDoPendente(criarPendente({ ...base, ...ambos }))).toBe("ambos");
    expect(ladoDoPendente(criarPendente({ ...base, aguardaSimulado: true, aguardaReal: false }))).toBe("simulado");
    expect(ladoDoPendente(criarPendente({ ...base, aguardaSimulado: false, aguardaReal: true }))).toBe("real");
  });

  it("motivo mede o que andou DENTRO da janela e separa a excursão total", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const soSim = criarPendente({ side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0, aguardaSimulado: true, aguardaReal: false })!;
    const av = avaliarPendente({ ...soSim, melhor_pts: 775, melhor_janela_pts: 40 }, 100_010, t0 + 1_666_000);
    expect(motivoNaoConfirmou(soSim, av, 50)).toBe(
      "Melhor avanço dentro de 180s: andou 40 pts; exigido 140 pts (50% do stop). Entrada descartada no simulado. (Depois da janela chegou a 775 pts em 28 min.)",
    );
    const soReal = { ...soSim, aguarda_simulado: false, aguarda_real: true };
    expect(motivoNaoConfirmou(soReal, av, 50)).toContain("descartada no real.");
    expect(motivoNaoConfirmou({ ...soSim, aguarda_real: true }, av, 50)).toContain("no simulado e no real.");
  });

  it("avanço depois da janela não conta como avanço dentro da janela", () => {
    const t0 = Date.parse("2026-09-23T13:00:00Z");
    const pend = criarPendente({ side: "buy", precoSinal: 100_000, stopPtsFrozen: 280, gainPtsFrozen: 400, cfg, agoraMs: t0, aguardaSimulado: true, aguardaReal: false })!;
    const dentro = avaliarPendente(pend, 100_040, t0 + 60_000);
    expect(dentro.melhor_janela_pts).toBe(40);
    const depois = avaliarPendente({ ...pend, melhor_janela_pts: 40, melhor_pts: 40 }, 100_775, t0 + 1_666_000);
    expect(depois.melhor_janela_pts).toBe(40);
    expect(depois.melhor_pts).toBe(775);
  });
});


// ── 25/10/2026: sinal tocado na janela entra na mesma passada ───────────────
describe("pré-passada do sinal em espera", () => {
  const cfg = { confirmacao_ativa_simulado: true, confirmacao_ativa_real: true, confirmacao_pct_stop: 25, confirmacao_janela_s: 180 };
  const t0 = Date.parse("2026-10-23T13:00:00Z");
  const pend = criarPendente({ side: "sell", precoSinal: 207_335, stopPtsFrozen: 240, gainPtsFrozen: 400, cfg, agoraMs: t0, aguardaSimulado: true, aguardaReal: true })!;

  it("limiar de 25% sobre stop de 240 exige 60 pts", () => {
    expect(pend.exigido_pts).toBe(60);
  });

  it("toque dentro da janela manda entrar, sem esperar o comitê reaprovar", () => {
    const av = avaliarPendente(pend, 207_040, t0 + 90_000);
    expect(acaoDoPendenteNaPassada(pend, av)).toMatchObject({ acao: "entrar_simulado", atrasada: false });
  });

  it("caso de 23/10: andou 295 na janela e foi avaliado 1889 s depois não vira 'confirmação não atingida'", () => {
    const tocado = { ...pend, melhor_janela_pts: 295, melhor_pts: 395 };
    const av = avaliarPendente(tocado, 207_200, t0 + 1_889_000);
    const r = acaoDoPendenteNaPassada(tocado, av);
    expect(r.acao).toBe("descartar_confirmou_sem_entrada");
    expect(r.atrasada).toBe(true);
    expect(r.atraso_s).toBe(1709);
  });

  it("sem toque, janela vencida descarta e marca a avaliação como atrasada", () => {
    const av = avaliarPendente(pend, 207_320, t0 + 200_000);
    expect(acaoDoPendenteNaPassada(pend, av)).toMatchObject({ acao: "descartar_expirou", atrasada: true, atraso_s: 20, janela_s: 180 });
  });

  it("dentro da janela sem toque só atualiza o melhor avanço", () => {
    const av = avaliarPendente(pend, 207_300, t0 + 45_000);
    expect(acaoDoPendenteNaPassada(pend, av).acao).toBe("atualizar_melhor");
  });

  it("só o real esperando: confirmou enfileira o real", () => {
    const soReal = { ...pend, aguarda_simulado: false, aguarda_real: true, real_enviado: false };
    const av = avaliarPendente(soReal, 207_200, t0 + 60_000);
    expect(acaoDoPendenteNaPassada(soReal, av).acao).toBe("enfileirar_real");
  });
});

// ── Degraus da confirmação (24/11/2026): só medição ──────────────────────────
import { atualizarDegraus, DEGRAUS_PCT_STOP } from "./b3-confirmacao-entrada";

describe("degraus da confirmação", () => {
  const t0 = Date.parse("2026-11-24T13:00:00Z");

  it("carimba cada % do stop alcançado, uma vez só", () => {
    const d1 = atualizarDegraus({}, 200, 31, t0 + 40_000); // 15,5% de 200
    expect(Object.keys(d1)).toEqual(["5", "10", "15"]);
    expect(d1["15"]).toBe(new Date(t0 + 40_000).toISOString());
    const d2 = atualizarDegraus(d1, 200, 52, t0 + 90_000); // 26%
    expect(d2["15"]).toBe(d1["15"]); // não regrava
    expect(d2["25"]).toBe(new Date(t0 + 90_000).toISOString());
    expect(d2["30"]).toBeUndefined();
  });

  it("sem stop ou sem avanço não carimba nada", () => {
    expect(atualizarDegraus(null, null, 100, t0)).toEqual({});
    expect(atualizarDegraus({}, 200, 0, t0)).toEqual({});
  });

  it("avaliarPendente devolve os degraus e não muda a decisão", () => {
    const cfg = { confirmacao_ativa_simulado: true, confirmacao_pct_stop: 25, confirmacao_janela_s: 180 };
    const pend = criarPendente({ side: "sell", precoSinal: 100_000, stopPtsFrozen: 200, gainPtsFrozen: 400, cfg, agoraMs: t0, aguardaSimulado: true, aguardaReal: false })!;
    const av = avaliarPendente(pend, 99_970, t0 + 30_000); // 30 pts = 15%
    expect(av.estado).toBe("aguardando");
    expect(Object.keys(av.degraus ?? {})).toEqual(["5", "10", "15"]);
    expect(acaoDoPendenteNaPassada(pend, av).acao).toBe("atualizar_melhor");
    // depois da janela o avanço não carimba degrau novo
    const tarde = avaliarPendente({ ...pend, degraus: av.degraus, melhor_janela_pts: 30 }, 99_900, t0 + 200_000);
    expect(tarde.estado).toBe("expirou");
    expect(Object.keys(tarde.degraus ?? {})).toEqual(["5", "10", "15"]);
    expect(DEGRAUS_PCT_STOP).toContain(15);
  });
});

describe("criarPendente — setup congelado (01/12/2026)", () => {
  it("guarda o nome do setup do instante do sinal", () => {
    const p = criarPendente({
      side: "buy", precoSinal: 177000, stopPtsFrozen: 240, gainPtsFrozen: 480,
      cfg: { confirmacao_ativa_simulado: true, confirmacao_pct_stop: 15, confirmacao_janela_s: 180 } as any,
      aguardaSimulado: true, aguardaReal: false, setupNome: "pa_rompimento_estrutura",
    });
    expect(p?.setup_nome).toBe("pa_rompimento_estrutura");
  });
  it("sem setup informado fica nulo", () => {
    const p = criarPendente({
      side: "sell", precoSinal: 177000, stopPtsFrozen: 240, gainPtsFrozen: 480,
      cfg: { confirmacao_ativa_simulado: true, confirmacao_pct_stop: 15, confirmacao_janela_s: 180 } as any,
      aguardaSimulado: true, aguardaReal: false,
    });
    expect(p?.setup_nome).toBeNull();
  });
});
