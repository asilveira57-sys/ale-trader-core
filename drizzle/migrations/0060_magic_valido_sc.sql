-- 30/11/2026: b3_magic_valido aceita modalidade 7 (price_action_sc = 2701..2708,
-- esquema da migration 0018). Antes reprovava os magics do PA SC e o espelho real
-- desses robôs nunca abriria. Feito ao autorizar o PA SC enoir no real.
create or replace function public.b3_magic_valido(p_magic integer)
 returns boolean language sql immutable as $function$
  SELECT p_magic IS NOT NULL
     AND  p_magic / 1000            BETWEEN 1 AND 13   -- ativo
     AND (p_magic % 1000) / 100     BETWEEN 0 AND 7    -- modalidade
     AND  p_magic % 100             BETWEEN 1 AND 8;   -- modo
$function$;
