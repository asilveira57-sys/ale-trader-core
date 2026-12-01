-- 01/12/2026 19h — WIN VWAP, reversão à média e rompimento (só simulado). Já aplicado por SQL; idempotente.
alter table public.b3_simulation_mode_settings
  add column if not exists mr_min_evidencias integer;
comment on column public.b3_simulation_mode_settings.mr_min_evidencias is
  'Reversão à média com alvo na média: quantas das 3 evidências de exaustão são exigidas (nulo = todas). 01/12/2026.';

-- VWAP: confirmação 25% -> 10%. Reversão: confirmação 10%, esticão 0,10% -> 0,08% do preço, 2 de 3 evidências.
-- Rompimento: confirmação 10% + filtro lateral só por eficiência (faixa desligada = 0).
update public.b3_simulation_mode_settings s set
  confirmacao_ativa_simulado = true, confirmacao_pct_stop = 10, confirmacao_janela_s = 180,
  mr_min_stretch_pct_preco = case when r.variant = 'mean_reversion' then 0.08 else s.mr_min_stretch_pct_preco end,
  mr_min_evidencias = case when r.variant = 'mean_reversion' then 2 else s.mr_min_evidencias end,
  ind_filtro_lateral = case when r.variant = 'rompimento' then true else s.ind_filtro_lateral end,
  ind_lateral_er_janela = case when r.variant = 'rompimento' then 30 else s.ind_lateral_er_janela end,
  ind_lateral_er_min = case when r.variant = 'rompimento' then 0.10 else s.ind_lateral_er_min end,
  ind_lateral_faixa_stops = case when r.variant = 'rompimento' then 0 else s.ind_lateral_faixa_stops end,
  updated_at = now()
from public.b3_simulation_runs r
where r.id = s.simulation_run_id and r.status = 'running' and r.symbol like 'WIN%'
  and r.variant in ('vwap','mean_reversion','rompimento');
