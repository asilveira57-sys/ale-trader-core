-- 03/12/2026: trailing recalibrado nos robôs do real (simulação minuto a minuto 11/11–03/12).
-- PA agressivo/equilibrado/semi_agressivo: ativa em 1,5x stop, devolve 0,4x stop.
-- PA SC Enoir: ativa em 1,0x stop, devolve 0,4x stop (zero a zero de 130 pts mantido).
-- Indicador não alterado. Idempotente: proporcional ao stop de cada linha.
update b3_simulation_mode_settings s set
  trailing_activation_pts = round(s.stop_pts * case when r.variant = 'price_action' then 1.5 else 1.0 end),
  trailing_giveback_pts = round(s.stop_pts * 0.4),
  trailing_mode = 'fixed'
from b3_simulation_runs r
where r.id = s.simulation_run_id
  and r.symbol ilike 'WIN%'
  and r.status = 'running'
  and ((r.variant = 'price_action' and s.mode in ('agressivo','equilibrado','semi_agressivo'))
    or (r.variant = 'price_action_sc' and s.mode = 'enoir_sc'));
