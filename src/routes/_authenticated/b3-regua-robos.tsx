import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { readReguaRobos } from "@/lib/b3-regua-robos.functions";
import { variantLabel, modeLabel } from "@/lib/b3-asset-export";
import { ReguaStatusBadge } from "@/components/b3/ReguaAviso";

export const Route = createFileRoute("/_authenticated/b3-regua-robos")({
  head: () => ({ meta: [{ title: "Régua de contratos — B3" }, { name: "description", content: "Quando dobrar contratos dos robôs do real, pela carteira." }] }),
  component: Page,
});

const brl = (n: number | null | undefined) => n == null ? "—" : Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const cor = (n: number) => n > 0 ? "text-success" : n < 0 ? "text-destructive" : "";
const dataBr = (d: string | null) => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—";
const nomeRobo = (v: string, m: string) => `${variantLabel(v)} ${modeLabel(m)}`;

function Page() {
  const [pregoes, setPregoes] = useState<number | null>(null);
  const [passo, setPasso] = useState(2);
  const read = useServerFn(readReguaRobos);
  const q = useQuery({
    queryKey: ["regua-robos", pregoes, passo],
    queryFn: () => read({ data: { desde: "2026-11-11", pregoes, passo, reserva: 3, fechamentos: 3 } }),
    staleTime: 60_000,
  });
  const r = q.data;

  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-3 px-3 pb-16 pt-3 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Régua de contratos</h1>
          <p className="text-xs text-muted-foreground">
            Quando dobrar contratos dos robôs do real ({r?.ativo ?? "WIN"}). Só aviso: nada aqui muda contrato. Decisão sempre manual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <label className="flex items-center gap-1">Pregões
            <select className="rounded border bg-background px-2 py-1" value={pregoes ?? 0} onChange={(e) => setPregoes(Number(e.target.value) || null)}>
              <option value={0}>todos desde 11/11</option>
              {[10, 15, 20, 30, 60].map((n) => <option key={n} value={n}>últimos {n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1">Robôs por degrau
            <select className="rounded border bg-background px-2 py-1" value={passo} onChange={(e) => setPasso(Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      </header>

      {q.isLoading && <p className="text-sm text-muted-foreground">Calculando…</p>}
      {q.error && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}

      {r && (
        <>
          <ReguaStatusBadge r={r} />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Cartao rotulo="Carteira do sistema" valor={`R$ ${brl(r.carteira)}`} />
            <Cartao rotulo="Hoje" valor={`${r.atual.contratos} contratos`} sub={`mínimo R$ ${brl(r.atual.capital_minimo)}${r.atual.exato ? ` · degrau ${r.atual.degrau}` : " · fora da escada"}`} />
            <Cartao rotulo="Próximo degrau" valor={r.proximo ? `R$ ${brl(r.proximo.capital_minimo)}` : "—"} sub={r.proximo ? `${r.proximo.contratos} contratos` : "topo"} />
            <Cartao rotulo="Últimos fechamentos" valor={r.fechamentos.map((f) => brl(f.carteira)).join(" · ") || "—"} sub={r.fechamentos.map((f) => dataBr(f.dia)).join(" · ")} />
          </div>

          <div className="rounded-lg border p-3 text-xs text-muted-foreground">
            <p><b className="text-foreground">Regra.</b> Capital mínimo do degrau = pico de contratos abertos juntos × margem do contrato (R$ {brl(r.margem_contrato)}) + {r.regra.reserva} × a maior queda (ou o pior dia, o que for maior).
              Base: simulado com freio, por 1 contrato, dos robôs do real, {r.periodo.pregoes} pregões desde 11/11 ({dataBr(r.periodo.inicio)} a {dataBr(r.periodo.fim)}).</p>
            <p className="mt-1"><b className="text-foreground">Subir:</b> {r.regra.fechamentos} fechamentos seguidos com a carteira acima do mínimo do próximo degrau, no máximo 1 degrau por semana.
              <b className="ml-2 text-foreground">Descer:</b> na hora, se a carteira ficar abaixo do mínimo da configuração atual.
              Ordem: robôs com melhor resultado em relação ao pior dia dobram primeiro. Taxas da corretora ainda não estão no simulado.</p>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left">Degrau</th>
                  <th className="px-2 py-1.5 text-left">Robôs que ganham +1 contrato</th>
                  <th className="px-2 py-1.5 text-right">Contratos</th>
                  <th className="px-2 py-1.5 text-right">Resultado</th>
                  <th className="px-2 py-1.5 text-right">Pior dia</th>
                  <th className="px-2 py-1.5 text-right">Maior queda</th>
                  <th className="px-2 py-1.5 text-right">Pico abertos</th>
                  <th className="px-2 py-1.5 text-right">Capital mínimo</th>
                </tr>
              </thead>
              <tbody>
                {r.degraus.map((d) => {
                  const atual = r.atual.exato && d.contratos === r.atual.contratos;
                  const cabe = r.carteira >= d.capital_minimo;
                  return (
                    <tr key={d.degrau} className={`border-t ${atual ? "bg-primary/10 font-bold" : ""}`}>
                      <td className="px-2 py-1.5">{d.degrau}{atual ? " · atual" : ""}</td>
                      <td className="px-2 py-1.5 text-xs">
                        {d.dobrados.length ? d.dobrados.map((x) => { const [v, m, qn] = x.split("|"); return `${nomeRobo(v, m)} → ${qn}`; }).join(", ") : "todos com 1 contrato"}
                      </td>
                      <td className="px-2 py-1.5 text-right">{d.contratos}</td>
                      <td className={`px-2 py-1.5 text-right ${cor(d.resultado)}`}>{brl(d.resultado)}</td>
                      <td className={`px-2 py-1.5 text-right ${cor(d.pior_dia)}`}>{brl(d.pior_dia)}</td>
                      <td className={`px-2 py-1.5 text-right ${cor(d.maior_queda)}`}>{brl(d.maior_queda)}</td>
                      <td className="px-2 py-1.5 text-right">{d.pico_contratos} · R$ {brl(d.margem_pico)}</td>
                      <td className={`px-2 py-1.5 text-right font-bold ${cabe ? "text-success" : ""}`}>R$ {brl(d.capital_minimo)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr><th className="px-2 py-1.5 text-left">Ordem</th><th className="px-2 py-1.5 text-left">Robô</th><th className="px-2 py-1.5 text-right">Contratos hoje</th><th className="px-2 py-1.5 text-right">Resultado (1 contrato)</th><th className="px-2 py-1.5 text-right">Pior dia</th><th className="px-2 py-1.5 text-right">Resultado ÷ pior dia</th></tr>
              </thead>
              <tbody>
                {r.robos.map((x, i) => (
                  <tr key={x.chave} className="border-t">
                    <td className="px-2 py-1.5">{i + 1}</td>
                    <td className="px-2 py-1.5">{nomeRobo(x.variant, x.mode)}</td>
                    <td className="px-2 py-1.5 text-right">{x.max_qty}</td>
                    <td className={`px-2 py-1.5 text-right ${cor(x.resultado)}`}>{brl(x.resultado)}</td>
                    <td className={`px-2 py-1.5 text-right ${cor(x.pior_dia)}`}>{brl(x.pior_dia)}</td>
                    <td className="px-2 py-1.5 text-right">{x.relacao.toLocaleString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Cartao({ rotulo, valor, sub }: { rotulo: string; valor: string; sub?: string }) {
  return (
    <div className="rounded-lg border p-2">
      <p className="text-[11px] text-muted-foreground">{rotulo}</p>
      <p className="text-base font-black">{valor}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
