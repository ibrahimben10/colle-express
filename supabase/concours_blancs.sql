-- Concours blancs (pronostics 2027) : accès gratuit pour quelques sujets, payant (5 €/an) pour les autres.
-- Le contenu des sujets n'est JAMAIS dans le dépôt (public) : il vit uniquement dans la table concours_blancs,
-- protégée par RLS. Le paiement Stripe active l'accès via la fonction Edge « stripe-webhook »,
-- qui appelle premium_activer avec la clé service (jamais exposée au site).

create table if not exists public.concours_blancs (
  id text primary key,
  titre text not null,
  matiere text not null,
  niveau text not null,
  duree int not null,
  gratuit boolean not null default false,
  ordre int not null default 0,
  resume text not null default '',
  pronostic text not null default '',
  parties jsonb not null default '[]'::jsonb,   -- [{titre, enonce, corrige}]
  created_at timestamptz not null default now()
);
alter table public.concours_blancs enable row level security;

create table if not exists public.premium (
  user_id uuid primary key references auth.users(id) on delete cascade,
  fin timestamptz not null,
  maj timestamptz not null default now()
);
alter table public.premium enable row level security;
drop policy if exists premium_lecture on public.premium;
create policy premium_lecture on public.premium for select to authenticated using (user_id = auth.uid());

-- Journal des paiements (idempotence : un même paiement Stripe n'est compté qu'une fois). Aucune policy : invisible au site.
create table if not exists public.premium_paiements (
  session_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  montant int not null,
  devise text not null,
  cree timestamptz not null default now()
);
alter table public.premium_paiements enable row level security;

create or replace function public.est_premium()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.premium where user_id = auth.uid() and fin > now()) or public.is_prof());
$$;

drop policy if exists cb_lecture on public.concours_blancs;
create policy cb_lecture on public.concours_blancs for select to anon, authenticated
  using (gratuit or public.est_premium());

-- Catalogue : métadonnées de tous les sujets (y compris payants, sans leur contenu) + droit d'accès du visiteur.
create or replace function public.cb_catalogue()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'premium', public.est_premium(),
    'fin', (select fin from public.premium where user_id = auth.uid()),
    'sujets', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'titre', titre, 'matiere', matiere, 'niveau', niveau, 'duree', duree, 'gratuit', gratuit,
        'resume', resume, 'pronostic', pronostic, 'parties', jsonb_array_length(parties),
        'acces', gratuit or public.est_premium()) order by ordre) from public.concours_blancs), '[]'::jsonb));
$$;

-- Activation après paiement : réservée au rôle service (fonction Edge). +1 an, cumulable.
create or replace function public.premium_activer(p_user uuid, p_session text, p_montant int, p_devise text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare nouveau timestamptz;
begin
  insert into public.premium_paiements (session_id, user_id, montant, devise)
    values (p_session, p_user, p_montant, p_devise)
    on conflict (session_id) do nothing;
  if not found then
    select fin into nouveau from public.premium where user_id = p_user;   -- paiement déjà traité
    return nouveau;
  end if;
  insert into public.premium as p (user_id, fin) values (p_user, now() + interval '1 year')
    on conflict (user_id) do update
      set fin = greatest(p.fin, now()) + interval '1 year', maj = now()
    returning fin into nouveau;
  return nouveau;
end $$;

revoke all on function public.premium_activer(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.premium_activer(uuid, text, int, text) to service_role;
grant execute on function public.cb_catalogue() to anon, authenticated;
grant execute on function public.est_premium() to anon, authenticated;

-- Aperçu privé : tant que cb_ouvert() renvoie false, seuls le prof/admin (et d'éventuels abonnés) voient les sujets,
-- même les gratuits. Pour ouvrir à tous : remplacer « false » par « true ».
create or replace function public.cb_ouvert() returns boolean language sql immutable as $$ select false $$;
drop policy if exists cb_lecture on public.concours_blancs;
create policy cb_lecture on public.concours_blancs for select to anon, authenticated
  using ((gratuit and public.cb_ouvert()) or public.est_premium());
create or replace function public.cb_catalogue()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.cb_ouvert() and not public.est_premium()
    then jsonb_build_object('premium', false, 'fin', null, 'ferme', true, 'sujets', '[]'::jsonb)
    else jsonb_build_object(
    'premium', public.est_premium(),
    'fin', (select fin from public.premium where user_id = auth.uid()),
    'sujets', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'titre', titre, 'matiere', matiere, 'niveau', niveau, 'duree', duree, 'gratuit', gratuit,
        'resume', resume, 'pronostic', pronostic, 'parties', jsonb_array_length(parties),
        'acces', gratuit or public.est_premium()) order by ordre) from public.concours_blancs), '[]'::jsonb)) end;
$$;
grant execute on function public.cb_catalogue() to anon, authenticated;
