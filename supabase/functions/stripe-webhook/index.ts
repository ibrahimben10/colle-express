// Supabase Edge Function « stripe-webhook » : active 1 an d'accès aux concours blancs après un paiement Stripe.
// À déployer SANS vérification JWT (Stripe n'envoie pas de jeton Supabase) : la sécurité vient de la signature Stripe.
// Secret à définir dans Supabase (Edge Functions > Secrets) :
//   STRIPE_WEBHOOK_SECRET : « Signing secret » (whsec_…) du webhook créé dans Stripe > Développeurs > Webhooks,
//   pointant vers https://<projet>.supabase.co/functions/v1/stripe-webhook, événement checkout.session.completed.
// Facultatif : PRIX_MIN_CENTIMES (défaut 500). SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
// Le lien de paiement Stripe doit être ouvert avec ?client_reference_id=<id de l'utilisateur> (le site le fait).
import { createClient } from "npm:@supabase/supabase-js@2";

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vérifie l'en-tête « Stripe-Signature » (t=…,v1=…) : HMAC-SHA256 de « t.corps » avec le secret, tolérance 5 min.
async function signatureValide(corps: string, entete: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(entete.split(",").map((p) => p.split("=", 2)).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const t = Number(parts.t);
  const sigs = entete.split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const cle = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const attendu = hex(await crypto.subtle.sign("HMAC", cle, enc.encode(`${t}.${corps}`)));
  // comparaison à temps constant
  return sigs.some((s) => s.length === attendu.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ attendu.charCodeAt(i)), 0) === 0);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return new Response("STRIPE_WEBHOOK_SECRET manquant", { status: 500 });
  const corps = await req.text();
  if (!(await signatureValide(corps, req.headers.get("stripe-signature") ?? "", secret))) {
    return new Response("Signature invalide", { status: 400 });
  }
  let evt: any;
  try { evt = JSON.parse(corps); } catch { return new Response("JSON invalide", { status: 400 }); }

  if (evt.type !== "checkout.session.completed") return new Response("ignoré", { status: 200 });
  const s = evt.data?.object ?? {};
  const user = String(s.client_reference_id ?? "");
  const min = Number(Deno.env.get("PRIX_MIN_CENTIMES") ?? 500);
  if (s.payment_status !== "paid" || !UUID.test(user) || (s.currency ?? "") !== "eur" || Number(s.amount_total ?? 0) < min) {
    console.log("paiement non pris en compte", s.id, s.payment_status, s.currency, s.amount_total, user ? "avec utilisateur" : "sans utilisateur");
    return new Response("ignoré", { status: 200 });
  }
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("premium_activer", { p_user: user, p_session: String(s.id), p_montant: Number(s.amount_total), p_devise: "eur" });
  if (error) {
    console.error("premium_activer", error.code, error.message);
    if (error.code === "23503") return new Response("utilisateur inconnu", { status: 200 });   // inutile de réessayer
    return new Response("erreur base", { status: 500 });   // Stripe réessaiera
  }
  return new Response(JSON.stringify({ ok: true, fin: data }), { status: 200, headers: { "Content-Type": "application/json" } });
});
