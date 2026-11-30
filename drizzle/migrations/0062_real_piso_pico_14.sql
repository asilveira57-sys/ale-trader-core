-- 30/11/2026 (aceito pelo dono): piso da devolução de pico da conta real
-- = 14% da soma dos stops diários dos robôs ligados. Com 10 robôs (R$ 1.740)
-- dá R$ 243,60, ≈ 20% da carteira (R$ 1.211). Devolução segue 35%.
update public.b3_real_execution_state set peak_min_pct_of_global = 0.14, updated_at = now();
