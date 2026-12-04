-- 04/12/2026: janela depois de payroll/CPI passa de 5 para 15 min. Em 04/12, 5 robôs
-- compraram às 10:44 (14 min após o payroll) atrás do salto e o preço devolveu: −R$ 120.
update public.b3_calendario_noticias set depois_min = 15
 where evento in ('Payroll EUA','CPI EUA') and depois_min < 15;
