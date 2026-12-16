-- Communauté « Mes amis » : le filtre p_suivis inclut aussi le membre connecté,
-- pour qu'il se compare à ses amis. Seule la ligne du filtre p_suivis change.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.annuaire(text,text,text,text,boolean,boolean,integer)'::regprocedure);
  if position('(not p_suivis or (r.carte and exists' in d) = 0 then return; end if;  -- déjà appliqué
  d := replace(d, '(not p_suivis or (r.carte and exists', '(not p_suivis or r.u = auth.uid() or (r.carte and exists');
  execute d;
end $$;
