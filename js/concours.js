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

async function renderSujet(el, meta, typeset) {
  let s;
  try { s = await api.cbSujet(meta.id); } catch (x) { s = null; }
  if (!s) { el.innerHTML = `<div class="cb-page">${entete(meta)}<div class="panel pad"><p>Sujet indisponible.</p></div></div>`; return; }
  el.innerHTML = `<div class="cb-page cb-exam">${entete(meta)}
    <div class="cb-outils"><label class="cb-jump">Aller à<select aria-label="Aller à une partie"><option value="">Choisir une partie</option>${s.parties.map((p,i)=>`<option value="${i}">${esc(p.titre)}</option>`).join("")}</select></label><button class="btn" id="cbChrono">${ic('clock')} Lancer le chrono</button><span class="cb-temps" id="cbTemps" role="timer" aria-live="off"></span><button class="btn ghost" id="cbTout">${ic('eye')} Voir les corrigés</button></div>
    ${s.parties.map((p, i) => `<section class="panel pad cb-partie" tabindex="-1">
      <h2>${esc(p.titre)}</h2>
      ${schemaPhysique(meta.id, i)}
      <div class="cb-enonce enonce">${enonceHTML(p.enonce)}</div>
      <details class="cb-corrige"><summary>${ic('check')} Corrigé — ${esc(p.titre)}</summary><div class="corrige">${fmtCorrige(p.corrige)}</div></details>
    </section>`).join('')}
    <p class="small">Sujet original Colle Express, rédigé pour l'entraînement. Toute reproduction ou diffusion est interdite.</p>
  </div>`;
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
function schemaPhysique(id, i) {
  const line = d => '<path d="'+d+'" stroke="currentColor" fill="none" stroke-width="2"/>';
  const label = (x,y,t) => '<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="currentColor" font-size="16">'+t+'</text>';
  const zone = (x,y,w,h) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="var(--manga-blue)" opacity=".15"/>';
  let fig, title;
  switch (id + '/' + i) {
    case 'cb27-ccinp-p/1':
      title = 'Cadre mobile entrant dans un champ sortant du plan';
      fig = zone(175,4,179,164) + line('M175 4V168 M90 44H244V138H90Z M74 44V138 M68 44H80 M68 138H80 M244 91H303l-9 -5m9 5l-9 5 M16 153H56l-7 -4m7 4l-7 4 M16 153V113l-4 7m4 -7l4 7')
        + label(58,96,'a') + label(275,79,'v') + label(175,188,'x = 0') + label(264,26,'⊙ B') + label(57,174,'x') + label(17,104,'y')
        + [207,328].map(x => [65,124].map(y => label(x,y,'⊙')).join('')).join('');
      break;
    case 'cb27-ccinp-p/3':
      title = 'Filtre RC passe-bas, sortie aux bornes du condensateur';
      fig = line('M65 45H122V35H192V55H122V45 M192 45H290 M230 45V92 M204 92H256 M204 102H256 M230 102V150 M65 150H290 M55 146V49l-5 9m5 -9l5 9 M300 146V49l-5 9m5 -9l5 9')
        + label(157,26,'R') + label(189,102,'C') + label(30,103,'uₑ') + label(325,103,'uₛ');
      break;
    case 'cb27-mines-p/0':
      title = 'Onde plane polarisée suivant x, propagation suivant z';
      fig = line('M45 164V18l-5 9m5 -9l5 9 M26 95H341l-9 -5m9 5l-9 5 M45 95V43l-5 9m5 -9l5 9')
        + '<path d="M45 43 C100 43 100 147 155 147 S210 43 265 43 Q301 43 320 95" stroke="var(--manga-blue)" stroke-width="2.5" fill="none"/>'
        + label(25,24,'x') + label(342,118,'z') + label(22,64,'E') + label(178,181,'Profil à t = 0');
      break;
    case 'cb27-mines-p/3':
      title = 'Guide plan vu en coupe, champ électrique suivant y';
      fig = zone(62,23,274,12)+zone(62,147,274,12)+line('M62 35H336 M62 147H336 M84 169V12l-5 9m5 -9l5 9 M84 147H350l-9 -5m9 5l-9 5 M145 91H291l-9 -5m9 5l-9 5')
        + label(30,40,'x = a') + label(30,152,'x = 0') + label(105,17,'x') + label(344,170,'z') + label(212,76,'Vide') + label(211,118,'Propagation');
      break;
    case 'cb27-centrale-pc/0':
      title = 'Lentille convergente éclairée par un faisceau axial';
      fig = line('M14 95H347 M142 25V165 M134 34L142 25L150 34 M134 156L142 165L150 156 M307 89V101 M74 25V165 M68 25H80 M68 165H80')
        + [48,95,142].map(y=>'<path stroke="var(--manga-red)" fill="none" stroke-width="2" d="M14 '+y+'H142 M108 '+y+'l-8 -4m8 4l-8 4"/>').join('')
        + label(54,85,'D') + label(154,116,'O') + label(309,120,'F′') + label(145,185,'Lentille');
      break;
    case 'cb27-centrale-pc/1':
      title = 'Coupe de la paroi du réservoir de sels fondus';
      fig = zone(130,20,100,122)+line('M130 20V142 M230 20V142 M130 159H230 M130 152V166 M230 152V166')
        + label(66,69,'Sels fondus')+label(66,97,'T')+label(180,69,'Isolant')+label(180,97,'λ')+label(294,69,'Extérieur')+label(294,97,'T₀')+label(180,180,'e');
      break;
    default: return '';
  }
  return `<figure style="max-width:480px;margin:16px auto;text-align:center;break-inside:avoid">
    <svg viewBox="0 0 360 196" role="img" aria-label="${title}" style="width:100%;display:block">${fig}</svg>
    <figcaption class="small">${title}</figcaption></figure>`;
}
