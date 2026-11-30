-- 30/11/2026 (dono): teto de perda diário da conta real 30% da base; PA SC
-- deixa de ser execução experimental (ordens reais do PA SC enoir liberadas);
-- vigia de autorizações aceita confirmação real desligada quando o simulado
-- também não usa confirmação (caso do PA SC).
update public.b3_real_execution_state set daily_loss_cap_pct = 0.30, updated_at = now();
delete from public.b3_runs_experimentais e
 using public.b3_simulation_runs r
 where r.id = e.run_id and r.variant = 'price_action_sc' and r.symbol like 'WIN%';
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.b3_vigiar_autorizacoes_reais()'::regprocedure);
  if position('confirmacao_ativa_simulado IS NOT FALSE' in d) > 0 then return; end if;
  n := replace(d, $a$WHEN s.confirmacao_ativa_real IS NOT TRUE THEN 'CONFIRMACAO DO REAL DESLIGADA'$a$,
                  $b$WHEN s.confirmacao_ativa_real IS NOT TRUE AND s.confirmacao_ativa_simulado IS NOT FALSE THEN 'CONFIRMACAO DO REAL DESLIGADA'$b$);
  if n = d then raise exception 'trecho nao encontrado'; end if;
  execute n;
end $do$;
