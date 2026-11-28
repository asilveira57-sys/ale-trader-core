-- 28/11/2026 (dono, livreto 159):
-- 1) Filtro de mercado lateral do indicador WIN (8 robôs): colunas de configuração.
-- 2) Confirmação do indicador WIN de 25% para 20% do stop (decisão do dono).
-- 3) Sinais de confirmação (atingida / não atingida / sem entrada) e o filtro
--    lateral deixam de ser apagados pela retenção de 4 dias: base para refazer
--    o teste de 10/15/20% com semanas de dados.
alter table public.b3_simulation_mode_settings
  add column if not exists ind_filtro_lateral boolean not null default false,
  add column if not exists ind_lateral_er_janela integer not null default 30,
  add column if not exists ind_lateral_er_min numeric not null default 0.10,
  add column if not exists ind_lateral_faixa_janela integer not null default 90,
  add column if not exists ind_lateral_faixa_stops numeric not null default 3,
  add column if not exists ind_lateral_borda_pct numeric not null default 0.90;

update public.b3_simulation_mode_settings s
   set ind_filtro_lateral = true, confirmacao_pct_stop = 20
  from public.b3_simulation_runs r
 where r.id = s.simulation_run_id and r.variant = 'indicador' and r.symbol like 'WIN%' and r.status = 'running';

-- 3) retenção: b3_entry_decision_log mantém para sempre os estágios de confirmação
--    e do filtro lateral (o resto segue com 4 dias).
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.b3_retencao_diaria(integer,integer)'::regprocedure);
  if position('confirmacao_nao_atingida' in d) > 0 then return; end if;
  n := replace(d,
    $a$['b3_entry_decision_log',         'created_at',  '4',  NULL,   NULL                    ]$a$,
    $b$['b3_entry_decision_log',         'created_at',  '4',  NULL,   'estagio NOT IN (''confirmacao_nao_atingida'',''confirmacao_atingida'',''confirmacao_atingida_sem_entrada'',''filtro_lateral_sombra'')' ]$b$);
  if n = d then raise exception 'trecho da retencao nao encontrado'; end if;
  execute n;
end $do$;
