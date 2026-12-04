// Janela de notícia (dono 04/12/2026, migration 0073).
// Em 04/12 o payroll americano (10:30) saltou o WIN ~540 pts em segundos: 5
// robôs do indicador vendidos às 10:22 pararam com o stop escorregando 95–280
// pts (−R$ 435 contra ~−R$ 250 de stop normal). Regra: nenhuma ENTRADA nova no
// real de `antes_min` antes até `depois_min` depois de um evento cadastrado em
// b3_calendario_noticias. No simulado a entrada acontece marcada em sombra
// (freio `noticia`) para medir o efeito. Posição já aberta segue normal.

export type EventoNoticia = {
  evento: string;
  inicio_utc: string; // timestamptz
  antes_min: number;
  depois_min: number;
  ativo?: boolean | null;
};

export function eventoNaJanela(eventos: EventoNoticia[], nowMs: number): EventoNoticia | null {
  for (const e of eventos) {
    if (e.ativo === false) continue;
    const t = new Date(e.inicio_utc).getTime();
    if (!Number.isFinite(t)) continue;
    const ini = t - Math.max(0, Number(e.antes_min ?? 0)) * 60_000;
    const fim = t + Math.max(0, Number(e.depois_min ?? 0)) * 60_000;
    if (nowMs >= ini && nowMs < fim) return e;
  }
  return null;
}

// Cache por processo: o calendário muda raramente; recarrega a cada 10 min.
let cache: { em: number; eventos: EventoNoticia[] } | null = null;
const TTL_MS = 10 * 60_000;

export async function carregarEventosNoticia(supabase: any, nowMs = Date.now()): Promise<EventoNoticia[]> {
  if (cache && nowMs - cache.em < TTL_MS) return cache.eventos;
  try {
    const de = new Date(nowMs - 6 * 3600_000).toISOString();
    const ate = new Date(nowMs + 18 * 3600_000).toISOString();
    const { data, error } = await supabase
      .from("b3_calendario_noticias")
      .select("evento, inicio_utc, antes_min, depois_min, ativo")
      .gte("inicio_utc", de)
      .lte("inicio_utc", ate);
    if (error) throw error;
    cache = { em: nowMs, eventos: (data ?? []) as EventoNoticia[] };
  } catch {
    // Falha de leitura não barra nada (mesma postura do filtro lateral sem candles).
    cache = { em: nowMs, eventos: cache?.eventos ?? [] };
  }
  return cache.eventos;
}
