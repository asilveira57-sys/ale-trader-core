-- 02/12/2026 — Taxa do WIN pelas notas de corretagem XP (06/11 a 01/12/2026).
-- B3 cobra valor fixo por contrato e por lado: registro R$ 0,16 + emolumentos R$ 0,09 = R$ 0,25,
-- igual em todas as notas, independente de preço e volume. Corretagem XP zero desde 26/11.
-- Simulado cobrava R$ 1,50 por lado (6x o real). Já aplicado por SQL; idempotente.
update public.b3_asset_profiles set fee_per_contract_brl = 0.25 where symbol like 'WIN%';
