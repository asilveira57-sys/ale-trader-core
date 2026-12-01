-- 01/12/2026 19h — WDO price action: confirmação no simulado 10% do stop (janela 180 s).
-- Estimativa por MFE 11/11–30/11: os 8 modos melhoram com 10% (total +3.549 -> ~+5.134).
-- O setup é congelado no sinal (commit 84628ce), então a confirmação não reativa o
-- falso setup_invalido. Deixa de ser grupo de controle. Já aplicado por SQL; idempotente.
update b3_simulation_mode_settings s set
  confirmacao_ativa_simulado = true, confirmacao_pct_stop = 10, confirmacao_janela_s = 180, updated_at = now()
from b3_simulation_runs r
where r.id = s.simulation_run_id and r.status = 'running' and r.symbol like 'WDO%' and r.variant = 'price_action';
