// CARTEIRA DO REAL (06/10/2026).
// Capital operacional = soma dos lançamentos declarados pelo dono em
// b3_real_carteira + resultado realizado das ordens reais fechadas DEPOIS
// do lançamento mais recente (b3_live_orders.net_result_brl com exit_time
// posterior à data de corte). O lançamento mais recente é uma fotografia do
// saldo: o resultado histórico anterior a ele já está embutido no valor
// declarado e NÃO entra na conta. Carteira vazia => capital operacional 0.
// É o ÚNICO número que o portão de abertura real usa para decidir se há
// capital. O MT5 (b3_mt5_account_state) continua sendo lido, só como conferência.
export const FOLGA_MARGEM = 1.3;

const raiz = (s: string) => String(s ?? "").toUpperCase().replace(/[FGHJKMNQUVXZ]\d{2}$/, "");

/** IRRF de day trade retido na fonte (Lei 11.033/2004): 1% do resultado líquido positivo do dia. */
export const IRRF_DAY_TRADE = 0.01;

export async function lerCarteira(supabase: any, userId: string) {
  const { data: lanc, error: e1 } = await supabase.from("b3_real_carteira")
    .select("id, data, tipo, valor_brl, observacao, criado_em")
    .eq("user_id", userId).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(1000);
  if (e1) throw new Error(`carteira: ${e1.message}`);
  // Data de corte: data do lançamento mais recente. Só o resultado POSTERIOR
  // a ela conta; ordens fechadas antes ou no dia já estão embutidas no valor declarado.
  const dataCorte: string | null = lanc && lanc.length > 0 ? String(lanc[0].data) : null;
  // Corte por INSTANTE (30/11/2026): o lançamento é uma fotografia do saldo no
  // momento em que foi feito. Se foi lançado no próprio dia da data, vale o
  // horário do lançamento (ordens do mesmo dia fechadas depois dele contam);
  // se foi lançado depois (data retroativa), vale o fim daquele dia em Brasília.
  const fimDoDiaBrt = (d: string) => Date.parse(`${d}T23:59:59.999-03:00`);
  const corteMs: number | null = dataCorte == null ? null
    : Math.min(Date.parse(String(lanc![0].criado_em)), fimDoDiaBrt(dataCorte));
  let realizado = 0;
  let ordens = 0;
  let realizadoHistorico = 0;
  let ordensHistorico = 0;
  let semResultado = 0;
  // 02/12/2026: custos reais da nota de corretagem. Conferido nas notas XP de
  // 06/11 a 01/12: B3 cobra valor FIXO por contrato e por lado (registro 0,16 +
  // emolumentos 0,09 = R$ 0,25 no WIN), independente do preço/volume; corretagem
  // zero desde 26/11. A taxa vem do perfil do ativo (fee_per_contract_brl), não
  // de número fixo aqui. IRRF day trade = 1% do líquido POSITIVO do dia (retido
  // na nota, sai do caixa; é antecipação do IR mensal).
  const { data: perfis } = await supabase.from("b3_asset_profiles").select("symbol, fee_per_contract_brl, created_at");
  const taxaLado = new Map<string, number>();
  for (const p of ((perfis ?? []) as any[]).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    taxaLado.set(raiz(p.symbol), Number(p.fee_per_contract_brl ?? 0));
  }
  const porDia = new Map<string, { bruto: number; custos: number }>();
  const diaBrt = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
  for (let from = 0; ; from += 1000) {
    const { data: rows, error } = await supabase.from("b3_live_orders").select("net_result_brl, fees_brl, quantity, symbol, exit_time")
      .eq("user_id", userId).not("exit_time", "is", null).range(from, from + 999);
    if (error) throw new Error(`ordens reais: ${error.message}`);
    for (const r of rows ?? []) {
      const v = Number(r.net_result_brl ?? 0);
      const posterior = corteMs != null && Date.parse(String(r.exit_time)) > corteMs;
      if (posterior) {
        ordens++; if (r.net_result_brl == null) semResultado++;
        const qtd = Math.max(1, Number(r.quantity ?? 1));
        const custo = r.fees_brl != null ? Number(r.fees_brl) : qtd * 2 * (taxaLado.get(raiz(String(r.symbol ?? ""))) ?? 0);
        const bruto = r.fees_brl != null ? v + Number(r.fees_brl) : v;
        const d = diaBrt(String(r.exit_time));
        const acc = porDia.get(d) ?? { bruto: 0, custos: 0 };
        acc.bruto += bruto; acc.custos += custo; porDia.set(d, acc);
      }
      else { realizadoHistorico += v; ordensHistorico++; }
    }
    if (!rows || rows.length < 1000) break;
  }
  let realizadoBruto = 0, custos = 0, irrf = 0;
  for (const { bruto, custos: c } of porDia.values()) {
    const liquido = bruto - c;
    const ir = liquido > 0 ? Math.floor(liquido * IRRF_DAY_TRADE * 100) / 100 : 0;
    realizadoBruto += bruto; custos += c; irrf += ir; realizado += liquido - ir;
  }
  const declarado = (lanc ?? []).reduce((s: number, l: any) => s + Number(l.valor_brl ?? 0), 0);
  return {
    lancamentos: lanc ?? [],
    declarado_brl: Math.round(declarado * 100) / 100,
    data_corte: dataCorte,
    corte_em: corteMs == null ? null : new Date(corteMs).toISOString(),
    realizado_brl: Math.round(realizado * 100) / 100,
    realizado_bruto_brl: Math.round(realizadoBruto * 100) / 100,
    custos_b3_brl: Math.round(custos * 100) / 100,
    irrf_retido_brl: Math.round(irrf * 100) / 100,
    ordens_fechadas: ordens,
    ordens_sem_resultado: semResultado,
    realizado_historico_brl: Math.round(realizadoHistorico * 100) / 100,
    ordens_fechadas_historico: ordensHistorico,
    capital_operacional_brl: Math.round((declarado + realizado) * 100) / 100,
  };
}

/** Maior margem cadastrada entre os contratos do ativo (conservador). */
export async function margemDoAtivo(supabase: any, symbol: string): Promise<number | null> {
  const { data } = await supabase.from("b3_asset_profiles").select("symbol, margin_per_contract_brl");
  const r = raiz(symbol);
  const ms = (data ?? []).filter((p: any) => raiz(p.symbol) === r).map((p: any) => Number(p.margin_per_contract_brl ?? 0)).filter((n: number) => n > 0);
  return ms.length ? Math.max(...ms) : null;
}

export function contratosSustentados(capital: number, margem: number | null) {
  if (!margem || margem <= 0) return null;
  return Math.max(0, Math.floor(capital / (margem * FOLGA_MARGEM)));
}

/** Capacidade por ativo com robô autorizado no real. */
export async function capacidadePorAtivo(supabase: any, userId: string, capital: number) {
  const { data: auths } = await supabase.from("b3_prd_authorizations").select("symbol")
    .eq("user_id", userId).eq("enabled", true).is("revoked_at", null);
  const ativos = Array.from(new Set<string>((auths ?? []).map((a: any) => raiz(a.symbol))));
  const out: Array<{ ativo: string; margem_brl: number | null; minimo_brl: number | null; contratos: number | null; insuficiente: boolean }> = [];
  for (const a of ativos) {
    const m = await margemDoAtivo(supabase, a);
    const c = contratosSustentados(capital, m);
    out.push({ ativo: a, margem_brl: m, minimo_brl: m ? Math.round(m * FOLGA_MARGEM * 100) / 100 : null, contratos: c, insuficiente: c === 0 });
  }
  return out;
}
