-- 02/12/2026 08:15 — Fotografia do saldo XP antes do pregão: R$ 1.625,68 (informado pelo dono).
-- Sistema com taxas das notas dava R$ 1.621,03; diferença +4,65 fora das notas de corretagem.
-- Ajuste = 1.625,68 − 1.211,00 (soma anterior). Já aplicado por SQL; idempotente.
insert into public.b3_real_carteira (user_id, data, tipo, valor_brl, observacao)
select '4974847b-db2c-44d3-adc9-4523b1c7ba1b', '2026-12-02', 'ajuste', 414.68,
 'Fotografia do saldo na XP em 02/12 antes do pregão = R$ 1.625,68 (inclui nota 30/11 −330,00 e nota 01/12 +740,03; sobra +4,65 fora das notas)'
where not exists (select 1 from public.b3_real_carteira
  where user_id = '4974847b-db2c-44d3-adc9-4523b1c7ba1b' and data = '2026-12-02' and tipo = 'ajuste' and valor_brl = 414.68);
