// Concours blancs 2027 (pronostics) : catalogue, lecture d'un sujet, chrono, et accès payant (Stripe).
// Le contenu des sujets vit uniquement dans Supabase (table concours_blancs, protégée par RLS) :
// rien n'est dans le dépôt public. Un sujet payant ne peut être lu qu'avec un accès actif (fonction est_premium).
import { api } from './api.js';
import { CONFIG } from './config.js';
import { esc, fmtEnonce, fmtCorrige, rich } from './format.js';
import { ic } from './icons.js';

const PRIX = CONFIG.PRIX_CONCOURS || '5 €';
const MAT_IC = {Maths: 'sigma', Physique: 'atom', Informatique: 'code'};
let CHRONO = null;

// Un énoncé de problème peut contenir des intertitres « **Partie II — …** » : chaque bloc est mis en forme séparément
// (sinon l'intertitre serait rattaché à la question qui le précède).
const enonceHTML = t => String(t).split(/\n(?=\*\*Partie )/).map(b => fmtEnonce(b)).join('');
const dureeTxt = m => m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`;
const finTxt = d => new Date(d).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});

function catalogue() {
  return api.cbCatalogue();
}

function stripeLink() {
  try {
    const url = new URL(CONFIG.STRIPE_LINK);
    return url.origin === 'https://buy.stripe.com' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export async function renderConcours(el, sub, typeset) {
  el.innerHTML = `<div class="cb-page"><div class="panel pad"><p class="small">Chargement…</p></div></div>`;
  let C;
  try { C = await catalogue(); }
  catch { el.innerHTML = `<div class="cb-page"><div class="panel pad"><p>Les concours blancs sont indisponibles pour le moment.</p><button type="button" class="btn">Réessayer</button></div></div>`; el.querySelector("button").onclick = () => renderConcours(el, sub, typeset); return; }
  if (C.ferme || !C.sujets.length) {
    el.innerHTML = '<div class="cb-page"><p role="status">Les concours blancs seront bientôt disponibles.</p></div>';
    return;
  }
  const id = (sub || '').split('?')[0];
  if (/(^|[?&])paye=1/.test(sub)) return attentePaiement(el, id, typeset);
  const s = id && C.sujets.find(x => x.id === id);
  if (!s) return renderListe(el, C);
  return s.acces ? renderSujet(el, s, typeset) : renderVerrou(el, s, C);
}

function statut(C) {
  if (C.premium && C.fin) return `<p class="cb-statut ok">${ic('check')} Accès complet actif jusqu'au ${finTxt(C.fin)}.</p>`;
  if (C.premium) return `<p class="cb-statut ok">${ic('check')} Accès complet (administrateur).</p>`;
  return `<p class="cb-statut">${ic('lock')} ${C.sujets.filter(s => s.gratuit).length} sujets gratuits avec corrigé. Les ${C.sujets.filter(s => !s.gratuit).length} autres pour ${esc(PRIX)} par an.</p>`;
}

function renderListe(el, C) {
  const mats = [...new Set(C.sujets.map(s => s.matiere))];
  el.innerHTML = `<div class="cb-page cb-catalogue">
    <header class="cb-head">
      <p class="kicker">${ic('target')} Filière MP · Session 2027</p>
      <h1>Concours <em>blancs</em></h1>
      <p class="cb-sub">${C.sujets.length} épreuves chronométrées avec corrigés détaillés, inspirées des sujets de 2023 à 2026.</p>
      ${statut(C)}
      <details class="cb-methode"><summary>Comment ces pronostics sont construits</summary>
        <p>Pour chaque concours, nous avons relevé le thème et les chapitres de chaque épreuve MP des sessions 2023 à 2026. Exemples : à Mines, l'électromagnétisme n'apparaît plus en physique depuis 2023 ; à CCINP, les espaces euclidiens et la réduction reviennent presque chaque année en Maths 2 ; à Centrale, la fonction ζ est tombée en 2025 et en 2026. Chaque sujet indique la tendance qui l'a motivé.</p>
        <p><b>Ce sont des pronostics, pas des fuites.</b> Personne ne connaît les sujets 2027. Ces épreuves sont des entraînements ciblés, conformes au programme MP, dans le format de chaque concours.</p>
      </details>
    </header>
    <div class="cb-bar">
      <div role="group" aria-label="Filtrer par matière" class="cb-filters">
        ${['Toutes', ...mats].map((m,i) => `<button type="button" aria-pressed="${i===0}">${esc(m)}</button>`).join('')}
      </div>
      <label><input type="checkbox"> Sujets gratuits</label>
      <span role="status"></span>
    </div>
    ${mats.map(m => `<section class="cb-mat"><h2>${ic(MAT_IC[m] || 'book')} ${esc(m)}</h2><ul class="cb-list">${C.sujets.filter(s => s.matiere === m).map(carte).join('')}</ul></section>`).join('')}
    <p class="small cb-legal">Paiement unique de ${esc(PRIX)}, accès d'un an à tous les concours blancs, sans renouvellement automatique. <a href="cgv.html">Conditions de vente</a></p>
  </div>`;
  const buttons = [...el.querySelectorAll('.cb-filters button')];
  const free = el.querySelector('.cb-bar input');
  let selected = 0;
  function filter() {
    let count = 0;
    buttons.forEach((b,i) => b.setAttribute('aria-pressed', String(i === selected)));
    el.querySelectorAll('.cb-mat').forEach((section,i) => {
      const items = C.sujets.filter(s => s.matiere === mats[i]);
      const before = count;
      section.querySelectorAll('li').forEach((li,j) => {
        li.hidden = (selected !== 0 && selected !== i+1) || (free.checked && !items[j].gratuit);
        if (!li.hidden) count++;
      });
      section.hidden = count === before;
    });
    el.querySelector('.cb-bar [role=status]').textContent = count + (count === 1 ? ' sujet' : ' sujets');
  }
  buttons.forEach((b,i) => b.onclick = () => { selected = i; filter(); });
  free.onchange = filter;
  filter();
  scrollTo(0, 0);
}

function carte(s) {
  return `<li><a class="cb-card panel" href="#concours/${encodeURIComponent(s.id)}">
    <span class="cb-tags"><span class="badge">${esc(s.niveau)}</span><span class="badge">${ic('clock')} ${dureeTxt(s.duree)}</span>${s.gratuit ? '<span class="badge honor">Gratuit</span>' : s.acces ? '' : `<span class="badge aide">${ic('lock')} ${esc(PRIX)}/an</span>`}</span>
    <b class="cb-titre">${esc(s.titre)}</b>
    <span class="cb-resume">${esc(s.resume)}</span>
    <span class="cb-action">${s.acces ? 'Ouvrir le sujet' : 'Voir le détail'} <span aria-hidden="true">→</span></span>
  </a></li>`;
}

function entete(s) {
  return `<a class="btn ghost" href="#concours">${ic('back')} Tous les concours blancs</a>
    <header class="cb-head"><p class="kicker">${ic(MAT_IC[s.matiere] || 'book')} ${esc(s.matiere)} · ${esc(s.niveau)} · ${dureeTxt(s.duree)}${s.gratuit ? ' · Gratuit' : ''}</p>
      <h1>${esc(s.titre)}</h1>
      <div class="cb-prono"><span class="dlab">Pourquoi ce pronostic</span>${rich(s.pronostic)}</div></header>`;
}

function renderVerrou(el, s, C) {
  const lien = stripeLink();
  el.innerHTML = `<div class="cb-page">${entete(s)}
    <div class="panel pad cb-verrou">
      <p class="cb-resume">${esc(s.resume)}</p>
      <h2>${ic('lock')} Débloquer les ${C.sujets.length} concours blancs</h2>
      <ul class="bul"><li>${C.sujets.filter(x => !x.gratuit).length} épreuves supplémentaires (maths, physique-chimie, informatique ; niveaux CCINP, Mines-Ponts, Centrale, X-ENS) avec corrigés détaillés</li><li>Accès pendant 1 an pour ${esc(PRIX)}, paiement unique sans renouvellement automatique</li><li>Paiement sécurisé par Stripe (carte, Apple Pay, Google Pay)</li></ul>
      ${lien ? `<label class="cb-consent"><input type="checkbox" id="cbOk"> Je demande l'accès immédiat au contenu numérique après le paiement et je reconnais perdre ainsi mon droit de rétractation (article L221-28 du Code de la consommation). J'accepte les <a href="cgv.html" target="_blank" rel="noopener">conditions de vente</a>.</label>
        <p><button class="btn primary" id="cbPay" disabled>${ic('key')} Débloquer pour ${esc(PRIX)} / an</button></p>
        <p class="small">Le paiement s'ouvre sur la page sécurisée de Stripe, puis vous revenez ici. L'accès s'active en quelques secondes sur le compte <b>${esc(api.user?.email || '')}</b>.</p>`
      : `<p class="cb-statut">${ic('clock')} Le paiement en ligne ouvre très bientôt.</p>`}
    </div></div>`;
  const ok = el.querySelector('#cbOk'), pay = el.querySelector('#cbPay');
  if (ok) {
    ok.onchange = () => { pay.disabled = !ok.checked; };
    pay.onclick = () => {
      if (!ok.checked || !api.user?.id || !lien) return;
      const u = new URL(lien);
      u.searchParams.set('client_reference_id', api.user.id);
      location.href = u.toString();
    };
  }
  scrollTo(0, 0);
}

// Retour de Stripe : le webhook active l'accès en quelques secondes ; on interroge le catalogue jusqu'à 30 s.
async function attentePaiement(el, id, typeset) {
  el.innerHTML = `<div class="cb-page"><div class="panel pad" role="status"><p>${ic('clock')} Vérification du paiement en cours…</p></div></div>`;
  for (let i = 0; i < 10; i++) {
    const C = await catalogue().catch(() => null);
    if (C?.premium) { history.replaceState(null, '', '#concours' + (id ? '/' + id : '')); return renderConcours(el, id, typeset); }
    await new Promise(r => setTimeout(r, 3000));
  }
  el.querySelector('.panel').innerHTML = `<p>Le paiement n'est pas encore confirmé. Rechargez la page dans une minute. Si l'accès ne s'active pas, écrivez à <a href="mailto:${esc(CONFIG.ENVOI_EMAIL)}">${esc(CONFIG.ENVOI_EMAIL)}</a> avec l'adresse de votre compte.</p><p><a class="btn" href="#concours">Retour aux concours blancs</a></p>`;
}

async function renderSujet(el, meta, typeset) {
  let s;
  try { s = await api.cbSujet(meta.id); } catch (x) { s = null; }
  if (!s) { el.innerHTML = `<div class="cb-page">${entete(meta)}<div class="panel pad"><p>Sujet indisponible.</p></div></div>`; return; }
  el.innerHTML = `<div class="cb-page">${entete(meta)}
    <div class="cb-outils"><button class="btn" id="cbChrono">${ic('clock')} Lancer le chrono (${dureeTxt(s.duree)})</button><span class="cb-temps" id="cbTemps" role="timer" aria-live="off"></span><button class="btn ghost" id="cbTout">${ic('eye')} Afficher tous les corrigés</button></div>
    ${s.parties.map((p, i) => `<section class="panel pad cb-partie">
      <h2>${esc(p.titre)}</h2>
      <div class="cb-enonce enonce">${enonceHTML(p.enonce)}</div>
      <details class="cb-corrige"><summary>${ic('check')} Corrigé — ${esc(p.titre)}</summary><div class="corrige">${fmtCorrige(p.corrige)}</div></details>
    </section>`).join('')}
    <p class="small">Sujet original Colle Express, rédigé pour l'entraînement. Toute reproduction ou diffusion est interdite.</p>
  </div>`;
  const tps = el.querySelector('#cbTemps');
  el.querySelector('#cbChrono').onclick = e => {
    clearInterval(CHRONO);
    const fin = Date.now() + s.duree * 60000;
    e.currentTarget.textContent = 'Recommencer le chrono';
    const tick = () => {
      const r = Math.max(0, fin - Date.now()), h = Math.floor(r / 3.6e6), m = Math.floor(r / 6e4) % 60, sec = Math.floor(r / 1000) % 60;
      tps.textContent = r ? `Temps restant : ${h} h ${String(m).padStart(2, '0')} min ${String(sec).padStart(2, '0')} s` : 'Temps écoulé : posez le stylo.';
      if (!r) clearInterval(CHRONO);
    };
    tick(); CHRONO = setInterval(tick, 1000);
  };
  el.querySelector('#cbTout').onclick = () => el.querySelectorAll('.cb-corrige').forEach(d => d.open = true);
  typeset?.(el);
  scrollTo(0, 0);
}
