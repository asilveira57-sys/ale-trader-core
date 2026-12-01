-- 01/12/2026 — Rolagem de vencimento + 1ª rodada de calibração do WDO (só simulado).
-- Já aplicado em produção por SQL; idempotente.

-- 1) Rolagem: WDOZ26 parou de receber tique em 30/11 12:16; MT5 envia WDOF27.
--    BITX26 venceu em 27/11; MT5 envia BITZ26. Perfil novo = cópia fiel do anterior.
insert into b3_asset_profiles
select (jsonb_populate_record(null::b3_asset_profiles, to_jsonb(p) || jsonb_build_object('symbol', n.novo, 'created_at', now()))).*
from b3_asset_profiles p join (values ('WDOZ26','WDOF27'),('BITX26','BITZ26')) n(velho,novo) on n.velho = p.symbol
where not exists (select 1 from b3_asset_profiles x where x.symbol = n.novo);

update b3_simulation_runs set symbol = case symbol when 'WDOZ26' then 'WDOF27' else 'BITZ26' end, updated_at = now()
where status = 'running' and symbol in ('WDOZ26','BITX26');

-- 2) WDO rodada 1 (trio ativo+modalidade+modo; nada do WIN muda).
--    Indicador: confirmação 20% + filtro lateral (igual WIN). VWAP: confirmação 20%.
--    Rompimento: confirmação 10%. Price action fica sem mudança (grupo de controle).
update b3_simulation_mode_settings s set
  confirmacao_ativa_simulado = true,
  confirmacao_pct_stop = case r.variant when 'rompimento' then 10 else 20 end,
  confirmacao_janela_s = 180,
  ind_filtro_lateral = case when coalesce(r.variant,'indicador') = 'indicador' then true else s.ind_filtro_lateral end,
  ind_lateral_er_janela = case when coalesce(r.variant,'indicador') = 'indicador' then 30 else s.ind_lateral_er_janela end,
  ind_lateral_er_min = case when coalesce(r.variant,'indicador') = 'indicador' then 0.10 else s.ind_lateral_er_min end,
  ind_lateral_faixa_janela = case when coalesce(r.variant,'indicador') = 'indicador' then 90 else s.ind_lateral_faixa_janela end,
  ind_lateral_faixa_stops = case when coalesce(r.variant,'indicador') = 'indicador' then 3 else s.ind_lateral_faixa_stops end,
  ind_lateral_borda_pct = case when coalesce(r.variant,'indicador') = 'indicador' then 0.90 else s.ind_lateral_borda_pct end,
  updated_at = now()
from b3_simulation_runs r
where r.id = s.simulation_run_id and r.status = 'running' and r.symbol like 'WDO%'
  and coalesce(r.variant,'indicador') in ('indicador','vwap','rompimento');
