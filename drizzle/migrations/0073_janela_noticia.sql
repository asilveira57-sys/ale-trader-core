-- 04/12/2026: janela de notícia. Payroll de 04/12 saltou o WIN ~540 pts às 10:30;
-- 5 indicadores vendidos às 10:22 pararam com stop escorregando (−R$ 435).
-- Entrada nova é barrada no REAL de `antes_min` antes até `depois_min` depois do
-- evento; no simulado entra em sombra (freio `noticia`). Horários em UTC
-- (8:30 ET = 13:30 UTC no horário de inverno dos EUA; FOMC 14:00 ET).
create table if not exists public.b3_calendario_noticias (
  id uuid primary key default gen_random_uuid(),
  evento text not null,
  inicio_utc timestamptz not null,
  antes_min integer not null default 10,
  depois_min integer not null default 5,
  ativo boolean not null default true,
  fonte text,
  criado_em timestamptz not null default now(),
  unique (evento, inicio_utc)
);
alter table public.b3_calendario_noticias enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'b3_calendario_noticias' and policyname = 'calendario_noticias_leitura') then
    create policy calendario_noticias_leitura on public.b3_calendario_noticias for select to authenticated using (true);
  end if;
end $$;

insert into public.b3_calendario_noticias (evento, inicio_utc, antes_min, depois_min, fonte) values
  ('Payroll EUA',          '2026-12-04 13:30+00', 10, 5,  'BLS'),
  ('FOMC decisão de juros','2026-12-09 19:00+00', 10, 40, 'Federal Reserve'),
  ('CPI EUA',              '2026-12-10 13:30+00', 10, 5,  'BLS'),
  ('Payroll EUA',          '2027-01-08 13:30+00', 10, 5,  'BLS'),
  ('CPI EUA',              '2027-01-13 13:30+00', 10, 5,  'BLS'),
  ('FOMC decisão de juros','2027-01-27 19:00+00', 10, 40, 'Federal Reserve'),
  ('Payroll EUA',          '2027-02-05 13:30+00', 10, 5,  'BLS'),
  ('CPI EUA',              '2027-02-11 13:30+00', 10, 5,  'BLS'),
  ('Payroll EUA',          '2027-03-05 13:30+00', 10, 5,  'BLS'),
  ('FOMC decisão de juros','2027-03-17 18:00+00', 10, 40, 'Federal Reserve')
on conflict (evento, inicio_utc) do nothing;

-- retenção: b3_entry_decision_log guarda para sempre também janela_noticia_sombra.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.b3_retencao_diaria(integer,integer)'::regprocedure);
  if position('janela_noticia_sombra' in d) > 0 then return; end if;
  n := replace(d, $a$''filtro_lateral_sombra'')$a$, $b$''filtro_lateral_sombra'',''janela_noticia_sombra'')$b$);
  if n = d then raise exception 'trecho da retencao nao encontrado'; end if;
  execute n;
end $do$;
