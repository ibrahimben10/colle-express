-- Production permissions hardening; safe to reapply.
BEGIN;
REVOKE EXECUTE ON FUNCTION public._profil_extras(uuid, boolean), public._profil_social(uuid, boolean), public._assurer_responsable(uuid), public._limite(regclass,text,uuid,integer,interval), public._username_libre(text,uuid), public.badges(uuid), public.objectif_progression(public.objectifs) FROM PUBLIC, anon, authenticated;
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype) LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proconfig IS NULL AND p.proname IN ('activite_avant_insert','contribution_avant_insert','domaine','etoile_avant_ecriture','groupe_du_chemin','profil_avant_maj') LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path TO public, pg_temp', f.sig);
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION public.annuaire(text,text,text,text,boolean,boolean,integer), public.cartes_auteurs(uuid[]), public.collection_publique(uuid), public.creer_groupe(text,text), public.definir_role(uuid,uuid,text), public.etoiles_moderation(uuid), public.exclure_membre(uuid,uuid), public.fil_abonnements(integer), public.mes_objectifs(), public.moderation_file(), public.moderer(text,text,text), public.profil_public(text,boolean), public.quitter_groupe(uuid), public.regenerer_code(uuid), public.rejoindre_groupe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.annuaire(text,text,text,text,boolean,boolean,integer), public.cartes_auteurs(uuid[]), public.collection_publique(uuid), public.creer_groupe(text,text), public.definir_role(uuid,uuid,text), public.etoiles_moderation(uuid), public.exclure_membre(uuid,uuid), public.fil_abonnements(integer), public.mes_objectifs(), public.moderation_file(), public.moderer(text,text,text), public.profil_public(text,boolean), public.quitter_groupe(uuid), public.regenerer_code(uuid), public.rejoindre_groupe(text) TO authenticated;
COMMIT;
