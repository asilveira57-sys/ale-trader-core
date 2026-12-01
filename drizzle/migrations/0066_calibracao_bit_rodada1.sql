-- 01/12/2026 — BIT rodada 1 de calibração (só simulado; meta: real em fevereiro).
-- Base 11/11–26/11: todas as modalidades negativas no sinal bruto. Estimativa por MFE:
-- confirmação ajuda indicador, range e mean_reversion; stop menor não ajuda.
-- Indicador: confirmação 20% + filtro lateral. Range: 20%. Mean reversion: 10%.
-- Price action, vwap, rompimento e pullback sem mudança (controle). Já aplicado por SQL; idempotente.
update b3_simulation_mode_settings s set
  confirmacao_ativa_simulado = true,
  confirmacao_pct_stop = case r.variant when 'mean_reversion' then 10 else 20 end,
  confirmacao_janela_s = 180,
  ind_filtro_lateral = case when coalesce(r.variant,'indicador') = 'indicador' then true else s.ind_filtro_lateral end,
  ind_lateral_er_janela = case when coalesce(r.variant,'indicador') = 'indicador' then 30 else s.ind_lateral_er_janela end,
  ind_lateral_er_min = case when coalesce(r.variant,'indicador') = 'indicador' then 0.10 else s.ind_lateral_er_min end,
  ind_lateral_faixa_janela = case when coalesce(r.variant,'indicador') = 'indicador' then 90 else s.ind_lateral_faixa_janela end,
  ind_lateral_faixa_stops = case when coalesce(r.variant,'indicador') = 'indicador' then 3 else s.ind_lateral_faixa_stops end,
  ind_lateral_borda_pct = case when coalesce(r.variant,'indicador') = 'indicador' then 0.90 else s.ind_lateral_borda_pct end,
  updated_at = now()
from b3_simulation_runs r
where r.id = s.simulation_run_id and r.status = 'running' and r.symbol like 'BIT%'
  and coalesce(r.variant,'indicador') in ('indicador','range','mean_reversion');
