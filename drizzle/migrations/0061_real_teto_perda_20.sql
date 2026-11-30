-- 30/11/2026: teto de perda diário da conta real de 65% para 20% da base
-- (garantia dos robôs ligados). Com 10 robôs: −R$ 1.007 → −R$ 310.
-- Simulação 11–27/11 dos 10 robôs: pior dia −157; nenhum teto entre −242 e
-- −1.007 teria disparado. Devolução de pico segue 35%.
update public.b3_real_execution_state set daily_loss_cap_pct = 0.20, updated_at = now();
