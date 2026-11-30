-- 30/11/2026: fotografia do saldo real na XP antes do pregão = R$ 1.211,00.
-- A soma dos lançamentos (R$ 1.550,07) não descontava −R$ 339 de resultado real
-- anterior; o ajuste fecha a soma em 1.211. Código: corte da carteira passa a
-- ser o INSTANTE do último lançamento (ordens do mesmo dia depois dele contam).
insert into public.b3_real_carteira (user_id, data, tipo, valor_brl, observacao, criado_em)
select c.user_id, c.data, 'ajuste', -339.07,
       'Fotografia do saldo na XP em 30/11 antes do pregão = R$ 1.211,00 (soma dos lançamentos não descontava −R$ 339 de resultado real anterior)',
       c.criado_em + interval '1 second'
  from public.b3_real_carteira c
 where c.data = '2026-11-30' and c.valor_brl = 40 and c.tipo = 'ajuste'
   and not exists (select 1 from public.b3_real_carteira x where x.data = '2026-11-30' and x.valor_brl = -339.07);
