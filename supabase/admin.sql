-- Panneau d'administration : liste des membres et bannissements.
-- Additif : une table de journal et trois fonctions réservées au rôle « prof » (administrateur).

create table if not exists public.bannissements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  par uuid references auth.users(id) on delete set null,
  motif text not null default '',
  jusqua timestamptz,              -- null = définitif
  leve_le timestamptz,             -- date du débannissement, s'il a eu lieu
  created_at timestamptz not null default now()
);
alter table public.bannissements enable row level security;
-- Aucune policy : seules les fonctions SECURITY DEFINER ci-dessous y accèdent.

-- Liste de tous les membres, avec e-mail et statut (réservé à l'admin).
create or replace function public.admin_membres()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_prof() then '[]'::jsonb else coalesce(jsonb_agg(x order by x->>'inscrit' desc), '[]') end from (
    select jsonb_build_object(
      'id', u.id, 'email', u.email, 'nom', p.full_name, 'pseudo', pr.username, 'role', p.role,
      'inscrit', u.created_at, 'connexion', u.last_sign_in_at, 'vu', p.last_seen,
      'confirme', u.email_confirmed_at is not null,
      'banni_jusqua', case when u.banned_until > now() then u.banned_until end,
      'motif', (select b.motif from public.bannissements b where b.user_id = u.id and b.leve_le is null order by b.created_at desc limit 1),
      'n_com', (select count(*) from public.commentaires c where c.user_id = u.id),
      'n_sol', (select count(*) from public.solutions s where s.user_id = u.id),
      'n_sig', (select count(*) from public.signalements s where s.cible_type = 'profil' and s.cible_id = u.id::text)
    ) x
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.profils pr on pr.user_id = u.id
  ) q;
$$;

-- Bannir : bloque la connexion et coupe les sessions ouvertes. p_jours null = définitif.
create or replace function public.admin_bannir(p_user uuid, p_motif text, p_jours int)
returns void language plpgsql security definer set search_path = public as $$
declare fin timestamptz;
begin
  if not public.is_prof() then raise exception 'Réservé à l''administrateur'; end if;
  if p_user = auth.uid() then raise exception 'Tu ne peux pas te bannir toi-même'; end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'prof') then
    raise exception 'Impossible de bannir un administrateur';
  end if;
  fin := case when p_jours is null then now() + interval '100 years' else now() + make_interval(days => greatest(p_jours, 1)) end;
  update auth.users set banned_until = fin where id = p_user;
  if not found then raise exception 'Membre introuvable'; end if;
  delete from auth.sessions where user_id = p_user;
  update public.profils set annuaire = false where user_id = p_user;
  update public.bannissements set leve_le = now() where user_id = p_user and leve_le is null;
  insert into public.bannissements (user_id, par, motif, jusqua)
    values (p_user, auth.uid(), left(coalesce(p_motif, ''), 300), case when p_jours is null then null else fin end);
end $$;

create or replace function public.admin_debannir(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_prof() then raise exception 'Réservé à l''administrateur'; end if;
  update auth.users set banned_until = null where id = p_user;
  update public.bannissements set leve_le = now() where user_id = p_user and leve_le is null;
end $$;

revoke all on function public.admin_membres() from public, anon;
revoke all on function public.admin_bannir(uuid, text, int) from public, anon;
revoke all on function public.admin_debannir(uuid) from public, anon;
grant execute on function public.admin_membres() to authenticated;
grant execute on function public.admin_bannir(uuid, text, int) to authenticated;
grant execute on function public.admin_debannir(uuid) to authenticated;
