// Régua de entrada de contratos (pedido do dono 01/12/2026).
// Escada para dobrar contratos de 2 em 2 robôs, começando pelos de melhor
// resultado em relação ao pior dia. Tudo calculado dos dados (nada fixo):
//   capital mínimo do degrau = pico de contratos abertos juntos × margem do ativo
//                              + reserva × max(|maior queda|, |pior dia|)
// sobre as ordens simuladas que valeram (com freio, por 1 contrato) dos robôs
// que estão no real, de 11/11/2026 em diante (base oficial do dono). É só leitura e aviso: nada aqui
// muda contrato de robô. A decisão de subir ou descer é sempre manual.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type DegrauRegua = {
  degrau: number;
  contratos: number;
  dobrados: string[];
  resultado: number;
  pior_dia: number;
  maior_queda: number;
  pico_contratos: number;
  margem_pico: number;
  capital_minimo: number;
};

export type ReguaRobos = {
  ativo: string;
  margem_contrato: number;
  periodo: { pregoes: number; inicio: string | null; fim: string | null };
  regra: { passo: number; reserva: number; fechamentos: number };
  robos: Array<{ chave: string; variant: string; mode: string; resultado: number; pior_dia: number; relacao: number; max_qty: number }>;
  degraus: DegrauRegua[];
  atual: { degrau: number; contratos: number; capital_minimo: number; exato: boolean };
  carteira: number;
  fechamentos: Array<{ dia: string; carteira: number }>;
  status: "abaixo" | "liberado" | "aguardando" | "topo";
  mensagem: string;
  proximo: DegrauRegua | null;
};

const dia = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);

function avaliar(ordens: Array<{ chave: string; et: number; xt: number; dia: string; res: number }>, q: Map<string, number>) {
  const ev: Array<[number, number]> = [];
  const porDia = new Map<string, number>();
  for (const o of ordens) {
    const k = q.get(o.chave) ?? 0;
    if (!k) continue;
    ev.push([o.et, k], [o.xt, -k]);
    porDia.set(o.dia, (porDia.get(o.dia) ?? 0) + o.res * k);
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let abertos = 0, pico = 0;
  for (const [, d] of ev) { abertos += d; pico = Math.max(pico, abertos); }
  let cum = 0, topo = 0, queda = 0, pior = 0, total = 0;
  for (const d of [...porDia.keys()].sort()) {
    const r = porDia.get(d)!;
    total += r; cum += r; topo = Math.max(topo, cum); queda = Math.min(queda, cum - topo); pior = Math.min(pior, r);
  }
  return { total, pior, queda, pico };
}

export const readReguaRobos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    // Base oficial do dono (01/12/2026): só de 11/11/2026 em diante — antes disso a
    // ferramenta era outra. `pregoes` nulo = tudo desde `desde`.
    desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default("2026-11-11"),
    pregoes: z.number().int().min(5).max(250).nullable().default(null),
    passo: z.number().int().min(1).max(6).default(2),
    reserva: z.number().min(1).max(6).default(3),
    fechamentos: z.number().int().min(1).max(10).default(3),
  }).parse(input ?? {}))
  .handler(async ({ data, context }): Promise<ReguaRobos> => {
    const { supabase, userId } = context as any;
    const ativo = "WIN";
    const { lerCarteira, margemDoAtivo } = await import("@/lib/b3-carteira.server");

    const [authR, margem, cart] = await Promise.all([
      supabase.from("b3_prd_authorizations").select("variant, mode, enabled, revoked_at, max_qty")
        .eq("user_id", userId).eq("symbol", ativo),
      margemDoAtivo(supabase, ativo),
      lerCarteira(supabase, userId),
    ]);
    if (authR.error) throw new Error("Não foi possível ler as autorizações reais");
    const auths = ((authR.data ?? []) as any[]).filter((a) => a.enabled && !a.revoked_at);
    const margemContrato = Number(margem ?? 0);
    const carteira = Number(cart.capital_operacional_brl ?? 0);
    const chave = (v: string, m: string) => `${v}|${m}`;
    const qtdAtual = new Map(auths.map((a) => [chave(a.variant, a.mode), Math.max(1, Number(a.max_qty ?? 1))]));

    // Ordens simuladas que valeram, por 1 contrato, dos robôs do real.
    const desde = new Date(`${data.desde}T00:00:00-03:00`).toISOString();
    const runs = new Map<string, string>();
    const { data: rs } = await supabase.from("b3_simulation_runs").select("id, variant, symbol").eq("user_id", userId).like("symbol", `${ativo}%`);
    for (const r of (rs ?? []) as any[]) runs.set(r.id, r.variant ?? "indicador");
    const brutas: any[] = [];
    const modos = [...new Set(auths.map((a) => a.mode))];
    for (let from = 0; modos.length; from += 1000) {
      const { data: os, error } = await supabase.from("b3_ordens_1_contrato")
        .select("simulation_run_id, mode, entry_time, exit_time, net_result_brl, bloqueado_na_sombra")
        .eq("user_id", userId).like("symbol", `${ativo}%`).eq("status", "closed").in("mode", modos)
        .gte("entry_time", desde).not("net_result_brl", "is", null).range(from, from + 999);
      if (error) throw new Error("Não foi possível ler as ordens simuladas: " + error.message);
      brutas.push(...(os ?? []));
      if (!os || os.length < 1000) break;
    }
    const todas = brutas
      .filter((o) => !o.bloqueado_na_sombra && o.exit_time && runs.has(o.simulation_run_id))
      .map((o) => ({ chave: chave(runs.get(o.simulation_run_id)!, o.mode), et: Date.parse(o.entry_time), xt: Date.parse(o.exit_time), dia: dia(o.entry_time), res: Number(o.net_result_brl) }))
      .filter((o) => qtdAtual.has(o.chave));
    const diasTodos = [...new Set(todas.map((o) => o.dia))].filter((d) => d >= data.desde).sort();
    const dias = data.pregoes ? diasTodos.slice(-data.pregoes) : diasTodos;
    const corte = dias[0] ?? "9999";
    const ordens = todas.filter((o) => o.dia >= corte);

    // Ordem da escada: resultado ÷ |pior dia| (cada robô com 1 contrato).
    const robos = auths.map((a) => {
      const k = chave(a.variant, a.mode);
      const ev = avaliar(ordens, new Map([[k, 1]]));
      return { chave: k, variant: a.variant, mode: a.mode, resultado: ev.total, pior_dia: ev.pior, relacao: ev.total / Math.max(1, -ev.pior), max_qty: qtdAtual.get(k) ?? 1 };
    }).sort((x, y) => y.relacao - x.relacao || y.resultado - x.resultado);

    const n = robos.length;
    const config = (extra: number) => {
      const full = Math.floor(extra / n), rem = extra % n;
      return new Map(robos.map((r, i) => [r.chave, 1 + full + (i < rem ? 1 : 0)]));
    };
    const capitalMin = (ev: ReturnType<typeof avaliar>) => Math.round(ev.pico * margemContrato + data.reserva * Math.max(-ev.queda, -ev.pior));
    const maxDegraus = n ? Math.ceil((2 * n) / data.passo) : 0; // até 3 contratos em todos
    const degraus: DegrauRegua[] = [];
    for (let k = 0; k <= maxDegraus; k++) {
      const extra = Math.min(k * data.passo, 2 * n);
      const q = config(extra);
      const ev = avaliar(ordens, q);
      const ant = k > 0 ? config(Math.min((k - 1) * data.passo, 2 * n)) : null;
      degraus.push({
        degrau: k, contratos: n + extra,
        dobrados: ant ? robos.filter((r) => (q.get(r.chave) ?? 0) > (ant.get(r.chave) ?? 0)).map((r) => `${r.variant}|${r.mode}|${q.get(r.chave)}`) : [],
        resultado: Math.round(ev.total), pior_dia: Math.round(ev.pior), maior_queda: Math.round(ev.queda),
        pico_contratos: ev.pico, margem_pico: Math.round(ev.pico * margemContrato), capital_minimo: capitalMin(ev),
      });
      if (extra >= 2 * n) break;
    }

    // Onde estou: a configuração real de contratos.
    const extraAtual = robos.reduce((s, r) => s + (r.max_qty - 1), 0);
    const evAtual = avaliar(ordens, new Map(robos.map((r) => [r.chave, r.max_qty])));
    const exato = degraus.some((d) => d.contratos === n + extraAtual
      && robos.every((r) => config(d.contratos - n).get(r.chave) === r.max_qty));
    const degrauAtual = Math.floor(extraAtual / data.passo);
    const atual = { degrau: degrauAtual, contratos: n + extraAtual, capital_minimo: capitalMin(evAtual), exato };
    const proximo = degraus.find((d) => d.contratos > atual.contratos) ?? null;

    // Carteira no fechamento dos últimos pregões = carteira de agora − resultado real fechado depois.
    const { data: lo } = await supabase.from("b3_live_orders").select("net_result_brl, exit_time")
      .eq("user_id", userId).not("exit_time", "is", null).gte("exit_time", new Date(Date.now() - 20 * 86400_000).toISOString());
    const realPorDia = new Map<string, number>();
    for (const o of (lo ?? []) as any[]) realPorDia.set(dia(o.exit_time), (realPorDia.get(dia(o.exit_time)) ?? 0) + Number(o.net_result_brl ?? 0));
    const diasReais = [...realPorDia.keys()].sort();
    const ultimos = diasReais.slice(-data.fechamentos);
    const fechamentos = ultimos.map((d) => ({
      dia: d,
      carteira: Math.round((carteira - diasReais.filter((x) => x > d).reduce((s, x) => s + (realPorDia.get(x) ?? 0), 0)) * 100) / 100,
    }));

    let status: ReguaRobos["status"]; let mensagem: string;
    const fmt = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
    if (carteira < atual.capital_minimo && extraAtual > 0) {
      status = "abaixo";
      mensagem = `Carteira ${fmt(carteira)} abaixo do mínimo da configuração atual (${fmt(atual.capital_minimo)}). Desça um degrau.`;
    } else if (carteira < atual.capital_minimo) {
      // Degrau 0 (todos com 1 contrato): não há degrau para descer. Só informa.
      status = "aguardando";
      mensagem = `Carteira ${fmt(carteira)} · base da régua (todos com 1 contrato) pede ${fmt(atual.capital_minimo)} — faltam ${fmt(atual.capital_minimo - carteira)}. Próximo degrau: ${proximo ? fmt(proximo.capital_minimo) : "—"}.`;
    } else if (!proximo) {
      status = "topo"; mensagem = `Carteira ${fmt(carteira)}: todos os robôs já estão no topo da régua.`;
    } else if (fechamentos.length >= data.fechamentos && fechamentos.every((f) => f.carteira >= proximo.capital_minimo)) {
      status = "liberado";
      mensagem = `Degrau ${proximo.degrau} liberado: ${data.fechamentos} fechamentos seguidos acima de ${fmt(proximo.capital_minimo)}. Lembrete: no máximo 1 degrau por semana.`;
    } else {
      status = "aguardando";
      const falta = Math.max(0, proximo.capital_minimo - carteira);
      mensagem = falta > 0
        ? `Carteira ${fmt(carteira)} · próximo degrau ${proximo.degrau} pede ${fmt(proximo.capital_minimo)} (faltam ${fmt(falta)}).`
        : `Carteira acima de ${fmt(proximo.capital_minimo)}: aguardando ${data.fechamentos} fechamentos seguidos acima para liberar o degrau ${proximo.degrau}.`;
    }

    return {
      ativo, margem_contrato: margemContrato,
      periodo: { pregoes: dias.length, inicio: dias[0] ?? null, fim: dias[dias.length - 1] ?? null },
      regra: { passo: data.passo, reserva: data.reserva, fechamentos: data.fechamentos },
      robos: robos.map((r) => ({ ...r, resultado: Math.round(r.resultado), pior_dia: Math.round(r.pior_dia), relacao: Math.round(r.relacao * 10) / 10 })),
      degraus, atual, carteira, fechamentos, status, mensagem, proximo,
    };
  });
