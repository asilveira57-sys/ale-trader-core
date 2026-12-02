// Rótulo legível de uma ordem a partir do magic (02/12/2026, pedido do dono):
// "WIN PA Alexandre" = ativo + modalidade + apelido do modo.
// Magic = ativo*1000 + modalidade*100 + modo (ver b3_magic_valido no banco).
// Decodificação pura, sem consulta: funciona também no payload leve do cockpit.

export const ATIVO_POR_CODIGO: Record<number, string> = {
  1: "WDO", 2: "WIN", 3: "PETR4", 4: "VALE3", 5: "ITUB4", 6: "BBDC4",
  7: "BBAS3", 8: "BIT", 9: "ETR", 10: "SOL", 11: "WEU", 12: "PRIO3",
};
export const MODALIDADE_POR_CODIGO: Record<number, { variant: string; sigla: string }> = {
  0: { variant: "indicador", sigla: "IND" },
  1: { variant: "mean_reversion", sigla: "RM" },
  2: { variant: "range", sigla: "Faixa" },
  3: { variant: "rompimento", sigla: "Romp" },
  4: { variant: "pullback", sigla: "Repique" },
  5: { variant: "price_action", sigla: "PA" },
  6: { variant: "vwap", sigla: "VWAP" },
  7: { variant: "price_action_sc", sigla: "PA SC" },
};
export const MODO_POR_CODIGO: Record<number, string> = {
  1: "conservador", 2: "moderado", 3: "equilibrado", 4: "semi_agressivo",
  5: "agressivo", 6: "cauteloso", 7: "arrojado", 8: "enoir",
};

export type RotuloMagic = { ativo: string; variant: string; sigla: string; mode: string; apelido: string; texto: string };

/** `nick` recebe o modo técnico e devolve o apelido (useModeApelidos().nick). */
export function rotuloMagic(magic: number | string | null | undefined, nick?: (mode: string) => string): RotuloMagic | null {
  const m = Number(magic);
  if (!Number.isInteger(m) || m <= 0) return null;
  const ativo = ATIVO_POR_CODIGO[Math.floor(m / 1000)];
  const mod = MODALIDADE_POR_CODIGO[Math.floor((m % 1000) / 100)];
  const modoBase = MODO_POR_CODIGO[m % 100];
  if (!ativo || !mod || !modoBase) return null;
  const mode = mod.variant === "price_action_sc" ? `${modoBase}_sc` : modoBase;
  // Apelido do modo-base (o "SC" já está na sigla da modalidade).
  const apelido = (nick ? nick(modoBase) : modoBase) || modoBase;
  return { ativo, variant: mod.variant, sigla: mod.sigla, mode, apelido, texto: `${ativo} ${mod.sigla} ${apelido}` };
}
