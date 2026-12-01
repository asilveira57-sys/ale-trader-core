// ── CONFIRMAÇÃO DE ENTRADA (23/09/2026; emendas 23/09, 24/09 e 07/10/2026) ────
//
// REGRA LIGADA, robô a robô, por duas chaves independentes. Com
// `confirmacao_ativa_simulado` ligada, o sinal NÃO abre a ordem simulada na hora;
// com `confirmacao_ativa_real` ligada, o comando real NÃO é enfileirado na hora.
// No lado em que vale, a entrada espera o preço andar a favor um percentual do
// stop DAQUELE robô dentro de uma janela em segundos. Confirmou → abre; não
// confirmou → o sinal é descartado, com linha no log de decisão. Em 05, 06 e
// 07/10/2026 a regra tirou 74%, 77% e 88% das entradas do WIN.
//
// Com as duas chaves desligadas (padrão de fábrica), o robô entra exatamente
// como entrava e nada daqui é consultado.
//
// O limiar é PERCENTUAL DO STOP do próprio robô — 100 pontos no WIN não
// significa nada parecido no dólar ou no BIT. A janela é em segundos.
//
// A regra decide SE abre; nunca fecha posição aberta. Não é freio: não corta,
// não reduz e não atrasa saída, e não mexe no stop nem no alvo contratados.
//
// CRITÉRIO POR TOQUE (07/10/2026): confirma se o preço ALCANÇOU o limiar em
// qualquer instante dentro da janela — não só se estava acima dele no tique da
// avaliação. O tique roda a cada ~45 s e a janela é de 180 s: movimento que
// avançava e recuava entre dois tiques existia, era registrado e ficava invisível
// para a decisão, que então descartava entradas que tinham andado o exigido.
//
// ABRE NO PREÇO DE AGORA: detectada a confirmação, a ordem entra no preço
// corrente do tique, nunca no preço do toque que ficou para trás. O toque pode
// ter acontecido 40 s antes e aquele preço não existe mais; abrir nele seria
// otimismo que o dinheiro real não conseguiria reproduzir. Stop e alvo nascem
// medidos do preço de abertura real, com a mesma distância em pontos.
//
// Na medição em sombra (ordem que abriu sem esperar), `stop_recalculado` e
// `alvo_recalculado` são onde stop e alvo FICARIAM se a entrada fosse no preço de
// confirmação: registro, nunca aplicado — o stop e o alvo da abertura seguem
// valendo intactos.

import { roundToTick } from "./b3-tick";

/** Pré-preenchimento da configuração. Nasce DESLIGADA, robô a robô. */
export const CONFIRMACAO_PADRAO = { pct_stop: 50, janela_s: 180 } as const;

export type ConfirmacaoConfig = {
  // DUAS chaves independentes (23/09/2026, segunda emenda): o simulado e o real
  // podem esperar confirmação separadamente. Padrão: as duas desligadas.
  confirmacao_ativa_simulado?: boolean | null;
  confirmacao_ativa_real?: boolean | null;
  confirmacao_pct_stop?: number | null;
  confirmacao_janela_s?: number | null;
};

/** Lado em que a confirmação pode valer (os parâmetros são compartilhados). */
export type LadoConfirmacao = "simulado" | "real";

/** Limiar em pontos para este robô nesta entrada (0 = sem stop congelado). */
export function confirmacaoExigidaPts(stopPts: number, pctStop: number | null | undefined): number {
  const stop = Number(stopPts);
  const pct = Number(pctStop);
  if (!Number.isFinite(stop) || stop <= 0) return 0;
  const p = Number.isFinite(pct) && pct > 0 ? pct : CONFIRMACAO_PADRAO.pct_stop;
  return Math.round((stop * p) / 100);
}

/** Campos gravados na ABERTURA da ordem. `confirmou` nasce nulo (indefinido). */
export function confirmacaoNaAbertura(cfg: ConfirmacaoConfig, stopPtsFrozen: number) {
  const janelaRaw = Number(cfg?.confirmacao_janela_s);
  const janela = Number.isFinite(janelaRaw) && janelaRaw > 0
    ? Math.round(janelaRaw) : CONFIRMACAO_PADRAO.janela_s;
  const exigida = confirmacaoExigidaPts(stopPtsFrozen, cfg?.confirmacao_pct_stop);
  return {
    confirmacao_exigida_pts: exigida > 0 ? exigida : null,
    confirmacao_janela_s: janela,
    confirmou: null as boolean | null,
    confirmou_em: null as string | null,
    preco_confirmacao: null as number | null,
    stop_recalculado: null as number | null,
    alvo_recalculado: null as number | null,
  };
}

export type ConfirmacaoOrdem = {
  side: string;
  entry_price: number | string;
  entry_time?: string | null;
  created_at?: string | null;
  stop_pts?: number | string | null;
  gain_pts?: number | string | null;
  confirmacao_exigida_pts?: number | string | null;
  confirmacao_janela_s?: number | string | null;
  confirmou?: boolean | null;
};

/**
 * Patch de confirmação para uma posição ABERTA, a partir do preço marcado a
 * mercado. Devolve `null` quando nada mudou — escrita só quando há mudança real
 * (custo de banco é escrita).
 *
 * - andou o exigido a favor dentro da janela → confirmou
 * - janela vencida sem andar o exigido      → não confirmou (fecha a medição)
 */
export function avaliarConfirmacao(
  order: ConfirmacaoOrdem,
  markPrice: number,
  tickSize: number,
  agoraMs: number = Date.now(),
): Record<string, any> | null {
  if (order.confirmou === true || order.confirmou === false) return null;
  const exigida = Number(order.confirmacao_exigida_pts ?? 0);
  if (!Number.isFinite(exigida) || exigida <= 0) return null;
  const entry = Number(order.entry_price);
  const preco = Number(markPrice);
  if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(preco) || preco <= 0) return null;

  const abertaEm = order.entry_time ?? order.created_at ?? null;
  const abertaMs = abertaEm ? new Date(abertaEm).getTime() : NaN;
  if (!Number.isFinite(abertaMs)) return null;

  const dir = order.side === "buy" ? 1 : -1;
  const move = (preco - entry) * dir;

  if (move >= exigida) {
    const tick = Number(tickSize) > 0 ? Number(tickSize) : 1;
    const stopPts = Number(order.stop_pts ?? 0);
    const gainPts = Number(order.gain_pts ?? 0);
    return {
      confirmou: true,
      confirmou_em: new Date(agoraMs).toISOString(),
      preco_confirmacao: roundToTick(preco, tick),
      // Registro: onde stop e alvo ficariam com a entrada no preço confirmado.
      stop_recalculado: stopPts > 0 ? roundToTick(preco - dir * stopPts, tick) : null,
      alvo_recalculado: gainPts > 0 ? roundToTick(preco + dir * gainPts, tick) : null,
    };
  }

  const janela = Number(order.confirmacao_janela_s ?? CONFIRMACAO_PADRAO.janela_s);
  const decorridoS = (agoraMs - abertaMs) / 1000;
  if (Number.isFinite(janela) && janela > 0 && decorridoS > janela) {
    return { confirmou: false };
  }
  return null;
}

// ── REGRA LIGADA, LADO A LADO (23/09/2026, segunda emenda) ───────────────────
// Duas chaves independentes por robô: simulado e real. Quatro combinações:
//   desligada/desligada → sombra pura (padrão de entrega): só medição, acima.
//   simulado ligado     → o simulado só abre depois de confirmar.
//   real ligado         → o comando real só é enfileirado depois de confirmar.
// No lado em que vale: a abertura é no preço da confirmação, stop e alvo medidos
// desse preço com a MESMA distância em pontos, e o sinal que não confirma na
// janela é descartado NAQUELE lado, com linha no log de decisão.
// No lado em que não vale, nada muda em relação a hoje.
// A regra decide SE abre; nunca fecha posição aberta. Não é freio.

/** Regra ligada neste lado? (percentual e janela precisam ser úteis) */
export function confirmacaoArmada(cfg: ConfirmacaoConfig, lado: LadoConfirmacao): boolean {
  const chave = lado === "real" ? cfg?.confirmacao_ativa_real : cfg?.confirmacao_ativa_simulado;
  if (!chave) return false;
  const pct = Number(cfg.confirmacao_pct_stop ?? CONFIRMACAO_PADRAO.pct_stop);
  const jan = Number(cfg.confirmacao_janela_s ?? CONFIRMACAO_PADRAO.janela_s);
  return Number.isFinite(pct) && pct > 0 && Number.isFinite(jan) && jan > 0;
}

/** Sinal aguardando confirmação — o que fica gravado entre tiques. */
export type ConfirmacaoPendente = {
  side: string;
  preco_sinal: number;
  exigido_pts: number;
  janela_s: number;
  criado_em: string;
  stop_pts: number | null;
  gain_pts: number | null;
  /** Melhor avanço a favor desde o sinal, inclusive DEPOIS da janela. */
  melhor_pts: number;
  /** Melhor avanço a favor DENTRO da janela — é este que a regra exige. */
  melhor_janela_pts: number;
  /** Lados que estão esperando esta confirmação. */
  aguarda_simulado: boolean;
  aguarda_real: boolean;
  /** Combinação 3: a ordem simulada já abriu; só o real espera. */
  simulation_order_id?: string | null;
  /** Comando real já enfileirado no instante do sinal (chave do real desligada). */
  real_enviado?: boolean;
  /** Liberação manual vigente no instante do sinal (carimbo, não decisão). */
  sob_liberacao?: boolean;
  /** Instante (ISO) em que o melhor avanço DENTRO da janela alcançou cada
   *  degrau, em % do stop (chave "15" = 15% do stop). Só medição (24/11/2026). */
  degraus?: Record<string, string>;
  /** Nome do setup técnico no INSTANTE DO SINAL (01/12/2026). Na confirmação
   *  o preço já andou a favor e o classificador do tique costuma não reconhecer
   *  mais o setup; o portão de setup do price action usa este nome congelado. */
  setup_nome?: string | null;
};

// ── DEGRAUS DA CONFIRMAÇÃO (24/11/2026, pedido do dono) ─────────────────────
// Para estudar outro percentual (15%, 20%…) e outra janela (100 s…) sem esperar
// semanas de teste, cada sinal em espera guarda QUANDO o avanço dentro da
// janela cruzou cada degrau. É medição: não muda limiar, janela nem decisão.
// Precisão = intervalo entre passadas do tique (o toque é visto na passada).
export const DEGRAUS_PCT_STOP = [5, 10, 15, 20, 25, 30, 40, 50] as const;

export function atualizarDegraus(
  anteriores: Record<string, string> | null | undefined,
  stopPts: number | null | undefined,
  melhorJanelaPts: number,
  agoraMs: number,
): Record<string, string> {
  const out: Record<string, string> = { ...(anteriores && typeof anteriores === "object" ? anteriores : {}) };
  const stop = Number(stopPts);
  if (!(stop > 0) || !(melhorJanelaPts > 0)) return out;
  const em = new Date(agoraMs).toISOString();
  for (const pct of DEGRAUS_PCT_STOP) {
    const k = String(pct);
    if (!out[k] && melhorJanelaPts >= (stop * pct) / 100) out[k] = em;
  }
  return out;
}


/** Em qual lado o descarte deve ser registrado. */
export function ladoDoPendente(pend: any): "simulado" | "real" | "ambos" {
  const sim = pend?.aguarda_simulado !== false;
  const real = pend?.aguarda_real === true;
  if (sim && real) return "ambos";
  return real ? "real" : "simulado";
}

export function criarPendente(args: {
  side: string;
  precoSinal: number;
  stopPtsFrozen: number;
  gainPtsFrozen: number;
  cfg: ConfirmacaoConfig;
  agoraMs?: number;
  aguardaSimulado: boolean;
  aguardaReal: boolean;
  simulationOrderId?: string | null;
  realEnviado?: boolean;
  sobLiberacao?: boolean;
  setupNome?: string | null;
}): ConfirmacaoPendente | null {
  const exigido = confirmacaoExigidaPts(args.stopPtsFrozen, args.cfg?.confirmacao_pct_stop);
  const preco = Number(args.precoSinal);
  if (!(exigido > 0) || !Number.isFinite(preco) || preco <= 0) return null;
  if (!args.aguardaSimulado && !args.aguardaReal) return null;
  const janRaw = Number(args.cfg?.confirmacao_janela_s);
  const janela = Number.isFinite(janRaw) && janRaw > 0 ? Math.round(janRaw) : CONFIRMACAO_PADRAO.janela_s;
  return {
    side: String(args.side),
    preco_sinal: preco,
    exigido_pts: exigido,
    janela_s: janela,
    criado_em: new Date(args.agoraMs ?? Date.now()).toISOString(),
    stop_pts: args.stopPtsFrozen > 0 ? args.stopPtsFrozen : null,
    gain_pts: args.gainPtsFrozen > 0 ? args.gainPtsFrozen : null,
    melhor_pts: 0,
    melhor_janela_pts: 0,

    aguarda_simulado: args.aguardaSimulado,
    aguarda_real: args.aguardaReal,
    simulation_order_id: args.simulationOrderId ?? null,
    real_enviado: args.realEnviado === true,
    sob_liberacao: args.sobLiberacao === true,
    setup_nome: args.setupNome == null ? null : String(args.setupNome),
  };
}

export type AvaliacaoPendente = {
  estado: "aguardando" | "confirmou" | "expirou" | "invalido";
  andou_pts: number;
  /** Melhor avanço a favor desde o sinal (inclui o que veio DEPOIS da janela). */
  melhor_pts: number;
  /** Melhor avanço a favor DENTRO da janela — é o que a regra mede. */
  melhor_janela_pts: number;
  exigido_pts: number;
  decorrido_s: number;
  /** Degraus alcançados até agora (ver atualizarDegraus). Só medição. */
  degraus?: Record<string, string>;
};

/** Onde o sinal em espera está agora. Não escreve nada; só julga. */
export function avaliarPendente(
  pend: any,
  precoAtual: number,
  agoraMs: number = Date.now(),
): AvaliacaoPendente {
  const vazio: AvaliacaoPendente = { estado: "invalido", andou_pts: 0, melhor_pts: 0, melhor_janela_pts: 0, exigido_pts: 0, decorrido_s: 0 };
  if (!pend || typeof pend !== "object") return vazio;
  const exigido = Number(pend.exigido_pts);
  const sinal = Number(pend.preco_sinal);
  const preco = Number(precoAtual);
  const criadoMs = pend.criado_em ? new Date(pend.criado_em).getTime() : NaN;
  if (!(exigido > 0) || !(sinal > 0) || !Number.isFinite(criadoMs)) return vazio;

  const dir = pend.side === "buy" ? 1 : -1;
  const andou = Number.isFinite(preco) && preco > 0 ? (preco - sinal) * dir : 0;
  const melhor = Math.max(Number(pend.melhor_pts) || 0, andou);
  const decorrido = (agoraMs - criadoMs) / 1000;
  const janela = Number(pend.janela_s) > 0 ? Number(pend.janela_s) : CONFIRMACAO_PADRAO.janela_s;
  // DENTRO DA JANELA é outra medida (24/09/2026): o total até o descarte fazia o
  // motivo do log parecer contradição ("andou 775, exigia 120, descartou") —
  // o 775 tinha vindo meia hora depois da janela fechar.
  const dentroDaJanela = decorrido <= janela;
  const melhorJanela = Math.max(
    Number(pend.melhor_janela_pts) || 0,
    dentroDaJanela ? andou : 0,
  );

  const degraus = atualizarDegraus(pend.degraus, pend.stop_pts, melhorJanela, agoraMs);
  const base = { andou_pts: andou, melhor_pts: melhor, melhor_janela_pts: melhorJanela, exigido_pts: exigido, decorrido_s: decorrido, degraus };
  // CONFIRMA POR TOQUE (07/10/2026): vale o melhor avanço dentro da janela, não a
  // posição do preço no instante do tique. Quem abre usa o preço CORRENTE
  // (ctx.price no instante em que a confirmação é detectada), nunca o preço do
  // toque — o toque pode ter acontecido 40 s antes e aquele preço não existe mais.
  if (melhorJanela >= exigido) return { estado: "confirmou", ...base };
  if (decorrido > janela) return { estado: "expirou", ...base };
  return { estado: "aguardando", ...base };
}

// ── O QUE A PRÉ-PASSADA FAZ COM O SINAL EM ESPERA (25/10/2026) ───────────────
// Defeito corrigido: o lado simulado só abria quando o COMITÊ voltava a aprovar
// o mesmo lado num tique seguinte. A pré-passada via o toque, gravava o melhor
// avanço e não fazia mais nada; como `avaliarPendente` diz "confirmou" para
// sempre depois de um toque, o sinal ficava pendurado por horas até o comitê
// aprovar o lado oposto — e então era descartado com "andou 295; exigido 60".
// Agora, em TODA passada com a janela aberta, toque suficiente = entra.
export type AcaoPendente =
  | "limpar"
  | "descartar_expirou"
  | "enfileirar_real"
  | "entrar_simulado"
  | "descartar_confirmou_sem_entrada"
  | "atualizar_melhor"
  | "nada";

export function acaoDoPendenteNaPassada(pend: any, av: AvaliacaoPendente): {
  acao: AcaoPendente; atrasada: boolean; atraso_s: number; janela_s: number;
} {
  const janela = Number(pend?.janela_s) > 0 ? Number(pend.janela_s) : CONFIRMACAO_PADRAO.janela_s;
  const atrasada = av.estado !== "invalido" && av.decorrido_s > janela;
  const atraso_s = atrasada ? Math.round(av.decorrido_s - janela) : 0;
  const out = (acao: AcaoPendente) => ({ acao, atrasada, atraso_s, janela_s: janela });
  if (av.estado === "invalido") return out("limpar");
  if (av.estado === "expirou") return out("descartar_expirou");
  if (av.estado === "confirmou") {
    if (pend?.aguarda_real === true && pend?.real_enviado !== true && pend?.aguarda_simulado !== true) {
      return out("enfileirar_real");
    }
    if (pend?.aguarda_simulado !== false) {
      // O toque aconteceu dentro da janela, mas nenhuma passada conseguiu
      // abrir até a janela fechar: não abre horas depois no preço de agora.
      return out(atrasada ? "descartar_confirmou_sem_entrada" : "entrar_simulado");
    }
  }
  const melhorou = av.melhor_pts > Number(pend?.melhor_pts ?? 0)
    || av.melhor_janela_pts > Number(pend?.melhor_janela_pts ?? 0)
    || Object.keys(av.degraus ?? {}).length > Object.keys(pend?.degraus ?? {}).length;
  return out(melhorou ? "atualizar_melhor" : "nada");
}


/** Motivo curto do descarte, para o log de decisão — com o lado descartado.
 *  O número reportado é o MESMO que a regra usou para descartar: o melhor avanço
 *  dentro da janela (07/10/2026). Antes a decisão media um valor e o texto
 *  reportava outro, e aparecia linha dizendo "andou 215; exigido 80" e descartando.
 */
export function motivoNaoConfirmou(pend: any, av: AvaliacaoPendente, pctStop: number | null | undefined): string {
  const pct = Number(pctStop);
  const p = Number.isFinite(pct) && pct > 0 ? pct : CONFIRMACAO_PADRAO.pct_stop;
  const janela = Math.round(Number(pend?.janela_s) || CONFIRMACAO_PADRAO.janela_s);
  // PISO, não arredondamento: se a regra descartou, o melhor avanço é por
  // definição menor que o exigido, e o texto não pode mostrar número igual ou
  // maior (139,6 pts não vira "140 pts" quando o exigido é 140).
  const dentro = Math.floor(av.melhor_janela_pts);
  const total = Math.round(av.melhor_pts);
  const lado = ladoDoPendente(pend);
  const onde = lado === "ambos" ? "no simulado e no real" : `no ${lado}`;
  // Excursão total fica em frase separada: é informação, não é o que a regra mediu.
  const depois = total > dentro
    ? ` (Depois da janela chegou a ${total} pts em ${Math.round(av.decorrido_s / 60)} min.)`
    : "";
  return `Melhor avanço dentro de ${janela}s: andou ${dentro} pts; exigido ${Math.round(av.exigido_pts)} pts (${Math.round(p)}% do stop). Entrada descartada ${onde}.${depois}`;
}


/** Rótulo curto da regra para a tela: "50% do stop em 3 min". */
export function confirmacaoRegraTexto(pctStop: number | null | undefined, janelaS: number | null | undefined): string {
  const pct = Number(pctStop);
  const jan = Number(janelaS);
  const p = Number.isFinite(pct) && pct > 0 ? pct : CONFIRMACAO_PADRAO.pct_stop;
  const s = Number.isFinite(jan) && jan > 0 ? jan : CONFIRMACAO_PADRAO.janela_s;
  const minutos = s / 60;
  const janelaTxt = Number.isInteger(minutos)
    ? `${minutos} min`
    : s < 60 ? `${Math.round(s)} s` : `${minutos.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} min`;
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% do stop em ${janelaTxt}`;
}
