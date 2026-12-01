import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { readReguaRobos, type ReguaRobos } from "@/lib/b3-regua-robos.functions";

export function ReguaStatusBadge({ r }: { r: ReguaRobos }) {
  const cls = r.status === "abaixo" ? "border-destructive/60 bg-destructive/15 text-destructive"
    : r.status === "liberado" ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-300"
    : "border-border bg-muted/30 text-muted-foreground";
  const titulo = r.status === "abaixo" ? "DESCER DEGRAU" : r.status === "liberado" ? "DEGRAU LIBERADO" : r.status === "topo" ? "TOPO DA RÉGUA" : "RÉGUA";
  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>
      <span className="mr-2 font-black">{titulo}</span>{r.mensagem}
    </div>
  );
}

/** Aviso compacto da régua de contratos para o Cockpit Real (só leitura, sem polling). */
export function ReguaAviso() {
  const read = useServerFn(readReguaRobos);
  const q = useQuery({
    queryKey: ["regua-robos", null, 2],
    queryFn: () => read({ data: { desde: "2026-11-11", pregoes: null, passo: 2, reserva: 3, fechamentos: 3 } }),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
  if (!q.data) return null;
  return (
    <Link to="/b3-regua-robos" className="block hover:opacity-90">
      <ReguaStatusBadge r={q.data} />
    </Link>
  );
}
