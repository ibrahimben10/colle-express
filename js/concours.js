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
      <p class="cb-sub">${C.sujets.length} épreuves chronométrées avec corrigés détaillés, élaborées à partir d’une sélection d’annales MP de 2000 à 2026.</p>
      ${statut(C)}
      <details class="cb-methode"><summary>Annales et méthode de préparation</summary>
        <p>Les thèmes ont été repérés dans les index MP de 2000 à 2024, puis confrontés à une sélection de sujets, dont ceux de 2025 et 2026. Ces concours blancs sont des créations indépendantes. Ils ne prédisent pas les sujets de 2027.</p>
        <p>Annales à consulter : <a href="https://www.concours-commun-inp.fr/fr/epreuves/annales/annales-mp.html">CCINP</a> · <a href="https://concoursminesponts.fr/annales/">Mines-Ponts</a> · <a href="https://www.concours-centrale-supelec.fr/sujets-rapports">CentraleSupélec</a> · <a href="https://www.polytechnique.edu/admission-cycle-ingenieur/sujets-et-rapports">Polytechnique</a>.</p>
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
    <header class="cb-head cb-cover"><p class="kicker">${ic(MAT_IC[s.matiere] || 'book')} ${esc(s.matiere)} · ${esc(s.niveau)} · ${dureeTxt(s.duree)}${s.gratuit ? ' · Gratuit' : ''}</p>
      <h1>${esc(s.titre).replace(" — ", "<br><span>")}${s.titre.includes(" — ") ? "</span>" : ""}</h1>
      <details class="cb-prono"><summary>Pourquoi ce sujet ?</summary>${rich(s.pronostic)}</details></header>`;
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

function couverture(s) {
  const [discipline,...theme] = s.titre.split(' — ');
  const total = s.parties.reduce((n,p)=>n+(p.enonce.match(/^\d+\. /gm)||[]).length,0);
  return `<header class="epreuve">
    <div class="ep-ligne"><strong>COLLE EXPRESS</strong><span>SESSION 2027</span></div>
    <p class="ep-filiere">Concours blanc · Filière MP</p>
    <h1>${esc(discipline)}</h1>
    <p class="ep-duree">Durée : ${dureeTxt(s.duree)} &nbsp; · &nbsp; ${total} questions</p>
    <p class="ep-theme">${esc(theme.join(' — '))}</p>
    <div class="ep-notice">Numéroter les réponses et justifier chaque résultat. Toute hypothèse supplémentaire doit être explicitée. Un résultat admis pour poursuivre doit être signalé.${/Physique/.test(s.titre)?' Préciser les unités et commenter les ordres de grandeur.':/Informatique/.test(s.titre)?' Rédiger les programmes en Python et les requêtes en SQL.':''}</div>
    ${s.id==='cb27-mines-m2' && s.parties.length===5?'<p class="ep-court">Parcours de 3 h : parties I à IV. Épreuve de 4 h : parties I à V.</p>':''}
  </header>`;
}

async function renderSujet(el, meta, typeset) {
  let s;
  try { s = await api.cbSujet(meta.id); } catch (x) { s = null; }
  if (!s) { el.innerHTML = `<div class="cb-page">${entete(meta)}<div class="panel pad"><p>Sujet indisponible.</p></div></div>`; return; }
  el.innerHTML = `<div class="cb-page cb-exam"><a class="btn ghost" href="#concours">${ic("back")} Tous les concours blancs</a>
    <div class="cb-outils"><label class="cb-jump">Aller à<select aria-label="Aller à une partie"><option value="">Choisir une partie</option>${s.parties.map((p,i)=>`<option value="${i}">${esc(p.titre)}</option>`).join("")}</select></label><button class="btn" id="cbChrono">${ic('clock')} Lancer le chrono</button><span class="cb-temps" id="cbTemps" role="timer" aria-live="off"></span><button class="btn ghost" id="cbTout">${ic('eye')} Voir les corrigés</button><button type="button" class="btn ghost" id="cbPrint">Imprimer le sujet</button></div>
    <article class="ep-feuille">${couverture(s)}
    ${s.parties.map((p, i) => `<section class="panel pad cb-partie" tabindex="-1">
      <h2>${esc(p.titre)}</h2>
      ${schemaPhysique(p.figure)}
      <div class="cb-enonce enonce">${enonceHTML(p.enonce)}</div>
      <details class="cb-corrige"><summary>${ic('check')} Corrigé — ${esc(p.titre)}</summary><div class="corrige">${fmtCorrige(p.corrige)}</div></details>
    </section>`).join('')}
    <p class="ep-fin">Fin de l’épreuve</p></article>
    <details class="cb-prono"><summary>Repères dans les annales</summary>${rich(meta.pronostic)}</details>
  </div>`;
  el.querySelector('#cbPrint').onclick = () => window.print();
  const jump = el.querySelector('.cb-jump select');
  jump.onchange = () => {
    if (!jump.value) return;
    const target = el.querySelectorAll('.cb-partie')[Number(jump.value)];
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
    jump.value = '';
  };
  const tps = el.querySelector('#cbTemps');
  el.querySelector('#cbChrono').onclick = e => {
    clearInterval(CHRONO);
    const fin = Date.now() + s.duree * 60000;
    e.currentTarget.textContent = 'Relancer le chrono';
    const tick = () => {
      const r = Math.max(0, fin - Date.now()), h = Math.floor(r / 3.6e6), m = Math.floor(r / 6e4) % 60, sec = Math.floor(r / 1000) % 60;
      tps.textContent = r ? `Temps restant : ${h} h ${String(m).padStart(2, '0')} min ${String(sec).padStart(2, '0')} s` : 'Temps écoulé : posez le stylo.';
      if (!r) clearInterval(CHRONO);
    };
    tick(); CHRONO = setInterval(tick, 1000);
  };
  const toggle = el.querySelector('#cbTout');
  const answers = [...el.querySelectorAll('.cb-corrige')];
  const sync = () => { toggle.textContent = answers.every(d=>d.open) ? 'Masquer les corrigés' : 'Voir les corrigés'; };
  answers.forEach(d=>d.addEventListener('toggle',sync));
  toggle.onclick = () => {
    const open = !answers.every(d=>d.open);
    answers.forEach(d=>d.open = open);
    sync();
  };
  typeset?.(el);
  scrollTo(0, 0);
}

// Schémas de principe indépendants du texte des épreuves.
function schemaPhysique(figure) {
  if (!figure || !Array.isArray(figure.labels) || typeof figure.path !== 'string') return '';
  const caption = esc(figure.caption || '');
  const labels = figure.labels.map(([x,y,t]) => '<text x="'+Number(x)+'" y="'+Number(y)+'" text-anchor="middle" fill="currentColor" font-size="15">'+esc(String(t))+'</text>').join('');
  return `<figure class="ep-schema"><svg viewBox="0 0 360 170" role="img" aria-label="${caption}"><path fill="none" stroke="currentColor" stroke-width="1.7" d="${esc(figure.path)}"/>${labels}</svg><figcaption>${caption}</figcaption></figure>`;
}
