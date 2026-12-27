'use strict';
/* MesComptes — interface. Les calculs sont dans calc.js. */
const { MOIS, TYPES, norm, num } = Calc;
const AUJ = Calc.aujourdhui();
const S = {
  data: null, chemin: '', vue: 'synthese', an: Calc.pd(AUJ).y, mois: Calc.pd(AUJ).m,
  filtre: { q: '', type: '', cat: '', mois: null, an: null }, catsVides: false, creditSel: null, grouper: true, ouverts: {},
  sim: { montant: '', date: AUJ }, enregistre: 'ok',
};
let C = {}; // résultats de calcul du rendu courant

// ---------- Outils ----------
const $ = s => document.querySelector(s);
// Pluriel lisible : pl(2, 'opération') → « 2 opérations »
const pl = (n, un, plusieurs) => `${n} ${n > 1 ? (plusieurs || un.split(' ').map(m => /[sxz]$/.test(m) || /^(à|de|du|en|le|la|sur|pas|encore|dans)$/.test(m) ? m : m + 's').join(' ')) : un}`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fEur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const fEur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const fNb = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moins = t => t.replace(/^-/, '−');
const eur = v => (v == null || isNaN(v)) ? '—' : moins(fEur.format(Math.abs(v) < 0.005 ? 0 : v));
const eur0 = v => (v == null || isNaN(v)) ? '—' : moins(fEur0.format(Math.abs(v) < 0.5 ? 0 : v));
const nb = v => (v == null || isNaN(v) || Math.abs(v) < 0.005) ? '' : fNb.format(v);
const nbc = v => { v = num(v); return Math.abs(v) < 0.005 ? '<span class="faible">0</span>' : (Math.abs(v - Math.round(v)) < 0.005 ? new Intl.NumberFormat('fr-FR').format(Math.round(v)) : fNb.format(v)); };
const pct = (v, d = 0) => v == null ? '—' : (v * 100).toFixed(d).replace('.', ',') + ' %';
const dfr = d => d ? d.split('-').reverse().join('/') : '';
const COURTS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
const court = m => COURTS[m - 1];
const lireNombre = s => { s = String(s == null ? '' : s).replace(/\s| |€/g, '').replace(',', '.'); if (s === '') return null; const v = Number(s); return isFinite(v) ? v : NaN; };
const nid = p => { const pris = idsPris(S.data); let id; do { id = p + (S.data.seq = (S.data.seq || 0) + 1); } while (pris.has(id)); return id; };
// Tous les numéros déjà utilisés (opérations, récurrentes, crédits, comptes…)
function idsPris(d) { const s = new Set(); for (const k of ['ops', 'recs', 'revs', 'credits', 'releves', 'comptes', 'objectifs']) (d && Array.isArray(d[k]) ? d[k] : []).forEach(x => { if (x && x.id) s.add(x.id); }); return s; }
// Plus grand numéro utilisé : le compteur ne doit jamais repartir en dessous
function plusGrandId(d) { let m = 0; idsPris(d).forEach(id => { const n = Number(String(id).replace(/^\D+/, '')); if (Number.isFinite(n) && n > m) m = n; }); return m; }
// Étiquettes libres d'une opération (tableau de textes) : lecture d'une saisie « a, b, c » et liste de toutes les étiquettes avec leur total
const lireTags = t => { const vus = new Set(), r = String(t || '').split(/[,;]/).map(x => x.trim().replace(/^#/, '').slice(0, 40)).filter(x => x && !vus.has(Calc.cle(x)) && vus.add(Calc.cle(x))); return r.length ? r : undefined; };
function tousTags() {
  const m = new Map();
  (S.data.ops || []).forEach(o => (o.tags || []).forEach(t => { const k = Calc.cle(t); if (!k) return; const x = m.get(k) || { nom: t, n: 0, total: 0, de: null, a: null }; x.n++; x.total += signe(o) * num(o.montant);
    const q = (o.annee || 0) * 12 + (o.mois || 0); if (q) { x.de = x.de == null ? q : Math.min(x.de, q); x.a = x.a == null ? q : Math.max(x.a, q); } m.set(k, x); }));
  return [...m.values()].sort((a, b) => b.a - a.a || a.nom.localeCompare(b.nom));
}
const neuve = o => { const a = o.lib && S.data && S.data.alias && S.data.alias[Calc.cle(o.lib)]; if (a) o.lib = a; return Object.assign(o, { cree: Date.now() }); }; // cree : suivi du solde ; alias : libellés regroupés
const ICO = {
  modifier: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.5l2.5 2.5L5.5 13H3v-2.5z"/></svg>',
  supprimer: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5"/></svg>',
  copier: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/></svg>',
};
// Code couleur fixe par type d'opération (mêmes couleurs dans les pastilles, les lignes et les graphiques)
const TYPE_CLASSE = { 'Dépense': 'depense', 'Revenu': 'revenu', 'À venir': 'avenir', 'Épargne': 'epargne', 'Retrait épargne': 'retrait', 'Virement interne': 'virement' };
// ---------- Comptes courants : le principal + ceux ajoutés (compte joint…) ----------
const CCS = () => S.data.ccs || [];
const nomCC = id => !id || id === 'principal' ? (S.data.nomPrincipal || 'Compte principal') : ((CCS().find(c => c.id === id) || {}).nom || 'Compte supprimé');
const optsCC = (sauf) => [['principal', nomCC('principal')]].concat(CCS().map(c => [c.id, c.nom])).filter(([v]) => v !== sauf);
const typeOp = t => `<span class="type-op t-${TYPE_CLASSE[t] || 'depense'}"><i aria-hidden="true"></i>${esc(t)}</span>`;
const ico = (act, nom, titre, attrs = '') => `<button class="ico" data-act="${act}" ${attrs} title="${titre}" aria-label="${titre}">${ICO[nom]}</button>`;

// ---------- Enregistrement ----------
let minuterie = null;
function enregistrer() {
  S.enregistre = 'cours'; majEtat();
  clearTimeout(minuterie);
  minuterie = setTimeout(async () => {
    try {
      const corps = JSON.stringify(S.data);
      const r = await fetch('/api/data', { method: 'POST', body: corps, headers: S.stamp ? { 'X-Stamp': S.stamp } : {} });
      if (r.status === 409 || r.status === 412) { S.enregistre = 'ok'; majEtat(); return synchroniser(true); }
      if (!r.ok) throw new Error(await r.text());
      try { const j = await r.clone().json(); if (j && j.stamp) S.stamp = j.stamp; } catch (e) {}
      C.base = corps;
      S.enregistre = 'ok';
    } catch (e) { S.enregistre = 'erreur'; }
    majEtat();
  }, 250);
}
// ---------- Synchronisation : le fichier a pu être modifié ailleurs (téléphone, autre PC) ----------
// Fusion : on repart de la version du fichier et on y ajoute les opérations créées ici depuis la dernière synchro.
function fusionner(distant) {
  let base; try { base = JSON.parse(C.base || '{}'); } catch (e) { base = {}; }
  const avant = new Set((base.ops || []).map(o => o.id)), ici = new Set((distant.ops || []).map(o => o.id));
  const memeOp = (a, b) => a && b && a.cree === b.cree && a.lib === b.lib && num(a.montant) === num(b.montant);
  const parId = new Map((distant.ops || []).map(o => [o.id, o]));
  const nouvelles = (S.data.ops || []).filter(o => o.id && !avant.has(o.id) && !(ici.has(o.id) && memeOp(parId.get(o.id), o)));
  distant.ops = (distant.ops || []).concat(nouvelles);
  return nouvelles.length;
}
// Ce que la fusion ne garde pas : les données d'ici ne diffèrent-elles de la dernière version synchronisée que par des opérations ajoutées ?
// Sinon (opération modifiée ou supprimée, récurrente, crédit, réglage…), ces changements sont perdus au profit du fichier : on le signale.
function modifsLocalesPerdues() {
  if (!C.base) return false;
  try {
    const base = normaliser(JSON.parse(C.base)), ids = new Set((base.ops || []).map(o => o.id));
    const sansNouvelles = Object.assign({}, S.data, { ops: (S.data.ops || []).filter(o => !o.id || ids.has(o.id)), seq: base.seq }); // seq : le compteur d'identifiants avance à chaque ajout
    return JSON.stringify(sansNouvelles) !== JSON.stringify(Object.assign({}, base, { seq: base.seq }));
  } catch (e) { return false; }
}
function alerteSynchro() {
  let el = $('#synchro-alerte'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'synchro-alerte'; el.className = 'toast attention'; el.setAttribute('role', 'alert');
  el.innerHTML = '<span>Le fichier a été modifié sur un autre appareil. Vos dernières modifications faites ici n’ont pas toutes été gardées.</span><button type="button" data-x="revenir">Revenir à ma version</button><button type="button" data-x="fermer" aria-label="Fermer">Fermer</button>';
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; el.remove(); if (b.dataset.x === 'revenir') revenirAMaVersion(); });
  document.body.appendChild(el);
}
// Réapplique la copie des données d'ici faite juste avant la fusion (enregistrée, donc annulable), en gardant les opérations ajoutées ailleurs
function revenirAMaVersion() {
  if (!C.versionLocale) return;
  modifier('Votre version a été rétablie', () => {
    const m = normaliser(JSON.parse(C.versionLocale)), ids = new Set((m.ops || []).map(o => o.id));
    (C.ajoutsAilleurs || []).forEach(o => { if (!ids.has(o.id)) m.ops.push(o); });
    m.seq = Math.max(m.seq || 0, S.data.seq || 0); S.data = m; appliquerTheme();
  });
  C.versionLocale = null; C.ajoutsAilleurs = null;
}
let synchroEnCours = false;
async function synchroniser(conflit) {
  if (synchroEnCours) return; synchroEnCours = true;
  try {
    if (!conflit) { const st = await (await fetch('/api/stamp', { cache: 'no-store' })).text(); if (!st || st === S.stamp || S.enregistre === 'cours') return; }
    const r = await (await fetch('/api/data', { cache: 'no-store' })).json();
    const distant = r.data, perdu = modifsLocalesPerdues(), copie = perdu ? JSON.stringify(S.data) : null;
    let ancienne = new Set(); try { ancienne = new Set((JSON.parse(C.base || '{}').ops || []).map(o => o.id)); } catch (e) {}
    const ajouts = perdu ? (distant.ops || []).filter(o => !ancienne.has(o.id)) : null; // créées sur l'autre appareil
    const n = fusionner(distant), vue = S.vue, an = S.an, mois = S.mois, seqIci = S.data.seq || 0;
    distant.seq = Math.max(distant.seq || 0, seqIci); S.data = normaliser(distant); S.stamp = r.stamp; C.base = JSON.stringify(r.data);
    S.vue = vue; S.an = an; S.mois = mois; C.histo = []; C.refaire = [];
    rendre();
    if (n) { enregistrer(); toast(`Synchronisé depuis un autre appareil. ${pl(n, 'saisie gardée', 'saisies gardées')}.`); }
    else toast('Synchronisé depuis un autre appareil.');
    if (perdu) { C.versionLocale = copie; C.ajoutsAilleurs = ajouts; alerteSynchro(); }
  } catch (e) {} finally { synchroEnCours = false; }
}
addEventListener('focus', () => synchroniser());
document.addEventListener('visibilitychange', () => { if (!document.hidden) synchroniser(); });
setInterval(() => { if (!document.hidden) synchroniser(); }, 20000);
function majEtat() {
  let bc = $('#charge'); if (!bc) { bc = document.createElement('div'); bc.id = 'charge'; bc.setAttribute('aria-hidden', 'true'); document.body.appendChild(bc); }
  bc.className = S.enregistre === 'cours' ? 'actif' : S.enregistre === 'ok' && bc.classList.contains('actif') ? 'fini' : S.enregistre === 'erreur' ? 'erreur' : '';
  if (bc.className === 'fini') { clearTimeout(bc._t); bc._t = setTimeout(() => bc.classList.remove('fini'), 700); }
  const el = $('#etat'); if (!el) return;
  if (S.enregistre !== 'cours') el.textContent = { ok: 'Enregistré', erreur: 'Échec de l’enregistrement' }[S.enregistre]; // pendant l'enregistrement : la barre lumineuse en haut suffit
  el.style.color = S.enregistre === 'erreur' ? 'var(--rouge)' : '';
}
// Toute modification passe par ici : annulation possible, enregistrement, nouvel affichage.
// Part consommée de chaque budget (dépenses + à venir), pour chaque mois de l'année affichée
function etatBudgets() { const e = {}; if (C.Y) C.Y.mois.forEach((M, m) => M.cats.forEach(c => { if (c.budget > 0) e[m + '|' + c.nom] = { m, nom: c.nom, r: (c.total + c.aVenir) / c.budget, dispo: c.dispo, budget: c.budget }; })); return e; }
function modifier(message, fn, opts) {
  const avant = JSON.stringify(S.data), b0 = etatBudgets();
  fn();
  C.histo = (C.histo || []).concat([{ avant, message: message || 'Modification' }]).slice(-40); C.refaire = [];
  enregistrer(); rendre();
  // Alerte quand la modification fait franchir 80 % ou 100 % d'un budget
  const b1 = etatBudgets(), alertes = [];
  for (const k in b1) { const a = b0[k] ? b0[k].r : 0, n = b1[k], mois = n.m + 1 === S.mois ? 'ce mois-ci' : 'en ' + MOIS[n.m].toLowerCase();
    if (n.r > 1.0001 && a <= 1.0001) alertes.push({ grave: true, texte: `Budget ${n.nom} dépassé de ${eur(-n.dispo)} ${mois} (budget ${eur0(n.budget)}).` });
    else if (n.r >= 0.8 && a < 0.8) alertes.push({ grave: false, texte: `Budget ${n.nom} utilisé à ${pct(n.r)} ${mois} : il reste ${eur(n.dispo)}.` }); }
  if (message || alertes.length) toast(message || 'Budget', () => annulerDernier(true), alertes, (opts && opts.compte) || (alertes.length ? 10 : 5)); // toute action annulable : compte à rebours visible
}
// Annuler / refaire (Ctrl+Z, Ctrl+Y) sur les 40 dernières modifications
function annulerDernier(muet) {
  const h = (C.histo || []).pop(); if (!h) { toast('Rien à annuler'); return; }
  (C.refaire = C.refaire || []).push({ etat: JSON.stringify(S.data), message: h.message });
  S.data = JSON.parse(h.avant); appliquerTheme(); enregistrer(); rendre();
  if (!muet) toast('Annulé : ' + h.message.charAt(0).toLowerCase() + h.message.slice(1)); else $('#toasts').replaceChildren();
}
function refaireDernier() {
  const r = (C.refaire || []).pop(); if (!r) { toast('Rien à refaire'); return; }
  C.histo.push({ avant: JSON.stringify(S.data), message: r.message });
  S.data = JSON.parse(r.etat); appliquerTheme(); enregistrer(); rendre(); toast('Refait : ' + r.message.charAt(0).toLowerCase() + r.message.slice(1));
}
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return; // annuler la frappe dans un champ
  if ($('#dlg').open) return;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) refaireDernier(); else annulerDernier();
});
function toast(texte, annuler, alertes, compte) {
  alertes = alertes || [];
  const t = document.createElement('div'); t.className = 'toast' + (alertes.some(a => a.grave) ? ' grave' : alertes.length ? ' attention' : '');
  t.innerHTML = `<span>${esc(texte)}${alertes.map(a => `<br><b>${esc(a.texte)}</b>`).join('')}</span>`;
  let b = null;
  if (annuler) { b = document.createElement('button'); b.textContent = 'Annuler'; b.onclick = () => { clearInterval(t._tic); annuler(); t.remove(); }; t.appendChild(b); }
  $('#toasts').replaceChildren(t);
  if (annuler && compte) { // suppression : compte à rebours visible avant que l'annulation ne soit plus proposée
    let n = compte; t.classList.add('rebours'); t.style.setProperty('--duree', compte + 's');
    b.innerHTML = `Annuler <span class="rebours-n num">${n}</span>`;
    t.insertAdjacentHTML('beforeend', '<i class="toast-temps" aria-hidden="true"></i>');
    t._tic = setInterval(() => { n--; const x = b.querySelector('.rebours-n'); if (x && n > 0) { x.textContent = n; x.classList.remove('tic'); void x.offsetWidth; x.classList.add('tic'); } }, 1000);
    setTimeout(() => { clearInterval(t._tic); t.classList.add('part'); setTimeout(() => t.remove(), 300); }, compte * 1000);
    return;
  }
  setTimeout(() => t.remove(), alertes.length ? 12000 : annuler ? 7000 : 3500);
}

// ---------- Boîtes de dialogue ----------
// ---------- Mise à jour du solde : quelles opérations récentes sont déjà sur le relevé ? ----------
// Le solde de la banque ne contient que ce qui est débité. On liste les opérations des 10 jours autour de la date choisie ;
// celles datées avant sont cochées d'office, il suffit de décocher celles qui n'apparaissent pas encore sur le relevé.
const sgBanque = o => ({ 'Revenu': 1, 'Remboursement': 1, 'Retrait épargne': 1, 'Dépense': -1, 'Épargne': -1 })[o.type] || 0;
function lierPointageSolde(form) {
  const zone = document.createElement('div'); zone.className = 'point-solde'; form.querySelector('.grille').after(zone);
  const champDate = form.querySelector('#f_date');
  const majListe = () => {
    const ref = champDate.value || AUJ, R = Calc.pd(ref), jour = n => { const t = new Date(R.y, R.m - 1, R.d + n); return Calc.iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }, d0 = jour(-10), d1 = jour(10);
    const ancien = new Map((C.pointSolde || []).map(x => [x.id, x.coche]));
    const L = S.data.ops.filter(o => o.date && o.date >= d0 && o.date <= d1 && (o.cc || 'principal') === 'principal' && sgBanque(o) !== 0)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(o => ({ id: o.id, o, avant: o.date <= ref, coche: ancien.has(o.id) ? ancien.get(o.id) : o.date <= ref }));
    C.pointSolde = L;
    zone.innerHTML = L.length ? `<h3>Déjà sur votre relevé ?</h3><p class="faible">Décochez les opérations que votre banque n’affiche pas encore (paiement par carte en attente…). Elles seront retirées du solde quand elles passeront.</p>
      <div class="ps-liste">${L.map((x, i) => `<label class="ps-l${x.coche ? '' : ' non'}"><input type="checkbox" data-i="${i}"${x.coche ? ' checked' : ''}><span class="doux">${dfr(x.o.date).slice(0, 5)}</span><span class="nom">${esc(x.o.lib || x.o.cat || x.o.type)}</span><span class="num ${sgBanque(x.o) > 0 ? 'pos' : ''}">${sgBanque(x.o) > 0 ? '+' : '−'}${fNb.format(num(x.o.montant))} €</span></label>`).join('')}</div>
      <p class="faible ps-bilan"></p>` : '';
    bilan();
  };
  // Écart entre le solde tapé et ce que la banque devrait afficher d'après les saisies (pistes : opérations du même montant)
  const champMt = form.querySelector('#f_montant'), ecart = document.createElement('div'); ecart.className = 'solde-ecart'; form.querySelector('.grille').after(ecart);
  const majEcart = () => {
    const K = C.compte, v = lireNombre(champMt.value), ref = champDate.value || AUJ;
    if (!K || v == null || isNaN(v) || ref !== AUJ) { ecart.innerHTML = ''; return; }
    const pasEncore = (C.pointSolde || []).filter(x => !x.coche).reduce((t, x) => t + sgBanque(x.o) * num(x.o.montant), 0);
    const attendu = Calc.r2(K.banque - pasEncore), d = Calc.r2(v - attendu);
    if (Math.abs(d) < 0.005) { ecart.innerHTML = `<p class="se-ok">L’application et votre banque sont d’accord (${eur(attendu)}).</p>`; return; }
    const a = Math.abs(d), t0 = Calc.pd(AUJ), l0 = new Date(t0.y, t0.m - 1, t0.d - 45), lim = Calc.iso(l0.getFullYear(), l0.getMonth() + 1, l0.getDate());
    const pistes = S.data.ops.filter(o => Math.abs(num(o.montant) - a) < 0.006 && (!o.date || o.date >= lim) && (o.cc || 'principal') === 'principal').slice(-3);
    ecart.innerHTML = `<p class="se-ko">Écart de <b>${d > 0 ? '+' : '−'}${eur(a)}</b> avec l’estimation (${eur(attendu)}) : ${d < 0 ? 'une dépense manque sans doute dans vos saisies (frais, paiement oublié…)' : 'une dépense saisie n’est sans doute pas encore débitée, ou un revenu manque'}.</p>`
      + (pistes.length ? `<p class="faible">${d > 0 ? 'Pas encore passée à la banque ? Décochez-la ci-dessous' : 'Même montant déjà saisi'} : ${pistes.map(o => `${esc(o.lib || o.cat || o.type)}${o.date ? ' (' + dfr(o.date).slice(0, 5) + ')' : ''}`).join(', ')}.</p>` : '');
  };
  champMt.addEventListener('input', majEcart); champDate.addEventListener('change', () => setTimeout(majEcart));
  const bilan = () => { majEcart(); const p = zone.querySelector('.ps-bilan'); if (!p) return; const L = C.pointSolde, n = L.filter(x => !x.coche).length;
    p.textContent = n ? `${pl(n, 'opération pas encore débitée', 'opérations pas encore débitées')} : le solde estimé en tiendra compte (${eur(Math.abs(L.filter(x => !x.coche).reduce((t, x) => t + sgBanque(x.o) * num(x.o.montant), 0)))}).` : 'Tout est déjà sur le relevé.'; };
  zone.addEventListener('change', e => { const i = e.target.dataset.i; if (i == null) return; C.pointSolde[i].coche = e.target.checked; e.target.closest('.ps-l').classList.toggle('non', !e.target.checked); bilan(); });
  champDate.addEventListener('change', majListe);
  C.pointSolde = null; majListe();
}
function formulaire(titre, champs, valeurs, onOk, opts = {}) {
  const dlg = $('#dlg'); dlg.classList.remove('large-lot');
  const h = champs.map(c => {
    const v = valeurs[c.k]; const id = 'f_' + c.k;
    let ctl;
    if (c.type === 'select') ctl = `<select id="${id}">${c.options.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}"${String(val) === String(v == null ? '' : v) ? ' selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
    else if (c.type === 'coche') return `<div class="champ coche${c.large ? ' large' : ''}"><label><input type="checkbox" id="${id}"${v ? ' checked' : ''}> ${esc(c.label)}</label></div>`;
    else if (c.type === 'texte') ctl = `<textarea id="${id}" rows="6" placeholder="${esc(c.placeholder || '')}" spellcheck="false"></textarea>`;
    else if (c.type === 'date') ctl = `<input type="date" id="${id}" value="${esc(v || '')}">`;
    else if (c.type === 'nombre' || c.type === 'taux') ctl = `<input type="text" inputmode="decimal" id="${id}" value="${v == null || v === '' ? '' : String(c.type === 'taux' ? Calc.r2(v * 100 * 100) / 100 : v).replace('.', ',')}" placeholder="${esc(c.placeholder || '')}">`;
    else ctl = `<input type="text" id="${id}" value="${esc(v || '')}"${c.liste ? ` list="${id}_l"` : ''} autocomplete="off">${c.liste ? `<datalist id="${id}_l">${c.liste.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
    return `<div class="champ${c.large ? ' large' : ''}"><label>${esc(c.label)}${ctl}</label>${c.aide ? `<small>${esc(c.aide)}</small>` : ''}</div>`;
  }).join('');
  dlg.innerHTML = `<form method="dialog"><h2>${esc(titre)}</h2>${opts.texte ? `<p class="texte">${esc(opts.texte)}</p>` : ''}<div class="grille">${h}</div><div class="erreur"></div>
    <div class="pied"><button type="button" class="btn" data-ferme>Annuler</button><button class="btn fort${opts.danger ? ' danger-fort' : ''}" value="ok">${esc(opts.ok || 'Enregistrer')}</button></div></form>`;
  const form = dlg.querySelector('form');
  dlg.querySelector('[data-ferme]').onclick = () => dlg.close();
  if (opts.liaison) opts.liaison(form);
  form.onsubmit = e => {
    e.preventDefault();
    const out = {};
    for (const c of champs) {
      const el = form.querySelector('#f_' + c.k);
      if (c.type === 'coche') out[c.k] = el.checked;
      else if (c.type === 'nombre' || c.type === 'taux') {
        const v = lireNombre(el.value);
        if (Number.isNaN(v) || (v == null && c.requis)) { form.querySelector('.erreur').textContent = `« ${c.label} » : indiquez un nombre.`; el.focus(); return; }
        out[c.k] = v == null ? null : (c.type === 'taux' ? v / 100 : v);
      } else {
        out[c.k] = el.value.trim();
        if (c.requis && !out[c.k]) { form.querySelector('.erreur').textContent = `« ${c.label} » est obligatoire.`; el.focus(); return; }
      }
    }
    const err = onOk(out);
    if (typeof err === 'string') { form.querySelector('.erreur').textContent = err; return; }
    dlg.close();
  };
  dlg.showModal(); sansHalo(dlg); jouer('pop');
}
// Ouverture d'une fenêtre : le focus automatique ne doit pas poser un halo sur le premier bouton (le focus clavier reste visible dès qu'on tabule)
function sansHalo(dlg) { const a = document.activeElement; if (a && a !== dlg && dlg.contains(a) && /^(BUTTON|A|SUMMARY)$/.test(a.tagName)) { dlg.tabIndex = -1; dlg.focus({ preventScroll: true }); } }
const confirmer = (titre, texte, ok, fn) => formulaire(titre, [], {}, () => { fn(); }, { texte, ok });

// ---------- Rendu général ----------
const svgNav = d => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICO_CLOCHE = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5V8a4.5 4.5 0 0 1 9 0v4.5l1.5 1.5H3z"/><path d="M7.3 15.5a1.8 1.8 0 0 0 3.4 0"/></svg>';
const ICO_NAV = {
  synthese: svgNav('<rect x="2.5" y="2.5" width="5.5" height="6.5" rx="1.5"/><rect x="10" y="2.5" width="5.5" height="4" rx="1.5"/><rect x="2.5" y="11" width="5.5" height="4.5" rx="1.5"/><rect x="10" y="8.5" width="5.5" height="7" rx="1.5"/>'),
  operations: svgNav('<path d="M6 4.5h9.5M6 9h9.5M6 13.5h9.5"/><circle cx="3" cy="4.5" r=".9"/><circle cx="3" cy="9" r=".9"/><circle cx="3" cy="13.5" r=".9"/>'),
  recurrentes: svgNav('<path d="M3 8a6 6 0 0 1 10.3-4.2L15 5.5"/><path d="M15 2.5v3h-3"/><path d="M15 10a6 6 0 0 1-10.3 4.2L3 12.5"/><path d="M3 15.5v-3h3"/>'),
  credits: svgNav('<rect x="2" y="4" width="14" height="10" rx="2"/><path d="M2 7.5h14M5 11h3"/>'),
  epargne: svgNav('<ellipse cx="9" cy="4.5" rx="5.5" ry="2"/><path d="M3.5 4.5v4c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2v-4"/><path d="M3.5 8.5v4c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2v-4"/>'),
  annee: svgNav('<rect x="2.5" y="3.5" width="13" height="12" rx="2"/><path d="M2.5 7.5h13M6 2v3M12 2v3"/>'),
  parametres: svgNav('<path d="M3 5h6M13 5h2M3 13h2M9 13h6"/><circle cx="11" cy="5" r="2"/><circle cx="7" cy="13" r="2"/>'),
};
const LOGO = `<svg class="logo" viewBox="0 0 256 256" aria-hidden="true"><rect x="40" y="18" width="160" height="196" rx="20" fill="#D3DCFB"/><rect x="56" y="34" width="128" height="46" rx="12" fill="#4169C4"/><g stroke="#8EA2E8" stroke-width="7" stroke-linecap="round"><path d="M64 104h112M64 128h96M64 152h70M64 176h56"/></g><circle cx="70" cy="196" r="40" fill="#F2A93B"/><circle cx="70" cy="196" r="31" fill="#F8C35C"/><path d="M83 181a17 17 0 1 0 0 30" fill="none" stroke="#B36A12" stroke-width="7" stroke-linecap="round"/><path d="M55 192h20M55 202h20" stroke="#B36A12" stroke-width="6" stroke-linecap="round"/><rect x="140" y="112" width="96" height="128" rx="16" fill="#2A2C2F"/><rect x="140" y="112" width="88" height="128" rx="16" fill="#46484C"/><path d="M222 112h-2a16 16 0 0 1 16 16v96a16 16 0 0 1-16 16h2a14 14 0 0 0 14-14V126a14 14 0 0 0-14-14z" fill="#2A2C2F"/><rect x="152" y="124" width="72" height="30" rx="7" fill="#F5A623"/><circle cx="160" cy="174" r="8" fill="#8DBA4E"/><circle cx="188" cy="174" r="8" fill="#4169C4"/><circle cx="216" cy="174" r="8" fill="#C23A22"/><g fill="#fff"><circle cx="160" cy="199" r="8"/><circle cx="188" cy="199" r="8"/><circle cx="216" cy="199" r="8"/><circle cx="160" cy="223" r="8"/><circle cx="188" cy="223" r="8"/><circle cx="216" cy="223" r="8"/></g></svg>`;
const VUES = [['synthese', 'Synthèse'], ['operations', 'Opérations'], ['recurrentes', 'Récurrentes'], ['credits', 'Crédits'], ['epargne', 'Épargne'], ['annee', 'Année'], ['parametres', 'Paramètres']];
// Prépare les autres écrans quand l'ordinateur ne fait rien (calculs et code déjà « chauds » au premier clic)
function preparerEcrans() {
  const attente = window.requestIdleCallback || (f => setTimeout(() => f({ timeRemaining: () => 8 }), 60));
  const reste = VUES.map(v => v[0]).filter(v => v !== S.vue);
  const suivant = () => attente(() => { const v = reste.shift(); if (!v) return;
    const sv = S.vue; try { if (C.parAn) RENDUS[v](); } catch (e) {} if (S.vue !== sv) return; suivant(); }, { timeout: 1500 });
  suivant();
}
// Sauvegarde OneDrive (Paramètres) : l'état est demandé au programme, qui détecte le dossier OneDrive du PC
function blocStockages() {
  if (!C.st) {
    if (!C.stCharge) { C.stCharge = true; fetch('/api/stockages').then(r => r.json()).then(x => { C.st = x; if (S.vue === 'parametres') rendre(); }).catch(() => { C.st = { google: {}, onedrive: {} }; if (S.vue === 'parametres') rendre(); }); }
    return '<p class="faible">Recherche de Google Drive et OneDrive…</p>';
  }
  if (!C.od && !C.odCharge) blocOneDrive(); // état de la copie OneDrive
  const st = C.st, g = st.google || {}, o = st.onedrive || {};
  const ou = g.ici ? 'Google Drive' : o.ici ? 'OneDrive' : 'Ce PC';
  const sep = (S.chemin || '').includes('\\') ? '\\' : '/';
  const court = p => { const base = g.ici ? g.dossier : o.ici ? o.dossier : ''; return base && p.toLowerCase().startsWith(base.toLowerCase()) ? ou + p.slice(base.length).split(sep).join(' › ') : p; };
  const ok = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const service = (nom, x, cle) => {
    let txt, act = '';
    if (x.ici) txt = `<span class="st-ok">${ok} Vos comptes sont ici</span>${cle === 'google' ? ', aussi lus par la version téléphone' : ''}`;
    else if (!x.dispo) txt = cle === 'google' ? 'Google Drive pour ordinateur n’est pas installé sur ce PC.' : 'OneDrive n’est pas installé ou pas connecté sur ce PC.';
    else if (x.existe) { txt = `Un fichier MesComptes s’y trouve déjà.`; act = `<button class="btn" data-act="empVers" data-s="${cle}">Utiliser ce fichier</button>`; }
    else { txt = 'Installé sur ce PC. Vos comptes n’y sont pas.'; act = `<button class="btn" data-act="empVers" data-s="${cle}">Y déplacer mes comptes</button>`; }
    let copie = '';
    if (cle === 'onedrive' && x.dispo && !x.ici && C.od && C.od.dispo) {
      const q = C.od.derniere ? (() => { const d = new Date(C.od.derniere); return d.toLocaleDateString('fr-FR') + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); })() : 'jamais';
      copie = `<label class="st-copie"><input type="checkbox" data-act="onedrive"${S.data.onedrive ? ' checked' : ''}> Y garder une copie de secours à chaque modification <span class="faible">(dernière : ${esc(q)})</span></label>`;
    }
    return `<div class="st-ligne${x.ici ? ' st-actif' : ''}"><span><b>${nom}</b><br><span class="faible">${txt}</span>${copie}</span>${act ? `<span class="outils">${act}</span>` : ''}</div>`;
  };
  return `<div class="liste-simple stockages">
    <div class="st-ligne st-actuel"><span><b>Emplacement utilisé</b><br><span class="st-chemin" title="${esc(S.chemin || '')}">${esc(court((S.chemin || '').replace(/[\\/][^\\/]*$/, '')))}</span><br><span class="faible">Enregistré à chaque modification, plus une copie par jour dans le dossier Sauvegardes.</span></span>
      <span class="outils"><button class="btn petit" data-act="dossier">Ouvrir</button><button class="btn petit" data-act="empChanger">Changer…</button></span></div>
    ${service('Google Drive', g, 'google')}
    ${service('OneDrive', o, 'onedrive')}
  </div>`;
}
function blocOneDrive() {
  if (!C.od) { if (!C.odCharge) { C.odCharge = true; fetch('/api/onedrive').then(r => r.json()).then(x => { C.od = x; if (S.vue === 'parametres') rendre(); }).catch(() => { C.od = { dispo: false }; }); } return '<div class="onedrive faible">Recherche de OneDrive…</div>'; }
  const o = C.od;
  if (!o.dispo) return `<div class="onedrive"><div class="liste-simple"><div><span>Copie dans OneDrive<br><span class="faible">OneDrive n’est pas installé ou pas connecté sur ce PC. Une fois connecté, relancez MesComptes.</span></span></div></div></div>`;
  if (o.memeDossier) return `<div class="onedrive"><div class="liste-simple"><div><span>Copie dans OneDrive<br><span class="faible">Vos données sont déjà dans votre dossier OneDrive (<code style="word-break:break-all">${esc(o.dossier)}</code>) : OneDrive les sauvegarde à chaque modification, rien à copier en plus. Les sauvegardes du jour sont dans le sous-dossier Sauvegardes. N’ouvrez pas MesComptes sur deux PC en même temps.</span></span><span class="outils"><button class="btn petit" data-act="onedriveOuvrir">Ouvrir</button></span></div></div></div>`;
  const quand = o.derniere ? (() => { const d = new Date(o.derniere); return d.toLocaleDateString('fr-FR') + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); })() : 'jamais';
  return `<div class="onedrive"><div class="liste-simple">
    <div><span>Copier mes données dans OneDrive<br><span class="faible">À chaque modification, plus une sauvegarde par jour (30 gardées). Si votre PC tombe en panne, vos comptes restent dans OneDrive.</span></span><label class="interrupteur"><input type="checkbox" data-act="onedrive"${S.data.onedrive ? ' checked' : ''}><span>${S.data.onedrive ? 'Activée' : 'Coupée'}</span></label></div>
    <div><span>Dossier OneDrive<br><code class="faible" style="word-break:break-all">${esc(o.dossier)}</code><br><span class="faible">Dernière copie : ${esc(quand)}</span></span><span class="outils"><button class="btn petit" data-act="onedriveMaintenant">Copier maintenant</button><button class="btn petit" data-act="onedriveOuvrir">Ouvrir</button></span></div>
  </div></div>`;
}
function dialogueCC(i) {
  const c = i == null ? null : CCS()[i];
  formulaire(c ? 'Modifier le compte' : 'Ajouter un compte courant', [
    { k: 'nom', label: 'Nom du compte', requis: true, large: true, placeholder: 'ex. Compte joint' },
    { k: 'montant', label: 'Solde actuel (€)', type: 'nombre', aide: 'Facultatif : le solde affiché par votre banque.' },
    { k: 'date', label: 'Date de ce solde', type: 'date' },
  ], c ? { nom: c.nom, montant: c.solde ? c.solde.montant : null, date: c.solde ? c.solde.date : AUJ } : { date: AUJ }, v => {
    modifier(c ? 'Compte modifié' : `« ${v.nom} » ajouté`, () => {
      const solde = v.montant == null ? null : { montant: v.montant, date: v.date || AUJ, ts: Date.now() };
      if (c) Object.assign(c, { nom: v.nom, solde }); else (S.data.ccs = S.data.ccs || []).push({ id: nid('cc'), nom: v.nom, solde });
    });
  }, { ok: c ? 'Enregistrer' : 'Ajouter le compte' });
}
// Tuile de Synthèse « Mes comptes » (seulement s'il y a plusieurs comptes courants)
function blocComptes() {
  if (!CCS().length) return '';
  const lignes = [{ id: 'principal', nom: nomCC('principal'), k: C.compte ? { actuel: C.compte.actuel } : null }].concat(CCS().map(c => ({ id: c.id, nom: c.nom, k: Calc.soldeCompte(C.ctx, c, AUJ) })));
  const total = lignes.reduce((t, l) => t + (l.k ? l.k.actuel : 0), 0), connus = lignes.filter(l => l.k).length;
  return `<section class="bloc" data-tuile="comptes"><div class="titre"><div><h2>Mes comptes</h2></div><button class="btn petit" data-act="vue" data-v="parametres" data-s=".comptes-param">Gérer</button></div>
    <div class="liste-simple comptes-cc">${lignes.map(l => `<div><span>${esc(l.nom)}</span>${l.k ? `<b class="num${l.k.actuel < 0 ? ' neg' : ''}">${eur(l.k.actuel)}</b>` : '<span class="faible">solde non indiqué</span>'}</div>`).join('')}
    ${connus > 1 ? `<div class="total-cc"><span>Total</span><b class="num${total < 0 ? ' neg' : ''}">${eur(total)}</b></div>` : ''}</div></section>`;
}
// Historique d'un libellé : toutes ses opérations dans le temps, total par mois et moyenne
function historiqueLibelle(lib) {
  const k = Calc.cle(lib), L = C.ctx.ops.filter(x => x.o.lib && Calc.cle(x.o.lib) === k && x.an != null && x.o.mois >= 1 && x.o.type !== 'Virement interne')
    .sort((a, b) => (a.an * 12 + a.o.mois) - (b.an * 12 + b.o.mois) || String(a.o.date || '').localeCompare(String(b.o.date || '')));
  if (!L.length) return toast('Aucune opération datée pour ce libellé.');
  const signe = x => (x.o.type === 'Revenu' || x.o.type === 'Remboursement' || x.o.type === 'Retrait épargne') ? 1 : -1;
  const m0 = L[0].an * 12 + L[0].o.mois - 1, m1 = Math.max(L[L.length - 1].an * 12 + L[L.length - 1].o.mois - 1, m0), nbM = Math.min(36, m1 - m0 + 1), debut = m1 - nbM + 1;
  const parMois = Array.from({ length: nbM }, (_, i) => ({ m: debut + i, v: 0, n: 0 }));
  L.forEach(x => { const i = x.an * 12 + x.o.mois - 1 - debut; if (i >= 0) { parMois[i].v += num(x.o.montant); parMois[i].n++; } });
  const total = L.reduce((t, x) => t + num(x.o.montant), 0), moy = total / L.length, moisActifs = parMois.filter(p => p.n).length, moyMois = total / Math.max(1, moisActifs);
  const max = Math.max(...parMois.map(p => p.v), 1), W = 640, H = 190, g = { l: 8, r: 8, t: 16, b: 26 }, lw = (W - g.l - g.r) / nbM, bw = Math.max(4, Math.min(26, lw - 6));
  const y = v => g.t + (H - g.t - g.b) * (1 - v / max), nomM = m => MOIS[m % 12].slice(0, 3).toLowerCase() + (m % 12 === 0 || nbM <= 12 ? '' : '') + ' ' + String(Math.floor(m / 12)).slice(2);
  let svg = parMois.map((p, i) => { const x = g.l + lw * i + (lw - bw) / 2, h = Math.max(0, y(0) - y(p.v)), r = Math.min(4, h, bw / 2);
    const barre = h < .5 ? '' : `<path class="h-barre" style="--i:${i}" d="M${x.toFixed(1)},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${(bw - 2 * r).toFixed(1)}q${r},0 ${r},${r}v${h - r}z"/>`;
    const lab = nbM <= 14 || i % Math.ceil(nbM / 12) === 0 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${nomM(p.m)}</text>` : '';
    return barre + lab + `<rect x="${(g.l + lw * i).toFixed(1)}" y="0" width="${lw.toFixed(1)}" height="${H}" fill="transparent" data-tip="${MOIS[p.m % 12]} ${Math.floor(p.m / 12)}\n${p.n ? pl(p.n, 'opération') + ' : ' + eur(p.v) : 'Aucune opération'}"/>`; }).join('');
  svg += `<line class="h-moy" x1="${g.l}" x2="${W - g.r}" y1="${y(moyMois).toFixed(1)}" y2="${y(moyMois).toFixed(1)}"/><text class="h-moy-t" x="${W - g.r}" y="${(y(moyMois) - 5).toFixed(1)}" text-anchor="end">moyenne ${eur0(moyMois)} / mois</text>`;
  const derniers = L.slice(-8).reverse();
  formulaire(`Historique : ${lib}`, [], {}, () => {}, { ok: 'Fermer', liaison: form => {
    form.closest('dialog').classList.add('large-lot');
    form.querySelector('.grille').outerHTML = `<div class="hist">
      <div class="detail"><div><small>Opérations</small><b>${L.length}</b></div><div><small>Total</small><b>${eur(total)}</b></div><div><small>Montant moyen</small><b>${eur(moy)}</b></div><div><small>Le plus bas, le plus haut</small><b>${eur0(Math.min(...L.map(x => num(x.o.montant))))}, ${eur0(Math.max(...L.map(x => num(x.o.montant))))}</b></div></div>
      <svg class="hist-graph" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Montant total par mois de ${esc(lib)}">${DEFS_VERRE}${svg}</svg>
      <table class="hist-liste"><tbody>${derniers.map(x => `<tr><td class="doux">${x.o.date ? dfr(x.o.date) : MOIS[x.o.mois - 1] + ' ' + x.an}</td><td>${typeOp(x.o.type)}</td><td>${Deco.cat(x.o.cat)}</td><td class="num">${eur(signe(x) * num(x.o.montant))}</td></tr>`).join('')}</tbody></table>
      ${L.length > 8 ? `<p class="faible">Les 8 dernières opérations sur ${L.length}.</p>` : ''}</div>`;
    form.querySelector('[data-ferme]').hidden = true;
  } });
}
// Après un import : les badges « Banque » s'allument en vague, de haut en bas
function vagueBanque() {
  if (!C.vagueBanque) return; C.vagueBanque = false; if (calme()) return;
  document.querySelectorAll('#ops .etiq.banque').forEach((b, k) => { if (k > 40) return; b.style.setProperty('--k', k); b.classList.remove('vague'); void b.offsetWidth; b.classList.add('vague'); });
}
// ---------- Import d'un relevé bancaire : rapprochement, pointage et solde ----------
function choisirReleve() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.xlsx,.csv,.txt';
  i.onchange = () => i.files[0] && ouvrirReleve(i.files[0]); i.click();
}
async function ouvrirReleve(f) {
  let R; try { R = await Releve.lire(f); } catch (e) { toast(e.message || 'Fichier illisible.'); return; }
  dialogueReleve(R, f.name);
}
function dialogueReleve(R, nom) {
  const X = Releve.rapprocher(R, S.data.ops), cats = S.data.categories.map(c => c.nom);
  const ajout = X.absentes.map(b => ({ b, ok: true, cat: Releve.devinerCat(b.lib, b.montant, S.data.ops) || (b.montant > 0 ? 'Divers' : 'Divers'), lib: b.lib }));
  const corr = X.differents.map(d => ({ d, ok: true })), trop = X.enTrop.map(o => ({ o, st: (Date.parse(R.au) - Date.parse(o.date)) / 864e5 > 5 ? 'passee' : 'attente' }));
  const avenirTrouves = X.trouvees.filter(t => t.o.type === 'À venir');
  const sg = o => sgBanque(o) || (o.type === 'À venir' ? -1 : 0), mt = v => `${v > 0 ? '+' : '−'}${fNb.format(Math.abs(v))} €`;
  let majSolde = R.solde != null;
  const aVerifier = ajout.length + corr.length + trop.length;
  formulaire('Relevé bancaire importé', [], {}, () => {
    modifier(`Relevé importé : ${pl(X.trouvees.length + corr.filter(c => c.ok).length + ajout.filter(a => a.ok).length, 'opération pointée', 'opérations pointées')}`, () => {
      X.trouvees.forEach(t => { const o = S.data.ops.find(x => x.id === t.o.id); if (!o) return; o.banque = t.b.date;
        if (o.type === 'À venir') passerEnPaye(o, t.b.date); });
      corr.filter(c => c.ok).forEach(c => { const o = S.data.ops.find(x => x.id === c.d.o.id); if (o) { o.montant = Math.abs(c.d.b.montant); o.banque = c.d.b.date; } });
      ajout.filter(a => a.ok).forEach(a => { const p = Calc.pd(a.b.date);
        S.data.ops.push(neuve({ id: nid('o'), mois: p.m, annee: p.y, date: a.b.date, type: a.b.montant > 0 ? 'Revenu' : 'Dépense', cat: a.cat, lib: a.lib, montant: Math.abs(a.b.montant), compte: '', remplace: '', banque: a.b.date })); });
      trop.filter(t => t.st === 'passee').forEach(t => { const o = S.data.ops.find(x => x.id === t.o.id); if (o && !o.releveOk) o.horsReleve = true; }); // releveOk : déjà vérifiée par l’utilisateur
      trop.filter(t => t.st === 'attente').forEach(t => { const o = S.data.ops.find(x => x.id === t.o.id); if (o) delete o.horsReleve; });
      const suppr = new Set(trop.filter(t => t.st === 'suppr').map(t => t.o.id)); if (suppr.size) S.data.ops = S.data.ops.filter(o => !suppr.has(o.id));
      if (majSolde && R.solde != null) {
        // Ce qui n'est pas (encore) sur le relevé reste à déduire ; ce qui y est déjà, même daté après, ne l'est plus
        const non = S.data.ops.filter(o => !o.banque && !o.horsReleve && sgBanque(o) && (!o.cc || o.cc === 'principal') && o.date && o.date >= R.du && o.date <= R.dateSolde).map(o => o.id);
        const deja = S.data.ops.filter(o => o.banque && o.banque <= R.dateSolde && o.date && o.date > R.dateSolde).map(o => o.id);
        S.data.solde = { montant: R.solde, date: R.dateSolde, ts: Date.now() }; if (non.length) S.data.solde.nonDebites = non; if (deja.length) S.data.solde.dejaDebites = deja;
      }
      S.data.releve = { du: R.du, au: R.au, dateSolde: R.dateSolde, solde: R.solde, quand: AUJ };
    });
    C.vagueBanque = true; jouer('caisse');
    if (S.vue === 'operations') requestAnimationFrame(vagueBanque);
  }, { ok: 'Appliquer', liaison: form => {
    form.closest('dialog').classList.add('large-lot');
    const ligne = (cls, titre, sous, v, act, i, on, libOn, libOff) => `<div class="rl-l"><i class="rl-pt ${cls}" aria-hidden="true"></i><div class="rl-n"><b>${titre}</b><small>${sous}</small></div><span class="num ${v > 0 ? 'pos' : ''}">${mt(v)}</span><button type="button" class="btn petit${on ? ' actif' : ''}" data-rl="${act}" data-i="${i}" aria-pressed="${on}" data-on="${libOn}" data-off="${libOff}">${on ? libOn : libOff}</button></div>`;
    form.querySelector('.grille').outerHTML = `<div class="releve">
      <p class="faible rl-src">${esc(nom)}, du ${dfr(R.du)} au ${dfr(R.au)}, ${pl(R.lignes.length, 'opération')}</p>
      <div class="detail rl-kpi"><div><small>Retrouvées dans l’appli</small><b>${X.trouvees.length}</b></div><div><small>À vérifier</small><b class="${aVerifier ? 'att' : 'pos'}">${aVerifier}</b></div><div><small>Dates différentes</small><b>${X.trouvees.filter(t => t.o.date && t.o.date !== t.b.date).length}</b></div></div>
      ${avenirTrouves.length ? `<p class="rl-info">${pl(avenirTrouves.length, 'opération « à venir » est passée', 'opérations « à venir » sont passées')} à la banque : ${avenirTrouves.length > 1 ? 'elles seront marquées payées' : 'elle sera marquée payée'} à la date du relevé.</p>` : ''}
      ${ajout.length ? `<h3>Absentes de l’appli</h3>${ajout.map((a, i) => ligne('att', esc(a.lib), `Banque, ${dfr(a.b.date)}, <select data-rlcat="${i}" aria-label="Catégorie">${cats.map(c => `<option${c === a.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`, a.b.montant, 'ajout', i, true, 'Ajoutée', 'Ajouter')).join('')}` : ''}
      ${corr.length ? `<h3>Montant différent</h3>${corr.map((c, i) => ligne('att', esc(c.d.o.lib || c.d.b.lib), `Appli ${fNb.format(num(c.d.o.montant))} €, banque ${fNb.format(Math.abs(c.d.b.montant))} € (${dfr(c.d.b.date)})`, c.d.b.montant, 'corr', i, true, 'Corrigé', 'Corriger')).join('')}` : ''}
      ${trop.length ? `<h3>Dans l’appli, pas sur le relevé</h3><p class="faible rl-aide">« En attente » : pas encore débitée (paiement par carte récent). « Déjà passée » : débitée avant la période du relevé. « Supprimer » : saisie en trop.</p>${trop.map((t, i) => `<div class="rl-l rl-trop"><i class="rl-pt ko" aria-hidden="true"></i><div class="rl-n"><b>${esc(t.o.lib || t.o.cat)}</b><small>${dfr(t.o.date)}, ${esc(t.o.cat || t.o.type)}</small></div><span class="num ${sg(t.o) > 0 ? 'pos' : ''}">${mt(sg(t.o) * num(t.o.montant))}</span>
        <span class="rl-seg" role="radiogroup" aria-label="Que faire de « ${esc(t.o.lib || '')} » ?">${[['attente', 'En attente', 'Pas encore débitée : elle sera déduite du solde'], ['passee', 'Déjà passée', 'Débitée avant la période du relevé (ex. salaire versé la veille) : déjà dans le solde'], ['suppr', 'Supprimer', 'N’existe pas : saisie en trop']].map(([k, l, tip]) => `<button type="button" role="radio" class="${t.st === k ? 'on' : ''}" aria-checked="${t.st === k}" data-trop="${i}" data-st="${k}" data-tip="${tip}">${l}</button>`).join('')}</span></div>`).join('')}` : ''}
      ${!aVerifier ? `<div class="rl-ok">${Deco.illu('fini')}<span>Tout correspond : chaque opération du relevé est dans l’appli.</span></div>` : ''}
      ${R.solde != null ? `<label class="rl-solde"><input type="checkbox" id="rl_solde" checked><span>Mettre le solde à jour : <b>${eur(R.solde)}</b> au ${dfr(R.dateSolde)}, d’après le relevé</span></label>` : '<p class="faible">Le solde n’apparaît pas dans ce fichier : il n’est pas modifié.</p>'}
    </div>`;
    const z = form.querySelector('.releve'), L = { ajout, corr, trop };
    if (!calme()) { z.querySelectorAll('.rl-kpi b').forEach(b => compteurAuto(b, 900));
      z.querySelectorAll('.rl-l, .rl-ok, .rl-solde, .rl-info').forEach((el, k) => { el.style.setProperty('--k', Math.min(k, 12)); el.classList.add('rl-tombe'); }); }
    z.addEventListener('click', e => { const s2 = e.target.closest('[data-trop]'); if (s2) { trop[s2.dataset.trop].st = s2.dataset.st; s2.parentNode.querySelectorAll('button').forEach(x => { const on = x === s2; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); return; }
      const b = e.target.closest('[data-rl]'); if (!b) return; const it = L[b.dataset.rl][b.dataset.i]; it.ok = !it.ok;
      b.classList.toggle('actif', it.ok); b.setAttribute('aria-pressed', it.ok); b.textContent = it.ok ? b.dataset.on : b.dataset.off; });
    z.addEventListener('change', e => { if (e.target.dataset.rlcat != null) ajout[e.target.dataset.rlcat].cat = e.target.value; if (e.target.id === 'rl_solde') majSolde = e.target.checked; });
  } });
}
// Glisser un relevé (.xlsx / .csv) n'importe où dans la fenêtre
document.addEventListener('dragover', e => { if (tuileTiree || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); document.documentElement.classList.add('depot-fichier'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.documentElement.classList.remove('depot-fichier'); });
document.addEventListener('drop', e => { document.documentElement.classList.remove('depot-fichier'); if (tuileTiree || !e.dataTransfer || !e.dataTransfer.files.length) return;
  const f = e.dataTransfer.files[0]; if (!/\.(xlsx|csv|txt)$/i.test(f.name)) return; e.preventDefault(); ouvrirReleve(f); });

// ---------- Clôture du mois guidée (facultative) ----------
function moisACloturer() {
  const t = Calc.pd(AUJ), dernier = Calc.joursMois(t.y, t.m), clos = new Set(S.data.clotures || []);
  const cle = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  if (dernier - t.d <= 2 && !clos.has(cle(t.y, t.m))) return { y: t.y, m: t.m };
  const p = t.m === 1 ? { y: t.y - 1, m: 12 } : { y: t.y, m: t.m - 1 };
  if (t.d <= 5 && !clos.has(cle(p.y, p.m)) && (S.data.ops || []).some(o => o.annee === p.y && o.mois === p.m)) return p;
  return null;
}
function assistantCloture(cible) {
  const M0 = moisACloturer(), Q = cible || M0 || { y: Calc.pd(AUJ).y, m: Calc.pd(AUJ).m };
  const K = C.compte, R = S.data.releve, Mm = anneeCalc(Q.y).mois[Q.m - 1];
  const rel = R && R.dateSolde && Math.abs((Date.parse(AUJ) - Date.parse(R.dateSolde)) / 864e5) <= 7 ? R : null;
  const ecartRel = rel && K ? Calc.r2(K.actuel - rel.solde) : null;
  const soldes = new Map(((C.ep || Calc.epargne(C.ctx, Q.y, AUJ)).comptes || []).map(k => [k.c.nom, Calc.r2(k.solde)]));
  const parCat = new Map(); C.ctx.ops.forEach(x => { if (x.an === Q.y && x.o.mois === Q.m && x.o.type === 'Dépense') parCat.set(x.o.cat || 'Divers', (parCat.get(x.o.cat || 'Divers') || 0) + num(x.o.montant)); });
  const gros = [...parCat.entries()].sort((a, b) => b[1] - a[1])[0];
  const etat = { i: 0, eq: null };
  formulaire(`Clôturer ${MOIS[Q.m - 1].toLowerCase()} ${Q.y}`, [], {}, () => {
    modifier(`${MOIS[Q.m - 1]} ${Q.y} clôturé`, () => {
      S.data.clotures = [...new Set((S.data.clotures || []).concat(`${Q.y}-${String(Q.m).padStart(2, '0')}`))];
      setTimeout(() => { const t = document.querySelector('[data-tuile=compte]'); if (t) feter(t); else jouer('fete'); }, 350);
      if (etat.eq && etat.eq.montant > 0) { const t = Calc.pd(AUJ), mettre = etat.eq.sens === 'mettre', cat = (S.data.categories.find(c => Calc.estEpargne(c.nom)) || {}).nom || 'Divers';
        S.data.garderFinMois = etat.eq.garder || 0;
        S.data.ops.push(neuve({ id: nid('o'), mois: Q.m, annee: Q.y, date: Q.y === t.y && Q.m === t.m ? AUJ : Calc.iso(Q.y, Q.m, Calc.joursMois(Q.y, Q.m)), type: mettre ? 'Épargne' : 'Retrait épargne', cat, lib: mettre ? 'Mise de côté fin de mois' : 'Renflouement depuis l’épargne', montant: etat.eq.montant, compte: etat.eq.compte, remplace: '' })); }
    });
  }, { ok: 'Suivant', liaison: form => {
    form.closest('dialog').classList.add('large-lot');
    const ok = form.querySelector('button[value=ok]'), retour = form.querySelector('[data-ferme]');
    form.querySelector('.grille').outerHTML = '<div class="cloture"><div class="cl-etapes"><span></span><span></span><span></span></div><div class="cl-corps"></div></div>';
    const corps = form.querySelector('.cl-corps'), barres = form.querySelectorAll('.cl-etapes span');
    const E0 = K ? equilibre(K, num(S.data.garderFinMois || 0)) : null;
    const etapes = [
      () => `<p class="cl-num">Étape 1 sur 3</p><h3>Le solde colle-t-il avec la banque ?</h3>
        ${K ? `<div class="cl-box"><div class="cl-l"><span>Solde estimé par l’appli</span><b class="num">${eur(K.actuel)}</b></div>
          ${rel ? `<div class="cl-l"><span>Dernier relevé importé (${dfr(rel.dateSolde)})</span><b class="num">${eur(rel.solde)}</b></div><div class="cl-l"><span>Écart</span><b class="num ${Math.abs(ecartRel) < 0.01 ? 'pos' : 'att'}">${Math.abs(ecartRel) < 0.01 ? '0,00 €, tout est juste' : eur(ecartRel)}</b></div>` : '<p class="faible">Aucun relevé récent : comparez avec le solde de votre appli bancaire, ou importez le relevé.</p>'}</div>` : '<p class="faible">Le solde du compte n’est pas encore renseigné.</p>'}
        <div class="cl-actions"><button type="button" class="btn petit" data-cl="releve">Importer un relevé</button><button type="button" class="btn petit" data-cl="solde">Mettre à jour le solde</button></div>`,
      () => !K || !S.data.comptes.length ? `<p class="cl-num">Étape 2 sur 3</p><h3>Équilibrer avec l’épargne</h3><p class="faible">${S.data.comptes.length ? 'Indiquez d’abord le solde du compte courant.' : 'Aucun compte d’épargne : rien à équilibrer.'}</p>` :
        `<p class="cl-num">Étape 2 sur 3</p><h3>Équilibrer avec l’épargne</h3>
        <div class="cl-box"><div class="cl-l"><span>Compte courant prévu en fin de mois</span><b class="num ${K.marge < 0 ? 'neg' : ''}">${eur(K.marge)}</b></div></div>
        <div class="cl-grille"><label>Garder sur le compte (€)<input id="cl_garder" inputmode="decimal" value="${String(num(S.data.garderFinMois || 0)).replace('.', ',')}"></label>
          <label>Compte d’épargne<select id="cl_compte">${S.data.comptes.map(c => `<option value="${esc(c.nom)}">${esc(c.nom)}</option>`).join('')}</select></label>
          <label class="large"><span><input type="checkbox" id="cl_faire"${E0 && E0.sens ? ' checked' : ''}> <span id="cl_txt"></span></span></label></div>
        <div class="cl-box" id="cl_apercu"></div>`,
      () => `<p class="cl-num">Étape 3 sur 3</p><h3>Bilan de ${MOIS[Q.m - 1].toLowerCase()}</h3>
        <div class="cl-box"><div class="cl-l"><span>Revenus</span><b class="num pos">+${fNb.format(Mm.revenus)} €</b></div><div class="cl-l"><span>Dépenses</span><b class="num">−${fNb.format(Mm.sorties)} €</b></div>
          <div class="cl-l"><span>Épargne nette</span><b class="num">${Mm.epargne >= 0 ? '+' : '−'}${fNb.format(Math.abs(Mm.epargne))} €</b></div>${gros ? `<div class="cl-l"><span>Plus gros poste</span><b>${esc(gros[0])}, ${eur0(gros[1])}</b></div>` : ''}</div>
        ${etat.eq && etat.eq.montant > 0 ? `<p class="faible">À la clôture : ${etat.eq.sens === 'mettre' ? `${eur(etat.eq.montant)} mis de côté sur ${esc(etat.eq.compte)}` : `${eur(etat.eq.montant)} retirés de ${esc(etat.eq.compte)}`}.</p>` : ''}
        <div class="cl-fin"><small>Le compte courant termine le mois avec</small><b class="num">${K ? eur(Calc.r2(K.marge + (etat.eq && etat.eq.montant > 0 ? (etat.eq.sens === 'mettre' ? -1 : 1) * etat.eq.montant : 0))) : '—'}</b></div>`];
    const lierEq = () => { const g = form.querySelector('#cl_garder'); if (!g) return; const cp = form.querySelector('#cl_compte'), fa = form.querySelector('#cl_faire'), tx = form.querySelector('#cl_txt'), ap = form.querySelector('#cl_apercu');
      if (etat.eq) { g.value = String(etat.eq.garder).replace('.', ','); cp.value = etat.eq.compte; fa.checked = etat.eq.montant > 0; }
      const maj = () => { const E = equilibre(K, lireNombre(g.value) || 0), av = soldes.get(cp.value) || 0, s = E.sens === 'mettre' ? 1 : -1;
        etat.eq = { sens: E.sens, montant: fa.checked && E.sens ? E.montant : 0, compte: cp.value, garder: lireNombre(g.value) || 0 };
        tx.textContent = !E.sens ? 'Rien à équilibrer' : E.sens === 'mettre' ? `Mettre ${eur(E.montant)} de côté` : `Retirer ${eur(E.montant)} de l’épargne`; fa.disabled = !E.sens;
        const m = etat.eq.montant, vEp = Calc.r2(av + s * m), vCc = Calc.r2(K.marge - s * m);
        if (!ap.firstChild) ap.innerHTML = `<div class="cl-l"><span class="cl-cpt"></span><span class="num"><span class="cl-av1"></span> → <b class="cl-ap1"></b></span></div><div class="cl-l"><span>Compte courant, fin de mois</span><span class="num">${eur(K.marge)} → <b class="cl-ap2"></b></span></div>`;
        ap.querySelector('.cl-cpt').textContent = cp.value; ap.querySelector('.cl-av1').textContent = eur(av);
        const roule = (el, v) => { const de = el._v == null ? (el === ap.querySelector('.cl-ap1') ? av : K.marge) : el._v; el._v = v; compteurTexte(el, de, v, 700); };
        roule(ap.querySelector('.cl-ap1'), vEp); roule(ap.querySelector('.cl-ap2'), vCc); };
      [g, cp, fa].forEach(el => { el.addEventListener('input', maj); el.addEventListener('change', maj); }); maj(); };
    const montrer = sens => { corps.innerHTML = etapes[etat.i](); barres.forEach((b, k) => b.classList.toggle('on', k <= etat.i));
      ok.textContent = etat.i < 2 ? 'Suivant' : 'Clôturer le mois'; retour.textContent = etat.i ? 'Retour' : 'Plus tard'; if (etat.i === 1) lierEq();
      if (!calme()) { corps.classList.remove('cl-avant', 'cl-arriere'); void corps.offsetWidth; corps.classList.add(sens < 0 ? 'cl-arriere' : 'cl-avant');
        if (etat.i === 2) { corps.querySelectorAll('.cl-box .num').forEach(el => compteurAuto(el, 900)); const fin = corps.querySelector('.cl-fin b'); if (fin && K) { const a = Calc.r2(K.marge + (etat.eq && etat.eq.montant > 0 ? (etat.eq.sens === 'mettre' ? -1 : 1) * etat.eq.montant : 0)); compteurTexte(fin, K.marge, a, 1400); } } } };
    form.addEventListener('submit', e => { if (etat.i < 2) { e.stopImmediatePropagation(); e.preventDefault(); etat.i++; montrer(1); } }, true);
    retour.onclick = () => { if (etat.i > 0) { etat.i--; montrer(-1); } else form.closest('dialog').close(); };
    corps.addEventListener('click', e => { const b = e.target.closest('[data-cl]'); if (!b) return; form.closest('dialog').close(); if (b.dataset.cl === 'releve') choisirReleve(); else ACT.solde(); });
    montrer(1);
  } });
}
// Galerie : choisir l'icône et la couleur d'une catégorie (aperçu en direct)
function galerieIcones(i) {
  const c = S.data.categories[i]; if (!c) return;
  let choixI = c.icone || '', choixC = c.couleur || '';
  const COUL = [['', 'Automatique']].concat(Object.entries(Deco.PAL).map(([k, v]) => [v, k])).concat([['#8D96A8', 'gris']]);
  formulaire(`Icône de « ${c.nom} »`, [], {}, () => modifier(`Icône de « ${c.nom} » modifiée`, () => {
    if (choixI) c.icone = choixI; else delete c.icone; if (choixC) c.couleur = choixC; else delete c.couleur; }), { ok: 'Enregistrer', liaison: form => {
    form.closest('dialog').classList.add('large-lot');
    const auto = (() => { const x = Object.assign({}, c); delete x.icone; delete x.couleur; Deco.personnaliser(S.data.categories.map(y => y === c ? x : y)); const r = Deco.info(c.nom); Deco.personnaliser(S.data.categories); return r; })();
    form.querySelector('.grille').outerHTML = `<div class="galerie">
      <div class="g-apercu"><span class="cat-ico g-grand" aria-hidden="true"></span><div><b>${esc(c.nom)}</b><span class="faible">Aperçu</span></div></div>
      <h3>Couleur</h3><div class="g-couleurs" role="radiogroup" aria-label="Couleur">${COUL.map(([v, n]) => `<button type="button" role="radio" class="g-coul${v ? '' : ' auto'}" data-c="${v}" style="--c:${v || auto.couleur}" aria-label="${n}" title="${n}"></button>`).join('')}</div>
      <h3>Icône</h3><div class="g-icones" role="radiogroup" aria-label="Icône"><button type="button" role="radio" class="g-ico auto" data-i="" title="Automatique (d’après le nom)"><span class="cat-ico" style="--c:var(--texte-3)">${auto.dessin}</span><small>Auto</small></button>${Object.entries(Deco.ICONES).map(([k, d]) => `<button type="button" role="radio" class="g-ico" data-i="${k}" title="${k}"><span class="cat-ico">${Deco.icone(d)}</span></button>`).join('')}</div></div>`;
    const g = form.querySelector('.galerie');
    const maj = () => {
      const coul = choixC || auto.couleur, dessin = choixI ? Deco.icone(Deco.ICONES[choixI]) : auto.dessin;
      const ap = g.querySelector('.g-grand'); ap.style.setProperty('--c', coul); ap.innerHTML = dessin;
      g.querySelectorAll('.g-coul').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === choixC)));
      g.querySelectorAll('.g-ico').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.i === choixI)); b.querySelector('.cat-ico').style.setProperty('--c', b.dataset.i === '' ? coul : coul); });
    };
    g.addEventListener('click', e => { const bc = e.target.closest('.g-coul'), bi = e.target.closest('.g-ico'); if (bc) choixC = bc.dataset.c; if (bi) choixI = bi.dataset.i; if (bc || bi) maj(); });
    maj();
  } });
}
// ---------- Défis : « une semaine sans Restaurant », « moins de 120 € en Alimentation ce mois-ci »… ----------
const dateOp = o => o.date || (o.cree ? Calc.iso(new Date(o.cree).getFullYear(), new Date(o.cree).getMonth() + 1, new Date(o.cree).getDate()) : '');
function etatDefi(d) {
  const k = Calc.norm(d.cat), dans = x => Calc.norm(x.o.cat) === k && (x.o.type === 'Dépense' || (d.type === 'plafond' && x.o.type === 'À venir'));
  const P0 = Calc.pd(d.debut), P1 = Calc.pd(d.fin), m0 = P0.y * 12 + P0.m, m1 = P1.y * 12 + P1.m;
  const L = C.ctx.ops.filter(x => { if (!dans(x)) return false; const dt = dateOp(x.o);
    if (dt) return dt >= d.debut && dt <= d.fin;
    return d.type === 'plafond' && x.an != null && x.an * 12 + x.o.mois >= m0 && x.an * 12 + x.o.mois <= m1; });
  const depense = L.reduce((t, x) => t + num(x.o.montant), 0), fini = AUJ > d.fin;
  const jours = Math.round((new Date(d.fin) - new Date(d.debut)) / 864e5) + 1, passes = Math.max(0, Math.min(jours, Math.round((new Date(AUJ) - new Date(d.debut)) / 864e5) + 1));
  const rate = d.type === 'sans' ? L.length > 0 : depense > d.montant + 0.005;
  return { L, depense, jours, passes, fini, statut: rate ? 'rate' : fini ? 'reussi' : 'encours',
    progres: d.type === 'sans' ? passes / jours : Math.min(1, depense / d.montant) };
}
function blocDefis() {
  const D = (S.data.defis || []).slice().sort((a, b) => (b.fin > AUJ) - (a.fin > AUJ) || b.debut.localeCompare(a.debut)).slice(0, 6);
  // idée de défi : la catégorie où l'on dépense le plus hors prélèvements récurrents (loyer, abonnements…)
  const avecRec = new Set(S.data.recs.filter(r => r.actif !== false).map(r => Calc.norm(r.cat)));
  // On se base sur la moyenne des 3 mois précédents : un gros achat exceptionnel (une console…) ne fausse plus l'idée
  const moy = moyenneCat;
  const top = (C.M ? C.M.cats : []).filter(c => c.total > 0 && !avecRec.has(Calc.norm(c.nom)) && !(S.data.categories.find(x => x.nom === c.nom) || {}).credit && !Calc.estEpargne(c.nom))
    .map(c => ({ nom: c.nom, ref: moy(c.nom) ?? c.total, budget: c.budget > 0 ? c.budget : 0 })).sort((a, b) => b.ref - a.ref)[0];
  const idees = top ? `<div class="defi-idees"><button class="btn petit idee" data-act="defiNouveau" data-t="sans" data-c="${esc(top.nom)}"><span aria-hidden="true">+</span> Une semaine sans ${esc(top.nom)}</button><button class="btn petit idee" data-act="defiNouveau" data-t="plafond" data-c="${esc(top.nom)}"><span aria-hidden="true">+</span> Moins de ${eur0(top.budget || Math.max(10, Math.round(top.ref * 0.9 / 10) * 10))} en ${esc(top.nom)} ce mois-ci</button></div>` : '';
  const carte = d => { const e = etatDefi(d), titre = d.type === 'sans' ? `${e.jours} jours sans ${esc(d.cat)}` : `Moins de ${eur0(d.montant)} en ${esc(d.cat)}`;
    const sous = d.type === 'sans' ? (e.statut === 'rate' ? `Raté : ${pl(e.L.length, 'dépense')} pendant le défi` : e.fini ? 'Réussi : aucune dépense.' : `Jour ${e.passes} sur ${e.jours}, aucune dépense pour l’instant`)
      : (e.statut === 'rate' ? `Dépassé : ${eur(e.depense)} dépensés` : e.fini ? `Réussi : ${eur(e.depense)} dépensés` : `${eur(e.depense)} dépensés, il reste ${eur(d.montant - e.depense)}`);
    return `<div class="defi ${e.statut}"${e.statut === 'reussi' ? ` data-fete="defi-${d.id}"` : ''}><span class="defi-ico">${Deco.cat(d.cat, true)}</span><div class="defi-txt"><b>${titre}</b><span>${sous}</span>
      <div class="barre"><i style="width:${(e.progres * 100).toFixed(1)}%"></i></div><small class="faible">du ${dfr(d.debut)} au ${dfr(d.fin)}</small></div>
      <span class="etiq ${e.statut === 'reussi' ? 'ok' : e.statut === 'rate' ? 'ko' : 'bleu'}">${e.statut === 'reussi' ? 'Réussi' : e.statut === 'rate' ? 'Raté' : 'En cours'}</span>${ico('defiSupprimer', 'supprimer', 'Supprimer ce défi', `data-id="${d.id}"`)}</div>`; };
  return `<section class="bloc" data-tuile="defis"><div class="titre"><div><h2>Mes défis</h2></div><button class="btn petit" data-act="defiNouveau">Nouveau défi</button></div>
    ${D.length ? `<div class="defis">${D.map(carte).join('')}</div>` : `<div class="vide">Aucun défi en cours. Idées :</div>`}${D.some(d => d.fin >= AUJ) ? '' : idees}</section>`;
}
// Dépense moyenne d'une catégorie sur les 3 mois précédant le mois affiché (sans le mois en cours), ou null
function moyenneCat(nom) { const v = []; for (let k = 1; k <= 3; k++) { const n = S.an * 12 + S.mois - 1 - k, y = Math.floor(n / 12), m = n % 12 + 1;
    if (S.data.debutSuivi && `${y}-${String(m).padStart(2, '0')}` < S.data.debutSuivi) break; const c = anneeCalc(y).mois[m - 1].cats.find(x => x.nom === nom); if (c && c.total > 0) v.push(c.total); }
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }
function dialogueDefi(type, cat) {
  const t = Calc.pd(AUJ), finMois = Calc.iso(t.y, t.m, Calc.joursMois(t.y, t.m));
  const top = (C.M ? C.M.cats : []).find(c => c.nom === cat);
  formulaire('Nouveau défi', [
    { k: 'type', label: 'Défi', type: 'select', large: true, options: [['sans', 'Une période sans aucune dépense dans une catégorie'], ['plafond', 'Un plafond de dépense pour le mois en cours']] },
    { k: 'cat', label: 'Catégorie', type: 'select', options: S.data.categories.filter(c => !c.credit).map(c => [c.nom, c.nom]) },
    { k: 'jours', label: 'Durée (période sans dépense)', type: 'select', options: [[7, '1 semaine'], [14, '2 semaines'], [30, '1 mois']] },
    { k: 'montant', label: 'Plafond (€)', type: 'nombre', aide: 'Pour un défi « plafond ».' },
  ], { type: type || 'sans', cat: cat || (S.data.categories.find(c => !c.credit) || {}).nom, jours: 7, montant: top ? (top.budget > 0 ? top.budget : Math.max(10, Math.round((moyenneCat(top.nom) ?? top.total) * 0.9 / 10) * 10)) : null }, v => {
    if (v.type === 'plafond' && !(v.montant > 0)) return 'Indiquez le plafond en euros.';
    const debut = v.type === 'sans' ? AUJ : Calc.iso(t.y, t.m, 1), fin = v.type === 'sans' ? new Date(new Date(AUJ).getTime() + (Number(v.jours) - 1) * 864e5).toISOString().slice(0, 10) : finMois;
    modifier('Défi lancé : bonne chance !', () => { (S.data.defis = S.data.defis || []).push({ id: nid('d'), type: v.type, cat: v.cat, debut, fin, montant: v.type === 'plafond' ? v.montant : null }); });
  }, { ok: 'Lancer le défi', liaison: form => { const f = k => form.querySelector('#f_' + k), maj = () => { f('jours').closest('.champ').hidden = f('type').value !== 'sans'; f('montant').closest('.champ').hidden = f('type').value !== 'plafond'; }; f('type').addEventListener('change', maj); maj(); } });
}
// ---------- Bilan de l'année : des écrans qui défilent, comme des « stories » ----------
function bilanAnnee(an) {
  // seulement les mois déjà vécus (pas les prévisions des mois à venir)
  const t0 = Calc.pd(AUJ), limite = an < t0.y ? 12 : an === t0.y ? t0.m : 0;
  const Y = anneeCalc(an).mois.map((m, i) => i < limite ? m : Object.assign({}, m, { revenus: 0, sorties: 0, epargne: 0, resteAnnuel: 0, cats: m.cats.map(c => Object.assign({}, c, { total: 0 })) }));
  const actifs = Y.filter(m => m.revenus || m.sorties), ops = C.ctx.ops.filter(x => x.an === an && x.o.mois <= limite);
  if (!actifs.length && !ops.length) return toast(`Pas encore de données pour ${an}.`);
  const tot = k => Y.reduce((t, m) => t + (m[k] || 0), 0), rev = tot('revenus'), sor = tot('sorties'), ep = tot('epargne');
  const cats = S.data.categories.map((c, i) => ({ nom: c.nom, v: Y.reduce((t, m) => t + m.cats[i].total, 0), credit: c.credit })).filter(c => c.v > 0 && !c.credit).sort((a, b) => b.v - a.v);
  const meilleur = Y.map((m, i) => ({ i, v: m.resteAnnuel, ok: m.revenus || m.sorties })).filter(m => m.ok).sort((a, b) => b.v - a.v)[0];
  const parLib = new Map(); ops.filter(x => x.o.type === 'Dépense' && x.o.lib).forEach(x => { const k = Calc.cle(x.o.lib); const g = parLib.get(k) || { lib: x.o.lib, n: 0, v: 0 }; g.n++; g.v += num(x.o.montant); parLib.set(k, g); });
  const habitude = [...parLib.values()].sort((a, b) => b.n - a.n)[0];
  const parCred = new Map(); ops.filter(x => x.credit).forEach(x => { const g = parCred.get(x.nomCredit) || { nom: x.nomCredit, n: 0, v: 0 }; g.n++; g.v += num(x.o.montant); parCred.set(x.nomCredit, g); });
  const cred = [...parCred.values()].sort((a, b) => b.v - a.v)[0], totCred = [...parCred.values()].reduce((t, g) => t + g.v, 0);
  const objAtteints = (C.ep.objectifs || []).filter(o => o.statut === 'Atteint').length, maxM = Math.max(1, ...Y.map(m => Math.abs(m.resteAnnuel)));
  const ecrans = [
    `<small>Votre bilan</small><h2 class="b-geant">${an}</h2><p>${pl(actifs.length, 'mois suivi', 'mois suivis')}, ${pl(ops.length, 'opération')} enregistrées.<br>On regarde ça ensemble ?</p>`,
    `<small>L’argent qui est entré et sorti</small><div class="b-duo"><div><span>Revenus</span><b class="b-nb">${eur0(rev)}</b></div><div><span>Dépenses</span><b class="b-nb">${eur0(sor)}</b></div></div><p>${rev >= sor ? `Vous avez gardé <b>${eur0(rev - sor)}</b> de côté sur l’année.` : `Vous avez dépensé <b>${eur0(sor - rev)}</b> de plus que vos revenus.`}</p>`,
    cats[0] ? `<small>Votre plus gros poste</small><div class="b-ico">${Deco.cat(cats[0].nom, true)}</div><h2>${esc(cats[0].nom)}</h2><b class="b-nb">${eur0(cats[0].v)}</b><p>soit ${pct(cats[0].v / Math.max(1, sor))} de vos dépenses${cats[1] ? `, devant ${esc(cats[1].nom)} (${eur0(cats[1].v)})` : ''}.</p>` : null,
    meilleur ? `<small>Votre meilleur mois</small><h2>${MOIS[meilleur.i]}</h2><b class="b-nb">${meilleur.v >= 0 ? '+' : ''}${eur0(meilleur.v)}</b><div class="b-mois">${Y.map((m, i) => `<i class="${i === meilleur.i ? 'top' : ''}${m.resteAnnuel < 0 ? ' neg' : ''}" style="--h:${(Math.abs(m.resteAnnuel) / maxM * 100).toFixed(0)}%;--k:${i}"></i>`).join('')}</div><p>de reste à vivre. Le mois où vous avez le mieux géré.</p>` : null,
    ep > 0 || objAtteints ? `<small>Épargne</small><div class="b-ico b-tirelire">${Deco.icone(Deco.ICONES.tirelire)}</div><b class="b-nb">${eur0(ep)}</b><p>mis de côté cette année${objAtteints ? `, et ${pl(objAtteints, 'objectif atteint', 'objectifs atteints')} 🎉` : ''}.</p>` : null,
    cred ? `<small>Vos crédits</small><h2>${esc(cred.nom)}</h2><b class="b-nb">${eur0(cred.v)}</b><p>remboursés en ${pl(cred.n, 'mensualité')}.${parCred.size > 1 ? ` Au total, ${eur0(totCred)} versés pour vos crédits.` : ''}</p>` : null,
    habitude ? `<small>Votre habitude de l’année</small><h2>${esc(habitude.lib)}</h2><b class="b-nb">${pl(habitude.n, 'fois', 'fois')}</b><p>pour ${eur0(habitude.v)} au total, soit ${eur(habitude.v / habitude.n)} en moyenne.</p>` : null,
    `<small>C’est tout pour ${an}</small><h2 class="b-geant">Bravo&nbsp;!</h2><p>Merci d’avoir suivi vos comptes.<br>Belle année ${an + 1}.</p>`,
  ].filter(Boolean);
  const o = document.createElement('div'); o.id = 'bilan'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', `Bilan de l’année ${an}`);
  o.innerHTML = `<div class="b-barres">${ecrans.map(() => '<i><b></b></i>').join('')}</div><button class="b-fermer" aria-label="Fermer le bilan">×</button>
    <div class="b-scene">${ecrans.map((h, i) => `<section class="b-ecran" data-i="${i}">${h}</section>`).join('')}</div>
    <div class="b-aide">Cliquez à droite pour avancer, à gauche pour revenir, Échap pour fermer</div>`;
  document.body.appendChild(o);
  let i = -1, minuteur = 0; const DUREE = 5200, barres = [...o.querySelectorAll('.b-barres i')], scenes = [...o.querySelectorAll('.b-ecran')];
  const fermer = () => { clearTimeout(minuteur); document.removeEventListener('keydown', clavier, true); o.classList.add('part'); setTimeout(() => o.remove(), calme() ? 0 : 300); };
  const aller = n => {
    if (n >= ecrans.length) return fermer(); n = Math.max(0, n);
    i = n; clearTimeout(minuteur);
    scenes.forEach((s2, k) => s2.classList.toggle('vu', k === i));
    barres.forEach((b, k) => { b.className = k < i ? 'fait' : k === i ? 'cours' : ''; b.style.setProperty('--duree', DUREE + 'ms'); });
    const sc = scenes[i]; sc.querySelectorAll('.b-nb').forEach((el, k) => compteurAuto(el, 900 + k * 150));
    if (i === ecrans.length - 1) { jouer('fete'); feter(sc); }
    minuteur = setTimeout(() => aller(i + 1), DUREE);
  };
  const clavier = e => { if (e.key === 'Escape') fermer(); else if (e.key === 'ArrowRight' || e.key === ' ') aller(i + 1); else if (e.key === 'ArrowLeft') aller(i - 1); else return; e.preventDefault(); e.stopPropagation(); };
  document.addEventListener('keydown', clavier, true);
  o.addEventListener('click', e => { if (e.target.closest('.b-fermer')) return fermer(); const r = o.getBoundingClientRect(); aller(e.clientX < r.width * 0.33 ? i - 1 : i + 1); });
  o.querySelector('.b-fermer').focus();
  aller(0);
}
// ---------- Prévision jour par jour du compte principal (jusqu'à la fin du mois) ----------
// Prélèvements et « à venir » placés à leur jour (sans jour connu : dès aujourd'hui, par prudence), revenus attendus à leur jour (sans jour : en fin de mois).
function previsionJour() {
  const K = C.compte; if (!K) return null;
  if (C.prevJ && C.prevJ.k === K && C.prevJ.m === C.Mauj && C.prevJ.a === AUJ) return C.prevJ.v; // une seule fois par rendu (remis à zéro par rendre())
  const v = calculerPrevisionJour(K); C.prevJ = { k: K, m: C.Mauj, a: AUJ, v }; return v;
}
function calculerPrevisionJour(K) {
  const t = Calc.pd(AUJ), nbJ = Calc.joursMois(t.y, t.m), M = C.Mauj, ev = []; let budgetsJour;
  M.recs.forEach(x => { if (x.etat !== 'apasser' || !(x.v > 0)) return; const j = S.data.recs[x.i].jour; ev.push({ j: j > t.d ? Math.min(j, nbJ) : t.d, v: -x.v, lib: S.data.recs[x.i].lib }); });
  (M.echCredits || []).forEach(e => { if (e.payee || e.avenir) return; const j = Calc.pd(e.date).d; ev.push({ j: j > t.d ? Math.min(j, nbJ) : t.d, v: -e.v, lib: e.nom }); });
  M.revs.forEach(x => { if (x.etat !== 'attente' || !(x.v > 0)) return; const j = S.data.revs[x.i].jour; ev.push({ j: j >= t.d ? Math.min(j, nbJ) : nbJ, v: x.v, lib: S.data.revs[x.i].lib }); });
  // « À venir » d'un autre compte (K.aVenir) : retiré dès aujourd'hui, comme dans « Fin de mois »
  if (K.aVenir > 0.005) ev.push({ j: t.d, v: -K.aVenir, lib: 'À venir' });
  // Budgets restants du mois, comptés comme des sorties de tous les jours (de demain à la fin du mois) : la prévision finit à « Fin de mois »
  // (K.marge) et le point bas en tient compte. Dernier jour du mois : tout sur aujourd'hui.
  const B = Calc.r2(num(K.budgets)); budgetsJour = null;
  if (B > 0.005) { const jours = Math.max(1, nbJ - t.d), j0 = nbJ > t.d ? t.d + 1 : t.d, par = Calc.r2(B / jours); budgetsJour = par;
    for (let d = j0; d <= nbJ; d++) ev.push({ j: d, v: -(d === nbJ ? Calc.r2(B - par * (jours - 1)) : par), lib: 'Budgets', budget: true }); }
  // Les dépenses « À venir » sont déjà retirées du solde actuel (K.actuel) : ne pas les retirer une deuxième fois
  let solde = K.actuel, min = solde, jMin = t.d, neg = null, sous = null; const seuil = S.data.seuilSolde;
  for (let d = t.d; d <= nbJ; d++) { ev.filter(e => e.j === d).forEach(e => { solde += e.v; });
    if (solde < min - 0.004) { min = solde; jMin = d; }
    if (neg == null && solde < -0.004) neg = d; if (sous == null && seuil != null && solde < seuil - 0.004) sous = d; }
  return { min: Calc.r2(min), jMin, neg, sous, seuil, ev, t, nbJ, fin: Calc.r2(solde), budgetsJour };
}
// Prochain salaire : le revenu récurrent principal qui a un jour de versement
function prochainePaie() {
  const t = Calc.pd(AUJ), rs = S.data.revs.map((r, i) => ({ r, i })).filter(x => x.r.actif !== false && x.r.jour >= 1 && num(x.r.montant) > 0).sort((a, b) => num(b.r.montant) - num(a.r.montant));
  if (!rs.length) return null;
  const { r, i } = rs[0], etat = (C.Mauj.revs[i] || {}).etat, recu = etat === 'recu', nbJ = Calc.joursMois(t.y, t.m);
  let y = t.y, m = t.m; if (recu || (r.jour < t.d && etat !== 'attente')) { m++; if (m > 12) { m = 1; y++; } } // salaire du mois encore attendu : c'est lui, même en retard
  const jour = Math.min(r.jour, Calc.joursMois(y, m)), date = Calc.iso(y, m, jour), jours = Math.max(0, Math.round((new Date(date) - new Date(AUJ)) / 864e5));
  let dispo = null;
  if (C.compte) { const P = previsionJour(); dispo = C.compte.actuel;
    P.ev.forEach(e => { if (e.v < 0 && (y === t.y && m === t.m ? e.j < jour : true)) dispo += e.v; });
    if (!(y === t.y && m === t.m)) { const M2 = anneeCalc(y).mois[m - 1]; M2.recs.forEach(x => { const j = S.data.recs[x.i].jour; if (x.v > 0 && j && j < jour) dispo -= x.v; }); } }
  return { lib: r.lib, date, jours, dispo: dispo == null ? null : Calc.r2(dispo), parJour: dispo == null || jours <= 0 ? null : Calc.r2(dispo / jours) };
}
// ---------- Équilibrer avec l'épargne en fin de mois ----------
// Compte prévu en positif : mettre l'excédent de côté. Découvert prévu : le combler en retirant de l'épargne.
function equilibre(K, garder) {
  const ecart = Calc.r2(K.marge - (garder || 0));
  return { ecart, sens: ecart > 0.005 ? 'mettre' : ecart < -0.005 ? 'retirer' : '', montant: Math.abs(ecart) };
}
function blocEquilibre(K) {
  if (!S.data.comptes.length) return '';
  const t = Calc.pd(AUJ); if (S.an !== t.y || S.mois !== t.m) return '';
  const E = equilibre(K, num(S.data.garderFinMois || 0)), finProche = Calc.joursMois(t.y, t.m) - t.d <= 5;
  if (!E.sens) return '';
  return `<div class="equilibre ${E.sens}${finProche ? ' proche' : ''}"><span>${E.sens === 'mettre' ? `<b>${eur(E.montant)}</b> disponibles à mettre de côté.` : `Il manque <b>${eur(E.montant)}</b> pour finir le mois.`}</span>
    <button class="btn petit${finProche ? ' fort' : ''}" data-act="equilibrer">${E.sens === 'mettre' ? 'Mettre de côté' : 'Retirer de l’épargne'}</button></div>`;
}
function blocCloture() {
  const Q = moisACloturer(); if (!Q) return '';
  return `<div class="equilibre cloture-b"><span>${MOIS[Q.m - 1]} se termine.</span><button class="btn petit fort" data-act="cloturer">Clôturer</button></div>`;
}
function blocPointBasPaie(K) {
  const P = previsionJour(), Q = prochainePaie(), out = [];
  if (P && P.min < K.actuel - 0.5) out.push(`<div class="pb ${P.neg ? 'ko' : P.sous ? 'att' : ''}"><small>Point bas prévu</small><b class="num${P.min < 0 ? ' neg' : ''}">${eur(P.min)}</b><span>le ${P.jMin} ${MOIS[P.t.m - 1].toLowerCase()}</span></div>`);
  if (Q) out.push(`<div class="pb paie"><small>${esc(Q.lib)}</small><b class="num">${Q.jours <= 0 ? 'aujourd’hui' : Q.jours === 1 ? 'demain' : 'dans ' + Q.jours + ' jours'}</b><span>le ${dfr(Q.date)}${Q.parJour != null ? `, <b>${eur(Math.max(0, Q.parJour))}</b> par jour d’ici là` : ''}</span></div>`);
  return out.length ? `<div class="points-bas">${out.join('')}</div>` : '';
}
// ---------- Calendrier du mois (tuile de la synthèse) ----------
// Points : vert = revenu, bleu = prélèvement payé, ambre = à payer / à venir, gris = dépense ponctuelle datée.
function evenementsMois(M) {
  const y = S.an, m = S.mois, nbJ = Calc.joursMois(y, m), J = {}, sansJour = [];
  const add = (j, e) => { j = Math.min(Math.max(1, j), nbJ); (J[j] = J[j] || []).push(e); };
  // Jour d'une récurrente : son jour fixe, sinon la date du paiement de ce mois, sinon le jour du dernier paiement daté
  const jourDe = (cle, i, fixe) => { if (fixe >= 1) return fixe; let ce = null, der = null;
    C.ctx.ops.forEach(x => { if (x[cle] !== i || !x.o.date) return; const d = Calc.pd(x.o.date), ym = d.y * 12 + d.m;
      if (d.y === y && d.m === m) ce = d.d; else if (ym < y * 12 + m && (!der || ym > der.ym)) der = { ym, d: d.d }; });
    return ce || (der && der.d) || 0; };
  M.revs.forEach(x => { if (!(x.v > 0)) return; const r = S.data.revs[x.i]; const e = { k: 'paie', lib: r.lib, v: x.v, etat: x.etat === 'recu' ? 'reçu' : 'attendu' }, j = jourDe('rev', x.i, r.jour); j ? add(j, e) : sansJour.push(e); });
  M.recs.forEach(x => { if (!(x.v > 0)) return; const r = S.data.recs[x.i]; const e = { k: x.etat === 'paye' ? 'prel' : 'av', lib: r.lib, v: -x.v, etat: x.etat === 'paye' ? 'payé' : 'à payer' }, j = jourDe('rec', x.i, r.jour); j ? add(j, e) : sansJour.push(e); });
  C.ctx.ops.forEach(x => { const o = x.o; if (x.an !== y || o.mois !== m || x.rec >= 0 || x.rev >= 0 || x.credit || !o.date) return;
    const d = Calc.pd(o.date); if (d.y !== y || d.m !== m) return;
    if (o.type === 'À venir') add(d.d, { k: 'av', lib: o.lib || 'À venir', v: -num(o.montant), etat: 'à venir' });
    else if (o.type === 'Dépense' || o.type === 'Revenu' || o.type === 'Remboursement') add(d.d, { k: 'ponct', lib: o.lib || o.cat || o.type, v: signe(o) * num(o.montant), etat: '' }); });
  return { J, nbJ, sansJour, y, m };
}
function detailJour(E, d) {
  const L = d === 0 ? E.sansJour : E.J[d] || [], t = Calc.pd(AUJ), auj = t.y === E.y && t.m === E.m && t.d === d;
  const tot = L.reduce((s, e) => s + e.v, 0), sgn = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fNb.format(Math.abs(v))} €`;
  return `<b>${d === 0 ? 'Sans jour fixe ce mois-ci' : (auj ? 'Aujourd’hui, ' : '') + new Date(E.y, E.m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>${d === 0 ? '<span class="faible cal-aide">Ni jour de prélèvement, ni opération datée : ajoutez une date à l’opération pour la placer dans le calendrier.</span>' : ''}
    ${L.length ? (d === 0 ? L.slice(0, 6) : L).map(e => `<div class="cal-l"><span><i class="pt ${e.k}" aria-hidden="true"></i>${esc(e.lib)}${e.etat ? ` <span class="faible">(${e.etat})</span>` : ''}</span><span class="num ${e.v > 0 ? 'pos' : ''}">${sgn(e.v)}</span></div>`).join('')
      + (d === 0 && L.length > 6 ? `<div class="cal-l"><span class="faible">et ${pl(L.length - 6, 'autre')}</span><button class="btn petit" data-act="vue" data-v="recurrentes">Voir les récurrentes</button></div>` : '')
      + (L.length > 1 ? `<div class="cal-t"><span>${d === 0 ? 'Total' : 'Total du jour'}</span><span class="num">${sgn(tot)}</span></div>` : '') : '<div class="cal-l faible">Rien de prévu ce jour-là.</div>'}`;
}
function blocCalendrier(M) {
  const E = evenementsMois(M), t = Calc.pd(AUJ), ceMois = t.y === E.y && t.m === E.m, passe = (E.y * 12 + E.m) < (t.y * 12 + t.m);
  const choisi = C.calJour && C.calJour.cle === E.y + '-' + E.m ? C.calJour.d : ceMois ? t.d : (Object.keys(E.J).map(Number).sort((a, b) => a - b)[0] || 1);
  const decal = (new Date(E.y, E.m - 1, 1).getDay() + 6) % 7, Q = ceMois ? prochainePaie() : null;
  let cases = '';
  for (let i = 0; i < decal; i++) cases += '<span></span>';
  for (let d = 1; d <= E.nbJ; d++) { const L = E.J[d] || [], ordre = ['paie', 'av', 'prel', 'ponct'], ks = [...new Set(L.map(e => e.k))].sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b)).slice(0, 3);
    const cls = (passe || (ceMois && d < t.d) ? ' passe' : '') + (ceMois && d === t.d ? ' auj' : '') + (d === choisi ? ' sel' : '');
    cases += `<button class="cal-j${cls}" data-act="calJour" data-d="${d}" aria-label="${d} ${MOIS[E.m - 1].toLowerCase()}${L.length ? ' : ' + pl(L.length, 'opération') : ''}" aria-pressed="${d === choisi}"><span>${d}</span><span class="pts">${ks.map(k => `<i class="pt ${k}"></i>`).join('')}</span></button>`; }
  C.calE = E;
  return `<section class="bloc" data-tuile="calendrier"><div class="titre"><div><h2>Calendrier de ${MOIS[E.m - 1].toLowerCase()}</h2><p>${Q ? `${esc(Q.lib)} ${Q.jours <= 0 ? 'aujourd’hui' : Q.jours === 1 ? 'demain' : 'dans ' + Q.jours + ' jours'}` : ''}</p></div></div>
    <div class="cal-g">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(j => `<span class="cal-js">${j}</span>`).join('')}${cases}</div>
    <div class="cal-leg"><span><i class="pt paie"></i>Revenu</span><span><i class="pt prel"></i>Payé</span><span><i class="pt av"></i>À payer</span><span><i class="pt ponct"></i>Dépense</span></div>
    <div class="cal-det" id="cal-det" aria-live="polite">${detailJour(E, choisi)}</div>
    ${E.sansJour.length ? `<button class="cal-sj${choisi === 0 ? ' sel' : ''}" data-act="calJour" data-d="0" aria-pressed="${choisi === 0}"><span class="pts">${[...new Set(E.sansJour.map(e => e.k))].map(k => `<i class="pt ${k}"></i>`).join('')}</span>${pl(E.sansJour.length, 'récurrente sans jour fixe', 'récurrentes sans jour fixe')}<span class="faible">${eur(Math.abs(E.sansJour.reduce((t, e) => t + e.v, 0)))}</span></button>` : ''}
  </section>`;
}
// ---------- Centre d'alertes ----------
function alertes() {
  if (!C.ctx || !C.Mauj) return [];
  const vues = new Set(S.data.alertesVues || []), A = [], t = Calc.pd(AUJ), courant = t.y * 12 + t.m;
  // 0. Fin de mois : clôture guidée (facultative)
  const Qc = moisACloturer();
  if (Qc) A.push({ cle: `cloture:${Qc.y}-${Qc.m}`, niveau: 'info', titre: `Clôturer ${MOIS[Qc.m - 1].toLowerCase()}`, texte: 'Solde, épargne et bilan en 3 étapes.', aller: { v: 'synthese', c: 1 } });
  // 1. Découvert ou seuil personnel prévu
  const P = previsionJour();
  if (P && P.neg) A.push({ cle: `decouvert:${t.y}-${t.m}:${P.neg}:${Math.round(P.min)}`, niveau: 'ko', cible: { v: 'synthese', s: '[data-tuile=compte]' }, titre: `Découvert le ${P.neg} ${MOIS[t.m - 1].toLowerCase()}`, texte: `Point bas : ${eur(P.min)} le ${P.jMin}.`, aller: { v: 'synthese' } });
  else if (P && P.sous) A.push({ cible: { v: 'synthese', s: '[data-tuile=compte]' }, cle: `seuil:${t.y}-${t.m}:${P.sous}:${Math.round(P.min)}:${P.seuil}`, niveau: 'att', titre: P.sous === t.d ? `Solde sous ${eur0(P.seuil)}` : `Sous ${eur0(P.seuil)} le ${P.sous} ${MOIS[t.m - 1].toLowerCase()}`, texte: P.sous === t.d && P.jMin === t.d ? `${eur(P.min)} aujourd’hui.` : `Point bas : ${eur(P.min)} le ${P.jMin}.`, aller: { v: 'synthese' } });
  // Libellés en double à regrouper
  { const G = groupesLibelles(); if (G.length) A.push({ cible: { v: 'parametres', s: '.bloc.libelles' }, cle: `libelles:${G.map(g => g.sig).join(',')}`, niveau: 'info', titre: `${pl(G.length, 'libellé', 'libellés')} en double`, texte: `${G.slice(0, 2).map(g => g.vars.filter(v => !v.faible).slice(0, 2).map(v => '« ' + v.lib + ' »').join(' et ')).join(', ')}… Regroupez-les dans Paramètres.`, aller: { v: 'parametres' } }); }
  // Prélèvement attendu (jour ou fenêtre) toujours pas passé
  if (C.Mauj) C.Mauj.recs.forEach(x => { const r = S.data.recs[x.i]; if (!r.modeJour || x.etat === 'paye' || x.etat === '') return; const F = fenetreRec(r, t.y, t.m); if (!F || F.b >= AUJ) return;
    A.push({ cible: { v: 'operations', s: `.a-pointer-rec [data-rec="${x.i}"]` }, cle: `retard:${t.y}-${t.m}:${r.id || x.i}`, niveau: 'att', titre: `${r.lib} : pas encore passé`, texte: `Attendu ${F.texte}. A-t-il changé de date ou de montant ?`, aller: { v: 'recurrentes' } }); });
  if (C.Mauj) (C.Mauj.echCredits || []).forEach(e => { if (e.payee) return; const lim = new Date(t.y, t.m - 1, t.d - 3), dl = Calc.iso(lim.getFullYear(), lim.getMonth() + 1, lim.getDate()); if (e.date > dl) return;
    A.push({ cible: { v: 'operations', s: `.a-pointer-rec [data-ech="${e.id}|${e.date}"]` }, cle: `retard-cred:${e.id}:${e.date}`, niveau: 'att', titre: `${e.nom} : pas encore passé`, texte: `Échéance ${e.n}/${e.total} de ${eur(e.v)} attendue le ${dfr(e.date).slice(0, 5)}. Pointez-la quand elle passe.`, aller: { v: 'recurrentes' } }); });
  // Paiement qui ressemble à un crédit pas encore déclaré (Oney, Klarna, « 4x »…)
  creditsPossibles().forEach(x => A.push({ cible: { v: 'credits', s: '.credits-possibles' }, cle: `creditposs:${x.cle}`, niveau: 'info', titre: `${x.lib} : un crédit ?`, texte: `Ce paiement ressemble à un paiement en plusieurs fois. Déclarez-le pour que ses échéances comptent dans vos prévisions, ou ignorez-le.`, aller: { v: 'credits' } }));
  // 2. Hausse d'un abonnement ou d'un prélèvement récurrent
  S.data.recs.forEach((r, i) => {
    if (r.actif === false) return;
    const parMois = new Map(); C.ctx.ops.forEach(x => { if (x.rec === i && x.o.type === 'Dépense' && x.an != null) { const k = x.an * 12 + x.o.mois; parMois.set(k, (parMois.get(k) || 0) + num(x.o.montant)); } });
    const L = [...parMois.entries()].sort((a, b) => a[0] - b[0]); if (L.length < 2) return;
    const [mD, vD] = L[L.length - 1], [, vP] = L[L.length - 2];
    if (courant - mD > 1 || !(vD > vP + 0.5 && vD > vP * 1.01)) return;
    A.push({ cible: { v: 'recurrentes', s: `tr[data-rec="${i}"]` }, cle: `hausse:${i}:${vD.toFixed(2)}`, niveau: 'att', titre: `${r.lib} passe à ${eur(vD)}/mois`, texte: `+${eur((vD - vP) * 12)} par an.`, aller: { v: 'recurrentes' } });
  });
  // 3. Budgets dépassés ce mois-ci
  C.Mauj.cats.filter(c => c.budget > 0 && c.dispo < -0.005).forEach(c => A.push({ cible: { v: 'synthese', s: `.budget[data-cat="${CSS.escape(c.nom)}"]` }, cle: `budget:${t.y}-${t.m}:${c.nom}:${Math.round(-c.dispo)}`, niveau: 'ko', titre: `${c.nom} : +${eur(-c.dispo)}`, texte: `Budget de ${eur0(c.budget)} dépassé.`, aller: { v: 'synthese', m: t.m } }));
  // 4. « À venir » restés en attente sur des mois passés
  const vieux = C.ctx.ops.filter(x => x.o.type === 'À venir' && x.an != null && x.an * 12 + x.o.mois < courant);
  if (vieux.length) A.push({ cle: `avenir:${vieux.map(x => x.o.id).join(',')}`, niveau: 'att', titre: vieux.length > 1 ? `${vieux.length} paiements « À venir » de mois passés` : `1 paiement « À venir » d’un mois passé`, texte: 'Payées ou à supprimer ? Elles faussent le solde tant qu’elles restent.', act: { a: 'vieuxAvenir', l: 'Régler' } });
  // 5. Doublons possibles
  if (C.doublons && C.doublons.size) A.push({ cle: `doublons:${[...C.doublons].sort().join(',')}`, niveau: 'info', titre: `${pl(C.doublons.size, 'doublon possible', 'doublons possibles')}`, texte: 'Même libellé, même montant, même mois.', aller: { v: 'operations', d: 1 } });
  A.forEach(a => { a.vue = vues.has(a.cle); a.sugg = /^(cloture|libelles|creditposs|hausse|doublons):/.test(a.cle); }); // suggestions : rangées à part, sans pastille
  return A;
}
function marquerVues(cles) {
  const v = new Set(S.data.alertesVues || []); cles.forEach(k => v.add(k)); S.data.alertesVues = [...v].slice(-300);
  enregistrer(); rendre(); if ($('#panneau-alertes')) panneauAlertes(true);
}
function fermerPanneau() { const p = $('#panneau-alertes'); if (p) { p.classList.add('part'); setTimeout(() => p.remove(), calme() ? 0 : 160); } document.removeEventListener('pointerdown', C.fermeAlertes, true); }
function panneauAlertes(rafraichir) {
  let p = $('#panneau-alertes');
  if (p && !rafraichir) return fermerPanneau();
  const A = alertes(), neuves = A.filter(a => !a.vue && !a.sugg), sugg = A.filter(a => !a.vue && a.sugg), vues = A.filter(a => a.vue);
  const item = a => `<li class="al ${a.niveau}${a.vue ? ' vue' : ''}${a.aller || a.act ? ' cliquable' : ''}"><i aria-hidden="true"></i><div><b>${esc(a.titre)}</b><span>${esc(a.texte)}</span><div class="al-act">${a.act ? `<button class="btn petit fort" data-act="${a.act.a}">${a.act.l}</button>` : ''}${a.aller ? `<button class="btn petit" data-act="alerteAller" data-v="${a.aller.v}"${a.aller.m ? ` data-m="${a.aller.m}"` : ''}${a.aller.d ? ' data-d="1"' : ''}${a.aller.c ? ' data-c="1"' : ''}${a.cible ? ` data-s="${esc(a.cible.s)}"` : ''}>${a.aller.d ? 'Voir les doublons' : a.aller.c ? 'Clôturer' : 'Voir'}</button>` : ''}${a.vue ? '' : `<button class="btn petit" data-act="alerteVue" data-k="${esc(a.cle)}">Marquer comme vue</button>`}</div></div></li>`;
  const html = `<div class="pa-tete"><h2>Alertes</h2>${neuves.length > 1 ? '<button class="btn petit" data-act="alertesToutVu">Tout marquer comme vu</button>' : ''}</div>
    ${A.length ? '' : `<div class="vide vide-illu-bloc petit">${Deco.illu('fini')}<span>Aucune alerte</span></div>`}
    ${neuves.length ? `<ul>${neuves.map(item).join('')}</ul>` : A.length ? '<p class="faible pa-rien">Rien à faire pour l’instant.</p>' : ''}
    ${sugg.length ? `<details class="pa-sugg"${neuves.length ? '' : ' open'}><summary>Suggestions (${sugg.length})</summary><ul>${sugg.map(item).join('')}</ul></details>` : ''}
    ${vues.length ? `<details class="pa-vues"><summary>Déjà vues (${vues.length})</summary><ul>${vues.map(item).join('')}</ul></details>` : ''}
    <button type="button" class="pa-sante" data-act="sante">Bilan de santé de mes comptes</button>`;
  if (!p) { p = document.createElement('div'); p.id = 'panneau-alertes'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Alertes'); document.body.appendChild(p);
    C.fermeAlertes = e => { if (!e.target.closest('#panneau-alertes, .cloche')) fermerPanneau(); }; document.addEventListener('pointerdown', C.fermeAlertes, true); }
  const ouverts = [...p.querySelectorAll('details')].filter(d => d.open).map(d => d.className);
  p.innerHTML = html; ouverts.forEach(c => { const d = p.querySelector('details.' + c); if (d) d.open = true; });
  const c = $('.cloche'); if (c) { const r = c.getBoundingClientRect(), l = p.offsetWidth || Math.min(400, innerWidth * 0.92);
    p.style.top = (r.bottom + 10) + 'px'; p.style.right = Math.max(12, Math.min(innerWidth - r.right - 8, innerWidth - l - 12)) + 'px'; // jamais hors de l'écran
    const nav = $('#nav'), nb = nav && nav.getBoundingClientRect(), bas = nb && nb.top > innerHeight / 2 ? nb.top : innerHeight; // menu en bas (téléphone)
    p.style.maxHeight = `min(560px, ${Math.max(200, bas - r.bottom - 22)}px)`; }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#panneau-alertes')) fermerPanneau(); });
// ---------- Fonds des thèmes Liquid Glass et intensité du verre ----------
const FONDS = [['theme', 'Selon le thème'], ['aurore', 'Aurore'], ['ocean', 'Océan'], ['couchant', 'Coucher de soleil'], ['foret', 'Forêt'], ['lavande', 'Lavande'], ['sable', 'Sable'], ['mineral', 'Minéral'], ['abysse', 'Nuit profonde'], ['photo', 'Ma photo']];
const NIVEAUX_VERRE = ['Très léger', 'Léger', 'Normal', 'Dépoli', 'Très dépoli'];
function appliquerFond() {
  const r = document.documentElement, f = S.data && S.data.fond, v = S.data && S.data.verre != null ? S.data.verre : 2;
  if (f && f !== 'theme' && (f !== 'photo' || S.data.fondPhoto)) r.dataset.fond = f; else delete r.dataset.fond;
  r.dataset.verre = v;
  if (S.data && S.data.fondPhoto) r.style.setProperty('--fond-photo', `url("api/fond?v=${S.data.fondPhoto}")`); else r.style.removeProperty('--fond-photo');
  try { localStorage.setItem('mc-fond', r.dataset.fond || ''); localStorage.setItem('mc-verre', String(v)); localStorage.setItem('mc-fond-v', S.data && S.data.fondPhoto ? String(S.data.fondPhoto) : ''); } catch (e) {}
}
function choisirPhoto() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp';
  i.onchange = async () => { const f = i.files[0]; if (!f) return;
    if (f.size > 25 * 1048576) return toast('Image trop lourde : 25 Mo au maximum.');
    try { const r = await fetch('/api/fond', { method: 'POST', headers: { 'Content-Type': f.type }, body: f }); if (!r.ok) throw new Error(await r.text());
      modifier('Photo de fond ajoutée', () => { S.data.fondPhoto = Date.now(); S.data.fond = 'photo'; }); appliquerFond();
    } catch (err) { toast('Impossible d’utiliser cette image : ' + err.message); } };
  i.click();
}
function blocFonds() {
  const verre = (document.documentElement.dataset.theme || '').startsWith('verre'), f = S.data.fond || 'theme', v = S.data.verre != null ? S.data.verre : 2;
  return `<div class="fonds-bloc${verre ? '' : ' inactif'}">
    <div class="fb-tete"><span>Fond et verre<br><span class="faible">${verre ? 'Pour les thèmes Verre : le fond se voit à travers les panneaux.' : 'Choisissez un thème Verre pour en profiter.'}</span></span></div>
    <div class="fonds" role="radiogroup" aria-label="Fond">${FONDS.map(([k, n]) => `<button type="button" role="radio" class="fond-choix" data-act="fond" data-f="${k}" aria-checked="${f === k}"><span class="fond-apercu" data-f="${k}">${k === 'photo' && !S.data.fondPhoto ? '<b aria-hidden="true">+</b>' : ''}</span><small>${n}</small></button>`).join('')}</div>
    ${S.data.fondPhoto ? `<div class="fb-photo"><button class="btn petit" data-act="fondPhoto">Changer de photo</button><button class="btn petit" data-act="fondPhotoRetirer">Retirer la photo</button></div>` : ''}
    <div class="fb-verre"><span>Intensité du verre</span><input type="range" min="0" max="4" step="1" value="${v}" data-chg="verre" data-direct aria-label="Intensité du verre"><b class="verre-niveau">${NIVEAUX_VERRE[v]}</b></div>
  </div>`;
}
// ---------- Jauge sobre du reste à vivre : fine barre sous le montant ----------
// Pleine à 25 % des revenus ; repère à 10 % ; verte au-dessus, ambrée en dessous, rouge si négatif.
function jaugeReste(M) {
  if (!(M.revenus > 0) || M.reste < -0.005) return ''; // reste à vivre négatif : « 0 % des revenus » n'apporte rien
  const part = M.reste / M.revenus, niveau = Math.max(0, Math.min(1, part / 0.25)), etat = M.reste < -0.005 ? 'ko' : part < 0.1 ? 'att' : 'ok';
  const cle = S.an + '-' + S.mois, avant = C.jauge && C.jauge.cle === cle ? C.jauge.n : 0; C.jauge = { cle, n: niveau };
  const p = M.reste < -0.005 ? 0 : Math.round(part * 100);
  return `<span class="jauge-reste ${etat}" style="--niv:${niveau.toFixed(3)};--avant:${avant.toFixed(3)}" data-tip="Part des revenus du mois qu’il vous reste\nLe trait marque 10 %, la barre est pleine à 25 %"><i class="piste"><i class="rempli"></i><i class="repere10"></i></i><em>${p} % des revenus</em></span>`;
}
// Dégradés « verre » des graphiques (utilisés par les thèmes Liquid Glass) : couleur pleine en haut, translucide en bas
const DEFS_VERRE = `<defs>${[['rev', 'var(--revenus)'], ['sor', 'var(--sorties)'], ['acc', 'var(--accent)']].map(([k, c]) => `<linearGradient id="verre-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${c};stop-opacity:.95"/><stop offset=".55" style="stop-color:${c};stop-opacity:.62"/><stop offset="1" style="stop-color:${c};stop-opacity:.32"/></linearGradient>`).join('')}</defs>`;
const anneeCalc = y => { if (!C.parAn.has(y)) C.parAn.set(y, Calc.annee(C.ctx, y, AUJ)); return C.parAn.get(y); };
// Début du suivi : { y, m } ou null s'il n'est pas défini
function debutMois() { const ds = S.data && S.data.debutSuivi; return ds && /^\d{4}-\d{2}$/.test(ds) ? { y: Number(ds.slice(0, 4)), m: Number(ds.slice(5, 7)) } : null; }
// Numéros des mois (1..12) à afficher pour une année : rien avant le début du suivi
function moisVisibles(an) {
  const b = debutMois(), tous = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return !b || an > b.y ? tous : an < b.y ? [] : tous.filter(m => m >= b.m);
}
function rendre() {
  const d = S.data; C.prevJ = null;
  { const b = debutMois(); if (b && S.an * 12 + S.mois < b.y * 12 + b.m) { S.an = b.y; S.mois = b.m; } } // jamais avant le début du suivi
  // Les calculs ne sont refaits que si les données ont changé (changer d'écran ou de mois réutilise les résultats)
  const sig = AUJ + '|' + JSON.stringify(d);
  if (C.sig !== sig) { C.sig = sig; Deco.personnaliser(d.categories); C.ctx = Calc.contexte(d); C.hab = Calc.habitudes(C.ctx); C.cred = Calc.credits(C.ctx, AUJ); C.doublons = Calc.doublons(C.ctx); C.parAn = new Map(); C.epAn = new Map(); C.echMemo = new Map(); C.compteMemo = new Map(); }
  C.Y = anneeCalc(S.an);
  C.M = C.Y.mois[S.mois - 1];
  if (!C.epAn.has(S.an)) C.epAn.set(S.an, Calc.epargne(C.ctx, S.an, AUJ)); C.ep = C.epAn.get(S.an);
  const t0 = Calc.pd(AUJ);
  C.Mauj = anneeCalc(t0.y).mois[t0.m - 1];   // mois en cours (pour le compte courant)
  if (!C.compteMemo.has('c')) C.compteMemo.set('c', Calc.compte(C.ctx, AUJ, C.Mauj)); C.compte = C.compteMemo.get('c');
  C.Mprec = S.mois > 1 ? C.Y.mois[S.mois - 2] : anneeCalc(S.an - 1).mois[11];
  const ds = d.debutSuivi; C.precValide = !ds || (S.mois > 1 ? S.an * 12 + S.mois - 1 : (S.an - 1) * 12 + 12) >= Number(ds.slice(0, 4)) * 12 + Number(ds.slice(5, 7));
  const aPointer = C.Mauj.recs.filter(x => x.etat === 'apasser' || x.etat === 'avenir').length + (C.Mauj.echCredits || []).filter(e => !e.payee).length + C.Mauj.revs.filter(x => x.etat === 'attente').length; // mois en cours, quel que soit le mois affiché // tout ce qui reste à pointer, « à venir » compris
  const replie = document.documentElement.dataset.nav === 'replie';
  const cleP = AUJ.slice(0, 7), decompte = C.pointP && C.pointP.k === cleP && aPointer < C.pointP.n && !calme(); C.pointP = { k: cleP, n: aPointer };
  $('#nav').innerHTML = `<div class="marque">${LOGO}<span class="lib">MesComptes</span><button class="replier" data-act="replier" aria-expanded="${!replie}" aria-label="${replie ? 'Déplier le menu' : 'Replier le menu'}" title="${replie ? 'Déplier le menu' : 'Replier le menu'}"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8l4.5 4.5"/></svg></button></div>` +
    VUES.map(([k, l]) => `<button data-act="vue" data-v="${k}"${S.vue === k ? ' aria-current="page"' : ''}${replie ? ` title="${l}" aria-label="${l}${k === 'operations' && aPointer ? ', ' + aPointer + ' à pointer' : ''}"` : ''}><span class="ico-nav">${ICO_NAV[k]}</span><span class="lib">${l}</span>${k === 'operations' && aPointer ? `<span class="pastille${decompte ? ' decompte' : ''}" title="${aPointer} à pointer ce mois"><span class="chiffre">${aPointer}</span></span>` : k === 'recurrentes' && decompte ? '<span class="pastille fini" aria-hidden="true">✓</span>' : ''}</button>`).join('') +
    `<div class="pied">Données enregistrées sur ce PC uniquement.</div>`;
  // Règle des mois
  const max = Math.max(1, ...C.Y.mois.map(m => Math.abs(m.reste)));
  const t = Calc.pd(AUJ);
  $('#regle').innerHTML = `<div class="an"><button class="ico" data-act="an" data-d="-1" title="Année précédente" aria-label="Année précédente"${(b0 => b0 && S.an <= b0.y)(debutMois()) ? ' hidden disabled style="visibility:hidden"' : ''}>‹</button><b>${S.an}</b><button class="ico" data-act="an" data-d="1" title="Année suivante" aria-label="Année suivante">›</button></div>
    <div class="mois">${C.Y.mois.map((m, i) => { if (!moisVisibles(S.an).includes(i + 1)) return ''; const h = Math.round(Math.abs(m.reste) / max * 12); const st = m.reste >= 0 ? `bottom:50%;height:${h}px` : `top:50%;height:${h}px`;
      const hors = d.debutSuivi && S.an * 12 + i + 1 < Number(d.debutSuivi.slice(0, 4)) * 12 + Number(d.debutSuivi.slice(5, 7));
      return `<button class="m${i + 1 === S.mois ? ' ici' : ''}${hors ? ' hors-suivi' : ''}${S.an === t.y && i + 1 === t.m ? ' auj' : ''}" data-act="mois" data-m="${i + 1}" data-tip="${MOIS[i]} ${S.an}\nReste à vivre : ${eur(m.reste)}" aria-pressed="${i + 1 === S.mois}"><div class="jauge"><i class="${m.reste < 0 ? 'bas' : ''}" style="${st}"></i></div><span>${court(i + 1)}</span></button>`; }).join('')}</div>
    <div class="etat">${C.compte ? `<span class="solde-mini" title="Solde estimé du compte courant">Solde <b id="solde-mini" class="num${C.compte.actuel < 0 ? ' neg' : ''}">${eur(typeof C.soldeMini === 'number' ? C.soldeMini : C.compte.actuel)}</b></span>` : ''}${(() => { const A = alertes(), n = A.filter(a => !a.vue && !a.sugg).length, ns = A.filter(a => !a.vue && a.sugg).length; return `<button class="cloche${n ? ' active' : ''}" data-act="alertes" aria-label="Alertes${n ? ' : ' + n + ' à traiter' : ''}${ns ? ', ' + pl(ns, 'suggestion') : ''}" title="Alertes">${ICO_CLOCHE}${n ? `<span class="pastille-a">${n}</span>` : ns ? '<span class="pastille-point" aria-hidden="true"></span>' : ''}</button>`; })()}<span id="etat"></span></div>`;
  majEtat();
  repere($('#nav'), $('#nav button[aria-current=page]'), 'nav-repere', 'repNav');
  repere($('#regle .mois'), $('#regle .m.ici'), 'mois-repere', 'repMois');
  const vue = $('#vue'); const haut = vue.scrollTop;
  vue.innerHTML = RENDUS[S.vue]();
  vue.scrollTop = haut;
  const enDemarrage = document.documentElement.classList.contains('demarrage');
  if (C.derniereVue !== S.vue && !enDemarrage) { // nouvel écran : entrée avec rebond
    C.derniereVue = S.vue; vue.classList.remove('entree'); void vue.offsetWidth; vue.classList.add('entree');
    clearTimeout(C.finEntree); C.finEntree = setTimeout(() => vue.classList.remove('entree'), 2400);
  }
  else if (C.sens && !enDemarrage && !calme()) { // changement de mois : le contenu glisse dans le sens du temps
    vue.classList.remove('glisse-g', 'glisse-d'); void vue.offsetWidth; vue.classList.add(C.sens > 0 ? 'glisse-g' : 'glisse-d');
    clearTimeout(C.finGlisse); C.finGlisse = setTimeout(() => vue.classList.remove('glisse-g', 'glisse-d'), 600);
  }
  const sensMois = C.sens; C.sens = 0;
  if (sensMois && !enDemarrage && !calme()) { const h = vue.querySelector('.entete h1'); if (h) { const txt = h.textContent; h.setAttribute('aria-label', txt);
    h.innerHTML = [...txt].map((ch, k) => ch === ' ' ? ' ' : `<span class="volet" aria-hidden="true" style="--k:${k}">${esc(ch)}</span>`).join(''); h.classList.add('bascule', sensMois > 0 ? 'avance' : 'recule');
    setTimeout(() => { if (h.isConnected) { h.textContent = txt; h.removeAttribute('aria-label'); h.classList.remove('bascule', 'avance', 'recule'); } }, 900 + txt.length * 30); } }
  if (S.vue === 'operations') { rendreOps(); liaisonSaisie(); }
  if (S.vue === 'synthese') disposerTuiles(vue);
  // Fête pour un objectif atteint ou un crédit terminé (une seule fois par objectif ou crédit)
  vue.querySelectorAll('[data-fete]').forEach(el => { const f = (S.data.fetes = S.data.fetes || []); if (f.includes(el.dataset.fete)) return; f.push(el.dataset.fete); enregistrer(); feter(el); });
  // Solde du compte en haut de l'écran : il défile jusqu'à sa nouvelle valeur après chaque saisie
  const sm = $('#solde-mini');
  if (sm && C.compte) { const v = C.compte.actuel, avant = C.soldeMini; C.soldeMini = v;
    if (typeof avant === 'number' && Math.abs(avant - v) > 0.004) { compteurTexte(sm, avant, v, 900); sm.classList.remove('monte', 'descend'); void sm.offsetWidth; sm.classList.add(v > avant ? 'monte' : 'descend'); } }
  // Synthèse : les montants tournent comme les rouleaux d'une machine à sous à l'arrivée sur l'écran ou au changement de mois
  const cleSlot = S.vue + '|' + S.an + '|' + S.mois;
  if (S.vue === 'synthese' && C.cleSlot !== cleSlot && !enDemarrage) { C.cleSlot = cleSlot; machineASous(vue); }
  else if (S.vue !== 'synthese') C.cleSlot = null;
  centimes(vue); majAmbiance(); // après la machine à sous : ses rouleaux remettent les centimes à la fin
  // Année, Crédits, Épargne : les montants défilent à l'arrivée sur l'écran ou au changement d'année
  const cleCpt = S.vue + '|' + S.an;
  if (['annee', 'credits', 'epargne'].includes(S.vue) && C.cleCpt !== cleCpt && !enDemarrage) { C.cleCpt = cleCpt;
    vue.querySelectorAll('.detail b, .carte > .num, .face > .num, .carte dd.num, .titre p b.num, td.num b, .faible b.num, .obj-pct b').forEach((el, k) => compteurAuto(el, 700 + Math.min(k, 12) * 40)); }
  else if (!['annee', 'credits', 'epargne'].includes(S.vue)) C.cleCpt = null;
}
// Montants en deux tailles : les euros en grand, les centimes et le symbole plus petits (1 450,00 €)
const SEL_CENTIMES = '.terme b, .detail b, .ba-txt b, .prev-m b, .face > .num, .carte > .num, .equation b';
function centimes(racine) {
  (racine.matches && racine.matches(SEL_CENTIMES) ? [racine] : [...racine.querySelectorAll(SEL_CENTIMES)]).forEach(el => {
    if (el.classList.contains('slot') || el.querySelector('.cts')) return;
    const n = [...el.childNodes].find(x => x.nodeType === 3 && /\d,\d{2}\s*€/.test(x.nodeValue)); if (!n) return;
    const m = n.nodeValue.match(/^(.*?\d)(,\d{2}\s*€)(.*)$/s); if (!m) return;
    const sp = document.createElement('span'); sp.className = 'cts'; sp.textContent = m[2];
    n.nodeValue = m[1]; n.after(sp); if (m[3]) sp.after(document.createTextNode(m[3]));
  });
}
// Ambiance : teinte de saison (mois affiché) et voile vert ou rouge selon l'état du mois
const SAISON = m => [12, 1, 2].includes(m) ? 'hiver' : m <= 5 ? 'printemps' : m <= 8 ? 'ete' : 'automne';
function majAmbiance() {
  let a = $('#ambiance'); if (!a) { a = document.createElement('div'); a.id = 'ambiance'; a.setAttribute('aria-hidden', 'true'); a.innerHTML = '<i class="saison"></i><i class="voile"></i>'; document.body.prepend(a); }
  a.dataset.saison = SAISON(S.mois);
  const M = C.M, etat = !M ? '' : (M.reste < -0.005 || (C.compte && C.compte.actuel < 0 && S.an === Calc.pd(AUJ).y && S.mois === Calc.pd(AUJ).m)) ? 'rouge' : (M.revenus > 0 && M.reste >= M.revenus * 0.1 && !M.depassements) ? 'vert' : '';
  a.dataset.etat = etat;
}
// Repère qui glisse de l'ancien élément actif vers le nouveau (onglet du menu, mois de la barre du haut)
function repere(boite, cible, classe, cle) {
  if (!boite || !cible) { C[cle] = null; return; }
  const el = document.createElement('span'); el.className = classe; el.setAttribute('aria-hidden', 'true');
  boite.append(el); if (roRepere) roRepere.observe(boite); // la boîte peut changer de largeur (solde du haut qui s'allonge…) // en dernier : ne décale pas l'ordre des éléments animés au lancement
  const pos = { x: cible.offsetLeft, y: classe === 'mois-repere' ? 0 : cible.offsetTop }, place = p => `translate(${p.x}px, ${p.y}px)`;
  el.style.width = cible.offsetWidth + 'px'; el.style.height = cible.offsetHeight + 'px';
  const avant = C[cle]; C[cle] = pos;
  if (avant && !calme() && (avant.x !== pos.x || avant.y !== pos.y)) { el.style.transform = place(avant); void el.offsetWidth; el.classList.add('bouge'); }
  el.style.transform = place(pos);
}
// Après le repli ou le dépli du menu, le repère reprend la taille et la place de l'onglet actif
function recalerRepere(instant) {
  const el = $('.nav-repere'), c = $('#nav button[aria-current=page]');
  if (el && c && c.offsetParent) { el.classList.toggle('bouge', !instant); el.style.width = c.offsetWidth + 'px'; el.style.height = c.offsetHeight + 'px';
    el.style.transform = `translate(${c.offsetLeft}px, ${c.offsetTop}px)`; C.repNav = { x: c.offsetLeft, y: c.offsetTop }; }
  const em = $('.mois-repere'), cm = $('#regle .m.ici');
  if (em && cm && cm.offsetParent) { em.classList.toggle('bouge', !instant); em.style.width = cm.offsetWidth + 'px'; em.style.transform = `translate(${cm.offsetLeft}px, 0px)`; C.repMois = { x: cm.offsetLeft, y: 0 }; }
}
// La barre des mois ou le menu changent de largeur (menu replié/déplié, fenêtre redimensionnée…) : les repères suivent à chaque image,
// sinon la barre bleue sous le mois choisi garde son ancienne largeur et déborde sur le mois voisin
let roRepere = null;
if (window.ResizeObserver) { let p = false; const ro = roRepere = new ResizeObserver(() => { if (p) return; p = true; requestAnimationFrame(() => { p = false; recalerRepere(true); }); });
  ['regle', 'nav'].forEach(id => { const el = document.getElementById(id); if (el) ro.observe(el); }); }
// La fenêtre change de taille (ouverture puis agrandissement automatique, plein écran…) : les repères suivent immédiatement
{ let prevu = false; window.addEventListener('resize', () => { if (prevu) return; prevu = true; requestAnimationFrame(() => { prevu = false; recalerRepere(true); }); }); }
// Message d'accueil écrit lettre par lettre (au lancement)
function ecrire(el) {
  if (!el || calme()) return; const txt = el.textContent; let i = 0;
  el.setAttribute('aria-label', txt); el.textContent = ''; el.classList.add('ecrit');
  const pas = () => { if (!el.isConnected) return; i += 1; el.textContent = txt.slice(0, i); if (i < txt.length) setTimeout(pas, txt[i - 1] === ',' || txt[i - 1] === '.' ? 140 : 22); else { el.classList.remove('ecrit'); el.removeAttribute('aria-label'); } };
  setTimeout(pas, 350);
}
// Fait défiler le premier nombre d'un élément depuis 0 (garde le texte autour : €, %, « mois »…)
function compteurAuto(el, duree) {
  if (calme()) return;
  const n = [...el.childNodes].find(x => x.nodeType === 3 && /\d/.test(x.nodeValue)); if (!n) return;
  const txt = n.nodeValue, m = txt.match(/\d[\d\s\u202f\u00a0]*(,\d+)?/); if (!m) return;
  const cible = Number(m[0].replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); if (!isFinite(cible) || Math.abs(cible) < 1) return;
  const dec = m[1] ? m[1].length - 1 : 0, f = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const av = txt.slice(0, m.index), ap = txt.slice(m.index + m[0].length).replace(/^\s+/, x => x), espace = /\s$/.test(m[0]) ? m[0].match(/\s+$/)[0] : '';
  const t0 = performance.now(); cancelAnimationFrame(el._cpt);
  const pas = t => { if (!n.isConnected) return; const p = Math.max(0, Math.min(1, (t - t0) / duree)), e = 1 - Math.pow(1 - p, 4);
    n.nodeValue = p >= 1 ? txt : av + f.format(cible * e) + espace + ap; if (p < 1) el._cpt = requestAnimationFrame(pas); };
  el._cpt = requestAnimationFrame(pas);
}
function compteurTexte(el, de, a, duree) {
  if (calme()) { el.textContent = eur(a); return; }
  cancelAnimationFrame(el._raf); const t0 = performance.now();
  const pas = t => { const p = Math.max(0, Math.min(1, (t - t0) / duree)), e = 1 - Math.pow(1 - p, 3); el.textContent = eur(de + (a - de) * e); if (p < 1) el._raf = requestAnimationFrame(pas); };
  el._raf = requestAnimationFrame(pas);
}
function feter(carte) {
  jouer('fete');
  if (calme()) return;
  const boite = document.createElement('div'); boite.className = 'fete'; boite.setAttribute('aria-hidden', 'true');
  const couleurs = ['#F6C445', '#F6C445', '#FFE08A', 'var(--accent)', 'var(--vert)', 'var(--rouge)'];
  let h = '';
  for (let k = 0; k < 34; k++) { const piece = k % 3 !== 2;
    h += `<i class="${piece ? 'piece' : 'confetti'}" style="--x:${(Math.random() * 100).toFixed(1)}%;--dx:${(Math.random() * 80 - 40).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;--d:${(Math.random() * 0.5).toFixed(2)}s;--t:${(1.1 + Math.random() * 0.7).toFixed(2)}s;background:${couleurs[k % couleurs.length]}"></i>`; }
  boite.innerHTML = h; carte.style.position = 'relative'; carte.appendChild(boite);
  setTimeout(() => boite.remove(), 2600);
}
function machineASous(racine) {
  if (calme()) return;
  // Toutes les mesures d'abord (une seule mise en page), puis toutes les modifications
  const cibles = [...racine.querySelectorAll('.equation b, .detail b, .budget > b')].filter(el => !el.children.length && /\d/.test(el.textContent))
    .map(el => ({ el, txt: el.textContent, h: el.getBoundingClientRect().height || 24 }));
  const ROUE = '0123456789';
  cibles.forEach(({ el, txt, h }, k) => {
    let i = 0;
    // Les centimes restent tels qu'ils seront à la fin (petits, immobiles) : pas de saut quand les rouleaux s'arrêtent
    const mc = el.matches(SEL_CENTIMES) && txt.match(/^(.*?\d)(,\d{2}\s*€)(.*)$/s), roule = mc ? mc[1] : txt;
    const html = [...roule].map(ch => {
      if (!/\d/.test(ch)) return `<span class="sc">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`;
      const tours = 2 + (i % 2), delai = k * 45 + i * 65; i++;
      return `<span class="rouleau"><span class="bande" style="--fin:${tours * 10 + Number(ch)};--duree:${1000 + i * 90}ms;animation-delay:${delai}ms">${ROUE.repeat(tours + 1).split('').join('\n')}</span></span>`;
    }).join('') + (mc ? `<span class="cts">${esc(mc[2])}</span>${mc[3] ? `<span class="sc">${esc(mc[3])}</span>` : ''}` : '');
    // Les rouleaux gardent l'alignement du texte (à droite pour le reste à vivre…) : sinon le montant part à gauche puis saute à droite à la fin
    const al = getComputedStyle(el).textAlign; el.style.justifyContent = /right|end/.test(al) ? 'flex-end' : al === 'center' ? 'center' : '';
    el.setAttribute('aria-label', txt); el.style.setProperty('--h', h + 'px'); el.classList.add('slot'); el.innerHTML = html;
    const fin = k * 45 + i * 65 + 1000 + i * 90 + 150;
    setTimeout(() => { if (!el.isConnected) return; el.textContent = txt; el.classList.remove('slot'); el.removeAttribute('aria-label'); el.style.removeProperty('--h'); el.style.removeProperty('justify-content'); centimes(el.parentNode || el); }, fin);
  });
}
// Aucune opération saisie à la main ce mois-ci (mois en cours seulement)
const saisiCeMois = () => { const t = Calc.pd(AUJ); if (S.an !== t.y || S.mois !== t.m) return true; return S.data.ops.some(o => Number(o.annee) === t.y && Number(o.mois) === t.m && !o.auto); };
const titreMois = () => `${MOIS[S.mois - 1]} ${S.an}`;

// ---------- Synthèse ----------
const RENDUS = {};
RENDUS.synthese = () => {
  const M = C.M;
  const terme = (lab, v, tip) => `<div class="terme"${tip ? ` data-tip="${esc(tip)}"` : ''}><small>${lab}</small><b>${eur(v)}</b></div>`;
  const cats = M.cats.concat(Math.abs(M.sansCat.total) > 0.005 ? [M.sansCat] : []).filter(c => S.catsVides || Math.abs(c.total) > 0.005 || c.budget);
  const tri = cats.slice().sort((a, b) => b.total - a.total);
  const ech = Math.max(1, ...tri.map(c => Math.max(c.total, num(c.budget))));
  const budgets = M.cats.filter(c => c.budget > 0);
  const nDep = Math.max(M.depassements || 0, budgets.filter(c => c.dispo < -0.005 || (c.resteBudget != null && c.resteBudget < -0.005)).length); // « Budgets respectés » seulement si aucune catégorie budgétée n'est dépassée
  const budPrevus = M.budgetTotal && !M.termine ? M.budgetsRestants : 0, depMois = Calc.r2(M.sorties + M.aVenir); // les budgets restants sont un terme à part
  const resteEp = M.recs.filter(x => Calc.estEpargne(S.data.recs[x.i].cat)).reduce((t, x) => t + (x.reste || 0), 0); // l'épargne restante est dans « Épargne », pas dans les dépenses
  const encorePayer = Calc.r2(M.resteAPayer - resteEp + M.aVenir), dejaPaye = Math.max(0, Calc.r2(depMois - encorePayer));
  const catsBud = budPrevus > 0.005 ? M.cats.filter(c => c.budget > 0 && c.dispo > 0.005).map(c => esc(c.nom)) : [];
  const detailDep = `Dont ${eur(dejaPaye)} déjà payés et ${eur(encorePayer)} encore à payer.`;
  const verdict = M.message.niveau === 'alerte' ? `Dépenses supérieures aux revenus de ${eur(-M.reste)}.` : M.message.texte + '.';
  const K = C.compte, finDuMois = dfr(Calc.iso(Calc.pd(AUJ).y, Calc.pd(AUJ).m, Calc.joursMois(Calc.pd(AUJ).y, Calc.pd(AUJ).m)));
  const P = C.precValide ? C.Mprec : null, nomPrec = MOIS[(S.mois + 10) % 12].toLowerCase();
  const ecart = (v, p, inverse) => { if (!P) return ''; const d = v - p; if (Math.abs(d) < 0.005) return '<span class="faible">=</span>'; const mauvais = inverse ? d < 0 : d > 0; return `<span class="${mauvais ? 'neg' : 'pos'}" title="${nomPrec} : ${eur(p)}">${d > 0 ? '▲ +' : '▼ −'}${fNb.format(Math.abs(d))} €</span>`; };
  const precCat = c => { if (!P) return 0; if (c === M.sansCat) return P.sansCat.total; const x = P.cats.find(y => y.nom === c.nom); return x ? x.total : 0; };
  return `<div class="entete"><div class="titre-meteo">${meteo(M)}<div><h1>${titreMois()}</h1>${accueil(M)}</div></div><div class="outils">${S.edition ? '<button class="btn" data-act="tuilesDefaut">Rétablir la disposition</button><button class="btn fort" data-act="edition">Terminé</button>' : '<button class="btn" data-act="edition">Personnaliser</button><button class="btn fort' + (saisiCeMois() ? '' : ' respire') + '" data-act="vue" data-v="operations">Ajouter une opération</button>'}</div></div>
  ${S.edition ? '<div class="aide-edition">Faites glisser un bloc par sa barre, ou utilisez les flèches. Choisissez sa place, ou masquez-le.</div>' : ''}
  ${(() => { const t = Calc.pd(AUJ), an = t.m === 12 ? t.y : t.m === 1 ? t.y - 1 : 0; return an ? `<button class="bilan-banniere" data-act="bilan" data-a="${an}"><span class="bb-ico" aria-hidden="true">${Deco.icone(Deco.ICONES.etoile)}</span><span><b>Votre bilan ${an} est prêt</b><span>Revivez votre année en quelques écrans.</span></span><span class="bb-fleche" aria-hidden="true">›</span></button>` : ''; })()}
  <div class="tuiles">
  <section class="bloc" data-tuile="compte">
    <div class="titre"><div><h2>Compte courant</h2>${K ? `<p>Solde banque au ${dfr(K.ref).slice(0, 5)} : ${eur(K.depart)}${K.n ? `, ${pl(K.n, 'opération', 'opérations')} depuis` : ''}.</p>` : ''}</div><span class="outils"><button class="btn" data-act="releve" data-tip="Importer le relevé (Excel ou CSV) de votre banque : les opérations se cochent et le solde se met à jour.">Importer un relevé</button><button class="btn" data-act="solde">${K ? 'Mettre à jour le solde' : 'Saisir le solde'}</button></span></div>
    ${K ? `<div class="equation">
      <div class="terme"><small>Solde aujourd’hui</small><b class="${K.actuel < 0 ? 'neg' : ''}">${eur(K.actuel)}</b>${K.aVenirDeduit > 0.005 ? `<span class="faible t-note">dont ${eur(K.aVenirDeduit)} à venir déjà déduits</span>` : ''}</div><span class="op">−</span>
      ${terme('Prélèvements restants', K.aPayer, 'Dépenses récurrentes du mois pas encore payées')}
      ${K.aVenir > 0.005 ? `<span class="op">−</span>${terme('À venir', K.aVenir, 'Paiements « à venir » sur un autre compte')}` : ''}<span class="op">+</span>
      ${terme('Revenus attendus', K.aRecevoir, 'Revenus récurrents du mois pas encore reçus')}${K.budgets > 0.005 ? `<span class="op">−</span>${terme('Budgets restants', K.budgets, 'Ce qu’il reste à dépenser dans vos budgets ce mois-ci')}` : ''}
      <div class="terme resultat secondaire"><small>Solde prévu au ${finDuMois.slice(0, 5)}</small><b class="${K.marge < -0.005 ? 'neg' : 'pos'}">${eur(K.marge)}</b></div>
    </div>${Deco.courbeSolde(K, C.ctx.ops, AUJ, eur, MOIS, court(Calc.pd(AUJ).m).toLowerCase())}${blocEquilibre(K)}${blocCloture()}${blocPointBasPaie(K)}`
    : '<div class="vide">Saisissez votre solde pour suivre la fin du mois.</div>'}
  </section>
  <section class="bloc" data-tuile="reste">
    <div class="equation">
      ${terme('Revenus', M.revenus, `${M.revRecus} / ${M.revPrevus} revenus récurrents reçus`)}<span class="op">−</span>
      ${terme('Dépenses du mois', depMois, `Récurrentes : ${eur(M.depRec)}\nPonctuelles : ${eur(M.depPonct)}\nCrédits : ${eur(M.credits)}\nÀ venir : ${eur(M.aVenir)}`)}${M.epargne < -0.005
        ? `<span class="op">+</span>${terme('Pris sur l’épargne', -M.epargne, 'Retraits de l’épargne ce mois-ci, moins les versements')}` // pas de « − −236 € »
        : `<span class="op">−</span>${terme('Épargne', M.epargne, 'Épargne récurrente + versements − retraits')}`}${budPrevus > 0.005 ? `<span class="op">−</span>${terme('Budgets', budPrevus, `Ce qu’il reste à dépenser dans vos budgets ce mois-ci${catsBud.length ? ' (' + catsBud.join(', ') + ')' : ''}, mis de côté dans le reste à vivre.`)}` : ''}
      <div class="terme resultat"><small>Reste à vivre${M.termine && M.budgetTotal ? ' (mois terminé)' : ''}</small><b class="${M.reste < -0.005 ? 'neg' : 'pos'}">${eur(M.reste)}</b>${jaugeReste(M)}</div>
    </div>
    <div class="dep-detail">${detailDep}</div>
    ${M.message.niveau === 'alerte' && C.compte && S.an === Calc.pd(AUJ).y && S.mois === Calc.pd(AUJ).m ? '' : `<div class="verdict ${M.message.niveau}">${esc(verdict)}</div>`}
    <div class="detail">
      <div><small>Dépenses par rapport à ${nomPrec}</small><b>${P ? ecart(M.sorties, P.sorties) : '—'}</b><em>${P ? 'contre ' + eur(P.sorties) : 'pas de mois précédent enregistré'}</em></div>
      <div><small>Dépenses récurrentes</small><b>${eur(M.depRec)}</b><em>${M.recPasses} / ${M.recPrevus} prélèvements payés</em></div>
      <div><small>Dépenses ponctuelles</small><b>${eur(M.depPonct)}</b><em>remboursements déduits</em></div>
      <div><small>Mensualités de crédits</small><b>${eur(M.credits)}</b><em>capital restant dû ${eur0(C.cred.restant)}</em></div>
      <div><small>Reste à payer ce mois</small><b>${eur(M.resteAPayer)}</b><em>${M.nAPasser ? pl(M.nAPasser, 'prélèvement à venir', 'prélèvements à venir') : 'tout est payé'}</em></div>
    </div>
  </section>
  <section class="bloc" data-tuile="budgets">
    <div class="titre"><div><h2>Budgets restants</h2><p>${budgets.length ? (M.termine ? 'Mois terminé.' : budgets.some(c => c.libere) ? `${pl(budgets.filter(c => c.libere).length, 'budget rendu', 'budgets rendus')} au compte ce mois-ci.` : '') : ''}</p></div>${!M.termine && budgets.filter(c => !c.libere && c.dispo > 0.005).length > 1 ? '<button class="btn" data-act="budgetLiberer" data-cat="*">Tout rendre au compte</button>' : ''}<button class="btn" data-act="vue" data-v="parametres" data-s=".cats-param">Modifier les budgets</button></div>
    ${budgets.length ? `<div class="budgets">${budgets.map(c => { const dep = c.dispo < -0.005, w = Math.min(100, Math.max(0, (c.total + c.aVenir) / c.budget * 100));
      const r = dep ? 0 : Math.max(0, Math.min(1, c.dispo / c.budget)), niveau = dep ? 'ko' : r < 0.2 ? 'bas' : r < 0.5 ? 'moyen' : 'ok';
      return `<div class="budget budget-anneau ${niveau}${dep ? ' depasse' : ''}" role="button" tabindex="0" data-act="vue" data-v="parametres" data-s="tr[data-cat=&quot;${esc(CSS.escape(c.nom))}&quot;]" data-cat="${esc(c.nom)}" data-tip="${esc(c.nom)}\nBudget : ${eur(c.budget)}\nDépensé : ${eur(c.total)}${c.aVenir ? `\nÀ venir : ${eur(c.aVenir)}` : ''}\nReste : ${pct(r)} du budget">
        <span class="ba-anneau"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="ba-rail" cx="24" cy="24" r="20"/><circle class="ba-val" cx="24" cy="24" r="20" pathLength="100" style="--v:${(r * 100).toFixed(1)}"/></svg><span class="ba-ico" style="--c:${(Deco.info(c.nom) || {}).couleur || 'var(--accent)'}">${(Deco.info(c.nom) || {}).dessin || ''}</span></span>
        <span class="ba-txt"><small>${esc(c.nom)}</small><b class="num ${dep ? 'neg' : ''}">${eur(c.dispo)}</b><em>${dep ? 'dépassé' : c.libere ? 'rendu au compte' : 'restant'} sur ${eur0(c.budget)}</em>${!M.termine && (c.libere || c.dispo > 0.005) ? `<button type="button" class="ba-lib" data-act="budgetLiberer" data-cat="${esc(c.nom)}" data-tip="${c.libere ? 'Remettre ce reste de côté jusqu’à la fin du mois' : 'Rendre ce reste au compte dès maintenant'}">${c.libere ? 'Remettre de côté' : 'Rendre au compte'}</button>` : ''}</span></div>`; }).join('')}</div>`
      : '<div class="vide">Aucun budget. <button type="button" class="lien" data-act="vue" data-v="parametres" data-s=".cats-param">Fixez un plafond par catégorie</button>.</div>'}
  </section>
  <section class="bloc" data-tuile="categories">
    <div class="titre"><div><h2>Dépenses par catégorie</h2><p>${nDep ? `<span class="etiq ko">${nDep > 1 ? nDep + ' catégories dépassent leur budget' : '1 catégorie dépasse son budget'}</span>` : (M.budgetTotal ? '<span class="etiq ok">Budgets respectés</span>' : '')}</p></div>
      <label class="doux"><input type="checkbox" data-act="catsVides"${S.catsVides ? ' checked' : ''}> Afficher les catégories vides</label></div>
    ${tri.length ? `${Deco.anneau(M.cats, M.totalDep, eur, eur0, pct)}<div class="defile"><table><thead><tr><th>Catégorie</th><th style="width:18%"></th><th class="num">Total</th><th class="num">vs ${court((S.mois + 10) % 12 + 1).toLowerCase()}</th><th class="num">Part</th><th class="num">Budget</th><th class="num">Reste</th></tr></thead><tbody>
    ${tri.map(c => { const w = Math.max(0, c.total) / ech * 100; const dep = c.resteBudget != null && c.resteBudget < -0.005, remb = c.total < -0.005; // total négatif : remboursements supérieurs aux dépenses
      return `<tr data-tip="${esc(c.nom)}\nRécurrent : ${eur(c.rec)}\nPonctuel : ${eur(c.ponct)}${c.budget ? `\nBudget consommé : ${pct(c.conso)}` : ''}"><td class="nom">${c === M.sansCat ? esc(c.nom) : `<button class="lien-cat" data-act="voirCat" data-c="${esc(c.nom)}" title="Voir les opérations ${esc(c.nom)}">${Deco.cat(c.nom)}</button>`}</td>
        <td>${remb ? '<span class="etiq ok">Remboursement</span>' : `<div class="barre"><i class="${dep ? 'depasse' : ''}" style="width:${w.toFixed(1)}%"></i>${c.budget ? `<u style="left:calc(${(c.budget / ech * 100).toFixed(1)}% - 1px)"></u>` : ''}</div>`}</td>
        <td class="num${remb ? ' pos' : ''}">${remb ? '+' + eur(-c.total) : eur(c.total)}</td><td class="num" style="font-size:12.5px">${ecart(c.total, precCat(c))}</td><td class="num doux">${remb ? '' : pct(c.pct)}</td><td class="num doux">${c.budget ? eur0(c.budget) : ''}</td>
        <td class="num ${dep ? 'neg' : ''}">${c.resteBudget == null ? '' : eur(c.resteBudget)}</td></tr>`; }).join('')}
    </tbody><tfoot><tr><td>Total des dépenses</td><td></td><td class="num">${eur(M.totalDep)}</td><td class="num" style="font-size:12.5px">${P ? ecart(M.totalDep, P.totalDep) : ''}</td><td></td><td class="num">${M.budgetTotal ? eur0(M.budgetTotal) : ''}</td><td class="num">${M.budgetTotal ? eur(M.budgetTotal - M.budgetUtilise) : ''}</td></tr></tfoot></table></div>` : `<div class="vide">Aucune dépense pour ${titreMois()}.</div>`}
  </section>
  <section class="bloc" data-tuile="pointer">
    <div class="titre"><h2>À pointer ce mois</h2></div>
    ${(() => { const R = resumeAPointer(M); return R.n ? `<button type="button" class="resume-pointer" data-act="pointerVoir"><span class="rp-n">${R.n}</span><span class="rp-txt"><b>${R.n > 1 ? R.n + ' opérations' : '1 opération'} à pointer</b><span class="faible">${esc(R.noms)}</span></span><span class="rp-m num">${R.sortie ? '− ' + eur(R.sortie) : ''}${R.entree ? `<small>+ ${eur(R.entree)}</small>` : ''}</span><span class="rp-go" aria-hidden="true">›</span></button>`
      : `<div class="vide vide-illu-bloc petit">${Deco.illu('fini')}<span>Tout est pointé pour ${MOIS[S.mois - 1].toLowerCase()}.</span></div>`; })()}
  </section>
  <section class="bloc" data-tuile="epargne">
    <div class="titre"><h2>Épargne et crédits</h2></div>
    <div class="liste-simple">
      <div><span>Épargne totale</span><b class="num">${eur(C.ep.total)}</b></div>
      ${C.ep.objectifs.map(o => `<div><span>Objectif « ${esc(o.o.nom)} »<br><span class="faible">${o.parMois != null && o.reste > 0 ? eur(o.parMois) + ' / mois à épargner' : esc(o.statut)}</span></span><span style="width:120px"><div class="progres"><i style="width:${((o.pct || 0) * 100).toFixed(0)}%"></i></div><span class="faible num">${pct(o.pct)}</span></span></div>`).join('')}
      <div><span>Capital restant dû</span><b class="num">${eur(C.cred.restant)}</b></div>
      <div><span>Taux d’endettement</span><b class="num ${C.cred.endettement > 0.35 ? 'neg' : ''}">${pct(C.cred.endettement, 1)}</b></div>
    </div>
  </section>
  ${blocCalendrier(M)}
  ${blocAbonnements(M)}
  ${blocComptes()}
  ${blocDefis()}
  </div>`;
};

// Ce qui reste à pointer ce mois : récurrentes (dont « à venir »), échéances de crédit, revenus attendus
function resumeAPointer(M) {
  const recs = M.recs.filter(x => x.etat === 'apasser' || x.etat === 'avenir'), ech = (M.echCredits || []).filter(e => !e.payee), revs = M.revs.filter(x => x.etat === 'attente');
  const noms = [...recs.map(x => S.data.recs[x.i].lib), ...ech.map(e => e.nom), ...revs.map(x => S.data.revs[x.i].lib)];
  return { n: noms.length, sortie: recs.reduce((t, x) => t + x.v, 0) + ech.reduce((t, e) => t + e.v, 0), entree: revs.reduce((t, x) => t + x.v, 0),
    noms: noms.slice(0, 3).join(', ') + (noms.length > 3 ? ` et ${noms.length - 3} autre${noms.length > 4 ? 's' : ''}` : '') };
}
function listeAPointer(M) {
  const aPasser = M.recs.filter(x => x.etat === 'apasser' || x.etat === 'avenir'), enAttente = M.revs.filter(x => x.etat === 'attente'), echDues = (M.echCredits || []).filter(e => !e.payee);
  const fenTxt = i => { const F = fenetreRec(S.data.recs[i], S.an, S.mois); return F ? ` <span class="faible">${F.b < AUJ ? '<span class="att-retard">attendu ' + F.texte + '</span>' : 'attendu ' + F.texte}</span>` : ''; };
  const opAvenir = i => { const k = Calc.cle(S.data.recs[i].lib); return S.data.ops.find(o => o.type === 'À venir' && o.mois === S.mois && (o.annee || S.an) === S.an && Calc.cle(o.lib) === k); };
  if (!(aPasser.length + enAttente.length + echDues.length)) return '';
  return `<div class="liste-simple">
      ${enAttente.map(x => { const r = S.data.revs[x.i]; return `<div data-rev="${x.i}"><span>${esc(r.lib)} <span class="etiq bleu">revenu</span></span><span class="outils"><span class="num">${eur(x.v)}</span><button class="btn petit" data-act="pointerRev" data-i="${x.i}">Marquer reçu</button></span></div>`; }).join('')}
      ${aPasser.map(x => { const r = S.data.recs[x.i], av = x.etat === 'avenir' && opAvenir(x.i); return `<div data-rec="${x.i}"><span>${esc(r.lib)}${av ? ' <span class="etiq att">à venir</span>' : ''}${fenTxt(x.i)}</span><span class="outils"><span class="num">${eur(x.v)}</span>${av ? `<button class="btn petit" data-act="opPaye" data-id="${av.id}">Payé</button>` : `<button class="btn petit" data-act="pointerRec" data-i="${x.i}">Payé</button>`}</span></div>`; }).join('')}
      ${echDues.map(e => `<div data-ech="${esc(e.id)}|${e.date}"><span>${esc(e.nom)}${e.avenir ? ' <span class="etiq att">à venir</span>' : ''} <span class="etiq">crédit ${e.n}/${e.total}</span> <span class="faible">${e.avenir ? '' : 'le ' + dfr(e.date).slice(0, 5)}</span></span><span class="outils"><span class="num">${eur(e.v)}</span>${e.avenir ? `<button class="btn petit" data-act="opPaye" data-id="${e.opId}">Payé</button>` : `<button class="btn petit" data-act="pointerCredit" data-c="${esc(e.id)}" data-d="${e.date}">Payé</button>`}</span></div>`).join('')}
    </div>`;
}
const TUILES = { compte: 'Compte courant', comptes: 'Mes comptes', defis: 'Mes défis', reste: 'Reste à vivre', budgets: 'Budgets restants', categories: 'Dépenses par catégorie', pointer: 'À pointer ce mois', calendrier: 'Calendrier du mois', epargne: 'Épargne et crédits', abonnements: 'Mes abonnements' };
const TUILES_DEFAUT = { ordre: Object.keys(TUILES), taille: { comptes: 'large', defis: 'large', compte: 'large', reste: 'large', budgets: 'large', categories: 'gauche', pointer: 'droite', calendrier: 'droite', epargne: 'droite', abonnements: 'droite' }, caches: [] };
function confTuiles() {
  const c = S.data.tuiles || {}, ordre = (c.ordre || []).filter(k => TUILES[k]);
  Object.keys(TUILES).forEach((k, i, tout) => { if (ordre.includes(k)) return; const avant = tout[i - 1], p = avant ? ordre.indexOf(avant) : -1; ordre.splice(p + 1, 0, k); }); // nouvelle tuile : placée après sa voisine habituelle
  return { ordre, taille: Object.assign({}, TUILES_DEFAUT.taille, c.taille || {}), caches: (c.caches || []).filter(k => TUILES[k]), compactes: (c.compactes || []).filter(k => TUILES[k]) };
}
function disposerTuiles(vue) {
  const boite = vue.querySelector('.tuiles'); if (!boite) return;
  const conf = confTuiles(), els = {}; boite.querySelectorAll(':scope > [data-tuile]').forEach(el => { els[el.dataset.tuile] = el; });
  const frag = document.createDocumentFragment(); let groupe = null;
  conf.ordre.forEach((k, idx) => {
    const el = els[k]; if (!el) return;
    const cache = conf.caches.includes(k);
    if (cache && !S.edition) return;
    const t = conf.taille[k] || 'large', compacte = conf.compactes.includes(k); el.dataset.taille = t; el.classList.toggle('cachee', cache); el.classList.toggle('compacte', compacte);
    if (S.edition) {
      el.draggable = true;
      el.insertAdjacentHTML('afterbegin', `<div class="tuile-barre"><span class="poignee" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><circle cx="4.5" cy="3" r="1.3"/><circle cx="9.5" cy="3" r="1.3"/><circle cx="4.5" cy="7" r="1.3"/><circle cx="9.5" cy="7" r="1.3"/><circle cx="4.5" cy="11" r="1.3"/><circle cx="9.5" cy="11" r="1.3"/></svg></span><b>${TUILES[k]}</b>${cache ? '<span class="etiq">masquée</span>' : ''}
        <span class="outils"><button class="ico" data-act="tuileBouger" data-t="${k}" data-d="-1" aria-label="Monter ${TUILES[k]}" title="Monter">↑</button><button class="ico" data-act="tuileBouger" data-t="${k}" data-d="1" aria-label="Descendre ${TUILES[k]}" title="Descendre">↓</button>
        <select data-chg="tuileTaille" data-t="${k}" aria-label="Place de la tuile ${TUILES[k]}"><option value="large"${t === 'large' ? ' selected' : ''}>Pleine largeur</option><option value="gauche"${t === 'gauche' ? ' selected' : ''}>Colonne gauche</option><option value="droite"${t === 'droite' ? ' selected' : ''}>Colonne droite</option></select>
        <button class="btn petit${compacte ? ' actif' : ''}" data-act="tuileCompacte" data-t="${k}" aria-pressed="${compacte}" title="N’afficher que l’essentiel">Compacte</button>
        <button class="btn petit" data-act="tuileCacher" data-t="${k}">${cache ? 'Afficher' : 'Masquer'}</button></span></div>`);
    }
    if (t === 'large') { groupe = null; frag.appendChild(el); }
    else { if (!groupe) { groupe = document.createElement('div'); groupe.className = 'deux-tuiles'; groupe.innerHTML = '<div class="col-g"></div><div class="col-d"></div>'; frag.appendChild(groupe); } groupe.querySelector(t === 'gauche' ? '.col-g' : '.col-d').appendChild(el); }
  });
  boite.replaceChildren(frag);
  boite.querySelectorAll('.deux-tuiles').forEach(g => { if (!g.querySelector('.col-g').children.length) g.classList.add('sans-g'); if (!g.querySelector('.col-d').children.length) g.classList.add('sans-d'); });
}
function changerTuiles(fn) { modifier(null, () => { const c = confTuiles(); fn(c); S.data.tuiles = c; }); }
// Glisser-déposer des tuiles
let tuileTiree = null;
document.addEventListener('dragstart', e => { const t = e.target.closest && e.target.closest('.tuiles [data-tuile]'); if (!t || !S.edition) return; tuileTiree = t.dataset.tuile; t.classList.add('tiree'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', tuileTiree); } catch (err) {} });
document.addEventListener('dragend', () => { tuileTiree = null; document.querySelectorAll('.tiree, .depot-avant, .depot-apres').forEach(x => x.classList.remove('tiree', 'depot-avant', 'depot-apres')); });
document.addEventListener('dragover', e => { if (!tuileTiree) return; const t = e.target.closest && e.target.closest('.tuiles [data-tuile]'); document.querySelectorAll('.depot-avant, .depot-apres').forEach(x => x.classList.remove('depot-avant', 'depot-apres')); if (!t || t.dataset.tuile === tuileTiree) return; e.preventDefault(); const r = t.getBoundingClientRect(); t.classList.add(e.clientY < r.top + r.height / 2 ? 'depot-avant' : 'depot-apres'); });
document.addEventListener('drop', e => { if (!tuileTiree) return; const t = e.target.closest && e.target.closest('.tuiles [data-tuile]'); if (!t || t.dataset.tuile === tuileTiree) return; e.preventDefault();
  const avant = t.classList.contains('depot-avant'), cible = t.dataset.tuile, tiree = tuileTiree;
  changerTuiles(c => { c.ordre = c.ordre.filter(k => k !== tiree); const i = c.ordre.indexOf(cible); c.ordre.splice(avant ? i : i + 1, 0, tiree); c.taille[tiree] = c.taille[cible]; }); });
function blocAbonnements(M) {
  const L = S.data.recs.map((r, i) => ({ r, i, e: M.recs[i] })).filter(x => Calc.cle(x.r.cat).includes('abonnement') && x.e && x.e.v > 0.005);
  if (!L.length) return `<section class="bloc" data-tuile="abonnements"><div class="titre"><div><h2>Mes abonnements</h2></div><button class="btn petit" data-act="recAjouter">Ajouter</button></div><div class="vide">Aucun abonnement suivi. Idée :</div><div class="defi-idees"><button class="btn petit idee" data-act="recAjouter"><span aria-hidden="true">+</span> Ajouter un abonnement (musique, vidéo, cloud…)</button></div></section>`;
  const mois = L.reduce((t, x) => t + x.e.v, 0);
  L.sort((a, b) => b.e.v - a.e.v);
  return `<section class="bloc" data-tuile="abonnements"><div class="titre"><div><h2>Mes abonnements</h2><p>${L.length} abonnement${L.length > 1 ? 's' : ''} : <b class="num">${eur(mois)}</b> par mois, soit <b class="num">${eur(mois * 12)}</b> par an.</p></div><button class="btn" data-act="vue" data-v="recurrentes">Gérer</button></div>
    <div class="abos">${L.map(x => { const paye = x.e.etat === 'paye', jour = x.r.jour ? 'le ' + x.r.jour : 'à passer';
      return `<div class="abo"><div class="abo-haut"><span class="abo-ico" style="--c:${(Deco.info(x.r.lib) || {}).couleur || '#9085e9'}" aria-hidden="true">${esc((x.r.lib.trim()[0] || '?').toUpperCase())}</span><b>${esc(x.r.lib)}</b></div>
        <div class="abo-prix"><b class="num">${eur(x.e.v)}</b><span>/ mois</span></div>
        <div class="abo-bas"><span class="faible num">${eur0(x.e.v * 12)} par an</span>${paye ? '<span class="etiq ok">Payé</span>' : `<span class="etiq att">${esc(jour)}</span>`}</div></div>`; }).join('')}</div></section>`;
}
function meteo(M) {
  const b = M.cats.filter(c => c.budget > 0), depasse = b.some(c => c.dispo < -0.005), serre = b.some(c => c.dispo >= 0 && (c.total + c.aVenir) / c.budget >= 0.8);
  const etat = M.message.niveau === 'alerte' || depasse ? 'orage' : (M.message.niveau === 'attention' || serre || M.message.niveau === 'info') ? 'nuages' : 'soleil';
  const txt = { soleil: 'Grand soleil : le mois est équilibré et les budgets sont tenus.', nuages: 'Éclaircies : un budget approche de sa limite ou la marge est faible.', orage: depasse && M.message.niveau !== 'alerte' ? 'Orage : un budget est dépassé.' : 'Orage : ce mois-ci, les dépenses dépassent les revenus.' }[etat];
  const soleil = '<g class="m-soleil"><circle cx="30" cy="26" r="10" fill="#FFC940"/><g class="m-rayons" stroke="#FFC940" stroke-width="3" stroke-linecap="round"><path d="M30 8v4M30 40v4M12 26h4M44 26h4M17.3 13.3l2.8 2.8M39.9 35.9l2.8 2.8M17.3 38.7l2.8-2.8M39.9 16.1l2.8-2.8"/></g></g>';
  const nuage = (cl, x, y, f) => `<g class="${cl}" transform="translate(${x} ${y})"><path d="M10 34h28a9 9 0 0 0 0-18 12 12 0 0 0-23-2A10 10 0 0 0 10 34z" fill="${f}"/></g>`;
  let svg = '';
  if (etat === 'soleil') svg = soleil;
  if (etat === 'nuages') svg = soleil + nuage('m-nuage', 8, 10, 'var(--meteo-nuage)');
  if (etat === 'orage') svg = nuage('m-nuage sombre', 4, 2, 'var(--meteo-orage)') + '<path class="m-eclair" d="M30 34l-6 10h6l-4 10 11-14h-6l4-6z" fill="#FFD84A"/><g class="m-pluie" stroke="#6FB6FF" stroke-width="2.4" stroke-linecap="round"><path d="M16 40l-2 5"/><path d="M42 40l-2 5"/><path d="M22 46l-2 5"/></g>';
  return `<div class="meteo ${etat}" role="img" aria-label="${txt}" data-tip="${txt}"><svg viewBox="0 0 60 60" width="54" height="54" aria-hidden="true">${svg}</svg></div>`;
}
function accueil(M) {
  const t = Calc.pd(AUJ); if (S.an !== t.y || S.mois !== t.m) return '';
  const fin = Calc.joursMois(t.y, t.m) - t.d;
  const b = M.cats.filter(c => c.budget > 0), dep = b.filter(c => c.dispo < -0.005).sort((x, y) => x.dispo - y.dispo)[0], serre = b.filter(c => c.dispo >= 0).sort((x, y) => x.dispo / x.budget - y.dispo / y.budget)[0];
  let txt = fin === 0 ? 'Dernier jour du mois.' : fin === 1 ? 'Plus qu’un jour.' : `Plus que ${fin} jours.`;
  if (dep) txt += ` ${dep.nom} dépasse son budget de ${eur(-dep.dispo)}.`;
  else if (serre) txt += ` ${serre.nom} : ${eur(serre.dispo)} restants.`;
  return `<p class="accueil">${esc(txt)}</p>`;
}

// ---------- Opérations ----------
const signe = o => o.type === 'Revenu' || o.type === 'Remboursement' ? 1 : (o.type === 'Dépense' || o.type === 'À venir') ? -1 : 0;
function suggestions() {
  const m = new Map();
  S.data.revs.forEach(r => m.set(Calc.cle(r.lib), { lib: r.lib, type: 'Revenu', cat: '' }));
  S.data.recs.forEach(r => m.set(Calc.cle(r.lib), { lib: r.lib, type: Calc.estEpargne(r.cat) ? 'Épargne' : 'Dépense', cat: r.cat }));
  S.data.ops.forEach(o => { if (o.lib && !m.has(Calc.cle(o.lib)) || o.lib && !C.ctx.recIdx.has(Calc.cle(o.lib)) && !C.ctx.revIdx.has(Calc.cle(o.lib))) m.set(Calc.cle(o.lib), { lib: o.lib, type: o.type, cat: o.cat }); });
  return m;
}
const optsCat = (v) => [['', '— catégorie —']].concat(S.data.categories.map(c => [c.nom, c.nom])).concat(v && !C.ctx.cats.has(norm(v)) ? [[v, v + ' (supprimée)']] : []);
RENDUS.operations = () => {
  const sug = [...suggestions().values()].map(x => x.lib).sort((a, b) => a.localeCompare(b, 'fr'));
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(o => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
  return `<div class="entete"><h1>Opérations</h1></div>
  ${(() => { const l = listeAPointer(C.M), R = resumeAPointer(C.M); if (!l) return '';
    return `<details class="bloc a-pointer-rec pt-pli"${S.data.ptOuvert ? ' open' : ''}><summary><span class="rp-n">${R.n}</span><span class="rp-txt"><b>À pointer en ${MOIS[S.mois - 1].toLowerCase()}</b><span class="faible">${esc(R.noms)}</span></span><span class="rp-m num">${R.sortie ? '− ' + eur(R.sortie) : ''}${R.entree ? `<small>+ ${eur(R.entree)}</small>` : ''}</span></summary>
    <p class="faible pt-aide">Confirmez ce qui est passé sur votre compte : date et montant réels.</p>${l}</details>`; })()}
  <section class="bloc saisie-bloc">
    <div class="titre"><h2>Nouvelle opération en ${titreMois()}</h2><button class="btn petit" type="button" data-act="lot">Ajouter en lot</button></div>
    <form id="saisie" class="saisie" autocomplete="off">
      <label>Type${sel('s_type', TYPES, 'À venir')}</label>
      <label data-tip="Même libellé qu’un prélèvement : remplace son montant prévu">Libellé<input type="text" id="s_lib" list="s_libs" placeholder="ex. Leclerc Drive"><datalist id="s_libs">${sug.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label>Catégorie${sel('s_cat', optsCat(''), '')}</label>
      <label>Montant (€)<input type="text" inputmode="decimal" id="s_montant" placeholder="0,00"></label>
      <label>Date (facultatif)<input type="date" id="s_date"></label>
      <button class="btn fort">Ajouter</button>
      ${CCS().length ? `<label class="compte" id="s_cc_l">Compte${sel('s_cc', optsCC(), C.dernierCC || 'principal')}</label><label class="compte" id="s_vers_l" hidden>Vers le compte${sel('s_vers', optsCC(), CCS()[0] ? CCS()[0].id : '')}</label>` : ''}
      <label class="compte" id="s_compte_l" hidden>Compte d’épargne${sel('s_compte', [['', '— compte —']].concat(S.data.comptes.map(c => [c.nom, c.nom])), S.data.comptes.length === 1 ? S.data.comptes[0].nom : '')}</label>
      <details class="s-plus"><summary>Note ou étiquette</summary><div class="s-plus-champs">
        <label>Note<input type="text" id="s_note" maxlength="200" placeholder="ex. cadeau anniversaire de Léa"></label>
        <label>Étiquettes<input type="text" id="s_tags" list="s_tagsl" placeholder="ex. Noël 2026, vacances 2027"><datalist id="s_tagsl">${tousTags().map(t => `<option value="${esc(t.nom)}">`).join('')}</datalist></label>
      </div></details>
    </form>
    <div class="indice" id="s_indice"></div>
    ${jaugeHTML('s_budget')}
  </section>
  ${blocTags()}
  <section class="bloc">
    <div class="titre"><h2>Opérations saisies</h2><div class="outils">
      <div class="filtres">${sel('f_mois', [['0', 'Tous les mois']].concat(MOIS.map((m, i) => [String(i + 1), m])), String(S.filtre.mois == null ? S.mois : S.filtre.mois))}
      ${sel('f_an', [['0', 'Toutes les années']].concat(annees().map(a => [String(a), String(a)])), String(S.filtre.an == null ? S.an : S.filtre.an))}
      ${sel('f_type', [['', 'Tous les types']].concat(TYPES.map(t => [t, t])), S.filtre.type)}
      ${sel('f_cat', [['', 'Toutes les catégories'], ['(sans)', 'Sans catégorie']].concat(S.data.categories.map(c => [c.nom, c.nom])).concat(S.filtre.cat && S.filtre.cat !== '(sans)' && !S.data.categories.some(c => c.nom === S.filtre.cat) ? [[S.filtre.cat, S.filtre.cat]] : []), S.filtre.cat || '')}
      <input type="search" id="f_q" placeholder="Rechercher…" value="${esc(S.filtre.q)}" aria-label="Rechercher"></div>
      <label class="doux"><input type="checkbox" data-act="grouper"${S.grouper ? ' checked' : ''}> Grouper les achats identiques</label>
      <button class="btn btn-lot-tel" data-act="lot">Ajouter en lot</button>
      <button class="btn" data-act="importTel">Importer du téléphone</button>
      <button class="btn" data-act="exportCSV">Exporter en CSV</button></div></div>
    <div id="ops"></div>
  </section>`;
};
// Étiquettes : combien chaque projet a coûté au total (tous mois confondus)
function blocTags() {
  const T = tousTags(); if (!T.length) return '';
  const an = q => Math.floor((q - 1) / 12), mo = q => ((q - 1) % 12) + 1;
  const per = x => x.de == null ? '' : x.de === x.a ? MOIS[mo(x.de) - 1].toLowerCase() + ' ' + an(x.de) : `${court(mo(x.de)).toLowerCase()} ${an(x.de)} à ${court(mo(x.a)).toLowerCase()} ${an(x.a)}`;
  return `<details class="bloc pli-tags"${S.data.tagsOuvert === false ? '' : ' open'}><summary class="titre"><h2>Mes étiquettes</h2><span class="faible">${pl(T.length, 'étiquette')}</span></summary>
    <div class="liste-tags">${T.map(t => `<button type="button" class="ligne-tag" data-act="voirTag" data-t="${esc(t.nom)}"><span><b>#${esc(t.nom)}</b><small class="faible">${pl(t.n, 'opération')}${per(t) ? ', ' + per(t) : ''}</small></span><b class="num">${t.total < 0 ? '−' : t.total > 0 ? '+' : ''}${eur(Math.abs(t.total))}</b></button>`).join('')}</div></details>`;
}
function annees() { const a = new Set([S.an, Calc.pd(AUJ).y]); C.ctx.ops.forEach(x => { if (x.an) a.add(x.an); }); return [...a].sort(); }
// ---------- Mode « doublons » : seules les lignes suspectes, regroupées par paire, tous mois confondus ----------
function rendreDoublons() {
  const paq = new Map();
  C.ctx.ops.forEach(x => { if (!C.doublons.has(x.o.id)) return; const k = Calc.cleDoublon(x); if (!paq.has(k)) paq.set(k, []); paq.get(k).push(x); });
  const G = [...paq.values()].sort((a, b) => ((b[0].an || 0) * 12 + (b[0].o.mois || 0)) - ((a[0].an || 0) * 12 + (a[0].o.mois || 0)));
  const n = G.reduce((t, g) => t + g.length, 0);
  const bandeau = `<div class="bandeau-doublons"><div><b>${G.length ? pl(G.length, 'doublon possible', 'doublons possibles') : 'Aucun doublon restant'}</b><span>${G.length ? `${pl(n, 'ligne')} identiques le même mois. Supprimez la ligne en trop, ou cliquez sur « Ce n’est pas un doublon ».` : 'Toutes les lignes suspectes ont été vérifiées.'}</span></div><button class="btn" data-act="quitterDoublons">Afficher toutes les opérations</button></div>`;
  if (!G.length) { $('#ops').innerHTML = bandeau; return; }
  const ligne = x => { const o = x.o, sg = signe(o);
    return `<tr data-oid="${o.id}" class="doublon"><td class="doux">${o.date ? dfr(o.date) : (o.mois >= 1 ? MOIS[o.mois - 1] + ' ' + (x.an || '') : '—')}</td><td>${typeOp(o.type)}</td><td>${Deco.cat(o.cat)}</td><td class="nom">${esc(o.lib || '')}</td><td>${CCS().length && o.cc ? `<span class="etiq cc">${esc(nomCC(o.cc))}</span>` : ''}</td>
      <td class="num ${sg > 0 ? 'pos' : ''}">${sg > 0 ? '+' : sg < 0 ? '−' : ''}${fNb.format(num(o.montant))} €</td>
      <td class="actions">${ico('opModifier', 'modifier', 'Modifier', `data-id="${o.id}"`)}${ico('opSupprimer', 'supprimer', 'Supprimer cette ligne', `data-id="${o.id}"`)}</td></tr>`; };
  $('#ops').innerHTML = bandeau + `<div class="defile"><table class="table-doublons"><thead><tr><th>Quand</th><th>Type</th><th>Catégorie</th><th>Libellé</th><th></th><th class="num">Montant</th><th></th></tr></thead>
    ${G.map(g => { const x = g[0]; return `<tbody class="paire-doublon"><tr class="tete-doublon"><td colspan="5"><b>« ${esc(x.o.lib || 'Sans libellé')} »</b> <span class="faible">${x.o.mois >= 1 ? MOIS[x.o.mois - 1] : ''} ${x.an || ''}, ${g.length} fois ${fNb.format(num(x.o.montant))} €</span></td><td></td><td class="actions"><button class="btn petit" data-act="pasDoublon" data-id="${x.o.id}">Ce n’est pas un doublon</button></td></tr>${g.map(ligne).join('')}</tbody>`; }).join('')}
  </table></div>`;
  if (C.cascade && !calme()) { C.cascade = false; document.querySelectorAll('#ops .paire-doublon').forEach((t, i) => { t.style.animationDelay = Math.min(i, 8) * 45 + 'ms'; t.classList.add('cascade-in'); }); }
}
function rendreOps() {
  if (C.vagueBanque) requestAnimationFrame(vagueBanque);
  if (S.filtre.doublons) return rendreDoublons();
  const f = S.filtre, q = Calc.cle(f.q), fm = f.mois == null ? S.mois : f.mois, fa = f.an == null ? S.an : f.an;
  const perdue = x => x.an == null || !(x.o.mois >= 1);
  const tg = f.tag ? Calc.cle(f.tag) : '';
  let L = C.ctx.ops.filter(x => (f.horsRel ? !!x.o.horsReleve : tg ? (x.o.tags || []).some(t => Calc.cle(t) === tg) : (perdue(x) || ((!fm || x.o.mois === fm) && (!fa || x.an === fa))))
    && (!f.type || x.o.type === f.type) && (!f.cat || (f.cat === '(sans)' ? !x.o.cat : x.o.cat === f.cat)) && (!q || Calc.cle(x.o.lib).includes(q) || Calc.cle(x.o.cat).includes(q) || Calc.cle(x.o.note).includes(q) || (x.o.tags || []).some(t => Calc.cle(t).includes(q)) || String(x.o.montant).replace('.', ',').includes(f.q.trim())));
  L = L.slice().reverse();
  const plusieurs = !fm || !fa || !!tg || !!f.horsRel; // plusieurs mois affichés : on les sépare
  if (plusieurs) L.sort((a, b) => ((b.an || 0) * 12 + (b.o.mois || 0)) - ((a.an || 0) * 12 + (a.o.mois || 0)));
  const total = L.reduce((s, x) => s + signe(x.o) * num(x.o.montant), 0);
  // Achats répétés : même mois, même type, même libellé, au moins 3 fois
  const cleGroupe = x => [x.an, x.o.mois, x.o.type, Calc.cle(x.o.lib)].join('|');
  const paquets = new Map(); L.forEach(x => { if (!x.o.lib || x.o.type === 'À venir') return; const k = cleGroupe(x); if (!paquets.has(k)) paquets.set(k, []); paquets.get(k).push(x); });
  if (S.grouper && !q) { // les lignes d'un même paquet se suivent, à la place de la plus récente
    const vus = new Set(), L2 = []; L.forEach(x => { const g = paquets.get(cleGroupe(x)); if (g && g.length >= 3) { if (!vus.has(g)) { vus.add(g); g.forEach(y => L2.push(y)); } } else L2.push(x); }); L = L2; }
  const enteteMois = x => { const G = L.filter(y => y.an === x.an && y.o.mois === x.o.mois);
    return `<tr class="somme"><td colspan="5">${x.o.mois >= 1 ? MOIS[x.o.mois - 1] : 'Sans mois'} ${x.an || ''} <span class="faible" style="font-weight:400">${pl(G.length, 'opération')}</span></td><td class="num">${eur(G.reduce((t, y) => t + signe(y.o) * num(y.o.montant), 0))}</td><td>${x.o.mois >= 1 && x.an ? `<button class="btn petit" data-act="filtreMois" data-m="${x.o.mois}" data-a="${x.an}">Voir ce mois</button>` : ''}</td></tr>`; };
  $('#ops').innerHTML = L.length ? `<div class="defile"><table><thead><tr><th>Quand</th><th>Type</th><th>Catégorie</th><th>Libellé</th><th></th><th class="num">Montant</th><th></th></tr></thead><tbody>
    ${L.map((x, idx) => { const o = x.o, sg = signe(o); const notes = [];
      let groupe = '';
      const kg = cleGroupe(x), G2 = S.grouper && !q ? paquets.get(kg) : null;
      if (G2 && G2.length >= 3) {
        if (G2[0] !== x && !S.ouverts[kg]) return '';
        if (G2[0] === x) { const tot = G2.reduce((t, y) => t + signe(y.o) * num(y.o.montant), 0), cats = [...new Set(G2.map(y => y.o.cat))];
          groupe += `<tr class="paquet" data-kg="${esc(kg)}"><td class="doux">${G2.length} fois</td><td>${typeOp(o.type)}</td><td>${cats.length === 1 ? Deco.cat(cats[0]) : 'plusieurs'}</td><td class="nom"><button type="button" class="lien-lib" data-act="historique" data-l="${esc(o.lib)}" title="Voir l’historique de « ${esc(o.lib)} »"><b>${esc(o.lib)}</b></button></td><td><span class="etiq">moyenne ${eur(Math.abs(tot) / G2.length)}</span></td><td class="num ${tot > 0 ? 'pos' : ''}"><b>${tot > 0 ? '+' : tot < 0 ? '−' : ''}${fNb.format(Math.abs(tot))} €</b></td><td class="actions"><button class="btn petit" data-act="groupe" data-k="${esc(kg)}" aria-expanded="${!!S.ouverts[kg]}">${S.ouverts[kg] ? 'Replier' : 'Détailler'}</button></td></tr>`;
          if (!S.ouverts[kg]) return (plusieurs && (idx === 0 || L[idx - 1].an !== x.an || L[idx - 1].o.mois !== o.mois) ? enteteMois(x) : '') + groupe; }
      }
      if (plusieurs && (idx === 0 || L[idx - 1].an !== x.an || L[idx - 1].o.mois !== o.mois)) groupe = enteteMois(x) + groupe;
      if (CCS().length && (o.cc || o.vers)) notes.push(`<span class="etiq cc">${o.type === 'Virement interne' && o.vers ? esc(nomCC(o.cc)) + ' → ' + esc(nomCC(o.vers)) : esc(nomCC(o.cc))}</span>`);
      if (o.banque) notes.push(`<span class="etiq banque" data-tip="Retrouvée sur le relevé bancaire, débitée le ${dfr(o.banque)}.">Banque ${dfr(o.banque).slice(0, 5)}</span>`);
      else if (S.data.releve && !o.horsReleve && o.date && o.date >= S.data.releve.du && o.date <= S.data.releve.au && sgBanque(o) && (!o.cc || o.cc === 'principal')) notes.push('<span class="etiq attente" data-tip="Absente du dernier relevé importé : pas encore débitée par la banque.">Pas encore débitée</span>');
      if (o.horsReleve) notes.push(`<button type="button" class="etiq horsrel bouton" data-act="horsReleveOk" data-id="${o.id}" data-tip="Comptée ici mais absente du relevé bancaire importé : doublon, montant ou date à vérifier.\nTouchez si c’est normal (espèces, autre banque…) : l’alerte disparaît.">Pas sur le relevé ✕</button>`);
      if (o.auto) notes.push('<span class="etiq" data-tip="Créée automatiquement à la date du prélèvement, au montant prévu.">pointée automatiquement</span>');
      if (x.an == null || !(o.mois >= 1)) notes.push('<span class="etiq ko" data-tip="Mois ou année manquant : cette ligne n’est comptée nulle part.">non comptée</span>');
      if (x.credit) notes.push('<span class="etiq bleu">crédit</span>');
      if (x.rec >= 0) notes.push(`<span class="etiq ok" data-tip="Remplace le montant prévu de la dépense récurrente « ${esc(S.data.recs[x.rec].lib)} » pour ce mois.">récurrente</span>`);
      if (x.rev >= 0) notes.push(`<span class="etiq ok" data-tip="Remplace le montant prévu du revenu récurrent « ${esc(S.data.revs[x.rev].lib)} » pour ce mois.">récurrent</span>`);
      if (o.compte) notes.push(`<span class="etiq">${esc(o.compte)}</span>`);
      (o.tags || []).forEach(t => notes.push(`<button type="button" class="etiq tag bouton" data-act="voirTag" data-t="${esc(t)}" data-tip="Voir toutes les opérations « ${esc(t)} » et leur total">#${esc(t)}</button>`));
      if (o.note) notes.push(`<span class="op-note" title="Note">${esc(o.note)}</span>`);
      if (C.doublons.has(o.id)) notes.push(`<button class="etiq att bouton" data-act="pasDoublon" data-id="${o.id}" data-tip="Même mois, même libellé et même montant qu’une autre ligne.\nCliquez si ce n’est pas un doublon : l’alerte disparaît pour ces lignes.">doublon possible ✕</button>`);
      return groupe + `<tr data-oid="${o.id}" class="${o.type === 'À venir' ? 'avenir' + ((x.an || 0) * 12 + o.mois < Calc.pd(AUJ).y * 12 + Calc.pd(AUJ).m ? ' retard' : '') : ''}${G2 && G2.length >= 3 ? ' membre' : ''}${o.horsReleve ? ' hors-rel' : ''}"><td class="doux">${o.date ? dfr(o.date) : (o.mois >= 1 ? MOIS[o.mois - 1] + ' ' + (x.an || '') : '—')}</td><td>${typeOp(o.type)}</td><td>${Deco.cat(o.cat)}</td><td class="nom">${(catM => o.lib ? `<button type="button" class="lien-lib" data-act="historique" data-l="${esc(o.lib)}" title="Voir l’historique de « ${esc(o.lib)} »">${esc(o.lib)}${catM}</button>` : catM)(MOB() && o.cat ? `<small class="op-cat">${esc(o.cat)}</small>` : '')}</td><td>${notes.join(' ')}</td>
      <td class="num ${sg > 0 ? 'pos' : ''}">${sg > 0 ? '+' : sg < 0 ? '−' : ''}${fNb.format(num(o.montant))} €</td>
      <td class="actions">${o.type === 'À venir' ? `<button class="btn petit" data-act="opPaye" data-id="${o.id}" title="Passer en dépense payée, à la date choisie">Payé</button> ` : ''}${MOB() ? `<button class="ico" data-act="opMenu" data-id="${o.id}" title="Modifier, dupliquer, supprimer" aria-label="Actions de cette opération" aria-haspopup="menu"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>` : ico('opModifier', 'modifier', 'Modifier', `data-id="${o.id}"`) + ico('opCopier', 'copier', 'Dupliquer dans le mois affiché', `data-id="${o.id}"`) + ico('opSupprimer', 'supprimer', 'Supprimer', `data-id="${o.id}"`)}</td></tr>`; }).join('')}
    </tbody><tfoot><tr><td colspan="5">${pl(L.length, 'opération')}, solde des lignes affichées</td><td class="num ${total < 0 ? 'neg' : 'pos'}">${eur(total)}</td><td></td></tr></tfoot></table></div>`
    : !(f.q || f.type || f.cat) && fm ? `<div class="vide vide-mois vide-illu-bloc">${Deco.illu('mois')}
      <b>Aucune opération en ${MOIS[fm - 1].toLowerCase()} ${fa || ''}</b><span>Les dépenses récurrentes se cochent automatiquement quand elles passent. Ajoutez ici vos achats du mois.</span>
      <button class="btn fort" data-act="premiereOp">Saisir la première opération</button></div>`
    : (f.q || f.type || f.cat) ? `<div class="vide vide-illu-bloc">${Deco.illu('recherche')}<b>Aucune opération ne correspond à cette recherche</b><span>${f.cat ? 'Catégorie « ' + esc(f.cat) + ' »' : ''}${fm ? (f.cat ? ', ' : '') + 'en ' + MOIS[fm - 1].toLowerCase() + ' ' + (fa || '') : ''}${f.q ? (f.cat || fm ? ', ' : '') + 'texte « ' + esc(f.q) + ' »' : ''}.</span>${fm ? '<button class="btn petit" data-act="filtreMois" data-m="0" data-a="' + fa + '">Chercher dans tous les mois</button>' : ''}</div>`
    : `<div class="vide">Aucune opération ${f.q || f.type || f.cat ? 'ne correspond à cette recherche' : 'saisie'}${f.cat ? ' dans « ' + esc(f.cat) + ' »' : ''} ${fm ? 'en ' + MOIS[fm - 1] : ''} ${fa || ''}.${fm && (f.q || f.type || f.cat) ? ' <button class="btn petit" data-act="filtreMois" data-m="0" data-a="' + fa + '">Chercher dans tous les mois</button>' : ''}</div>`;
  if (tg) { const T = tousTags().find(t => Calc.cle(t.nom) === tg), tot = L.reduce((t, x) => t + signe(x.o) * num(x.o.montant), 0);
    $('#ops').insertAdjacentHTML('afterbegin', `<div class="bandeau-tag"><div><b>#${esc(T ? T.nom : f.tag)}</b><span>${pl(L.length, 'opération')}, tous mois confondus : <b class="num">${tot < 0 ? '−' : tot > 0 ? '+' : ''}${eur(Math.abs(tot))}</b></span></div><button class="btn petit" data-act="voirTag" data-t="">Retirer le filtre</button></div>`); }
  else if (q && L.length) $('#ops').insertAdjacentHTML('afterbegin', `<div class="bandeau-tag"><div><b>Recherche « ${esc(f.q.trim())} »</b><span>${pl(L.length, 'opération')}${fm ? ' en ' + MOIS[fm - 1].toLowerCase() + ' ' + (fa || '') : fa ? ' en ' + fa : ', tous mois confondus'} : <b class="num">${total < 0 ? '−' : total > 0 ? '+' : ''}${eur(Math.abs(total))}</b></span></div><button class="btn petit" data-act="effacerRecherche">Effacer</button></div>`);
  // Opérations comptées ici mais absentes du relevé bancaire importé : bien visibles, avec un filtre pour les revoir
  { const HR = C.ctx.ops.filter(x => x.o.horsReleve), totHR = HR.reduce((t, x) => t + signe(x.o) * num(x.o.montant), 0), mtHR = `<b class="num">${totHR < 0 ? '−' : totHR > 0 ? '+' : ''}${eur(Math.abs(totHR))}</b>`;
    if (f.horsRel) $('#ops').insertAdjacentHTML('afterbegin', `<div class="bandeau-horsrel"><div><b>${HR.length ? pl(HR.length, 'opération comptée mais absente du relevé', 'opérations comptées mais absentes du relevé') : 'Plus rien à vérifier'}</b><span>${HR.length ? `Tous mois confondus : ${mtHR}. Supprimez une ligne en trop (doublon), corrigez son montant, ou touchez « Pas sur le relevé ✕ » si c’est normal (espèces, autre banque…).` : 'Toutes les lignes signalées ont été vérifiées.'}</span></div><button class="btn petit" data-act="voirHorsReleve" data-off="1">Retirer le filtre</button></div>`);
    else if (HR.length && !tg) $('#ops').insertAdjacentHTML('afterbegin', `<div class="bandeau-horsrel"><div><b>${pl(HR.length, 'opération comptée mais pas sur le relevé', 'opérations comptées mais pas sur le relevé')}</b><span>Elles comptent dans vos calculs (${mtHR}) alors que la banque ne les a pas débitées : doublon, montant ou date à vérifier.</span></div><button class="btn petit" data-act="voirHorsReleve">Les voir</button></div>`); }
  if (C.cascade) { C.cascade = false; if (!calme()) [...document.querySelectorAll('#ops tbody tr')].slice(0, 14).forEach((tr, k) => { tr.style.setProperty('--k', k); tr.classList.add('cascade'); }); }
  if (C.deplie) { const p = [...document.querySelectorAll('#ops tr.paquet')].find(t => t.dataset.kg === C.deplie); C.deplie = null; let tr = p && p.nextElementSibling, k = 0;
    if (!calme()) while (tr && tr.classList.contains('membre')) { tr.style.setProperty('--k', k++); tr.classList.add('deplie'); tr = tr.nextElementSibling; } }
  if (C.nouvelle) { // nouvelle opération : sa ligne arrive avec un rebond (ou le groupe qui la contient)
    const id = C.nouvelle === 'derniere' ? (S.data.ops[S.data.ops.length - 1] || {}).id : C.nouvelle; C.nouvelle = null;
    let tr = document.querySelector(`#ops tr[data-oid="${id}"]`);
    if (!tr) { const x = L.find(y => y.o.id === id); if (x) tr = [...document.querySelectorAll('#ops tr.paquet')].find(t => t.dataset.kg === cleGroupe(x)); }
    if (tr) { tr.classList.add('nouvelle'); tr.scrollIntoView({ block: 'nearest' }); }
  }
  if (C.flash) { const tr = document.querySelector(`#ops tr[data-oid="${C.flash}"]`); C.flash = null; if (tr) { tr.classList.add('vient-paye'); tr.scrollIntoView({ block: 'nearest' }); } }
}
// Budget de la catégorie choisie : le montant restant défile vers le bas jusqu'à ce qu'il restera après la dépense
const jouer = t => { if (S.data && S.data.sons !== false) Deco.son(t); };
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOB = () => document.documentElement.classList.contains('mobile'); // version téléphone (classe posée par mobile-apres.js)
const jaugeHTML = id => `<div class="jauge-saisie" id="${id}" hidden aria-live="polite"><div class="jl"><span class="j-nom"></span><b class="num j-val"></b></div><div class="barre"><i class="j-bar"></i><i class="j-part"></i></div><small class="j-sub"></small></div>`;
// La jauge montre ce qu'il reste ; la part hachurée est ce que la dépense en cours de saisie va consommer
function jaugeBudget(c, montant, box) {
  box = box || $('#s_budget'); if (!box) return;
  if (!c) { box.hidden = true; box._cat = null; return; }
  const q = k => box.querySelector(k), val = q('.j-val'), bar = q('.j-bar'), part = q('.j-part'), nouvelle = box._cat !== c.nom, cible = c.dispo - montant;
  const depart = nouvelle ? c.budget : (typeof val._v === 'number' ? val._v : cible);
  box._cat = c.nom; box.hidden = false;
  q('.j-nom').textContent = 'Budget ' + c.nom;
  q('.j-sub').textContent = cible < -0.005 ? 'budget de ' + eur0(c.budget) + ' dépassé' + (montant ? ' avec cette dépense' : '') : (montant ? 'restera après cette dépense' : 'restant ce mois-ci') + ' sur ' + eur0(c.budget);
  box.classList.toggle('depasse', cible < -0.005);
  const pc = v => Math.max(0, Math.min(100, v / c.budget * 100));
  if (nouvelle) { bar.style.transition = 'none'; bar.style.width = '100%'; part.style.transition = 'none'; part.style.width = '0%'; part.style.left = '100%'; void bar.offsetWidth; bar.style.transition = part.style.transition = ''; box.classList.remove('arrivee'); void box.offsetWidth; box.classList.add('arrivee'); }
  bar.style.width = pc(cible).toFixed(1) + '%';
  part.style.left = pc(cible).toFixed(1) + '%'; part.style.width = Math.max(0, pc(c.dispo) - pc(cible)).toFixed(1) + '%';
  cancelAnimationFrame(box._raf);
  if (calme()) { val._v = cible; val.textContent = eur(cible); return; }
  const t0 = performance.now(), duree = nouvelle ? 900 : 450;
  const pas = t => { const p = Math.max(0, Math.min(1, (t - t0) / duree)), e = 1 - Math.pow(1 - p, 3), v = depart + (cible - depart) * e;
    val._v = v; val.textContent = eur(v); if (p < 1) box._raf = requestAnimationFrame(pas); };
  box._raf = requestAnimationFrame(pas);
}
function liaisonSaisie() {
  const sug = suggestions();
  const type = $('#s_type'), lib = $('#s_lib'), cat = $('#s_cat'), ind = $('#s_indice');
  const maj = () => {
    $('#s_compte_l').hidden = !(type.value === 'Épargne' || type.value === 'Retrait épargne');
    if ($('#s_vers_l')) { $('#s_vers_l').hidden = type.value !== 'Virement interne'; }
    const k = C.ctx.k(lib.value); let t = '';
    if (type.value === 'Dépense' || type.value === 'Épargne') { const i = C.ctx.recIdx.get(k); if (i != null) t = `Reconnu : dépense récurrente « ${S.data.recs[i].lib} ». Elle sera marquée automatiquement ce mois-ci, à la place du montant prévu (${eur(S.data.recs[i].montant)}).`; }
    if (type.value === 'Revenu') { const i = C.ctx.revIdx.get(k); if (i != null) t = `Reconnu : revenu récurrent « ${S.data.revs[i].lib} ». Il sera marqué automatiquement ce mois-ci, à la place du montant prévu (${eur(S.data.revs[i].montant)}).`; }
    if (type.value === 'À venir') t = 'Dépense pas encore payée : elle est déjà déduite du reste à vivre. Cliquez sur « Payé » quand elle passe sur votre compte.';
    if (type.value === 'Virement interne') t = 'Argent déplacé entre vos comptes : n’est compté ni en revenu ni en dépense.';
    jaugeBudget(type.value === 'Dépense' || type.value === 'À venir' ? C.M.cats.find(c => c.nom === cat.value && c.budget > 0) : null, lireNombre($('#s_montant').value) || 0);
    ind.textContent = t;
  };
  // Catégorie devinée pendant la frappe : la plus fréquente pour ce libellé (ou un libellé qui commence pareil),
  // sans jamais remplacer un choix fait à la main.
  const freq = new Map();
  S.data.ops.forEach(o => { if (!o.lib || !o.cat || o.type === 'Virement interne') return; const k = Calc.cle(o.lib); const f = freq.get(k) || new Map(); const kk = o.type + '|' + o.cat; f.set(kk, (f.get(kk) || 0) + 1); freq.set(k, f); });
  const meilleur = k => { const f = freq.get(k); if (!f) { const s = sug.get(k); return s && (s.cat || s.type === 'Revenu') ? s : null; } let b = '', n = 0; f.forEach((v, kk) => { if (v > n) { n = v; b = kk; } }); const [t, c] = b.split('|'); return { type: t, cat: c }; };
  const deviner = txt => { const k = Calc.cle(txt); if (k.length < 3) return null;
    let r = meilleur(k); if (r) return r;
    let court = null; [...freq.keys(), ...sug.keys()].forEach(kk => { if (kk.startsWith(k) && (!court || kk.length < court.length)) court = kk; }); if (court) return meilleur(court);
    const c = Releve.devinerCat(txt, -1, S.data.ops); return c ? { type: null, cat: c } : null; };
  const appliquer = s => {
    if (!s) return;
    if (s.type && !type.dataset.manuel && type.value !== s.type && ['Dépense', 'Revenu', 'Remboursement', 'À venir', 'Épargne'].includes(s.type) && !(type.value === 'À venir' && s.type === 'Dépense')) type.value = s.type;
    if (s.cat && !cat.dataset.manuel && C.ctx.cats.has(norm(s.cat))) { const v = C.ctx.cats.get(norm(s.cat)).nom; if (cat.value !== v) { cat.value = v; cat.classList.remove('devinee'); void cat.offsetWidth; cat.classList.add('devinee'); } }
  };
  let attente = 0;
  lib.addEventListener('input', () => { clearTimeout(attente); attente = setTimeout(() => { appliquer(deviner(lib.value)); maj(); }, 180); maj(); });
  lib.addEventListener('change', () => { appliquer(deviner(lib.value)); maj(); });
  type.addEventListener('change', () => { type.dataset.manuel = '1'; maj(); });
  cat.addEventListener('change', () => { cat.dataset.manuel = '1'; cat.classList.remove('devinee'); maj(); });
  $('#s_montant').addEventListener('input', maj);
  $('#saisie').addEventListener('submit', e => {
    e.preventDefault();
    const m = lireNombre($('#s_montant').value);
    if (m == null || Number.isNaN(m)) { ind.textContent = 'Indiquez un montant.'; $('#s_montant').focus(); return; }
    const date = $('#s_date').value;
    const o = { id: nid('o'), mois: S.mois, annee: S.an, date, type: type.value, cat: cat.value, lib: lib.value.trim(), montant: m, compte: $('#s_compte_l').hidden ? '' : $('#s_compte').value, ...(($('#s_cc') && $('#s_cc').value !== 'principal') ? { cc: $('#s_cc').value } : {}), ...(($('#s_vers_l') && !$('#s_vers_l').hidden && $('#s_vers').value !== ($('#s_cc') ? $('#s_cc').value : 'principal')) ? { vers: $('#s_vers').value } : {}), remplace: '' };
    if (date) { const p = Calc.pd(date); o.mois = p.m; o.annee = p.y; }
    { const n = $('#s_note') ? $('#s_note').value.trim() : '', tg = $('#s_tags') ? lireTags($('#s_tags').value) : undefined; if (n) o.note = n; if (tg) o.tags = tg; }
    const cl = Calc.cle(o.lib), ir = (o.type === 'Dépense' || o.type === 'Épargne') ? C.ctx.recIdx.get(cl) : null, iv = o.type === 'Revenu' ? C.ctx.revIdx.get(cl) : null;
    const msg = ir != null ? `Reconnu : « ${S.data.recs[ir].lib} » marqué payé pour ${MOIS[o.mois - 1]} ${o.annee}` : iv != null ? `Reconnu : « ${S.data.revs[iv].lib} » marqué reçu pour ${MOIS[o.mois - 1]} ${o.annee}` : `Opération ajoutée en ${MOIS[o.mois - 1]} ${o.annee}`;
    C.nouvelle = o.id; jouer('piece'); if ($('#s_cc')) C.dernierCC = $('#s_cc').value;
    modifier(msg, () => S.data.ops.push(neuve(o)));
    const bt = $('#saisie button.fort');
    if (bt && !calme()) { bt.classList.add('ajoutee'); bt.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>Ajoutée'; setTimeout(() => { if (bt.isConnected) { bt.classList.remove('ajoutee'); bt.textContent = 'Ajouter'; } }, 1300); }
    delete type.dataset.manuel; delete cat.dataset.manuel; cat.classList.remove('devinee');
    $('#s_lib').focus();
  });
  $('#f_type').addEventListener('change', e => { S.filtre.type = e.target.value; S.filtre.doublons = false; C.cascade = true; rendreOps(); });
  $('#f_cat').addEventListener('change', e => { S.filtre.cat = e.target.value; S.filtre.doublons = false; C.cascade = true; rendreOps(); });
  $('#f_mois').addEventListener('change', e => { S.filtre.mois = Number(e.target.value); S.filtre.doublons = false; C.cascade = true; rendreOps(); });
  $('#f_an').addEventListener('change', e => { S.filtre.an = Number(e.target.value); S.filtre.doublons = false; C.cascade = true; rendreOps(); });
  $('#f_q').addEventListener('input', e => { S.filtre.q = e.target.value; S.filtre.doublons = false; rendreOps(); });
}
function dialogueOp(o, titre, nouveau) {
  const sug = [...suggestions().values()].map(x => x.lib);
  formulaire(titre, [
    { k: 'type', label: 'Type', type: 'select', options: TYPES },
    { k: 'montant', label: 'Montant (€)', type: 'nombre', requis: true },
    { k: 'lib', label: 'Libellé', liste: sug },
    { k: 'cat', label: 'Catégorie', type: 'select', options: optsCat(o.cat) },
    { k: 'date', label: 'Date (facultatif)', type: 'date' },
    { k: 'compte', label: 'Compte d’épargne', type: 'select', options: [['', '—']].concat(S.data.comptes.map(c => [c.nom, c.nom])), aide: 'Pour les types Épargne et Retrait épargne.' },
    ...(CCS().length ? [{ k: 'cc', label: 'Compte courant', type: 'select', options: optsCC() }, { k: 'vers', label: 'Vers le compte (virement interne)', type: 'select', options: [['', '—']].concat(optsCC()) }] : []),
    { k: 'mois', label: 'Mois', type: 'select', options: MOIS.map((m, i) => [i + 1, m]) },
    { k: 'annee', label: 'Année', type: 'nombre', requis: true },
    { k: 'remplace', label: 'Remplace la dépense récurrente (facultatif)', type: 'select', large: true, options: [['', 'Automatique, d’après le libellé']].concat(S.data.recs.map(r => [r.lib, r.lib])) },
    { k: 'note', label: 'Note (facultatif)', large: true, aide: 'Ex. cadeau anniversaire de Léa. Retrouvée par la recherche.' },
    { k: 'tags', label: 'Étiquettes (facultatif)', large: true, liste: tousTags().map(t => t.nom), aide: 'Séparées par des virgules, ex. vacances 2027, Noël. Le total de chaque étiquette est dans Opérations.' },
  ], Object.assign({}, o, { cc: o.cc || 'principal', vers: o.vers || '', note: o.note || '', tags: (o.tags || []).join(', ') }), v => {
    v.mois = Number(v.mois); v.annee = Math.round(v.annee);
    v.note = String(v.note || '').trim() || undefined; v.tags = lireTags(v.tags);
    if ('cc' in v) { if (v.cc === 'principal') v.cc = ''; if (v.type !== 'Virement interne' || v.vers === (v.cc || 'principal')) v.vers = ''; }
    if (v.annee < 2000 || v.annee > 2100) return 'Année : indiquez une année valide.';
    if (nouveau) { C.nouvelle = 'derniere'; jouer('piece'); }
    modifier(nouveau ? 'Opération ajoutée' : 'Opération modifiée', () => { if (nouveau) S.data.ops.push(neuve(Object.assign({ id: nid('o') }, v))); else Object.assign(S.data.ops.find(x => x.id === o.id), v); });
  }, { liaison: form => {
    const f = k => form.querySelector('#f_' + k);
    f('date').addEventListener('change', e => { if (e.target.value) { const p = Calc.pd(e.target.value); f('mois').value = p.m; f('annee').value = p.y; } });
    form.querySelector('.grille').insertAdjacentHTML('afterend', jaugeHTML('d_budget'));
    const box = form.querySelector('#d_budget');
    const maj = () => {
      const t = f('type').value, an = Math.round(lireNombre(f('annee').value) || 0), m = Number(f('mois').value);
      if (!(t === 'Dépense' || t === 'À venir') || an < 2000 || an > 2100) return jaugeBudget(null, 0, box);
      const c = Calc.annee(C.ctx, an, AUJ).mois[m - 1].cats.find(x => x.nom === f('cat').value && x.budget > 0);
      if (!c) return jaugeBudget(null, 0, box);
      let dispo = c.dispo; // en modification, l'ancien montant de l'opération est rendu au budget
      if (!nouveau && o.id && o.cat === c.nom && (o.type === 'Dépense' || o.type === 'À venir') && Number(o.mois) === m && Number(o.annee) === an) dispo += num(o.montant);
      jaugeBudget({ nom: c.nom, budget: c.budget, dispo }, lireNombre(f('montant').value) || 0, box);
    };
    ['type', 'cat', 'mois', 'annee', 'montant'].forEach(k => { f(k).addEventListener('input', maj); f(k).addEventListener('change', maj); });
    maj();
  } });
}

// ---------- Récurrentes ----------
function tableRec(liste, g, etats, genre) {
  const dep = genre === 'rec', vis = moisVisibles(S.an); // pas de colonne avant le début du suivi
  const tot = Array(12).fill(0); g.forEach(x => x.v.forEach((v, i) => tot[i] += v));
  const tete = `<thead><tr><th>Libellé</th><th class="num">Prévu</th><th>${MOIS[S.mois - 1]}</th>${MOIS.map((m, i) => vis.includes(i + 1) ? `<th class="num"${i + 1 === S.mois ? ' style="color:var(--texte)"' : ''}>${court(i + 1)}</th>` : '').join('')}<th class="num">Année</th><th class="fige"></th></tr></thead>`;
  const jourTxt = r => r.jour ? (r.jourFin ? `du ${r.jour} au ${r.jourFin}` : `le ${r.jour}`) : '';
  const ligne = i => { const r = liste[i], e = etats[i];
    const etat = e.etat === 'paye' ? '<span class="etiq ok">Payé</span>' : e.etat === 'recu' ? '<span class="etiq ok">Reçu</span>'
      : e.etat === 'apasser' ? `<button class="btn petit" data-act="pointerRec" data-i="${i}">Payé</button>` : e.etat === 'attente' ? `<button class="btn petit" data-act="pointerRev" data-i="${i}">Marquer reçu</button>` : '';
    return `<tr data-${genre}="${i}" class="${r.actif ? '' : 'inactif'}"><td class="nom">${esc(r.lib)}${r.actif ? '' : ' <span class="etiq">inactif</span>'}${dep && C.Y.recCredit[i] ? ' <span class="etiq bleu">crédit</span>' : ''}${r.jour ? ` <span class="etiq etiq-jour" data-tip="Marquée automatiquement le ${r.jour} de chaque mois">auto le ${r.jour}</span>` : ''}${r.debut || r.fin ? ` <span class="etiq" data-tip="Montant prévu compté ${r.debut ? 'à partir de ' + MOIS[Number(r.debut.slice(5, 7)) - 1].toLowerCase() + ' ' + r.debut.slice(0, 4) : ''}${r.fin ? ' jusqu’à ' + MOIS[Number(r.fin.slice(5, 7)) - 1].toLowerCase() + ' ' + r.fin.slice(0, 4) : ''}">${r.fin ? 'fin ' + r.fin.slice(5, 7) + '/' + r.fin.slice(0, 4) : 'dès ' + r.debut.slice(5, 7) + '/' + r.debut.slice(0, 4)}</span>` : ''}${r.cat ? `<br><span class="faible">${esc(r.cat)}</span>` : ''}${MOB() ? `<span class="rec-jour">${jourTxt(r) ? (dep ? 'Prélevé ' : 'Reçu ') + jourTxt(r) : dep ? 'Jour de prélèvement non défini' : 'Jour de réception non défini'}</span>` : ''}</td><td class="num">${nbc(r.montant)}</td><td>${etat}</td>
    ${g[i].v.map((v, k) => { if (!vis.includes(k + 1)) return ''; const cl = ['num', 'clic']; if (g[i].saisi[k] && !g[i].force[k]) cl.push('saisi'); if (g[i].force[k]) cl.push('force'); if (Math.abs(v - g[i].prevu[k]) > 0.005) cl.push('ecart');
      return `<td class="${cl.join(' ')}" data-act="forcer" data-g="${genre}" data-i="${i}" data-m="${k + 1}" data-tip="${esc(r.lib)} — ${MOIS[k]} ${S.an} : ${eur(v)}\n${g[i].force[k] ? 'Montant fixé à la main' : g[i].saisi[k] ? 'Saisi dans Opérations' : 'Montant prévu'}\nCliquez pour fixer ce mois">${nbc(v)}</td>`; }).join('')}
    <td class="num"><b>${nbc(g[i].v.reduce((a, b) => a + b, 0))}</b></td>
    <td class="actions fige">${ico(genre + 'Modifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico(genre + 'Supprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</td></tr>`; };
  const idx = liste.map((_, i) => i), actifs = idx.filter(i => liste[i].actif), inactifs = idx.filter(i => !liste[i].actif);
  const principal = `<div class="defile"><table class="serre">${tete}<tbody>${actifs.map(ligne).join('')}</tbody><tfoot><tr><td>Total</td><td class="num">${nbc(liste.reduce((s, r) => s + (r.actif ? num(r.montant) : 0), 0))}</td><td></td>${tot.map((v, k) => vis.includes(k + 1) ? `<td class="num">${nbc(v)}</td>` : '').join('')}<td class="num">${nbc(tot.reduce((a, b) => a + b, 0))}</td><td class="fige"></td></tr></tfoot></table></div>`;
  if (!inactifs.length) return principal;
  const ouv = C.inactOuv && C.inactOuv[genre];
  return principal + `<details class="rec-inactives" data-g="${genre}"${ouv ? ' open' : ''}><summary>${dep ? 'Inactives' : 'Inactifs'} (${inactifs.length})</summary><div class="defile"><table class="serre">${tete}<tbody>${inactifs.map(ligne).join('')}</tbody></table></div></details>`;
}
RENDUS.recurrentes = () => `<div class="entete"><div><h1>Récurrentes</h1><p class="faible">Vert : déjà saisi ce mois-ci. Jaune : montant différent du prévu.</p></div></div>
  <section class="bloc"><div class="titre"><div><h2>Dépenses récurrentes</h2><p>Reste à payer en ${titreMois()} : <b class="num">${eur(C.M.resteAPayer)}</b></p></div><div class="outils"><button class="btn" data-act="autoTout">Jours de prélèvement…</button><button class="btn fort" data-act="recAjouter">Ajouter une dépense récurrente</button></div></div>
    ${C.hab.length ? `<div class="verdict info" style="margin:0 0 12px;display:block"><b>Dépenses qui reviennent sans être dans vos récurrentes</b><div class="liste-simple">${C.hab.map(h => `<div><span>${esc(h.lib)} <span class="faible">vue ${h.nbMois} mois, dernier montant ${eur(h.dernier)}</span></span><span class="outils"><button class="btn petit" data-act="habAjouter" data-k="${h.cle}">Ajouter aux récurrentes</button><button class="btn petit" data-act="habIgnorer" data-k="${h.cle}">Ignorer</button></span></div>`).join('')}</div></div>` : ''}
    ${S.data.recs.length ? tableRec(S.data.recs, C.Y.gRec, C.M.recs, 'rec') : '<div class="vide">Ajoutez votre loyer, vos abonnements, vos assurances…</div>'}</section>
  <section class="bloc"><div class="titre"><h2>Revenus récurrents</h2><button class="btn fort" data-act="revAjouter">Ajouter un revenu récurrent</button></div>
    ${S.data.revs.length ? tableRec(S.data.revs, C.Y.gRev, C.M.revs, 'rev') : '<div class="vide">Ajoutez votre salaire, vos aides, un loyer perçu…</div>'}</section>`;

// Jours de prélèvement : déduits des opérations datées des derniers mois ; quand la date varie, une fenêtre (du 2 au 3)
function joursDetectes() {
  const t = Calc.pd(AUJ), lim = t.y * 12 + t.m - 4, out = [];
  S.data.recs.forEach((r, i) => {
    if (!r.actif || Calc.estEpargne(r.cat)) return;
    const L = C.ctx.ops.filter(x => x.rec === i && x.o.type === 'Dépense' && x.an * 12 + x.o.mois >= lim), parMois = {};
    L.forEach(x => { const k = x.an + '-' + x.o.mois; parMois[k] = (parMois[k] || 0) + 1; });
    if (Object.values(parMois).some(n => n > 1)) return; // plusieurs achats par mois : pas un prélèvement
    const d = L.filter(x => x.o.date).map(x => Calc.pd(x.o.date)); if (!d.length) return;
    const jours = d.map(p => p.d), a = Math.min(...jours), b = Math.max(...jours); if (b - a > 6) return;
    const weekEnd = d.some(p => [0, 6].includes(new Date(p.y, p.m - 1, p.d).getDay()));
    out.push({ i, r, a, b, carte: weekEnd || /apple|spotify|netflix|amazon|paypal|psplus|playstation|google/i.test(r.lib), dates: d.map(p => `${p.d}/${String(p.m).padStart(2, '0')}`) });
  });
  return out;
}
// « À venir » de mois passés jamais pointés : payée (avec la date réelle) ou supprimée, ligne par ligne
function vieuxAvenir() { const t = Calc.pd(AUJ), courant = t.y * 12 + t.m; return S.data.ops.filter(o => o.type === 'À venir' && (o.annee || 0) > 0 && o.annee * 12 + o.mois < courant); }
// Toute la carte d'une alerte est cliquable : même effet que son premier bouton (Voir, Régler…)
document.addEventListener('click', e => { const li = e.target.closest('#panneau-alertes li.al.cliquable'); if (!li || e.target.closest('button, a, input')) return;
  const b = li.querySelector('.al-act button:not([data-act=alerteVue])'); if (b) b.click(); });
// Amène à un élément précis : ouvre la section ou la tuile repliée qui le contient, le fait défiler à l'écran et le fait briller
function cibler(sel, essai = 0) {
  requestAnimationFrame(() => {
    let el = document.querySelector('#vue ' + sel);
    if (!el) return essai < 6 ? setTimeout(() => cibler(sel, essai + 1), 120) : null;
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!d.open) d.open = true;
    const dc = el.querySelector && el.querySelector('details.cats-det'); if (dc) dc.open = true; // téléphone : la liste des catégories est repliée
    const t = el.closest('[data-tuile]'); if (t && window.mcOuvrirTuile) window.mcOuvrirTuile(t.dataset.tuile);
    setTimeout(() => { el = document.querySelector('#vue ' + sel) || el; // la page a pu être redessinée en ouvrant la section
      el.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' });
      el.classList.remove('cible-flash'); void el.offsetWidth; el.classList.add('cible-flash');
      setTimeout(() => el.classList.remove('cible-flash'), 2600);
    }, 250);
  });
}
// Un « À venir » passé en « Dépense » à une date de paiement. S'il correspond à une récurrente ou à une échéance de crédit, il garde son mois
// d'origine (c'est l'échéance de CE mois qui est payée, même débitée le mois suivant : sinon elle compterait deux fois) ; seule la date change.
// Une dépense ponctuelle suit, elle, la date du paiement.
function lieAEcheance(o) { const k = Calc.cle(o.remplace || o.lib); return !!k && (S.data.recs.some(r => Calc.cle(r.lib) === k) || (S.data.credits || []).some(c => Calc.cle(c.nom) === k)); }
function passerEnPaye(o, d) {
  o.type = 'Dépense'; o.date = d || '';
  if (d && !lieAEcheance(o)) { const p = Calc.pd(d); o.mois = p.m; o.annee = p.y; }
}
function dialogueVieuxAvenir() {
  const L = vieuxAvenir(); if (!L.length) return toast('Aucune opération « à venir » en retard.');
  const dlg = $('#dlg'); dlg.classList.remove('large-lot');
  const ligne = o => `<div class="va" data-id="${o.id}"><span class="va-nom"><b>${esc(o.lib || 'Sans libellé')}</b><small class="faible">${MOIS[o.mois - 1]} ${o.annee}</small></span><span class="num">${eur(num(o.montant))}</span>
    <span class="va-act"><button type="button" class="btn petit fort" data-x="payee">Payée</button><button type="button" class="btn petit" data-x="suppr">Supprimer</button></span></div>`;
  dlg.innerHTML = `<form method="dialog" class="va-dlg"><h2>« À venir » en retard</h2><p class="texte">Ces opérations datent d’un mois passé et sont toujours déduites de votre solde. Si elles ont été débitées, marquez-les payées avec la vraie date ; sinon, supprimez-les.</p>
    <div class="va-liste">${L.map(ligne).join('')}</div>
    <div class="pied"><button type="button" class="btn" data-x="tout">Tout supprimer</button><button type="submit" class="btn fort">Fermer</button></div></form>`;
  dlg.showModal(); sansHalo(dlg);
  const retirer = id => { const el = dlg.querySelector(`.va[data-id="${id}"]`); if (el) el.remove(); if (!dlg.querySelector('.va')) dlg.close(); };
  dlg.querySelector('.va-liste').addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'), r = b && b.closest('.va'); if (!r) return;
    const o = S.data.ops.find(x => x.id === r.dataset.id); if (!o) return retirer(r.dataset.id);
    if (b.dataset.x === 'suppr') { modifier(`« ${o.lib} » supprimée`, () => { S.data.ops = S.data.ops.filter(x => x.id !== o.id); }); return retirer(o.id); }
    const om = { montant: num(o.montant) }, d = await choisirDatePaiement(b, `${o.lib || 'Dépense'} : payée le…`, om); if (d == null) return; jouer('caisse');
    modifier(`« ${o.lib} » payée${d ? ' le ' + dfr(d) : ''}`, () => { passerEnPaye(o, d); o.montant = om.montant; o.cree = Date.now(); });
    retirer(o.id);
  });
  dlg.querySelector('[data-x=tout]').onclick = () => { const ids = new Set([...dlg.querySelectorAll('.va')].map(x => x.dataset.id)); if (!ids.size) return dlg.close();
    modifier(`${pl(ids.size, 'opération « à venir » supprimée', 'opérations « à venir » supprimées')}`, () => { S.data.ops = S.data.ops.filter(x => !ids.has(x.id)); }); dlg.close(); };
}
// Bilan de santé : tout ce qui peut fausser les chiffres, vérifié d'un coup, avec de quoi corriger
function bilanSante() {
  const t = Calc.pd(AUJ), L = [], jours = d => Math.round((Date.parse(AUJ) - Date.parse(d)) / 864e5);
  const K = C.compte, age = K && K.ref ? jours(K.ref) : null;
  L.push(!K ? { ok: false, t: 'Solde du compte', d: 'Aucun solde saisi : le solde affiché ne peut pas suivre votre banque.', a: 'solde', l: 'Saisir le solde' }
    : age > 10 ? { ok: false, t: 'Solde du compte', d: `Mis à jour il y a ${age} jours. Recopiez celui de votre banque, ou importez un relevé.`, a: 'solde', l: 'Mettre à jour' }
    : { ok: true, t: 'Solde du compte', d: age ? `Mis à jour il y a ${pl(age, 'jour')}.` : 'Mis à jour aujourd’hui.' });
  const va = vieuxAvenir();
  L.push(va.length ? { ok: false, t: '« À venir » en retard', d: `${pl(va.length, 'opération')} d’un mois passé, toujours déduite${va.length > 1 ? 's' : ''} du solde.`, a: 'vieuxAvenir', l: 'Régler' } : { ok: true, t: '« À venir » en retard', d: 'Aucun.' });
  const sansJour = S.data.recs.filter(r => r.actif !== false && !(r.jour >= 1) && num(r.montant) > 0 && !Calc.estEpargne(r.cat) && !(r.fin && r.fin < AUJ));
  L.push(sansJour.length ? { ok: false, t: 'Jours de prélèvement', d: `Sans jour : ${sansJour.slice(0, 3).map(r => r.lib).join(', ')}${sansJour.length > 3 ? ` et ${sansJour.length - 3} autre${sansJour.length > 4 ? 's' : ''}` : ''}. Sans jour fixe, elles ne sont pas ajoutées automatiquement.`, a: 'autoTout', l: 'Définir' } : { ok: true, t: 'Jours de prélèvement', d: 'Toutes les récurrentes ont un jour.' });
  const lim = (t.y * 12 + t.m) - 3, sansCat = S.data.ops.filter(o => o.type === 'Dépense' && !o.cat && (o.annee || 0) * 12 + o.mois > lim);
  L.push(sansCat.length ? { ok: false, t: 'Catégories', d: `${pl(sansCat.length, 'dépense')} sans catégorie sur les 3 derniers mois : elles manquent aux budgets.`, a: 'santeSansCat', l: 'Voir' } : { ok: true, t: 'Catégories', d: 'Toutes les dépenses récentes ont une catégorie.' });
  const finies = C.cred ? C.cred.liste.filter(r => r.statut === 'Terminé').map(r => ({ r, rec: S.data.recs.find(x => Calc.cle(x.lib) === Calc.cle(r.c.nom) && x.actif !== false && !(x.fin && x.fin < AUJ)) })).filter(x => x.rec) : [];
  L.push(finies.length ? { ok: false, t: 'Crédits terminés', d: `${finies.map(x => x.rec.lib).join(', ')} : remboursé, mais la mensualité est toujours prévue.`, a: 'santeFinCredits', l: 'Arrêter' } : { ok: true, t: 'Crédits terminés', d: 'Aucune mensualité en trop.' });
  const cp = creditsPossibles();
  L.push(cp.length ? { ok: false, t: 'Crédits non déclarés', d: `${cp.slice(0, 2).map(x => x.lib).join(', ')} ressemble${cp.length > 1 ? 'nt' : ''} à un paiement en plusieurs fois.`, a: 'santeVue', v: 'credits', s: '.credits-possibles', l: 'Voir' } : { ok: true, t: 'Crédits non déclarés', d: 'Aucun.' });
  const nd = C.doublons ? C.doublons.size : 0;
  L.push(nd ? { ok: false, t: 'Doublons', d: `${pl(nd, 'opération')} en double possible.`, a: 'santeDoublons', l: 'Voir' } : { ok: true, t: 'Doublons', d: 'Aucun.' });
  const G = groupesLibelles();
  L.push(G.length ? { ok: false, t: 'Libellés', d: `${pl(G.length, 'nom')} écrit${G.length > 1 ? 's' : ''} de plusieurs façons.`, a: 'santeVue', v: 'parametres', s: '.bloc.libelles', l: 'Regrouper' } : { ok: true, t: 'Libellés', d: 'Aucun en double.' });
  return L;
}
function dialogueSante() {
  const L = bilanSante(), ko = L.filter(x => !x.ok).length, dlg = $('#dlg'); dlg.classList.remove('large-lot');
  dlg.innerHTML = `<form method="dialog" class="sante-dlg"><h2>Bilan de santé</h2><p class="texte">${ko ? `${pl(ko, 'point')} à corriger pour des chiffres justes.` : 'Tout est en ordre : vos chiffres sont fiables.'}</p>
    <ul class="sante">${L.map((x, k) => `<li class="${x.ok ? 'ok' : 'ko'}"><i aria-hidden="true">${x.ok ? '✓' : '!'}</i><span><b>${esc(x.t)}</b><small>${esc(x.d)}</small></span>${x.ok ? '' : `<button type="button" class="btn petit" data-k="${k}">${x.l}</button>`}</li>`).join('')}</ul>
    <div class="pied"><button type="submit" class="btn fort">Fermer</button></div></form>`;
  dlg.showModal(); sansHalo(dlg);
  dlg.querySelector('.sante').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; const x = L[b.dataset.k]; dlg.close(); setTimeout(() => ACT[x.a]({ v: x.v, s: x.s }), 50); });
}
function dialogueJours() {
  const L = joursDetectes();
  if (!L.length) return formulaire('Jours de prélèvement', [], {}, () => {}, { ok: 'Fermer', texte: 'Je n’ai pas trouvé assez d’opérations datées pour deviner les jours. Ouvrez une dépense récurrente (crayon) pour indiquer son jour, ou sa fenêtre s’il varie.' });
  const dlg = $('#dlg'); dlg.classList.remove('large-lot');
  dlg.innerHTML = `<form method="dialog" class="jours-dlg"><h2>Jours de prélèvement</h2><p class="texte">Déduits de vos derniers mois. Quand la date varie, l’application retient une fenêtre. Un prélèvement qui tombe un week-end est attendu le lundi.</p>
    <div class="jours-liste">${L.map((x, k) => `<div class="jl" data-k="${k}"><label class="jl-nom"><input type="checkbox" checked><span><b>${esc(x.r.lib)}</b> <span class="faible num">${eur(num(x.r.montant))}</span><small>passé le ${x.dates.join(', ')}</small></span></label>
      <span class="jl-fen">du <input type="number" min="1" max="31" value="${x.a}" class="jl-a"> au <input type="number" min="1" max="31" value="${x.b}" class="jl-b"></span>
      <select class="jl-mode"><option value="auto">Ajouter automatiquement</option><option value="rappel">Me prévenir</option></select>
      <label class="jl-carte"><input type="checkbox"${x.carte ? ' checked' : ''}> carte</label></div>`).join('')}</div>
    <p class="faible">« Ajouter automatiquement » : la dépense est ajoutée en « à venir » le premier jour, puis vous la marquez payée à la date réelle. « Me prévenir » : elle apparaît seulement dans « À pointer ». Si rien n’est passé à la fin de la fenêtre, une alerte vous prévient.</p>
    <div class="pied"><button type="button" class="btn" data-x="annuler">Annuler</button><button type="submit" class="btn fort">Enregistrer</button></div></form>`;
  dlg.showModal(); sansHalo(dlg);
  dlg.querySelector('[data-x=annuler]').onclick = () => dlg.close();
  dlg.querySelector('form').addEventListener('submit', e => { e.preventDefault();
    const choix = [...dlg.querySelectorAll('.jl')].map(el => ({ x: L[+el.dataset.k], on: el.querySelector('.jl-nom input').checked, a: +el.querySelector('.jl-a').value, b: +el.querySelector('.jl-b').value, mode: el.querySelector('.jl-mode').value, carte: el.querySelector('.jl-carte input').checked })).filter(c => c.on && c.a >= 1 && c.a <= 31);
    dlg.close(); if (!choix.length) return;
    modifier(`Jour de prélèvement enregistré pour ${pl(choix.length, 'dépense')}`, () => { choix.forEach(c => { const r = c.x.r; r.jour = c.a; r.jourFin = Math.max(c.a, Math.min(31, c.b || c.a)); r.modeJour = c.mode; r.carte = c.carte; r.autoDepuis = r.autoDepuis || AUJ.slice(0, 7); }); autoPointer(); });
  });
}

// ---------- Libellés en double : « UberEat », « Uber Eat », « Uber »… regroupés sous un seul nom ----------
function lev1(a, b) { // distance d'édition ≤ 1 ?
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function groupesLibelles() {
  const libs = new Map(); // libellé exact -> { n, cats }
  const ajoute = (lib, cat, n) => { if (!lib || !lib.trim()) return; const x = libs.get(lib) || { lib, n: 0, cats: {} }; x.n += n; if (cat) x.cats[cat] = (x.cats[cat] || 0) + n; libs.set(lib, x); };
  S.data.ops.forEach(o => { if (['Dépense', 'À venir', 'Revenu', 'Remboursement'].includes(o.type)) ajoute(o.lib, o.cat, 1); });
  S.data.recs.forEach(r => ajoute(r.lib, r.cat, 0));
  const parCle = new Map(); libs.forEach(x => { const k = Calc.cle(x.lib); if (k.length < 3) return; (parCle.get(k) || parCle.set(k, []).get(k)).push(x); });
  const cles = [...parCle.keys()], parent = new Map(cles.map(k => [k, k])), faible = new Set();
  const racine = k => parent.get(k) === k ? k : racine(parent.get(k)), unir = (a, b) => parent.set(racine(a), racine(b));
  for (let a = 0; a < cles.length; a++) for (let b = a + 1; b < cles.length; b++) {
    const x = cles[a], y = cles[b];
    if (x.length >= 4 && y.length >= 4 && lev1(x, y)) unir(x, y);
    else { const [c, l] = x.length < y.length ? [x, y] : [y, x]; if (c.length >= 4 && l.startsWith(c) && l.length - c.length >= 2) { unir(c, l); faible.add(c); } }
  }
  const grp = new Map(); cles.forEach(k => { const r = racine(k); (grp.get(r) || grp.set(r, []).get(r)).push(k); });
  const ign = new Set(S.data.libellesIgnores || []), recs = new Set(S.data.recs.map(r => r.lib)), out = [];
  grp.forEach(ks => {
    const vars = ks.flatMap(k => parCle.get(k).map(x => ({ lib: x.lib, n: x.n, cats: x.cats, faible: faible.has(k) && ks.length > 1 })));
    if (vars.length < 2) return;
    const sig = ks.slice().sort().join('|'); if (ign.has(sig)) return;
    const forts = vars.filter(v => !v.faible), base = forts.length ? forts : vars;
    const nom = (base.find(v => recs.has(v.lib)) || base.slice().sort((a, b) => b.n - a.n)[0]).lib;
    const cats = {}; base.forEach(v => Object.entries(v.cats).forEach(([c, n]) => cats[c] = (cats[c] || 0) + n));
    const cat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    if (!vars.some(v => v.lib !== nom && !v.faible)) return; // seulement un début de nom (Amazon / Amazon prime) : pas proposé seul
    out.push({ sig, nom, cat: cat ? cat[0] : '', vars: vars.sort((a, b) => b.n - a.n), faibles: vars.some(v => v.faible) });
  });
  return out.sort((a, b) => b.vars.reduce((t, v) => t + v.n, 0) - a.vars.reduce((t, v) => t + v.n, 0));
}
function blocLibelles() {
  const G = groupesLibelles(); if (!G.length) return '';
  return `<section class="bloc libelles"><div class="titre"><div><h2>Libellés en double</h2><p>Ces noms désignent sans doute la même chose. Regroupés, vos statistiques, la catégorie devinée et les doublons ne voient plus qu’un seul nom.</p></div></div>
    ${G.map(g => `<div class="lg" data-sig="${esc(g.sig)}"><label class="lg-nom">Nom retenu<input type="text" value="${esc(g.nom)}" aria-label="Nom retenu">${g.cat ? `<small>catégorie : ${esc(g.cat)}</small>` : ''}</label>
      <div class="lg-vars">${g.vars.map(v => `<label class="lg-v"><input type="checkbox" value="${esc(v.lib)}"${v.faible ? '' : ' checked'}> ${esc(v.lib)} <span class="faible">${v.n}</span></label>`).join('')}
        ${g.faibles ? `<p class="lg-aide">Les noms décochés ne sont qu’un début de nom (ex. « Uber » pour « UberEat ») : cochez-les s’il s’agit bien de la même chose.</p>` : ''}</div>
      <div class="outils"><button class="btn petit" data-act="libIgnorer" data-sig="${esc(g.sig)}">Pas pareil</button><button class="btn petit fort" data-act="libRegrouper" data-sig="${esc(g.sig)}">Regrouper</button></div></div>`).join('')}
  </section>`;
}
// Renommer un libellé partout où il sert de lien (récurrentes, revenus, opérations, crédits, relevés, regroupements).
// Les calculs relient récurrentes, crédits et opérations par le libellé (Calc.cle) : renommer un seul côté casse le lien.
// opts.exact : ne touche que les libellés exactement égaux (regroupement de libellés). Renvoie le nombre de lignes changées.
function renommerLibelle(ancien, nouveau, opts) {
  nouveau = String(nouveau == null ? '' : nouveau).trim();
  const k = Calc.cle(ancien); if (!k || !nouveau || ancien === nouveau) return 0;
  const exact = !!(opts && opts.exact), egal = l => l != null && l !== '' && (exact ? l === ancien : Calc.cle(l) === k), d = S.data; let n = 0;
  const maj = (o, champ) => { if (egal(o[champ]) && o[champ] !== nouveau) { o[champ] = nouveau; n++; } };
  (d.ops || []).forEach(o => { maj(o, 'lib'); maj(o, 'remplace'); });
  (d.recs || []).forEach(r => maj(r, 'lib'));
  (d.revs || []).forEach(r => maj(r, 'lib'));
  (d.credits || []).forEach(c => maj(c, 'nom'));
  (d.releves || []).forEach(r => maj(r, 'credit'));
  if (d.alias) { d.alias = Object.assign({}, d.alias); Object.keys(d.alias).forEach(a => { if (egal(d.alias[a])) d.alias[a] = nouveau; }); delete d.alias[Calc.cle(nouveau)]; } // un ancien nom saisi plus tard retombe sur le nouveau
  return n;
}
function dialogueRec(genre, i) {
  const liste = S.data[genre + 's'], r = i == null ? { lib: '', cat: '', montant: null, actif: true } : liste[i], dep = genre === 'rec';
  formulaire(i == null ? (dep ? 'Nouvelle dépense récurrente' : 'Nouveau revenu récurrent') : 'Modifier « ' + r.lib + ' »', [
    { k: 'lib', label: 'Libellé', requis: true, large: true, aide: 'Une opération portant exactement ce libellé remplacera le montant prévu du mois.' },
    dep ? { k: 'cat', label: 'Catégorie', type: 'select', options: optsCat(r.cat) } : { k: 'cat', label: 'Commentaire' },
    { k: 'montant', label: 'Montant mensuel (€)', type: 'nombre', requis: true },
    dep ? { k: 'jour', label: 'Prélevé à partir du (jour, facultatif)', type: 'nombre', aide: 'De 1 à 31. Vide : pas de date retenue.' } : { k: 'jour', label: 'Jour du versement (facultatif)', type: 'nombre', large: true, aide: 'De 1 à 31. Si vous l’indiquez, l’application marque la ligne automatiquement ce jour-là chaque mois, au montant prévu.' },
    ...(dep ? [{ k: 'jourFin', label: '… jusqu’au (jour, si la date varie)', type: 'nombre', aide: 'Ex. du 2 au 3 : la date change d’un mois à l’autre.' },
      { k: 'modeJour', label: 'À la date', type: 'select', large: true, options: [['auto', 'Ajouter automatiquement en « à venir » (déduit du solde), à marquer payée quand elle passe'], ['rappel', 'Seulement me prévenir dans « À pointer »']] },
      { k: 'carte', label: 'Paiement par carte (pas décalé au lundi s’il tombe un week-end)', type: 'coche', large: true }] : []),
    { k: 'debut', label: 'Compter à partir du (facultatif)', type: 'date', aide: 'Avant ce mois, le montant prévu ne compte pas.' },
    { k: 'fin', label: 'Jusqu’au (facultatif)', type: 'date', aide: 'Après ce mois, il ne compte plus (fin d’un crédit, d’un abonnement).' },
    { k: 'actif', label: 'Actif (compté chaque mois)', type: 'coche', large: true },
  ], r, v => { if (v.debut && v.fin && v.fin < v.debut) return 'La date de fin est avant la date de début.';
    if (v.jour != null && !(v.jour >= 1 && v.jour <= 31)) return 'Jour : indiquez un nombre de 1 à 31.';
    if (v.jourFin != null && !(v.jourFin >= 1 && v.jourFin <= 31)) return 'Fin de la fenêtre : un nombre de 1 à 31.';
    if (v.jour != null) { v.jour = Math.round(v.jour); v.autoDepuis = r.autoDepuis || AUJ.slice(0, 7); }
    if (dep) { if (v.jour == null) { v.jourFin = null; v.modeJour = ''; } else { if (v.jourFin != null) v.jourFin = Math.max(v.jour, Math.round(v.jourFin)); v.modeJour = v.modeJour || 'auto'; } }
    modifier(i == null ? 'Ajouté' : 'Modifié', () => { if (i == null) liste.push(Object.assign({ id: nid('r'), forces: {} }, v)); else { const ancien = r.lib; Object.assign(r, v); if (ancien !== v.lib) { r.lib = ancien; renommerLibelle(ancien, v.lib); } } autoPointer(); }); });
}
// ---------- « Payé » : choisir la date du paiement (on ne fait pas forcément ses comptes le jour même) ----------
// opts.montant : montant prévu, modifiable (prix qui change) ; opts.garder : propose de le garder pour les mois suivants.
// En sortie, opts.montant contient le montant saisi et opts.garde la case cochée.
function choisirDatePaiement(ancre, titre, opts) {
  return new Promise(fini => {
    document.querySelectorAll('.choix-date').forEach(x => x.remove());
    const t = Calc.pd(AUJ), jour = n => { const d = new Date(t.y, t.m - 1, t.d - n); return Calc.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
    const AB = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], court = d => { const p = Calc.pd(d); return `${p.d} ${AB[p.m - 1]}`; };
    const p = document.createElement('div'); p.className = 'choix-date'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', titre || 'Date du paiement');
    p.innerHTML = `<p class="cd-titre">${esc(titre || 'Payé le…')}</p>
      <div class="cd-choix"><button type="button" class="btn petit fort" data-d="${jour(0)}">Aujourd’hui <span>${court(jour(0))}</span></button><button type="button" class="btn petit" data-d="${jour(1)}">Hier <span>${court(jour(1))}</span></button><button type="button" class="btn petit" data-d="${jour(2)}">Avant-hier <span>${court(jour(2))}</span></button></div>
      <form class="cd-autre"><input type="date" aria-label="Autre date" value="${jour(0)}"><button type="submit" class="btn petit">OK</button></form>
      ${opts && opts.montant != null ? `<div class="cd-montant"><label>Montant <input type="text" inputmode="decimal" value="${String(Calc.r2(opts.montant)).replace('.', ',')}" aria-label="Montant payé"></label><small class="faible">prévu ${eur(opts.montant)}</small></div>
      ${opts.garder ? `<label class="cd-garder" hidden><input type="checkbox"> ${esc(opts.garder)}</label>` : ''}` : ''}
      <button type="button" class="cd-sans" data-d="">Sans date</button>`;
    ((ancre && ancre.closest && ancre.closest('dialog[open]')) || document.body).appendChild(p); // dans une fenêtre ouverte : sinon inerte
    if (p.showPopover) { p.setAttribute('popover', 'manual'); try { p.showPopover(); } catch (e) {} } // couche du dessus : visible aussi au-dessus d'une fenêtre ouverte
    const champM = p.querySelector('.cd-montant input'), garder = p.querySelector('.cd-garder'), prevu = opts && opts.montant;
    if (champM) champM.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fermer(p.querySelector('[data-d]').dataset.d); } });
    if (champM) champM.addEventListener('input', () => { const v = lireNombre(champM.value); champM.closest('.cd-montant').classList.toggle('change', v != null && !Number.isNaN(v) && Math.abs(v - prevu) > 0.004); if (garder) garder.hidden = !(v > 0 && Math.abs(v - prevu) > 0.004); });
    const r = ancre && ancre.isConnected ? ancre.getBoundingClientRect() : null, l = p.offsetWidth, h = p.offsetHeight;
    if (r && innerWidth > 600) { p.style.left = Math.max(12, Math.min(innerWidth - l - 12, r.right - l)) + 'px'; p.style.top = (r.bottom + 8 + h > innerHeight - 12 ? Math.max(12, r.top - h - 8) : r.bottom + 8) + 'px'; }
    else p.classList.add('cd-bas'); // téléphone : posé en bas, au-dessus de la barre
    const fermer = v => { if (v != null && champM) { const m = lireNombre(champM.value); if (!(m > 0)) { champM.focus(); champM.select(); return; } opts.montant = Calc.r2(m); opts.garde = !!(garder && !garder.hidden && garder.querySelector('input').checked); } p.remove(); document.removeEventListener('pointerdown', dehors, true); document.removeEventListener('keydown', echap, true); fini(v); };
    // Calendrier du système (téléphone surtout) : le toucher qui le referme tombe hors de la fenêtre ; il ne doit pas l'annuler
    const champD = p.querySelector('.cd-autre input');
    let vu = 0;
    const dehors = e => { if (p.contains(e.target)) return; if (document.activeElement === champD || Date.now() - vu < 800) { champD.blur(); return; } fermer(null); };
    // Une date choisie dans le calendrier valide tout de suite (au clavier : OK ou Entrée, pour ne pas valider une date à moitié tapée)
    let touche = 0;
    champD.addEventListener('keydown', () => { touche = Date.now(); });
    champD.addEventListener('change', () => { vu = Date.now(); if (champD.value && Date.now() - touche > 1500) fermer(champD.value); });
    champD.addEventListener('blur', () => { vu = Date.now(); });
    const echap = e => { if (e.key === 'Escape') { e.stopPropagation(); fermer(null); } else if (e.key === 'Enter' && !e.defaultPrevented && !(e.target.closest && e.target.closest('input, button, select, textarea, a'))) { e.preventDefault(); e.stopPropagation(); fermer(p.querySelector('[data-d]').dataset.d); } };
    setTimeout(() => { document.addEventListener('pointerdown', dehors, true); document.addEventListener('keydown', echap, true); }, 0);
    p.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) fermer(b.dataset.d); });
    p.querySelector('.cd-autre').addEventListener('submit', e => { e.preventDefault(); const v = p.querySelector('.cd-autre input').value; if (v) fermer(v); });
    p.tabIndex = -1; p.focus({ preventScroll: true }); // pas de halo sur le premier bouton : Tab le sélectionne ensuite
  });
}
function pointer(genre, i) {
  const dep = genre === 'rec', r = S.data[genre + 's'][i], v = (dep ? C.M.recs : C.M.revs)[i].v;
  const o = { id: null, mois: S.mois, annee: S.an, date: '', type: dep ? (Calc.estEpargne(r.cat) ? 'Épargne' : 'Dépense') : 'Revenu', cat: dep ? r.cat : '', lib: r.lib, montant: v, compte: '', remplace: '' };
  if (o.type === 'Épargne') { if (S.data.comptes.length === 1) o.compte = S.data.comptes[0].nom; return dialogueOp(o, 'Versement d’épargne de ' + titreMois(), true); }
  const om = { montant: v, garder: 'Garder ce montant pour les mois suivants' };
  choisirDatePaiement(C.dernierClic, dep ? `${r.lib} : payé le…` : `${r.lib} : reçu le…`, om).then(d => { if (d == null) return; jouer('caisse'); o.date = d; o.montant = om.montant;
    modifier(`« ${r.lib} » ${dep ? 'marqué payé' : 'marqué reçu'}${d ? ' le ' + dfr(d) : ''} (${eur(om.montant)})${om.garde ? ', nouveau montant gardé' : ''}`, () => { o.id = nid('o'); S.data.ops.push(neuve(o)); if (om.garde) r.montant = om.montant; }); });
}

// Pointage automatique : crée l'opération à la date du prélèvement pour les récurrentes qui ont un jour défini
// Fenêtre de prélèvement d'une récurrente pour un mois : du jour au jourFin, décalée au lundi si elle tombe un week-end
// (un prélèvement ne passe pas le samedi ni le dimanche ; un paiement par carte, si)
function fenetreRec(r, y, m) {
  if (!(r.jour >= 1)) return null;
  const nj = Calc.joursMois(y, m), j = d => { let x = new Date(y, m - 1, Math.min(d, nj)); if (!r.carte) while (x.getDay() === 0 || x.getDay() === 6) x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1); return Calc.iso(x.getFullYear(), x.getMonth() + 1, x.getDate()); };
  const a = j(r.jour), b = j(Math.max(r.jour, r.jourFin || r.jour));
  return { a, b, texte: a === b ? `le ${dfr(a).slice(0, 5)}` : `du ${dfr(a).slice(0, 5)} au ${dfr(b).slice(0, 5)}` };
}
function autoPointer() {
  const t = Calc.pd(AUJ); let n = 0;
  // Récurrentes avec un mode : « à venir » ajoutée le premier jour de la fenêtre, une seule fois par mois
  S.data.recs.forEach((r, i) => {
    if (r.modeJour !== 'auto' || !r.actif || !(r.jour >= 1) || !(num(r.montant) > 0) || Calc.estEpargne(r.cat)) return;
    const y = t.y, m = t.m, cleM = y + '-' + m, F = fenetreRec(r, y, m); if (!F || F.a > AUJ) return;
    if ((r.debut && F.a.slice(0, 7) < r.debut.slice(0, 7)) || (r.fin && F.a.slice(0, 7) > r.fin.slice(0, 7))) return;
    if (r.autoFait && r.autoFait[cleM]) return;
    if (r.forces && typeof r.forces[cleM] === 'number') return; // montant du mois fixé à la main (0 : rien à payer ce mois-ci)
    const k = Calc.cle(r.lib), deja = S.data.ops.some(o => (o.annee || (o.date ? Calc.pd(o.date).y : 0)) === y && o.mois === m && (Calc.cle(o.remplace || o.lib) === k) && (o.type === 'Dépense' || o.type === 'À venir'));
    r.autoFait = Object.assign({}, r.autoFait, { [cleM]: true }); C.autoModif = true;
    if (deja) return;
    S.data.ops.push({ id: nid('o'), mois: m, annee: y, date: '', type: 'À venir', cat: r.cat, lib: r.lib, montant: num(r.montant), compte: '', remplace: '', auto: true, cree: Date.now() });
    n++;
  });
  // Échéances de crédit sans récurrente (paiements en plusieurs fois…) : « à venir » le jour de l'échéance, au centime près
  Calc.echeancesCredits(Calc.contexte(S.data), AUJ).forEach(e => {
    if (e.annee !== t.y || e.mois !== t.m || e.payee || e.avenir || e.date > AUJ) return;
    const c = S.data.credits.find(x => x.id === e.id); if (!c || c.solde || (c.autoFait && c.autoFait[e.date])) return;
    c.autoFait = Object.assign({}, c.autoFait, { [e.date]: true });
    S.data.ops.push({ id: nid('o'), mois: e.mois, annee: e.annee, date: '', type: 'À venir', cat: catCredit(c), lib: c.nom, montant: e.v, compte: '', remplace: '', auto: true, cree: Date.now() });
    n++;
  });
  for (const genre of ['rec', 'rev']) S.data[genre + 's'].forEach((r, i) => {
    if (genre === 'rec' && r.modeJour) return; // nouveau fonctionnement ci-dessus
    if (!r.actif || !(r.jour >= 1) || !r.autoDepuis || !(num(r.montant) > 0)) return;
    let [y, m] = r.autoDepuis.split('-').map(Number);
    for (; y < t.y || (y === t.y && m <= t.m); m === 12 ? (m = 1, y++) : m++) {
      const date = Calc.iso(y, m, Math.min(r.jour, Calc.joursMois(y, m)));
      if (date > AUJ || (r.forces && typeof r.forces[y + '-' + m] === 'number')) continue;
      if ((r.debut && date.slice(0, 7) < r.debut.slice(0, 7)) || (r.fin && date.slice(0, 7) > r.fin.slice(0, 7))) continue;
      const cleM = y + '-' + m; if (r.autoFait && r.autoFait[cleM]) continue; // déjà traité : une opération supprimée depuis ne revient pas
      r.autoFait = Object.assign({}, r.autoFait, { [cleM]: true }); C.autoModif = true;
      if (Calc.contexte(S.data).ops.some(x => x[genre] === i && x.o.mois === m && x.an === y)) continue;
      const ep = genre === 'rec' && Calc.estEpargne(r.cat);
      S.data.ops.push({ id: nid('o'), mois: m, annee: y, date, type: genre === 'rev' ? 'Revenu' : ep ? 'Épargne' : 'Dépense', cat: genre === 'rec' ? r.cat : '', lib: r.lib, montant: num(r.montant), compte: ep && S.data.comptes.length === 1 ? S.data.comptes[0].nom : '', remplace: '', auto: true, cree: Date.now() });
      n++;
    }
  });
  return n;
}

// ---------- Crédits ----------
function catCredit(c) { const cats = S.data.categories.filter(x => x.credit); return (cats.find(x => (c && c.genre === 'Immobilier' ? /immo/i : /conso/i).test(x.nom)) || cats[0] || {}).nom || ''; }
// Dos de la fiche crédit : les 6 prochaines échéances, d'après le restant dû, le taux et la mensualité retenus
function dosCredit(r) {
  const G = num(r.c.assurance) || 0, i = (r.taux || 0) / 12, hors = r.mensualite - G;
  const debut = r.prochaine || (r.fin && r.restantes ? Calc.edate(r.fin, -(r.restantes - 1)) : null);
  let bal = r.restant, lignes = '';
  for (let k = 0; k < 6 && bal > 0.005; k++) {
    const it = Calc.r2(bal * i), cap = Math.min(bal, Calc.r2(hors - it)); bal = Calc.r2(bal - cap);
    lignes += `<tr><td>${debut ? dfr(Calc.edate(debut, k)).replace(/\/(\d\d)(\d\d)$/, '/$2') : (k + 1) + 'ᵉ'}</td><td class="num">${fNb.format(cap)}</td><td class="num">${fNb.format(it)}</td><td class="num"><b>${fNb.format(bal)}</b></td></tr>`;
  }
  const ouvert = C.retournees && C.retournees[r.c.id];
  return `<div class="face dos"${ouvert ? '' : ' inert'} aria-label="Prochaines échéances de ${esc(r.c.nom)}"><div class="haut"><h3>${esc(r.c.nom)}</h3></div><div class="faible" style="margin-top:-2px">Prochaines échéances</div>
    <table class="serre echeances"><thead><tr><th>Date</th><th class="num">Capital</th><th class="num">Intérêts</th><th class="num">Restant</th></tr></thead><tbody>${lignes}</tbody></table>
    <p class="faible">Mensualité de ${eur(r.mensualite)}${G ? ` dont ${eur(G)} d’assurance` : ''}. Estimation d’après le restant dû et un taux de ${pct(r.taux, 2)}.</p>
    <div class="pied-carte"><span></span><button class="btn petit" data-act="retourner" data-cid="${r.c.id}">Retour</button></div></div>`;
}
RENDUS.credits = () => {
  const K = C.cred;
  if (!S.data.credits.some(c => c.id === S.creditSel)) S.creditSel = S.data.credits.length ? S.data.credits[0].id : null;
  const sel = K.liste.find(r => r.c.id === S.creditSel);
  const tab = sel ? (C.echMemo.get(sel.c.id) || C.echMemo.set(sel.c.id, Calc.echeancier(sel.ech)).get(sel.c.id)) : null;
  const sim = tab ? Calc.simulation(sel.ech, tab, lireNombre(S.sim.montant), S.sim.date, sel.c.genre) : null;
  const moisAuj = AUJ.slice(0, 7);
  return `<div class="entete"><h1>Crédits</h1><div class="outils"><button class="btn" data-act="creditPlusieursFois">Paiement en plusieurs fois</button><button class="btn fort" data-act="creditAjouter">Ajouter un crédit</button></div></div>
  ${blocCreditsPossibles()}
  <section class="bloc cr-liste"><div class="cartes cartes-credit">
    ${K.liste.map((r, i) => `<div class="carte carte-credit${C.retournees && C.retournees[r.c.id] ? ' retournee' : ''}" data-cid="${r.c.id}"${r.statut === 'Terminé' ? ` data-fete="cred-${r.c.id}"` : ''}><div class="face avant"${C.retournees && C.retournees[r.c.id] ? ' inert' : ''}><div class="haut"><h3>${esc(r.c.nom)}</h3><span>${r.statut ? `<span class="etiq ${r.statut === 'Terminé' ? 'ok' : 'bleu'}">${r.statut}</span>` : ''}${ico('creditModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('creditSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</span></div>
      ${r.statut === 'Terminé' ? `<div class="illu-ligne">${Deco.illu('trophee')}<span>${r.c.solde ? `Crédit soldé le ${dfr(r.c.solde)}.` : 'Crédit remboursé en totalité.'}</span></div>` : ''}<div class="num" style="font-size:22px;font-weight:600">${eur(r.restant)}</div><div class="faible">restant dû${r.c.organisme ? ' chez ' + esc(r.c.organisme) : ''}</div>
      ${r.progres ? `<div class="progres" style="margin-top:8px"><i style="width:${(r.progres.pct * 100).toFixed(0)}%"></i></div><div class="faible">${pct(r.progres.pct)} ${r.progres.texte}${r.progres.estime ? ` <span class="cr-pc" data-tip="Capital emprunté non renseigné : estimé d’après la mensualité, le taux et la durée. Indiquez-le dans la fiche du crédit pour un pourcentage exact.">(capital estimé à ${eur0(r.progres.estime)})</span>` : ''}</div>` : ''}
      ${MOB() && !r.c.solde && r.restant > 0 ? (proch => `<div class="cr-resume"><span>Mensualité <b class="num">${eur(r.mensualite)}</b></span>${proch ? `<span>Prochaine échéance <b>${dfr(proch).slice(0, 5)}</b></span>` : ''}</div>`)(r.prochaine || (r.fin && r.restantes ? Calc.edate(r.fin, -(r.restantes - 1)) : null)) : ''}
      ${r.c.solde ? '' : (MOB() ? `<details class="cr-detail" data-cid="${r.c.id}"${C.crOuv && C.crOuv[r.c.id] ? ' open' : ''}><summary>Voir le détail</summary>${r.progres && r.progres.estime ? `<div class="faible cr-mob">Capital estimé à ${eur0(r.progres.estime)} (non renseigné dans la fiche).</div>` : ''}` : '<div class="cr-detail">')}${r.c.solde ? '' : `      <dl><dt>Mensualité retenue</dt><dd class="num">${eur(r.mensualite)}</dd><dt>Taux retenu</dt><dd class="num">${pct(r.taux, 2)}</dd><dt>Échéances restantes</dt><dd class="num">${r.restantes == null ? '—' : r.restantes}</dd>
      <dt>Fin du crédit</dt><dd class="num">${r.fin ? dfr(r.fin) : '—'}</dd><dt>Intérêts restant à payer</dt><dd class="num">${eur(r.interetsRestants)}</dd><dt>Calcul à partir de</dt><dd>${esc(r.source)}</dd></dl>
      ${r.suivi ? `<div class="suivi">${r.suivi.dernier ? `Dernière mensualité saisie : <b>${r.suivi.dernier.date ? dfr(r.suivi.dernier.date) : MOIS[r.suivi.dernier.mois - 1] + ' ' + r.suivi.dernier.annee}</b>${r.suivi.dernier.dateEcheance ? ' <span class="faible" data-tip="Opération saisie sans date : la date d’échéance du crédit est utilisée.">(date d’échéance)</span>' : ''}, ${eur(r.suivi.dernier.montant)}${r.suivi.inclus ? `<br>Déjà comprise dans le restant dû saisi${typeof r.suivi.inclus === 'string' ? ' le ' + dfr(r.suivi.inclus) : ''} : les prochaines mensualités saisies en seront déduites.` : `<br>dont capital <b>${eur(r.suivi.dernier.capital)}</b>, intérêts ${eur(r.suivi.dernier.interets)}${r.suivi.dernier.assurance ? ', assurance ' + eur(r.suivi.dernier.assurance) : ''}`}` : ''}<br>${r.suivi.moisCourantSaisi ? `Mensualité de ${MOIS[Calc.pd(AUJ).m - 1].toLowerCase()} ${r.suivi.inclus ? 'payée' : 'déduite'}.` : (r.restant > 0 ? `Mensualité de ${MOIS[Calc.pd(AUJ).m - 1].toLowerCase()} pas encore saisie : elle sera déduite quand vous la saisirez.` : '')}</div>` : (r.restant > 0 ? '<div class="suivi">Aucune mensualité saisie dans Opérations : restant dû estimé d’après les dates d’échéance.</div>' : '')}`}
      <div class="pied-carte">${r.c.solde ? '<span></span>' : `<span class="etiq ${r.controle.startsWith('OK') ? 'ok' : 'att'}">${esc(r.controle)}</span>`}<span class="pc-boutons">${r.restant > 0 && !r.c.solde && !S.data.recs.some(x => Calc.cle(x.lib) === Calc.cle(r.c.nom)) ? `<button class="btn petit" data-act="creditRecurrente" data-cid="${r.c.id}" data-tip="Créer la dépense récurrente de ce crédit : la mensualité sera déduite du solde chaque mois">Ajouter aux récurrentes</button>` : ''}${r.restant > 0 ? `<button class="btn petit" data-act="creditSolder" data-cid="${r.c.id}" data-tip="Vous avez remboursé tout le restant dû d’un coup">Crédit soldé</button>` : ''}${r.restant > 0 && r.mensualite > 0 ? `<button class="btn petit" data-act="retourner" data-cid="${r.c.id}">Prochaines échéances</button>` : ''}</span></div>${r.c.solde ? '' : (MOB() ? '</details>' : '</div>')}</div>${r.restant > 0 && r.mensualite > 0 ? dosCredit(r) : ''}</div>`).join('') || '<div class="vide">Aucun crédit suivi.</div>'}
  </div></section>
  ${blocLiberation(K)}
  <div class="deux">
  ${blocPriorite(K)}
  <section class="bloc"><div class="titre"><h2>Taux d’endettement</h2></div>
    <div class="equation"><div class="terme"><small>Mensualités en cours</small><b>${eur(K.mensualites)}</b></div><span class="op">÷</span><div class="terme"><small>Revenus récurrents actifs</small><b>${eur(K.revenus)}</b></div>
    <div class="terme resultat"><small>Endettement</small><b class="${K.endettement > 0.35 ? 'neg' : 'pos'}">${pct(K.endettement, 1)}</b></div></div>
    <div class="barre" style="margin-top:14px" data-tip="Seuil conseillé par les banques (HCSF) : 35 %"><i class="${K.endettement > 0.35 ? 'depasse' : ''}" style="width:${Math.min(100, (K.endettement || 0) / 0.5 * 100).toFixed(1)}%"></i><u style="left:70%"></u></div>
    <p class="faible" style="margin-top:8px">Le trait marque 35 % : au-delà, une banque refuse en général un nouveau crédit.</p></section>
  <section class="bloc"><div class="titre"><div><h2>Restant dû à une date</h2><p>Une date plus récente remplace le montant indiqué.</p></div><button class="btn" data-act="releveAjouter"${S.data.credits.length ? '' : ' disabled'}>Ajouter un relevé</button></div>
    ${S.data.releves.length ? `<table><tbody>${S.data.releves.map((v, i) => `<tr><td class="doux">${dfr(v.date)}</td><td>${esc(v.credit)}</td><td class="num">${eur(v.montant)}</td><td class="doux nom">${esc(v.note)}</td><td class="actions">${ico('releveSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</td></tr>`).join('')}</tbody></table>` : '<div class="vide">Aucun relevé saisi.</div>'}</section>
  </div>
  ${sel ? `<section class="bloc" style="margin-top:16px"><div class="titre"><h2>Échéancier</h2><div class="outils"><label class="doux">Crédit <select data-chg="creditSel">${S.data.credits.map(c => `<option value="${c.id}"${c.id === S.creditSel ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></label></div></div>
    ${tab ? `<div class="detail" style="border-top:0;margin-top:0"><div><small>Montant de départ</small><b>${eur(sel.ech.depart)}</b></div><div><small>Mensualité hors assurance</small><b>${eur(sel.ech.horsAssurance)}</b></div><div><small>Total des intérêts</small><b>${eur(tab.interets)}</b></div><div><small>Total de l’assurance</small><b>${eur(tab.assurance)}</b></div><div><small>Total remboursé</small><b>${eur(tab.rembourse)}</b></div></div>
    <h3 style="margin:18px 0 8px">Simuler un remboursement anticipé</h3>
    <div class="outils"><label class="doux">Montant remboursé en avance (€) <input type="text" inputmode="decimal" data-chg="simMontant" value="${esc(S.sim.montant)}" style="width:110px"></label>
      <label class="doux">Date <input type="date" data-chg="simDate" value="${esc(S.sim.date)}"></label>
      <label class="doux">Type <select data-chg="simGenre"><option${sel.c.genre !== 'Immobilier' ? ' selected' : ''}>Consommation</option><option${sel.c.genre === 'Immobilier' ? ' selected' : ''}>Immobilier</option></select></label></div>
    ${sim ? `<div class="cartes" style="margin-top:12px">
      <div class="carte"><h3>Situation à cette date</h3><dl><dt>Échéances déjà payées</dt><dd class="num">${sim.payees}</dd><dt>Restant dû avant</dt><dd class="num">${eur(sim.avant)}</dd><dt>Réellement remboursé</dt><dd class="num">${eur(sim.rembourse)}</dd><dt>Nouveau restant dû</dt><dd class="num">${eur(sim.nouveau)}</dd><dt>Indemnités (max. légal)</dt><dd class="num">${eur(sim.indemnites)}</dd></dl></div>
      <div class="carte"><h3>Garder la mensualité, raccourcir</h3><dl><dt>Nouvelle durée restante</dt><dd class="num">${sim.A.duree} mois (au lieu de ${sim.restantes})</dd><dt>Nouvelle date de fin</dt><dd class="num">${sim.A.fin ? dfr(sim.A.fin) : '—'}</dd><dt>Intérêts économisés</dt><dd class="num">${eur(sim.A.economie)}</dd><dt>Gain net</dt><dd class="num pos"><b>${eur(sim.A.gain)}</b></dd></dl></div>
      <div class="carte"><h3>Garder la durée, baisser la mensualité</h3><dl><dt>Nouvelle mensualité hors assurance</dt><dd class="num">${eur(sim.B.mensualite)}</dd><dt>Intérêts économisés</dt><dd class="num">${eur(sim.B.economie)}</dd><dt>Gain net</dt><dd class="num pos"><b>${eur(sim.B.gain)}</b></dd></dl></div></div>
      <p class="faible" style="margin-top:8px">Indemnités : estimation du maximum légal. Beaucoup de contrats en prévoient moins, vérifiez le vôtre.</p>` : '<p class="faible" style="margin-top:8px">Indiquez un montant pour comparer les deux options.</p>'}
    <div class="defile" style="max-height:420px;margin-top:16px"><table class="serre"><thead><tr><th class="num">N°</th><th>Date</th><th class="num">Échéance</th><th class="num">Intérêts</th><th class="num">Capital</th><th class="num">Assurance</th><th class="num">Restant dû</th></tr></thead><tbody>
      ${tab.lignes.map(l => `<tr class="${l.date.slice(0, 7) === moisAuj ? 'courant' : ''}"><td class="num">${l.n}</td><td>${dfr(l.date)}</td><td class="num">${fNb.format(l.total)}</td><td class="num">${fNb.format(l.interets)}</td><td class="num">${fNb.format(l.capital)}</td><td class="num">${fNb.format(l.assurance)}</td><td class="num">${fNb.format(l.restant)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="vide">Complétez ce crédit pour afficher son échéancier : ${esc(sel.controle)}.</div>`}</section>` : ''}`;
};

// ---------- Crédits : paiements en plusieurs fois, crédits non déclarés, ce qui se libère, lequel rembourser ----------
const ORGS_CREDIT = /\b(oney|klarna|alma|floa|cofidis|cetelem|sofinco|younited|franfinance|scalapay|carrefour banque|cofinoga)\b|\b[2-9] ?x\b|\b[2-9] fois\b|paiement en/i;
function creditsPossibles() {
  const ign = new Set(S.data.creditsIgnores || []), noms = new Set(S.data.credits.flatMap(c => [Calc.cle(c.nom), Calc.cle(c.organisme || '')]).filter(Boolean));
  const recs = new Set(S.data.recs.map(r => Calc.cle(r.lib)));
  const t = Calc.pd(AUJ), lim = (t.y * 12 + t.m) - 3, vus = new Map();
  for (const o of S.data.ops) {
    if (o.type !== 'Dépense' && o.type !== 'À venir') continue;
    const k = Calc.cle(o.lib), an = o.annee || (o.date ? Calc.pd(o.date).y : 0); if (!k || an * 12 + o.mois < lim || ign.has(k) || recs.has(k)) continue;
    if (!ORGS_CREDIT.test(o.lib || '')) continue;
    if ([...noms].some(n => k === n || k.includes(n) && n.length > 3)) continue;
    const c = (S.data.categories.find(x => x.nom === o.cat) || {}); if (c.credit) continue;
    const v = vus.get(k) || { cle: k, lib: o.lib, n: 0, montant: num(o.montant), date: o.date }; v.n++; vus.set(k, v);
  }
  return [...vus.values()];
}
function blocCreditsPossibles() {
  const L = creditsPossibles(); if (!L.length) return '';
  return `<section class="bloc credits-possibles"><div class="titre"><div><h2>${L.length > 1 ? 'Ces paiements ressemblent à des crédits' : 'Ce paiement ressemble à un crédit'}</h2><p>Déclarés ici, leurs prochaines échéances comptent dans vos prévisions.</p></div></div>
    <div class="liste-simple">${L.map(x => `<div><span><b>${esc(x.lib)}</b> <span class="faible">${eur(x.montant)}${x.n > 1 ? `, ${x.n} paiements` : ''}</span></span><span class="outils"><button class="btn petit fort" data-act="creditDeclarer" data-k="${esc(x.cle)}">Déclarer</button><button class="btn petit" data-act="creditIgnorer" data-k="${esc(x.cle)}">Ignorer</button></span></div>`).join('')}</div></section>`;
}
function dialoguePlusieursFois(pre) {
  pre = pre || {};
  formulaire('Paiement en plusieurs fois', [
    { k: 'nom', label: 'Achat', requis: true, aide: 'Ce nom sert à reconnaître les échéances que vous saisirez.' },
    { k: 'organisme', label: 'Organisme', liste: ['PayPal', 'Oney', 'Klarna', 'Alma', 'Floa', 'Cofidis', 'Scalapay'] },
    { k: 'capital', label: 'Montant total (€)', type: 'nombre', requis: true },
    { k: 'duree', label: 'En combien de fois', type: 'select', options: [['2', '2 fois'], ['3', '3 fois'], ['4', '4 fois'], ['6', '6 fois'], ['10', '10 fois'], ['12', '12 fois']] },
    { k: 'date1', label: 'Date de la 1re échéance', type: 'date', requis: true },
    { k: 'paye1', label: 'La 1re échéance est déjà payée (au moment de l’achat)', type: 'coche', large: true },
  ], { nom: pre.nom || '', organisme: pre.organisme || 'PayPal', capital: pre.capital || null, duree: String(pre.duree || 4), date1: pre.date1 || AUJ, paye1: pre.paye1 !== false }, v => {
    const n = Number(v.duree) || 4, cts = Math.round(v.capital * 100), e1 = (Math.floor(cts / n) + (cts % n ? 1 : 0)) / 100;
    const cat = catCredit();
    modifier(`« ${v.nom} » : ${n} échéances ajoutées`, () => {
      S.data.credits.push({ id: nid('c'), nom: v.nom, organisme: v.organisme || '', capital: v.capital, taux: 0, duree: n, date1: v.date1, assurance: null, premiere: null, mensManuelle: null, genre: 'Consommation', restantConnu: null, dateRestant: '' });
      if (v.paye1) { const p = Calc.pd(v.date1); S.data.ops.push(neuve({ id: nid('o'), mois: p.m, annee: p.y, date: v.date1, type: 'Dépense', cat, lib: v.nom, montant: e1, compte: '', remplace: '' })); }
      if (pre.cle) S.data.creditsIgnores = (S.data.creditsIgnores || []).concat(pre.cle); // ne plus le proposer
      autoPointer(); // échéance du jour déjà passée : « à venir » tout de suite
    });
  }, { texte: 'Les échéances suivantes apparaîtront dans « À pointer ce mois » et compteront dans vos prévisions jusqu’à leur paiement.' });
}
function blocLiberation(K) {
  const L = K.liste.filter(r => r.statut !== 'Terminé' && r.fin && r.restant > 0 && num(r.mensualite) > 0).sort((a, b) => a.fin.localeCompare(b.fin));
  if (!L.length) return '';
  const t0 = Calc.pd(AUJ), n0 = t0.y * 12 + t0.m, fin = d => { const p = Calc.pd(d); return p.y * 12 + p.m; }, max = Math.max(...L.map(r => fin(r.fin))) - n0 + 1;
  const AB = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], quand = d => { const p = Calc.pd(d); return `${AB[p.m - 1]} ${p.y}`; };
  let cumul = 0;
  const lignes = L.map(r => { const m = Math.round(num(r.mensualite) * 100) / 100; cumul += m; const apres = fin(r.fin) + 1, ab = (apres - 1) % 12 + 1, ay = Math.floor((apres - 1) / 12);
    return `<div class="lib-l"><span class="lib-nom">${esc(r.c.nom)}<small>dernière échéance en ${quand(r.fin)}</small></span><span class="lib-barre" aria-hidden="true"><i style="width:${Math.max(2, (fin(r.fin) - n0 + 1) / max * 100).toFixed(1)}%"></i></span><span class="lib-gain"><b class="num">+${eur(m)}</b><small>par mois dès ${AB[ab - 1]} ${ay}</small></span></div>`; }).join('');
  return `<section class="bloc liberation"><div class="titre"><div><h2>Ce qui se libère</h2><p>Chaque crédit terminé, c’est sa mensualité en plus chaque mois. Au total : <b class="num">+${eur(cumul)}</b> par mois une fois tout remboursé.</p></div></div>${lignes}</section>`;
}
function blocPriorite(K) {
  const L = K.liste.filter(r => r.statut !== 'Terminé' && r.restant > 0).sort((a, b) => num(b.taux) - num(a.taux));
  if (!L.length) return '';
  const top = L[0], ep = C.ep ? C.ep.total : null;
  const lignes = L.map((r, i) => `<tr${i === 0 && r.taux > 0 ? ' class="prio"' : ''}><td>${esc(r.c.nom)}</td><td class="num">${pct(r.taux, 2)}</td><td class="num">${eur(r.restant)}</td><td class="num">${r.taux > 0 ? eur(r.interetsRestants) : '—'}</td></tr>`).join('');
  return `<section class="bloc priorite"><div class="titre"><div><h2>Lequel rembourser en premier</h2><p>Le plus cher d’abord : celui au taux le plus élevé.</p></div></div>
    <table class="serre"><thead><tr><th>Crédit</th><th class="num">Taux</th><th class="num">Restant dû</th><th class="num">Intérêts restants</th></tr></thead><tbody>${lignes}</tbody></table>
    ${top.taux > 0 ? `<p class="prio-texte">Rembourser <b>${esc(top.c.nom)}</b> (${eur(top.restant)}) en avance éviterait jusqu’à <b class="num">${eur(top.interetsRestants)}</b> d’intérêts${ep != null ? `. Votre épargne : ${eur(ep)}, à comparer avec ce qu’elle vous rapporte` : ''}. Des indemnités peuvent s’appliquer, voyez la simulation.</p>
      <button class="btn petit" data-act="creditSimuler" data-id="${esc(top.c.id)}">Simuler un remboursement de ${esc(top.c.nom)}</button>` : '<p class="faible">Vos crédits sont à 0 % : les rembourser en avance ne fait rien économiser.</p>'}</section>`;
}
function dialogueCredit(i) {
  const c = i == null ? { genre: 'Consommation' } : S.data.credits[i];
  formulaire(i == null ? 'Nouveau crédit' : 'Modifier « ' + c.nom + ' »', [
    { k: 'nom', label: 'Nom du crédit', requis: true, aide: 'Le même nom que dans Récurrentes ou que le libellé saisi.' }, { k: 'organisme', label: 'Organisme' },
    { k: 'capital', label: 'Capital emprunté (€)', type: 'nombre' }, { k: 'taux', label: 'Taux nominal annuel (%)', type: 'taux', aide: 'Taux indiqué dans votre contrat, hors assurance. Inconnu : laissez vide.' },
    { k: 'duree', label: 'Durée totale (mois)', type: 'nombre' }, { k: 'date1', label: 'Date de 1re échéance', type: 'date' },
    { k: 'assurance', label: 'Assurance / mois (€)', type: 'nombre' }, { k: 'premiere', label: '1re échéance réelle (€) si différente', type: 'nombre' },
    { k: 'mensManuelle', label: 'Mensualité réelle (€), saisie manuelle', type: 'nombre', aide: 'Sinon, celle trouvée dans Récurrentes ou Opérations.' }, { k: 'genre', label: 'Type de crédit', type: 'select', options: ['Consommation', 'Immobilier'] },
    { k: 'restantConnu', label: 'Restant dû connu (€)', type: 'nombre', aide: 'Autre méthode : restant dû à une date + taux.' }, { k: 'dateRestant', label: '… à la date du', type: 'date' },
    ...(i == null ? [{ k: 'recurrente', label: 'Ajouter la mensualité aux dépenses récurrentes (déduite du solde chaque mois)', type: 'coche', large: true }] : []),
  ], i == null ? Object.assign({ recurrente: true }, c) : c, v => { const avecRec = v.recurrente; delete v.recurrente; let msg = i == null ? 'Crédit ajouté' : 'Crédit modifié';
    if (i == null && avecRec) { const essai = recPourCredit(Object.assign({ id: 'x' }, v)); msg = essai ? `Crédit ajouté, mensualité de ${eur(essai.montant)} ajoutée aux récurrentes` : 'Crédit ajouté. Mensualité inconnue : indiquez-la pour l’ajouter aux récurrentes'; }
    modifier(msg, () => {
    if (i == null) { const nc = Object.assign({ id: nid('c') }, v); S.data.credits.push(nc); if (!avecRec) autoPointer(); if (avecRec) { const rec = recPourCredit(nc); if (rec) { S.data.recs.push(rec); autoPointer(); } } }
    else { const ancien = c.nom; Object.assign(c, v); if (ancien !== v.nom) { c.nom = ancien; renommerLibelle(ancien, v.nom); } }
  }); });
}
// Dépense récurrente correspondant à un crédit : même nom, mensualité, jour de la 1re échéance, de la 1re à la dernière échéance
function recPourCredit(c) {
  if (!c || !c.nom || S.data.recs.some(r => Calc.cle(r.lib) === Calc.cle(c.nom))) return null;
  const r = Calc.credit(Calc.contexte(S.data), c, AUJ), m = num(c.mensManuelle) > 0 ? num(c.mensManuelle) : r && r.mensualite > 0 ? Calc.r2(r.mensualite) : null;
  if (!(m > 0)) return null;
  const cat = catCredit(c);
  const jour = c.date1 ? Calc.pd(c.date1).d : r && r.fin ? Calc.pd(r.fin).d : null;
  const fin = c.date1 && num(c.duree) > 0 ? Calc.edate(c.date1, num(c.duree) - 1) : (r && r.fin) || '';
  return { id: nid('r'), lib: c.nom, cat, montant: m, actif: true, forces: {}, jour, jourFin: null, modeJour: jour ? 'auto' : '', carte: false, autoDepuis: AUJ.slice(0, 7), debut: c.date1 && c.date1 > AUJ.slice(0, 8) + '01' ? c.date1 : AUJ.slice(0, 8) + '01', fin }; // les mois passés ne changent pas
}

// Remboursement anticipé total : restant dû à 0 à la date, récurrente arrêtée, échéances « à venir » retirées
function dialogueSolder(cid) {
  const c = S.data.credits.find(x => x.id === cid), r = c && C.cred.liste.find(x => x.c.id === cid); if (!c) return;
  const k = Calc.cle(c.nom), rec = S.data.recs.find(x => Calc.cle(x.lib) === k);
  formulaire(`« ${c.nom} » soldé`, [
    { k: 'date', label: 'Date du remboursement', type: 'date', requis: true },
    { k: 'montant', label: 'Montant versé pour solder (€)', type: 'nombre', aide: 'Celui indiqué par l’organisme : restant dû, plus d’éventuels frais ou intérêts du mois.' },
    { k: 'op', label: 'Ajouter ce paiement dans mes opérations', type: 'coche', large: true },
  ], { date: AUJ, montant: r && r.restant > 0 ? Calc.r2(r.restant) : null, op: true }, v => {
    if (v.op && !(v.montant > 0)) return 'Indiquez le montant versé, ou décochez l’ajout de l’opération.';
    const p = Calc.pd(v.date), mois = v.date.slice(0, 7);
    const cat = (rec && rec.cat) || catCredit();
    modifier(`« ${c.nom} » soldé : plus d’échéances à venir`, () => {
      c.solde = v.date;
      S.data.releves.push({ id: nid('v'), credit: c.nom, date: v.date, montant: 0, note: 'Crédit soldé' });
      if (rec && (!rec.fin || rec.fin > v.date)) rec.fin = v.date; // compte jusqu'à ce mois, plus après
      S.data.ops = S.data.ops.filter(o => !(o.type === 'À venir' && Calc.cle(o.remplace || o.lib) === k && (o.annee || p.y) * 12 + o.mois >= p.y * 12 + p.m));
      if (v.op) S.data.ops.push(neuve({ id: nid('o'), mois: p.m, annee: p.y, date: v.date, type: 'Dépense', cat, lib: c.nom, montant: v.montant, compte: '', remplace: '' }));
    });
  }, { ok: 'Marquer comme soldé', texte: `Le restant dû passe à 0 à la date choisie. Les échéances suivantes disparaissent des prévisions${rec ? ` et la récurrente « ${rec.lib} » s’arrête à ce mois` : ''}.` });
}

// ---------- Épargne ----------
RENDUS.epargne = () => {
  const E = C.ep;
  // détail versé / retiré par mois (affichage seulement, les calculs de C.ep ne changent pas)
  const opsEp = S.data.ops.filter(o => (o.type === 'Épargne' || o.type === 'Retrait épargne') && (o.annee || S.an) === S.an && o.mois >= 1 && o.mois <= 12);
  const detail = f => { const r = Array.from({ length: 12 }, () => ({ ver: 0, ret: 0 })); opsEp.filter(f).forEach(o => { r[o.mois - 1][o.type === 'Épargne' ? 'ver' : 'ret'] += num(o.montant); }); return r; };
  const tipMois = (d, i) => `${MOIS[i]} ${S.an}\nVersé : +${eur(d.ver)}\nRetiré : −${eur(d.ret)}\nNet : ${eur(d.ver - d.ret)}`;
  const tdMois = (v, d, i) => `<td class="num ep-m ${v < 0 ? 'neg' : ''}${i + 1 === S.mois ? ' ici' : ''}" data-act="mois" data-m="${i + 1}" data-tip="${tipMois(d[i], i)}">${nb(v) || '<span class="faible">—</span>'}</td>`;
  const noms = new Set(E.comptes.map(k => norm(k.c.nom)));
  const dSans = detail(o => !noms.has(norm(o.compte)));
  const mv = opsEp.filter(o => o.mois === S.mois).sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || (a.date || '').localeCompare(b.date || ''));
  const ver = mv.filter(o => o.type === 'Épargne').reduce((t, o) => t + num(o.montant), 0), ret = mv.filter(o => o.type !== 'Épargne').reduce((t, o) => t + num(o.montant), 0);
  const prevus = (C.M && C.M.recs ? C.M.recs : []).filter(x => x.v > 0 && (x.etat === 'apasser' || x.etat === 'avenir') && S.data.recs[x.i] && Calc.estEpargne(S.data.recs[x.i].cat));
  const sgn = (v, sg) => Math.abs(v) < 0.005 ? eur(0) : sg + eur(v); // pas de signe pour zéro
  const mvLigne = o => `<div class="ep-mv" data-act="opModifier" data-id="${o.id}"><span class="ep-d doux">${o.date ? o.date.slice(8, 10) + '/' + o.date.slice(5, 7) : 'sans date'}</span><span class="ep-l">${esc(o.lib)}</span><span class="ep-c faible">${esc(o.compte) || 'sans compte'}</span><b class="num ${o.type === 'Épargne' ? 'pos' : 'neg'}">${o.type === 'Épargne' ? '+' : '−'}${eur(num(o.montant))}</b></div>`;
  const mvPrevu = x => `<div class="ep-mv prevu"><span class="ep-d">prévu</span><span class="ep-l">${esc(S.data.recs[x.i].lib)}</span><span class="ep-c">${esc(S.data.recs[x.i].compte || '')}</span><b class="num">+${eur(x.v)}</b></div>`;
  return `<div class="entete"><h1>Épargne</h1></div>
  <section class="bloc"><div class="titre"><div><h2>Comptes</h2><p>Épargne totale : <b class="num">${eur(E.total)}</b></p></div><button class="btn fort" data-act="compteAjouter">Ajouter un compte</button></div>
    ${E.comptes.length && MOB() ? `<div class="ep-cartes">${E.comptes.map((k, i) => { const d = detail(o => norm(o.compte) === norm(k.c.nom));
      return `<div class="ep-carte"><div class="ec-haut"><b>${esc(k.c.nom)}</b><span class="outils">${ico('compteModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('compteSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</span></div>
        <div class="ec-solde num">${eur(k.solde)}</div><div class="ec-sous">Solde actuel. Net ${S.an} : <b class="num ${k.net < -0.005 ? 'neg' : ''}">${eur(k.net)}</b>, départ ${eur(num(k.c.depart))}</div>
        <div class="ec-mois">${k.v.map((v, j) => moisVisibles(S.an).includes(j + 1) ? `<button type="button" class="ec-m${j + 1 === S.mois ? ' ici' : ''}" data-act="mois" data-m="${j + 1}"><small>${court(j + 1)}</small><b class="num ${v < 0 ? 'neg' : ''}">${nb(v) || '—'}</b></button>` : '').join('')}</div></div>`; }).join('')}${Math.abs(E.sansNet) > 0.005 ? `<div class="ep-carte"><div class="ec-haut"><b>Sans compte</b><span class="etiq att">à corriger dans Opérations</span></div><div class="ec-solde num">${eur(E.sansNet)}</div></div>` : ''}</div>`
    : E.comptes.length ? `<div class="defile"><table class="serre"><thead><tr><th>Compte</th><th class="num">Solde de départ</th>${moisVisibles(S.an).map(mm => `<th class="num">${court(mm)}</th>`).join('')}<th class="num">Net ${S.an}</th><th class="num">Solde actuel</th><th></th></tr></thead><tbody>
    ${E.comptes.map((k, i) => `<tr><td class="nom">${esc(k.c.nom)}</td><td class="num">${fNb.format(num(k.c.depart))}</td>${(d => k.v.map((v, j) => moisVisibles(S.an).includes(j + 1) ? tdMois(v, d, j) : '').join(''))(detail(o => norm(o.compte) === norm(k.c.nom)))}<td class="num">${fNb.format(k.net)}</td><td class="num"><b>${eur(k.solde)}</b></td><td class="actions">${ico('compteModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('compteSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</td></tr>`).join('')}
    ${Math.abs(E.sansNet) > 0.005 || E.sans.some(v => Math.abs(v) > 0.005) ? `<tr><td>Sans compte <span class="etiq att">à corriger dans Opérations</span></td><td></td>${E.sans.map((v, j) => moisVisibles(S.an).includes(j + 1) ? tdMois(v, dSans, j) : '').join('')}<td class="num">${fNb.format(E.sansNet)}</td><td class="num">${eur(E.sansNet)}</td><td></td></tr>` : ''}
    </tbody></table></div>` : '<div class="vide">Listez vos comptes d’épargne (Livret A, LEP…).</div>'}</section>
  <section class="bloc ep-mouv"><div class="titre"><div><h2>Mouvements de ${MOIS[S.mois - 1].toLowerCase()} ${S.an}</h2>${mv.length ? `<p>Versé <b class="num${ver > 0.005 ? ' pos' : ''}">${sgn(ver, '+')}</b>, retiré <b class="num${ret > 0.005 ? ' neg' : ''}">${sgn(ret, '−')}</b>, net <b class="num ${ver - ret < 0 ? 'neg' : ''}">${eur(ver - ret)}</b></p>` : ''}</div></div>
    ${mv.length || prevus.length ? `<div class="ep-liste">${mv.map(mvLigne).join('')}${prevus.map(mvPrevu).join('')}</div>` : ''}${mv.length ? '' : '<div class="vide">Aucun versement ni retrait ce mois-ci.</div>'}</section>
  <section class="bloc"><div class="titre"><div><h2>Objectifs</h2><p>Un montant et une date : l’application calcule ce qu’il faut mettre de côté chaque mois.</p></div><button class="btn fort" data-act="objectifAjouter">Ajouter un objectif</button></div>
    <div class="cartes">${E.objectifs.map((o, i) => `<div class="carte"${o.statut === 'Atteint' ? ` data-fete="obj-${o.o.id}"` : ''}><div class="haut"><h3>${esc(o.o.nom)}</h3><span><span class="etiq ${o.statut === 'Atteint' ? 'ok' : o.statut === 'En cours' ? 'bleu' : 'ko'}">${o.statut}</span>${ico('objectifModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('objectifSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</span></div>
      ${o.statut === 'Atteint' ? `<div class="illu-ligne">${Deco.illu('objectif')}<span>Objectif atteint.</span></div>` : ''}<div class="num" style="font-size:22px;font-weight:600">${eur(o.epargne)} <span class="faible" style="font-size:14px;font-weight:400">sur ${eur0(o.o.cible)}</span></div>
      <div class="progres" style="margin-top:8px"><i style="width:${((o.pct || 0) * 100).toFixed(0)}%"></i></div><div class="obj-pct"><b class="num">${pct(o.pct || 0)}</b>&nbsp;atteint</div>
      <dl><dt>Reste à épargner</dt><dd class="num">${eur(o.reste)}</dd><dt>Date cible</dt><dd class="num">${o.o.date ? dfr(o.o.date) : '—'}</dd><dt>Mois restants</dt><dd class="num">${o.moisRestants == null ? '—' : o.moisRestants}</dd><dt>À épargner par mois</dt><dd class="num"><b>${eur(o.parMois)}</b></dd><dt>Compte lié</dt><dd>${esc(o.o.compte) || '—'}</dd></dl></div>`).join('') || '<div class="vide">Aucun objectif.</div>'}</div>
    ${E.objectifs.length ? `<p class="faible" style="margin-top:10px">Total à épargner par mois : <b class="num">${eur(E.objectifs.reduce((s, o) => s + num(o.parMois), 0))}</b>, à comparer au reste à vivre de la Synthèse.</p>` : ''}</section>`;
};

// ---------- Année ----------
RENDUS.annee = () => {
  const Y = C.Y.mois;
  const W = 960, H = 250, g = { l: 56, r: 10, t: 14, b: 26 };
  const max = Math.max(100, ...Y.map(m => Math.max(m.revenus, m.sorties + Math.max(0, m.epargne))));
  const pas = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000].find(p => max / p <= 5) || 100000;
  const haut = Math.ceil(max / pas) * pas, y = v => g.t + (H - g.t - g.b) * (1 - v / haut), vis = moisVisibles(S.an), lw = (W - g.l - g.r) / Math.max(1, vis.length), bw = Math.min(22, lw / 2 - 6);
  const bar = (x, v, col, i) => { const h = Math.max(0, y(0) - y(Math.max(0, v))); if (h < 0.5) return ''; const r = Math.min(4, h, bw / 2); return `<path class="barre-an" style="--i:${i}" d="M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z" fill="${col}"/>`; };
  let svg = '';
  for (let v = 0; v <= haut; v += pas) svg += `<line x1="${g.l}" x2="${W - g.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? 'var(--ligne-2)' : 'var(--texte-3)'}"/><text x="${g.l - 8}" y="${y(v) + 4}" text-anchor="end">${fEur0.format(v)}</text>`;
  vis.map(i => i - 1).forEach((i, p) => { const m = Y[i], cx = g.l + lw * (p + .5), sommet = y(Math.max(0, m.revenus, m.sorties));
    svg += `<g class="mois-an${i + 1 === S.mois ? ' choisi' : ''}"><rect class="fond-an" x="${g.l + lw * p + 3}" y="${g.t - 6}" width="${lw - 6}" height="${H - g.t - g.b + 6}" rx="6"/>`;
    svg += (i + 1 === S.mois ? `<rect x="${g.l + lw * p + 3}" y="${g.t - 6}" width="${lw - 6}" height="${H - g.t - g.b + 6}" rx="6" fill="var(--survol)"/>` : '');
    svg += bar(cx - bw - 1, m.revenus, 'var(--revenus)', i) + bar(cx + 1, m.sorties, 'var(--sorties)', i);
    svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle"${i + 1 === S.mois ? ' style="fill:var(--texte);font-weight:700"' : ''}>${court(i + 1)}</text>`;
    svg += `<text class="val-an${m.resteAnnuel < 0 ? ' neg' : ''}" x="${cx}" y="${Math.max(12, sommet - 8)}" text-anchor="middle">${m.resteAnnuel >= 0 ? '+' : ''}${fEur0.format(m.resteAnnuel)}</text>`;
    svg += `<rect x="${g.l + lw * p}" y="0" width="${lw}" height="${H}" fill="transparent" style="cursor:pointer" data-act="mois" data-m="${i + 1}" data-tip="${MOIS[i]} ${S.an}\nRevenus : ${eur(m.revenus)}\nDépenses : ${eur(m.sorties)}\nÉpargne : ${eur(m.epargne)}\nReste à vivre : ${eur(m.resteAnnuel)}"/></g>`; });
  { // reste à vivre de chaque mois, relié par une courbe lissée (les mois vides sont sautés)
    const pts = vis.map((mm, p) => { const m = Y[mm - 1]; return (m.revenus || m.sorties || m.epargne) ? { x: g.l + lw * (p + .5), y: Math.min(y(0), y(Math.max(0, m.resteAnnuel))), neg: m.resteAnnuel < 0 } : null; });
    const morceaux = []; let cur = [];
    pts.forEach(p => { if (p) cur.push(p); else if (cur.length) { morceaux.push(cur); cur = []; } }); if (cur.length) morceaux.push(cur);
    const lisse = P => P.length < 2 ? '' : P.reduce((d, p, k) => { if (!k) return `M${p.x},${p.y}`;
      const a0 = P[k - 2] || P[k - 1], a1 = P[k - 1], a2 = p, a3 = P[k + 1] || p, t = 0.18;
      return d + `C${(a1.x + (a2.x - a0.x) * t).toFixed(1)},${(a1.y + (a2.y - a0.y) * t).toFixed(1)} ${(a2.x - (a3.x - a1.x) * t).toFixed(1)},${(a2.y - (a3.y - a1.y) * t).toFixed(1)} ${a2.x.toFixed(1)},${a2.y.toFixed(1)}`; }, '');
    svg += `<g class="courbe-an" aria-hidden="true">${morceaux.map(P => `<path d="${lisse(P)}" pathLength="1"/>`).join('')}${pts.filter(Boolean).map((p, k) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.6" class="${p.neg ? 'neg' : ''}" style="--k:${k}"/>`).join('')}</g>`;
  }
  const cats = S.data.categories.map((c, i) => ({ nom: c.nom, v: Y.map(m => m.cats[i].total) })).concat([{ nom: 'Sans catégorie', v: Y.map(m => m.sansCat.total) }]).filter(c => S.catsVides || c.v.some(v => Math.abs(v) > 0.005));
  const ligne = (nom, f, cl = '') => { const v = Y.map(f); return `<tr class="${cl}"><td class="nom">${nom}</td>${v.map((x, i) => moisVisibles(S.an).includes(i + 1) ? `<td class="num ${x < -0.005 ? 'neg' : ''}"${i + 1 === S.mois ? ' style="background:var(--survol)"' : ''}>${nb(x) || '<span class="faible">0</span>'}</td>` : '').join('')}<td class="num"><b>${fNb.format(v.reduce((a, b) => a + b, 0))}</b></td></tr>`; };
  const tot = k => Y.reduce((s, m) => s + m[k], 0);
  return `<div class="entete"><h1>Année ${S.an}</h1><p></p><button class="btn fort" data-act="bilan">Bilan ${S.an}</button></div>
  <section class="bloc"><div class="titre"><h2>Revenus et dépenses par mois</h2><div class="legende"><span><i style="background:var(--revenus)"></i>Revenus</span><span><i style="background:var(--sorties)"></i>Dépenses hors épargne</span><span><i class="leg-courbe"></i>Reste à vivre</span></div></div>
    ${MOB() ? `<ul class="an-mois" aria-label="Revenus et dépenses par mois en ${S.an}">${vis.map(mm => { const m = Y[mm - 1], mx = Math.max(100, ...Y.map(x => Math.max(x.revenus, x.sorties)));
      return `<li class="${mm === S.mois ? 'ici' : ''}" data-act="mois" data-m="${mm}"><div class="am-t"><b>${MOIS[mm - 1]}</b><span class="num ${m.resteAnnuel < -0.005 ? 'neg' : m.resteAnnuel > 0.005 ? 'pos' : ''}">Reste ${m.resteAnnuel > 0.005 ? '+' : ''}${eur(m.resteAnnuel)}</span></div>
        <div class="am-l"><span>Revenus</span><i class="rev" style="width:${Math.max(1, m.revenus / mx * 100).toFixed(1)}%"></i><span class="num">${eur0(m.revenus)}</span></div>
        <div class="am-l"><span>Dépenses</span><i class="sor" style="width:${Math.max(1, m.sorties / mx * 100).toFixed(1)}%"></i><span class="num">${eur0(m.sorties)}</span></div></li>`; }).join('')}</ul>` : `<svg class="graph-an" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Revenus et dépenses par mois en ${S.an}">${DEFS_VERRE}${svg}</svg>`}
    <div class="detail"><div><small>Revenus de l’année</small><b>${eur(tot('revenus'))}</b></div><div><small>Dépenses hors épargne</small><b>${eur(tot('sorties'))}</b></div><div><small>Épargne</small><b>${eur(tot('epargne'))}</b></div><div><small>Reste après épargne, cumulé</small><b class="${tot('resteAnnuel') < 0 ? 'neg' : 'pos'}">${eur(tot('resteAnnuel'))}</b></div></div></section>
  <section class="bloc"><div class="titre"><h2>Dépenses par catégorie et par mois</h2><label class="doux"><input type="checkbox" data-act="catsVides"${S.catsVides ? ' checked' : ''}> Afficher les catégories vides</label></div>
    <div class="defile"><table class="serre tab-annee"><thead><tr><th>Catégorie</th>${moisVisibles(S.an).map(mm => `<th class="num">${court(mm)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
    ${cats.map(c => ligne(esc(c.nom), (m, i) => c.v[i])).join('')}
    ${ligne('Dépenses hors crédits et épargne', m => m.depRec + m.depPonct, 'somme')}${ligne('Mensualités de crédits', m => m.credits, 'somme')}${ligne('Total des dépenses hors épargne', m => m.sorties, 'somme')}
    ${ligne('Revenus', m => m.revenus, 'somme')}${ligne('Épargne', m => m.epargne, 'somme')}${ligne('Reste à vivre après épargne', m => m.resteAnnuel, 'somme')}
    </tbody></table></div></section>`;
};

// ---------- Paramètres ----------
// Sections repliables des Paramètres : « Mes données » ouverte au départ, puis l'état choisi est retenu
function regOuvert(k) { const o = S.data.regOuvertes || ['donnees']; return o.includes(k); }
document.addEventListener('toggle', e => { const d = e.target;
  if (d.classList && d.classList.contains('rec-inactives')) { (C.inactOuv = C.inactOuv || {})[d.dataset.g] = d.open; return; }
  if (d.classList && d.classList.contains('cr-detail')) { (C.crOuv = C.crOuv || {})[d.dataset.cid] = d.open; return; }
  if (d.classList && d.classList.contains('cats-det')) { C.catsOuv = d.open; return; }
  if (d.classList && d.classList.contains('pli-tags')) { if ((S.data.tagsOuvert !== false) !== d.open) { S.data.tagsOuvert = d.open; enregistrer(); } return; } // ouvert ou replié : gardé dans les données (même choix sur tous les appareils)
  if (d.classList && d.classList.contains('pt-pli')) { if (!!S.data.ptOuvert !== d.open) { S.data.ptOuvert = d.open; enregistrer(); } return; }
  if (!d.classList || !d.classList.contains('reg-sec')) return; const k = d.dataset.sec, o = new Set(S.data.regOuvertes || ['donnees']);
  if (d.open === o.has(k)) return; d.open ? o.add(k) : o.delete(k); S.data.regOuvertes = [...o]; enregistrer(); }, true);
RENDUS.parametres = () => `<div class="entete"><h1>Paramètres</h1></div>
  <details class="reg-sec" data-sec="donnees"${regOuvert('donnees') ? ' open' : ''}><summary><span><b>Mes données</b><small>Comptes, catégories, emplacement et sauvegardes</small></span></summary><div class="reg-corps">
  <div class="deux"><div class="col-donnees"><section class="bloc comptes-param">    <div class="titre"><h2>Comptes courants</h2><button class="btn petit" data-act="ccAjouter">Ajouter un compte</button></div>
    <p class="doux" style="margin:0 0 8px">Un compte joint, un deuxième compte bancaire… Chacun a son solde ; choisissez le compte au moment de la saisie. Les dépenses de tous les comptes comptent dans vos budgets.</p>
    <div class="liste-simple">
      <div><span>${esc(nomCC('principal'))}<br><span class="faible">${/principal/i.test(nomCC('principal')) ? 'Son solde' : 'Compte principal : son solde'} est suivi dans la Synthèse.</span></span><button class="btn petit" data-act="ccRenommer">Renommer</button></div>
      <div class="seuil-param"><span>Me prévenir si le solde prévu passe sous<br><span class="faible">Alerte dans la cloche, en plus de l’alerte de découvert. Laissez vide pour ne pas l’utiliser.</span></span><span class="champ-seuil"><input type="text" inputmode="decimal" data-chg="seuil" value="${S.data.seuilSolde != null ? String(S.data.seuilSolde).replace('.', ',') : ''}" placeholder="ex. 200" aria-label="Seuil d’alerte du solde en euros"> €</span></div>
      ${CCS().map((c, i) => { const k = Calc.soldeCompte(C.ctx, c, AUJ); return `<div><span>${esc(c.nom)}<br><span class="faible">${k ? 'Solde estimé : <b class="num">' + eur(k.actuel) + '</b>' : 'Solde non indiqué'}</span></span><span class="outils">${ico('ccModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('ccSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</span></div>`; }).join('')}
    </div>
    <div class="liste-simple" style="margin-top:6px"><div><span>Début du suivi<br><span class="faible">Avant ce mois, les montants récurrents prévus ne sont pas comptés.</span></span><span class="outils"><b>${S.data.debutSuivi ? MOIS[Number(S.data.debutSuivi.slice(5, 7)) - 1] + ' ' + S.data.debutSuivi.slice(0, 4) : 'Non défini'}</b><button class="btn" data-act="debutSuivi">Modifier</button></span></div></div>
  </section>
    <section class="bloc emplacement-param"><div class="titre"><h2>Emplacement et sauvegardes</h2></div>
    ${blocStockages()}
    <h3 class="sous-titre-donnees">Copies et export</h3>
    <div class="liste-simple">
      <div><span>Enregistrer une copie de sauvegarde ailleurs</span><button class="btn" data-act="exportJSON">Exporter</button></div>
      <div><span>Restaurer une copie de sauvegarde</span><button class="btn" data-act="importJSON">Restaurer…</button></div>
      <div><span>Reprendre un classeur Suivi_Budget.xlsx<br><span class="faible">Remplace toutes les données de l’application.</span></span><button class="btn" data-act="importXLSX">Importer…</button></div>
      <div><span>Exporter les opérations pour Excel</span><button class="btn" data-act="exportCSV">Exporter en CSV</button></div>
    </div></section>
</div>
  <section class="bloc cats-param">${MOB() ? `<details class="cats-det"${C.catsOuv ? ' open' : ''}><summary><b>Catégories (${S.data.categories.length})</b><small>Budgets, icônes, mensualités de crédit</small></summary>` : ''}<div class="titre"><div><h2>Catégories</h2><p>« Crédit » : compté comme mensualité.</p></div><button class="btn fort" data-act="catAjouter">Ajouter une catégorie</button></div>
    <table><thead><tr><th>Catégorie</th><th>Crédit</th><th class="num">Budget mensuel</th><th></th></tr></thead><tbody>
    ${S.data.categories.map((c, i) => { const n = S.data.ops.filter(o => norm(o.cat) === norm(c.nom)).length + S.data.recs.filter(r => norm(r.cat) === norm(c.nom)).length;
      return `<tr data-cat="${esc(c.nom)}"><td><button type="button" class="cat-choix" data-act="catIcone" data-i="${i}" title="Choisir l’icône et la couleur de « ${esc(c.nom)} »">${Deco.cat(c.nom)}<span class="crayon" aria-hidden="true">${ICO.modifier}</span></button></td><td>${c.credit ? '<span class="etiq bleu">crédit</span>' : ''}</td><td class="num">${typeof c.budget === 'number' ? eur0(c.budget) : '<span class="faible">—</span>'}</td><td class="actions">${ico('catModifier', 'modifier', 'Modifier', `data-i="${i}"`)}${ico('catSupprimer', 'supprimer', 'Supprimer', `data-i="${i}"`)}</td></tr>`; }).join('')}
    </tbody></table>${MOB() ? '</details>' : ''}</section></div>
  </div></details>
  <details class="reg-sec" data-sec="affichage"${regOuvert('affichage') ? ' open' : ''}><summary><span><b>Affichage</b><small>Thème, fond et sons</small></span></summary><div class="reg-corps">
  <section class="bloc"><div class="titre"><h2>Apparence</h2><label class="doux">Thème <select data-chg="theme">${THEMES.concat([['auto', 'Automatique (selon l’heure)']]).map(([k, l]) => `<option value="${k}"${(S.data.theme || 'encre') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    ${S.data.theme === 'auto' ? `<div class="liste-simple"><div><span>De 8 h à 20 h</span><select data-chg="themeJour">${THEMES.map(([k, l]) => `<option value="${k}"${(S.data.themeJour || 'verre-clair') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div><div><span>Le soir et la nuit</span><select data-chg="themeNuit">${THEMES.map(([k, l]) => `<option value="${k}"${(S.data.themeNuit || 'nuit') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>` : ''}
    ${blocFonds()}
    <div class="liste-simple"><div><span>Sons<br><span class="faible">Une pièce à l’ajout d’une opération, une caisse au paiement.</span></span><label class="interrupteur"><input type="checkbox" data-act="sons"${S.data.sons !== false ? ' checked' : ''}><span>${S.data.sons !== false ? 'Activés' : 'Coupés'}</span></label></div></div>
  </section>
  </div></details>
  <details class="reg-sec" data-sec="outils"${regOuvert('outils') ? ' open' : ''}><summary><span><b>Outils</b><small>Bilan de santé, relevé, jours de prélèvement, libellés</small></span></summary><div class="reg-corps">
 <section class="bloc"><div class="titre"><h2>Vérifier et corriger</h2></div>
    <div class="liste-simple">
      <div><span>Bilan de santé<br><span class="faible">Solde, « à venir » en retard, jours, catégories, crédits, doublons : tout vérifier d’un coup.</span></span><button class="btn fort" data-act="sante">Lancer</button></div>
      <div><span>Importer un relevé de la banque<br><span class="faible">Coche ce qui correspond, propose ce qui manque, met le solde à jour.</span></span><button class="btn" data-act="releve">Importer…</button></div>
      <div class="jours-param"><span>Jours de prélèvement<br><span class="faible">Devine le jour de chaque récurrente pour qu’elle soit ajoutée automatiquement en « à venir ».</span></span><button class="btn" data-act="autoTout">Ouvrir</button></div>
    </div></section>
  ${blocLibelles()}
  </div></details>`;

// ---------- Actions ----------
function telecharger(nom, contenu, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([contenu], { type })); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function choisirFichier(accept, fn) { const f = $('#fichier'); f.value = ''; f.accept = accept; f.onchange = () => { if (f.files[0]) fn(f.files[0]); }; f.click(); }
function remplacerDonnees(d, source) {
  const r = `${pl(d.ops.length, 'opération')}, ${pl(d.recs.length, 'dépense récurrente')}, ${pl(d.revs.length, 'revenu récurrent')}, ${pl(d.credits.length, 'crédit')}, ${pl(d.comptes.length, 'compte d’épargne', 'comptes d’épargne')}, ${pl(d.categories.length, 'catégorie')}.`;
  confirmer('Remplacer toutes les données ?', `${source} contient : ${r}\n\nLes données actuelles de l’application seront remplacées (vous pourrez annuler juste après).`, 'Remplacer', () => modifier('Données remplacées', () => { const th = S.data.theme; S.data = normaliser(d); if (th && !S.data.theme) S.data.theme = th; }));
}
function normaliser(d) {
  for (const k of ['categories', 'ops', 'recs', 'revs', 'credits', 'releves', 'comptes', 'objectifs']) if (!Array.isArray(d[k])) d[k] = [];
  d.recs.concat(d.revs).forEach(r => { if (!r.forces) r.forces = {}; });
  d.version = 1; d.seq = Math.max(d.seq || 1000, plusGrandId(d));
  // Réparation : deux éléments avec le même numéro (saisies sur deux appareils) ; le second reçoit un numéro neuf
  for (const k of ['ops', 'recs', 'revs', 'credits', 'releves', 'comptes', 'objectifs']) { const vus = new Set();
    d[k].forEach(x => { if (!x || !x.id) return; if (vus.has(x.id)) { const p = String(x.id).replace(/\d+$/, '') || 'o'; x.id = p + (d.seq += 1); } vus.add(x.id); }); }
  return d;
}
function animerSortie(fn) { // la ligne ou la carte cliquée se replie et glisse à gauche, puis la suppression a lieu
  const el = C.dernierClic && C.dernierClic.isConnected && C.dernierClic.closest('tr, .carte, .liste-simple > div');
  if (!el || calme() || el.closest('dialog')) return fn();
  el.classList.add('sortie'); setTimeout(fn, 380);
}
const supprimerDe = (liste, i, nom) => (jouer('suppr'), animerSortie(() => modifier(`« ${nom} » supprimé`, () => liste.splice(i, 1), { compte: 5 })));
const ACT = {
  voirHorsReleve: e => { S.vue = 'operations'; S.filtre = Object.assign(S.filtre, { horsRel: !e.off, tag: '', q: '', doublons: false }); C.cascade = true; rendre(); const o = $('#ops'); if (o && !e.off) o.scrollIntoView({ block: 'start', behavior: calme() ? 'auto' : 'smooth' }); },
  horsReleveOk: e => { const o = S.data.ops.find(x => x.id === e.id); if (!o) return; modifier(`« ${o.lib || o.type} » gardée : elle n’est plus signalée`, () => { delete o.horsReleve; o.releveOk = true; }); },
  // Budgets : rendre le reste au compte avant la fin du mois (ou le remettre de côté) — pour le mois affiché
  budgetLiberer: e => { const cle = `${S.an}-${String(S.mois).padStart(2, '0')}`, M = C.M, n = s => String(s || '').trim().toLowerCase();
    const cats = e.cat === '*' ? M.cats.filter(c => c.budget > 0 && !c.libere && c.dispo > 0.005) : M.cats.filter(c => n(c.nom) === n(e.cat)); if (!cats.length) return;
    const rendre = e.cat === '*' || !cats[0].libere, somme = cats.reduce((t, c) => t + Math.max(0, c.dispo), 0);
    modifier(rendre ? `${e.cat === '*' ? 'Budgets restants' : '« ' + cats[0].nom + ' »'} : ${eur(somme)} rendus au compte` : `« ${cats[0].nom} » : reste remis de côté`, () => {
      const L = S.data.budgetsLiberes = S.data.budgetsLiberes || {}; let l = (L[cle] || []).filter(x => !cats.some(c => n(c.nom) === n(x)));
      if (rendre) l = l.concat(cats.map(c => c.nom)); if (l.length) L[cle] = l; else delete L[cle];
      Object.keys(L).forEach(k => { if (k < `${S.an - 1}-01`) delete L[k]; }); }); },
  calJour: e => { const E = C.calE; if (!E) return; const d = Number(e.d); C.calJour = { cle: E.y + '-' + E.m, d };
    document.querySelectorAll('.cal-j, .cal-sj').forEach(b => { const on = Number(b.dataset.d) === d; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
    const z = $('#cal-det'); if (z) { z.innerHTML = detailJour(E, d); if (!calme()) { z.classList.remove('cal-maj'); void z.offsetWidth; z.classList.add('cal-maj'); } } },
  fond: e => { if (e.f === 'photo' && !S.data.fondPhoto) return choisirPhoto(); modifier(null, () => { if (e.f === 'theme') delete S.data.fond; else S.data.fond = e.f; }); appliquerFond(); },
  fondPhoto: () => choisirPhoto(),
  fondPhotoRetirer: async () => { try { await fetch('/api/fond', { method: 'DELETE' }); } catch (err) {} modifier('Photo de fond retirée', () => { delete S.data.fondPhoto; if (S.data.fond === 'photo') delete S.data.fond; }); appliquerFond(); },
  alertes: () => panneauAlertes(),
  alerteVue: e => { marquerVues([e.k]); },
  alertesToutVu: () => { marquerVues(alertes().filter(a => !a.sugg).map(a => a.cle)); },
  vieuxAvenir: () => { fermerPanneau(); dialogueVieuxAvenir(); },
  pointerVoir: () => { S.data.ptOuvert = true; S.vue = 'operations'; rendre(); $('#vue').scrollTop = 0; cibler('.a-pointer-rec'); },
  sante: () => { fermerPanneau(); dialogueSante(); },
  santeVue: e => { S.vue = e.v; rendre(); $('#vue').scrollTop = 0; if (e.s) cibler(e.s); },
  santeSansCat: () => { S.vue = 'operations'; S.filtre = Object.assign(S.filtre, { cat: '(sans)', q: '', type: '', doublons: false }); rendre(); $('#vue').scrollTop = 0; cibler('.bloc:has(#ops)'); },
  santeDoublons: () => ACT.alerteAller({ v: 'operations', d: 1 }),
  santeFinCredits: () => { const L = C.cred.liste.filter(r => r.statut === 'Terminé');
    modifier('Mensualités des crédits terminés arrêtées', () => L.forEach(r => S.data.recs.forEach(x => { if (Calc.cle(x.lib) === Calc.cle(r.c.nom) && x.actif !== false && !(x.fin && x.fin < AUJ)) x.fin = r.c.solde || r.fin || AUJ; }))); },
  alerteAller: e => { fermerPanneau(); if (e.c) return assistantCloture(); if (!e.v) return; S.vue = e.v; if (e.m) S.mois = Number(e.m);
    if (e.d) { S.filtre = Object.assign(S.filtre, { doublons: true, q: '', type: '', cat: '' }); C.cascade = true; }
    rendre(); $('#vue').scrollTop = 0; if (e.s) return cibler(e.s);
    if (e.d) requestAnimationFrame(() => { const b = $('#ops'); if (b) b.closest('.bloc').scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'start' }); }); },
  quitterDoublons: () => { S.filtre.doublons = false; C.cascade = true; rendreOps(); },
  bilan: e => bilanAnnee(Number(e.a) || S.an),
  defiNouveau: e => dialogueDefi(e.t, e.c),
  defiSupprimer: e => { const i = (S.data.defis || []).findIndex(d => d.id === e.id); if (i >= 0) supprimerDe(S.data.defis, i, 'Défi'); },
  catIcone: e => galerieIcones(Number(e.i)),
  historique: e => historiqueLibelle(e.l),
  ccAjouter: () => dialogueCC(null),
  ccModifier: e => dialogueCC(Number(e.i)),
  ccSupprimer: e => { const c = CCS()[Number(e.i)], n = S.data.ops.filter(o => o.cc === c.id || o.vers === c.id).length;
    confirmer('Supprimer « ' + c.nom + ' » ?', n ? `${pl(n, 'opération')} ${n > 1 ? 'sont rattachées' : 'est rattachée'} à ce compte. ${n > 1 ? 'Elles seront conservées' : 'Elle sera conservée'} et ${n > 1 ? 'rattachées' : 'rattachée'} au compte principal.` : 'Aucune opération n’y est rattachée.', 'Supprimer', () =>
      modifier(`« ${c.nom} » supprimé`, () => { S.data.ops.forEach(o => { if (o.cc === c.id) delete o.cc; if (o.vers === c.id) delete o.vers; }); S.data.ccs.splice(Number(e.i), 1); if (!S.data.ccs.length) delete S.data.ccs; }, { compte: 5 })); },
  ccRenommer: () => formulaire('Renommer le compte principal', [{ k: 'nom', label: 'Nom', requis: true, large: true }], { nom: nomCC('principal') }, v => modifier('Compte renommé', () => { S.data.nomPrincipal = v.nom; })),
  onedrive: () => modifier(S.data.onedrive ? 'Copie dans OneDrive arrêtée' : 'Copie dans OneDrive activée', () => { S.data.onedrive = !S.data.onedrive; }) || setTimeout(() => fetch('/api/onedrive').then(r => r.json()).then(x => { C.od = x; if (S.vue === 'parametres') rendre(); }), 900),
  onedriveMaintenant: async e => { const b = e.el || null; try { C.od = await (await fetch('/api/onedrive', { method: 'POST' })).json(); toast(C.od.erreur ? 'Copie impossible : ' + C.od.erreur : 'Données copiées dans OneDrive'); } catch (err) { toast('Copie impossible. Réessayez.'); } if (S.vue === 'parametres') rendre(); },
  onedriveOuvrir: () => fetch('/api/onedrive/ouvrir', { method: 'POST' }),
  lot: () => dialogueLot(),
  premiereOp: () => { const l = $('#s_lib'); if (!l) return; l.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' }); l.focus({ preventScroll: true }); const z = l.closest('.bloc'); if (z && !calme()) { z.classList.remove('appel'); void z.offsetWidth; z.classList.add('appel'); } },
  retourner: e => { // retourne la fiche sans tout redessiner, pour que l'animation 3D se joue
    C.retournees = C.retournees || {}; const ouvert = C.retournees[e.cid] = !C.retournees[e.cid];
    const carte = document.querySelector(`.carte-credit[data-cid="${e.cid}"]`); if (!carte) return;
    carte.classList.toggle('retournee', ouvert);
    carte.querySelector('.avant').inert = ouvert; carte.querySelector('.dos').inert = !ouvert;
    const b = carte.querySelector(ouvert ? '.dos [data-act=retourner]' : '.avant [data-act=retourner]'); if (b) setTimeout(() => b.focus({ preventScroll: true }), 300);
  },
  sons: () => { modifier(null, () => { S.data.sons = S.data.sons === false; }); if (S.data.sons !== false) jouer('piece'); },
  replier: () => { setTimeout(recalerRepere, 200); setTimeout(recalerRepere, 420); const r = document.documentElement.dataset.nav !== 'replie'; document.documentElement.dataset.nav = r ? 'replie' : ''; document.documentElement.dataset.navVoulu = r ? 'replie' : ''; try { localStorage.setItem('mc-nav', r ? 'replie' : ''); } catch (err) {} rendre(); },
  vue: e => { if (e.v === 'synthese' && S.vue !== 'synthese' && C.morphDe && morphRetour()) return; if (e.v !== 'synthese' && e.v !== S.vue) C.morphDe = null; if (e.v !== S.vue) S.filtre.doublons = false; S.edition = false; S.vue = e.v; rendre(); $('#vue').scrollTop = 0; if (e.s) cibler(e.s); },
  mois: e => { if (Number(e.m) !== S.mois) jouer('mois'); C.sens = Math.sign(Number(e.m) - S.mois); S.mois = Number(e.m); S.filtre.mois = null; S.filtre.an = null; rendre(); },
  an: e => { const b0 = debutMois(); if (b0 && Number(e.d) < 0 && S.an <= b0.y) return; jouer('mois'); C.sens = Math.sign(Number(e.d)); S.an += Number(e.d); S.filtre.mois = null; S.filtre.an = null; rendre(); },
  catsVides: () => { S.catsVides = !S.catsVides; rendre(); },
  filtreMois: e => { S.filtre.mois = Number(e.m); S.filtre.an = Number(e.a); rendre(); },
  opPaye: async e => { const o = S.data.ops.find(o => o.id === e.id), ir = C.ctx.recIdx.get(Calc.cle(o.remplace || o.lib));
    const tr = document.querySelector(`tr[data-oid="${e.id}"]`), btn = tr && tr.querySelector('[data-act=opPaye]');
    if (tr && tr.classList.contains('paiement')) return;
    const om = { montant: num(o.montant), garder: ir != null ? 'Garder ce montant pour les mois suivants' : null };
    const d = await choisirDatePaiement(btn || C.dernierClic, `${o.lib || 'Dépense'} : payée le…`, om); if (d == null) return;
    jouer('caisse');
    const valider = () => { C.flash = e.id; modifier(`« ${o.lib || 'Dépense'} » payée${d ? ' le ' + dfr(d) : ''}` + (Math.abs(om.montant - num(o.montant)) > 0.004 ? ` (${eur(om.montant)})` : '') + (ir != null ? ` : « ${S.data.recs[ir].lib} » pointée` : '') + (om.garde ? ', nouveau montant gardé' : ''), () => { passerEnPaye(o, d); o.montant = om.montant; o.cree = Date.now(); if (om.garde) S.data.recs[ir].montant = om.montant; }); };
    if (!tr || calme()) return valider();
    if (tr.classList.contains('paiement')) return;
    tr.classList.add('paiement');
    btn.outerHTML = '<span class="coche-paye" role="img" aria-label="Payé"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="11"/><path d="M8 13.5l3.4 3.4L18.5 9.5"/></svg></span>';
    setTimeout(valider, 820); },
  releve: () => choisirReleve(),
  cloturer: () => assistantCloture(),
  equilibrer: () => {
    const K = C.compte; if (!K) return;
    const t = Calc.pd(AUJ), ep = C.ep || Calc.epargne(C.ctx, t.y, AUJ), soldes = new Map((ep.comptes || []).map(k => [k.c.nom, Calc.r2(k.solde)]));
    const optsCpt = S.data.comptes.map(c => [c.nom, soldes.has(c.nom) ? `${c.nom} (${eur(soldes.get(c.nom))})` : c.nom]);
    const E0 = equilibre(K, num(S.data.garderFinMois || 0));
    formulaire('Équilibrer avec l’épargne', [
      { k: 'garder', label: 'Garder sur le compte courant (€)', type: 'nombre', aide: 'Un petit coussin pour les imprévus. 0 pour tout équilibrer.' },
      { k: 'sens', label: 'Opération', type: 'select', options: [['mettre', 'Mettre de côté sur l’épargne'], ['retirer', 'Retirer de l’épargne']] },
      { k: 'montant', label: 'Montant (€)', type: 'nombre', requis: true, large: true },
      { k: 'compte', label: 'Compte d’épargne', type: 'select', options: optsCpt }],
      { garder: num(S.data.garderFinMois || 0), sens: E0.sens || 'mettre', montant: E0.montant, compte: S.data.comptes[0].nom },
      v => {
        if (!(v.montant > 0)) return;
        const mettre = v.sens === 'mettre', cat = (S.data.categories.find(c => Calc.estEpargne(c.nom)) || {}).nom || 'Divers';
        modifier(mettre ? `${eur(v.montant)} mis de côté sur ${v.compte}` : `${eur(v.montant)} retirés de ${v.compte}`, () => {
          S.data.garderFinMois = v.garder || 0;
          S.data.ops.push(neuve({ id: nid('o'), mois: t.m, annee: t.y, date: AUJ, type: mettre ? 'Épargne' : 'Retrait épargne', cat, lib: mettre ? 'Mise de côté fin de mois' : 'Renflouement depuis l’épargne', montant: v.montant, compte: v.compte, remplace: '', cree: Date.now() }));
        });
      },
      { texte: `Prévu au ${dfr(Calc.iso(t.y, t.m, Calc.joursMois(t.y, t.m)))}, budgets restants compris : ${eur(K.marge)} sur le compte courant.`, ok: 'Valider',
        liaison: form => { const g = form.querySelector('#f_garder'), se = form.querySelector('#f_sens'), mt = form.querySelector('#f_montant'), cp = form.querySelector('#f_compte');
          // Aperçu en direct : soldes de l'épargne et du compte courant avant / après l'opération
          const ap = document.createElement('div'); ap.className = 'apercu-eq'; form.querySelector('.grille').after(ap);
          const ligne = (nom, avant, apres) => `<div class="aq-l"><span>${esc(nom)}</span><span class="num">${eur(avant)}</span><span class="aq-fl" aria-hidden="true">→</span><b class="num ${apres < -0.005 ? 'neg' : ''}">${eur(apres)}</b></div>`;
          const maj = () => { const m = Math.max(0, lireNombre(mt.value) || 0), sg = se.value === 'mettre' ? 1 : -1, av = soldes.has(cp.value) ? soldes.get(cp.value) : 0;
            const apEp = Calc.r2(av + sg * m);
            ap.innerHTML = `<small>Après l’opération (estimation)</small>${ligne(cp.value, av, apEp)}${ligne('Compte courant, fin de mois', K.marge, Calc.r2(K.marge - sg * m))}${apEp < -0.005 ? '<p class="aq-alerte">Le compte d’épargne passerait en négatif : réduisez le montant.</p>' : ''}`; };
          g.addEventListener('input', () => { const E = equilibre(K, lireNombre(g.value) || 0); if (E.sens) se.value = E.sens; mt.value = String(E.montant).replace('.', ','); maj(); });
          [mt, se, cp].forEach(el => { el.addEventListener('input', maj); el.addEventListener('change', maj); });
          maj(); } });
  },
  solde: () => formulaire(C.compte ? 'Mettre à jour le solde du compte' : 'Solde de votre compte courant', [{ k: 'montant', label: 'Solde affiché par votre banque (€)', type: 'nombre', requis: true, large: true, aide: 'Regardez-le sur l’appli de votre banque. Les opérations saisies ensuite le feront évoluer.' }, { k: 'date', label: 'À la date du', type: 'date', requis: true }],
    { montant: C.compte ? C.compte.banque : null, date: AUJ }, v => modifier('Solde enregistré', () => {
      const L = C.pointSolde || [], non = L.filter(x => !x.coche && x.avant).map(x => x.id), deja = L.filter(x => x.coche && !x.avant).map(x => x.id);
      S.data.solde = { montant: v.montant, date: v.date, ts: Date.now() }; if (non.length) S.data.solde.nonDebites = non; if (deja.length) S.data.solde.dejaDebites = deja; }),
    { texte: C.compte ? `D’après vos saisies, votre banque devrait afficher ${eur(C.compte.banque)}${C.compte.banque !== C.compte.actuel ? ` (les dépenses « à venir » n’y sont pas encore)` : ''}. Tapez le solde réel : l’écart s’affiche ci-dessous, et le calcul repartira de ce montant.` : '', liaison: lierPointageSolde }),
  debutSuivi: () => formulaire('Début du suivi', [{ k: 'd', label: 'Premier mois suivi dans l’application', type: 'date', large: true, aide: 'Choisissez un jour quelconque du mois. Laissez vide pour compter les montants prévus sur tous les mois.' }], { d: S.data.debutSuivi ? S.data.debutSuivi + '-01' : '' },
    v => modifier('Début du suivi enregistré', () => { S.data.debutSuivi = v.d ? v.d.slice(0, 7) : ''; })),
  groupe: e => {
    if (S.ouverts[e.k] && !calme()) { // replier : les lignes se referment avant de disparaître
      const p = [...document.querySelectorAll('#ops tr.paquet')].find(t => t.dataset.kg === e.k); let tr = p && p.nextElementSibling;
      while (tr && tr.classList.contains('membre')) { tr.classList.add('referme'); tr = tr.nextElementSibling; }
      S.ouverts[e.k] = false; setTimeout(rendreOps, 230); return; }
    S.ouverts[e.k] = !S.ouverts[e.k]; if (S.ouverts[e.k]) C.deplie = e.k; rendreOps(); },
  grouper: () => { S.grouper = !S.grouper; rendreOps(); },
  importTel: () => formulaire('Importer les opérations du téléphone', [{ k: 't', label: 'Collez ici (Ctrl+V) ce que la page « Saisie MesComptes » a copié', type: 'texte', large: true, requis: true }], {}, v => {
    let d; try { d = JSON.parse(v.t); } catch (e) { return 'Ce texte ne vient pas de la page « Saisie MesComptes ». Sur cette page, cliquez sur « Copier pour MesComptes », puis collez ici.'; }
    if (!d || d.mescomptes !== 1 || !Array.isArray(d.ops)) return 'Ce texte ne vient pas de la page « Saisie MesComptes ».';
    const deja = new Set(S.data.importes || []), neuves = d.ops.filter(o => o && o.id && !deja.has(o.id) && typeof o.montant === 'number' && Calc.TYPES.includes(o.type));
    if (!neuves.length) return d.ops.length ? 'Ces opérations ont déjà été importées. Vous pouvez vider la liste sur le téléphone.' : 'La liste est vide.';
    modifier(`${pl(neuves.length, 'opération importée', 'opérations importées')} du téléphone` + (d.ops.length > neuves.length ? ` (${pl(d.ops.length - neuves.length, 'déjà importée, ignorée', 'déjà importées, ignorées')})` : ''), () => {
      S.data.importes = (S.data.importes || []).concat(neuves.map(o => o.id)).slice(-2000);
      neuves.forEach(o => { const dt = /^\d{4}-\d{2}-\d{2}$/.test(o.date || '') ? o.date : AUJ, p = Calc.pd(dt);
        S.data.ops.push(neuve({ id: nid('o'), mois: p.m, annee: p.y, date: dt, type: o.type, cat: String(o.cat || ''), lib: String(o.lib || ''), montant: o.montant, compte: '', remplace: '' })); }); });
  }, { ok: 'Importer', texte: 'Sur le PC, ouvrez la page « Saisie MesComptes » dans Claude et cliquez sur « Copier pour MesComptes », puis revenez coller ici.' }),
  pasDoublon: e => { const x = C.ctx.ops.find(x => x.o.id === e.id), k = Calc.cleDoublon(x), groupe = C.ctx.ops.filter(y => C.doublons.has(y.o.id) && Calc.cleDoublon(y) === k);
    modifier(`${groupe.length} lignes « ${x.o.lib} » marquées « pas un doublon »`, () => groupe.forEach(y => { y.o.pasDoublon = true; })); },
  edition: () => { S.edition = !S.edition; rendre(); if (!S.edition) toast('Disposition enregistrée'); },
  tuilesDefaut: () => modifier('Disposition d’origine rétablie', () => { delete S.data.tuiles; }),
  tuileCompacte: e => changerTuiles(c => { c.compactes = c.compactes.includes(e.t) ? c.compactes.filter(k => k !== e.t) : c.compactes.concat(e.t); }),
  tuileCacher: e => changerTuiles(c => { c.caches = c.caches.includes(e.t) ? c.caches.filter(k => k !== e.t) : c.caches.concat(e.t); }),
  tuileBouger: e => changerTuiles(c => { const i = c.ordre.indexOf(e.t), j = i + Number(e.d); if (j < 0 || j >= c.ordre.length) return; c.ordre.splice(i, 1); c.ordre.splice(j, 0, e.t); }),
  voirCat: e => { S.vue = 'operations'; S.filtre = Object.assign(S.filtre, { cat: e.c, q: '', type: '', mois: null, an: null }); rendre(); $('#vue').scrollTop = 0; cibler('.bloc:has(#ops)'); },
  pointerRec: e => pointer('rec', Number(e.i)), pointerRev: e => pointer('rev', Number(e.i)),
  pointerCredit: e => { // échéance d'un crédit sans récurrente : dépense au nom du crédit, dans une catégorie crédit
    const c = S.data.credits.find(x => x.id === e.c); if (!c) return;
    const ec = (C.Mauj && C.Mauj.echCredits || []).concat((anneeCalc(S.an).mois[S.mois - 1].echCredits) || []).find(x => x.id === e.c && x.date === e.d); if (!ec) return;
    const cat = catCredit();
    const om = { montant: ec.v };
    choisirDatePaiement(C.dernierClic, `${c.nom} : payé le…`, om).then(d => { if (d == null) return; jouer('caisse');
      modifier(`Échéance « ${c.nom} » payée${d ? ' le ' + dfr(d) : ''} (${eur(om.montant)})`, () => S.data.ops.push(neuve({ id: nid('o'), mois: ec.mois, annee: ec.annee, date: d, type: 'Dépense', cat, lib: c.nom, montant: om.montant, compte: '', remplace: '' }))); });
  },
  opModifier: e => dialogueOp(S.data.ops.find(o => o.id === e.id), 'Modifier l’opération', false),
  opCopier: e => { const o = S.data.ops.find(o => o.id === e.id); dialogueOp(Object.assign({}, o, { mois: S.mois, annee: S.an, date: '' }), 'Dupliquer l’opération', true); },
  opSupprimer: e => { const i = S.data.ops.findIndex(o => o.id === e.id); supprimerDe(S.data.ops, i, S.data.ops[i].lib || S.data.ops[i].type); },
  recAjouter: () => dialogueRec('rec', null), revAjouter: () => dialogueRec('rev', null),
  recModifier: e => dialogueRec('rec', Number(e.i)), revModifier: e => dialogueRec('rev', Number(e.i)),
  recSupprimer: e => supprimerDe(S.data.recs, Number(e.i), S.data.recs[e.i].lib), revSupprimer: e => supprimerDe(S.data.revs, Number(e.i), S.data.revs[e.i].lib),
  forcer: e => { const r = S.data[e.g + 's'][e.i], cle = S.an + '-' + e.m, a = r.forces && r.forces[cle];
    formulaire(`${r.lib} — ${MOIS[e.m - 1]} ${S.an}`, [{ k: 'v', label: 'Montant de ce mois (€)', type: 'nombre', large: true, aide: 'Laissez vide pour revenir au calcul automatique (montant prévu, ou montant saisi dans Opérations). Tapez 0 si rien n’a été payé.' }], { v: typeof a === 'number' ? a : null },
      v => modifier('Montant du mois mis à jour', () => { r.forces = r.forces || {}; if (v.v == null) delete r.forces[cle]; else r.forces[cle] = v.v; })); },
  autoTout: () => dialogueJours(),
  libIgnorer: e => modifier('Gardés séparés : ce regroupement ne sera plus proposé', () => { S.data.libellesIgnores = (S.data.libellesIgnores || []).concat(e.sig); }),
  libRegrouper: e => {
    const el = [...document.querySelectorAll('.lg')].find(x => x.dataset.sig === e.sig); if (!el) return;
    const nom = el.querySelector('.lg-nom input').value.trim(), choisis = new Set([...el.querySelectorAll('.lg-v input:checked')].map(x => x.value));
    if (!nom) return toast('Indiquez le nom retenu.');
    const n = S.data.ops.filter(o => choisis.has(o.lib) && o.lib !== nom).length;
    if (!n && ![...choisis].some(l => l !== nom)) return toast('Cochez au moins un autre nom.');
    modifier(`${pl(n, 'opération renommée', 'opérations renommées')} en « ${nom} »`, () => {
      choisis.forEach(l => { if (l !== nom) renommerLibelle(l, nom, { exact: true }); });
      S.data.alias = Object.assign({}, S.data.alias); choisis.forEach(l => { if (l !== nom) S.data.alias[Calc.cle(l)] = nom; });
      const reste = [...el.querySelectorAll('.lg-v input:not(:checked)')].length; if (reste) S.data.libellesIgnores = (S.data.libellesIgnores || []).concat(e.sig); // le reste : gardé à part
    });
  },
  habAjouter: e => { const h = C.hab.find(h => h.cle === e.k); modifier(`« ${h.lib} » ajouté aux récurrentes`, () => S.data.recs.push({ id: nid('r'), lib: h.lib, cat: h.cat || '', montant: h.dernier, actif: true, forces: {}, jour: null })); },
  habIgnorer: e => modifier('Suggestion ignorée', () => { (S.data.ignores = S.data.ignores || []).push(e.k); }),
  creditAjouter: () => dialogueCredit(null), creditModifier: e => dialogueCredit(Number(e.i)),
  creditPlusieursFois: () => dialoguePlusieursFois(),
  creditSolder: e => dialogueSolder(e.cid),
  creditRecurrente: e => { const c = S.data.credits.find(x => x.id === e.cid), rec = recPourCredit(c);
    if (!rec) return toast('Mensualité inconnue : indiquez-la dans la fiche du crédit.');
    modifier(`« ${c.nom} » ajouté aux récurrentes : ${eur(rec.montant)} par mois`, () => { S.data.recs.push(rec); autoPointer(); }); },
  creditDeclarer: e => { const x = creditsPossibles().find(y => y.cle === e.k); if (!x) return;
    const org = ((x.lib || '').match(ORGS_CREDIT) || [''])[0]; dialoguePlusieursFois({ nom: x.lib, organisme: /^[a-z]/i.test(org) ? org[0].toUpperCase() + org.slice(1).toLowerCase() : '', date1: x.date || AUJ, paye1: false, cle: x.cle }); },
  creditIgnorer: e => modifier('Ce paiement ne sera plus proposé comme crédit', () => { S.data.creditsIgnores = (S.data.creditsIgnores || []).concat(e.k); }),
  creditSimuler: e => { S.creditSel = e.id; S.sim.montant = String(Calc.r2((C.cred.liste.find(r => r.c.id === e.id) || {}).restant || 0)).replace('.', ','); rendre();
    setTimeout(() => { const el = document.querySelector('[data-chg=simMontant]'); el && el.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' }); }, 60); },
  creditSupprimer: e => supprimerDe(S.data.credits, Number(e.i), S.data.credits[e.i].nom),
  releveAjouter: () => formulaire('Nouveau relevé de capital restant dû', [{ k: 'credit', label: 'Crédit', type: 'select', options: S.data.credits.map(c => c.nom) }, { k: 'date', label: 'Date du relevé', type: 'date', requis: true }, { k: 'montant', label: 'Capital restant dû (€)', type: 'nombre', requis: true }, { k: 'note', label: 'Note' }],
    { date: AUJ, credit: (S.data.credits.find(c => c.id === S.creditSel) || {}).nom }, v => modifier('Relevé ajouté', () => S.data.releves.push(Object.assign({ id: nid('v') }, v)))),
  releveSupprimer: e => supprimerDe(S.data.releves, Number(e.i), 'Relevé'),
  compteAjouter: () => ACT.compteModifier({}),
  compteModifier: e => { const c = e.i == null ? {} : S.data.comptes[e.i];
    formulaire(e.i == null ? 'Nouveau compte d’épargne' : 'Modifier « ' + c.nom + ' »', [{ k: 'nom', label: 'Nom du compte', requis: true }, { k: 'depart', label: 'Solde de départ (€)', type: 'nombre', aide: 'Ce que le compte contenait avant votre première saisie.' }], c,
      v => modifier('Compte enregistré', () => { v.depart = v.depart || 0; if (e.i == null) S.data.comptes.push(Object.assign({ id: nid('e') }, v));
        else { if (norm(v.nom) !== norm(c.nom)) { S.data.ops.forEach(o => { if (norm(o.compte) === norm(c.nom)) o.compte = v.nom; }); S.data.objectifs.forEach(o => { if (norm(o.compte) === norm(c.nom)) o.compte = v.nom; }); } Object.assign(c, v); } })); },
  compteSupprimer: e => supprimerDe(S.data.comptes, Number(e.i), S.data.comptes[e.i].nom),
  objectifAjouter: () => ACT.objectifModifier({}),
  objectifModifier: e => { const o = e.i == null ? {} : S.data.objectifs[e.i];
    formulaire(e.i == null ? 'Nouvel objectif d’épargne' : 'Modifier « ' + o.nom + ' »', [{ k: 'nom', label: 'Objectif', requis: true }, { k: 'cible', label: 'Montant cible (€)', type: 'nombre', requis: true }, { k: 'date', label: 'Date cible', type: 'date' },
      { k: 'compte', label: 'Compte lié (facultatif)', type: 'select', options: [['', '—']].concat(S.data.comptes.map(c => [c.nom, c.nom])), aide: 'Le solde de ce compte est compté comme épargne.' }, { k: 'hors', label: 'Déjà épargné hors compte (€)', type: 'nombre', aide: 'Utilisé si aucun compte n’est lié.' }], o,
      v => modifier('Objectif enregistré', () => { if (e.i == null) S.data.objectifs.push(Object.assign({ id: nid('j') }, v)); else Object.assign(o, v); })); },
  objectifSupprimer: e => supprimerDe(S.data.objectifs, Number(e.i), S.data.objectifs[e.i].nom),
  catAjouter: () => ACT.catModifier({}),
  catModifier: e => { const c = e.i == null ? {} : S.data.categories[e.i];
    formulaire(e.i == null ? 'Nouvelle catégorie' : 'Modifier « ' + c.nom + ' »', [{ k: 'nom', label: 'Nom', requis: true }, { k: 'budget', label: 'Budget mensuel (€)', type: 'nombre', aide: 'Vide = pas de budget.' }, { k: 'credit', label: 'Catégorie de crédit', type: 'coche', large: true }], c,
      v => { if (S.data.categories.some((x, k) => k !== Number(e.i) && norm(x.nom) === norm(v.nom))) return 'Cette catégorie existe déjà.';
        modifier('Catégorie enregistrée', () => { if (e.i == null) S.data.categories.push(v);
          else { if (v.nom !== c.nom) S.data.ops.concat(S.data.recs).forEach(o => { if (norm(o.cat) === norm(c.nom)) o.cat = v.nom; }); Object.assign(c, v); } }); }, e.i == null ? {} : { texte: 'Si vous la renommez, les opérations et récurrentes qui l’utilisent suivent.' }); },
  catSupprimer: e => { const c = S.data.categories[e.i]; const n = S.data.ops.filter(o => norm(o.cat) === norm(c.nom)).length + S.data.recs.filter(r => norm(r.cat) === norm(c.nom)).length;
    if (n) confirmer('Supprimer « ' + c.nom + ' » ?', `${n > 1 ? n + ' lignes utilisent' : '1 ligne utilise'} cette catégorie. Elles seront conservées et comptées dans « Sans catégorie ».`, 'Supprimer', () => supprimerDe(S.data.categories, Number(e.i), c.nom)); else supprimerDe(S.data.categories, Number(e.i), c.nom); },
  dossier: () => fetch('/api/dossier', { method: 'POST' }),
  empChanger: async () => {
    const r = await explorateur('emplacement', 'Changer l’emplacement de vos comptes'); if (!r) return;
    if (r.action === 'utiliser') { if (r.chemin.toLowerCase() === (S.chemin || '').toLowerCase()) return toast('C’est déjà le fichier utilisé.');
      formulaire('Utiliser ce fichier ?', [], {}, () => changerEmplacement(r), { ok: 'Utiliser ce fichier', texte: `MesComptes va utiliser :\n${r.chemin}\n\nLe fichier actuel n’est ni modifié ni supprimé.` }); }
    else formulaire('Déplacer vos comptes ?', [], {}, () => changerEmplacement(r), { ok: 'Déplacer ici', texte: `Vos comptes seront copiés dans :\n${r.chemin}\n\nMesComptes les utilisera ensuite à cet endroit. L’ancien fichier reste en place, comme copie de secours.` });
  },
  empVers: e => {
    const x = C.st && C.st[e.s]; if (!x) return; const nom = e.s === 'google' ? 'Google Drive' : 'OneDrive';
    const dossier = x.cible.slice(0, x.cible.length - '/MesComptes-donnees.json'.length);
    if (x.existe) formulaire(`Utiliser le fichier de ${nom} ?`, [], {}, () => changerEmplacement({ action: 'utiliser', chemin: x.cible }),
      { ok: 'Utiliser ce fichier', texte: `MesComptes va utiliser le fichier déjà présent dans ${nom} :\n${x.cible}\n\nVotre fichier actuel n’est ni modifié ni supprimé.` });
    else formulaire(`Déplacer vos comptes dans ${nom} ?`, [], {}, () => changerEmplacement({ action: 'deplacer', chemin: dossier }),
      { ok: 'Déplacer', texte: `Vos comptes seront copiés dans :\n${dossier}\n\nL’ancien fichier reste en place, comme copie de secours.` });
  },
  empOuvrir: async () => {
    const r = { chemin: await explorateur('fichier', 'Ouvrir un fichier de comptes') }; if (!r.chemin) return;
    if (r.chemin.toLowerCase() === (S.chemin || '').toLowerCase()) return toast('C’est déjà le fichier utilisé.');
    formulaire('Utiliser ce fichier ?', [], {}, () => changerEmplacement({ action: 'utiliser', chemin: r.chemin }),
      { ok: 'Utiliser ce fichier', texte: `MesComptes va utiliser :\n${r.chemin}\n\nLe fichier actuel n’est ni modifié ni supprimé.` });
  },
  empDeplacer: async () => {
    const r = { chemin: await explorateur('dossier', 'Dossier où ranger vos comptes') }; if (!r.chemin) return;
    formulaire('Déplacer vos données ?', [], {}, () => changerEmplacement({ action: 'deplacer', chemin: r.chemin }),
      { ok: 'Déplacer ici', texte: `Vos comptes seront copiés dans :\n${r.chemin}\n\nMesComptes les utilisera ensuite à cet endroit. L’ancien fichier reste en place, comme copie de secours.` });
  },
  exportJSON: () => telecharger(`MesComptes-sauvegarde-${AUJ}.json`, JSON.stringify(S.data, null, 1), 'application/json'),
  effacerRecherche: () => { S.filtre.q = ''; rendre(); },
  voirTag: e => { const t = e.t || ''; S.vue = 'operations'; S.filtre = Object.assign(S.filtre, { tag: t, q: '', type: '', cat: '', doublons: false }); rendre(); if (t) { const o = $('#ops'); if (o) o.scrollIntoView({ block: 'start', behavior: calme() ? 'auto' : 'smooth' }); } },
  exportCSV: () => { const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const l = [['Mois', 'Année', 'Date', 'Type', 'Catégorie', 'Libellé', 'Montant', 'Compte d’épargne', 'Note', 'Étiquettes'].map(q).join(';')].concat(S.data.ops.map(o => [o.mois >= 1 ? MOIS[o.mois - 1] : '', o.annee || '', dfr(o.date), o.type, o.cat, o.lib, String(num(o.montant)).replace('.', ','), o.compte, o.note || '', (o.tags || []).join(', ')].map(q).join(';')));
    telecharger(`MesComptes-operations-${AUJ}.csv`, '﻿' + l.join('\r\n'), 'text/csv'); },
  importJSON: () => choisirFichier('.json,application/json', async f => { try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.ops) || !Array.isArray(d.categories)) throw 0; remplacerDonnees(normaliser(d), 'Cette sauvegarde'); } catch (e) { toast('Fichier non reconnu. Choisissez MesComptes-donnees.json.'); } }),
  importXLSX: () => choisirFichier('.xlsx', async f => { try { const r = await fetch('/api/import', { method: 'POST', body: f }); if (!r.ok) throw new Error(await r.text()); remplacerDonnees(await r.json(), 'Ce classeur'); } catch (e) { toast('Import impossible : ' + e.message); } }),
};
const THEMES = [['encre', 'Encre'], ['encre-clair', 'Encre clair'], ['nuit', 'Nuit'], ['clair', 'Clair'], ['verre', 'Verre sombre'], ['verre-clair', 'Verre clair'], ['verre-ardoise', 'Verre uni sombre'], ['verre-brume', 'Verre uni clair'], ['verre-contraste', 'Verre turquoise'], ['verre-creme', 'Verre crème'], ['synthwave', 'Synthwave']];
function themeEffectif() {
  const t = S.data && S.data.theme;
  if (t === 'auto') { const h = new Date().getHours(); return h >= 8 && h < 20 ? (S.data.themeJour || 'verre-clair') : (S.data.themeNuit || 'nuit'); }
  return THEMES.some(x => x[0] === t) ? t : 'encre';
}
function appliquerTheme() {
  const e = themeEffectif(); document.documentElement.dataset.theme = e; appliquerFond();
  if (S.data && S.data.couleurs) delete S.data.couleurs; // ancienne personnalisation des couleurs, retirée
  const r = document.documentElement; [...r.style].filter(k => k.startsWith('--') && k !== '--vx' && k !== '--vy').forEach(k => r.style.removeProperty(k));
  try { localStorage.removeItem('mc-couleurs'); } catch (err) {}
  try { localStorage.setItem('mc-theme', e); localStorage.setItem('mc-auto', S.data.theme === 'auto' ? (S.data.themeJour || 'verre-clair') + '|' + (S.data.themeNuit || 'nuit') : ''); } catch (err) {}
}
setInterval(() => { if (S.data && S.data.theme === 'auto' && themeEffectif() !== document.documentElement.dataset.theme) { if (document.startViewTransition && !calme()) { const d = document.documentElement; d.style.setProperty('--vx', '50%'); d.style.setProperty('--vy', '50%'); transitionTheme(appliquerTheme); } else appliquerTheme(); } }, 60000);
// Changement de thème : cercle qui s'ouvre (classe posée seulement pendant cette transition, pour ne pas gêner les autres)
function transitionTheme(f) { const d = document.documentElement; d.classList.add('vt-theme'); const t = document.startViewTransition(f); t.finished.finally(() => d.classList.remove('vt-theme')); }
const CHG = {
  verre: v => { S.data.verre = Number(v); appliquerFond(); enregistrer(); const l = $('.verre-niveau'); if (l) l.textContent = NIVEAUX_VERRE[S.data.verre]; },
  seuil: v => modifier(null, () => { const n = lireNombre(v); if (n == null || Number.isNaN(n)) delete S.data.seuilSolde; else S.data.seuilSolde = n; }),
  tuileTaille: (v, d) => changerTuiles(c => { c.taille[d.t] = v; }),
  themeJour: v => modifier(null, () => { S.data.themeJour = v; appliquerTheme(); }),
  themeNuit: v => modifier(null, () => { S.data.themeNuit = v; appliquerTheme(); }),
  theme: v => {
    const appliquer = () => modifier(null, () => { S.data.theme = v; appliquerTheme(); });
    const sel = document.querySelector('[data-chg="theme"]');
    if (!document.startViewTransition || calme() || !sel) return appliquer();
    const r = sel.getBoundingClientRect(), d = document.documentElement;
    d.style.setProperty('--vx', (r.left + r.width / 2) + 'px'); d.style.setProperty('--vy', (r.top + r.height / 2) + 'px');
    transitionTheme(appliquer);
  },
  creditSel: v => { S.creditSel = v; rendre(); }, simMontant: v => { S.sim.montant = v; rendre(); }, simDate: v => { S.sim.date = v; rendre(); },
  simGenre: v => { const c = S.data.credits.find(c => c.id === S.creditSel); modifier(null, () => { c.genre = v; }); },
};
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.budget-anneau[data-act]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; C.dernierClic = el; if (el.tagName === 'INPUT' && el.type === 'checkbox') return ACT[el.dataset.act](el.dataset); e.preventDefault(); ACT[el.dataset.act](el.dataset); });
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.chg; if (k) CHG[k](e.target.value, e.target.dataset); });
document.addEventListener('input', e => { const d = e.target.dataset; if (d && d.chg && 'direct' in d) CHG[d.chg](e.target.value, d); }); // curseurs : effet immédiat
// Infobulles
const tip = $('#tip'); let tipEl = null, tipW = 0, tipH = 0;
document.addEventListener('mousemove', e => { const el = e.target.closest && e.target.closest('[data-tip]');
  if (!el) { if (tipEl) { tip.hidden = true; tipEl = null; } return; }
  if (el !== tipEl || tip.textContent !== el.dataset.tip) { tipEl = el; tip.textContent = el.dataset.tip; tip.hidden = false; const r = tip.getBoundingClientRect(); tipW = r.width; tipH = r.height; }
  let x = e.clientX + 14, y = e.clientY + 16;
  if (x + tipW > innerWidth - 8) x = e.clientX - tipW - 10; if (y + tipH > innerHeight - 8) y = e.clientY - tipH - 10;
  tip.style.transform = `translate3d(${x}px, ${y}px, 0)`; }, { passive: true });
document.addEventListener('mouseleave', () => { tip.hidden = true; tipEl = null; });

// ---------- Calendrier arrondi (remplace celui de Windows pour tous les champs de date) ----------
let cal = null;
const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
function fermerCalendrier(rendreFocus) {
  if (!cal) return; const c = cal; cal = null;
  try { c.el.hidePopover(); } catch (e) {} c.el.remove();
  if (rendreFocus) c.input.focus();
}
function ouvrirCalendrier(input) {
  if (cal && cal.input === input) return;
  fermerCalendrier();
  const v = /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? input.value : AUJ, p = Calc.pd(v);
  const el = document.createElement('div'); el.className = 'calendrier'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Choisir une date');
  if ('popover' in el) el.popover = 'manual';
  cal = { input, el, y: p.y, m: p.m }; (input.closest('dialog') || document.body).appendChild(el); // dans un dialogue ouvert, le reste de la page est inactif
  dessinerCalendrier();
  try { el.showPopover(); } catch (e) {} jouer('pop');
  const r = input.getBoundingClientRect(), h = el.offsetHeight, w = el.offsetWidth;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  el.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  const f = el.querySelector('[aria-current=date]') || el.querySelector('.auj') || el.querySelector('.jour'); if (f) f.focus({ preventScroll: true });
}
function dessinerCalendrier(sens) {
  const { y, m, input } = cal, choisi = input.value, premier = (new Date(y, m - 1, 1).getDay() + 6) % 7, nb = Calc.joursMois(y, m);
  let cases = '';
  for (let k = 0; k < 42; k++) {
    const d = new Date(y, m - 1, 1 - premier + k), iso = Calc.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()), dehors = d.getMonth() + 1 !== m;
    if (k >= 35 && dehors && k % 7 === 0) break;
    cases += `<button type="button" class="jour${dehors ? ' dehors' : ''}${iso === AUJ ? ' auj' : ''}" data-iso="${iso}"${iso === choisi ? ' aria-current="date"' : ''} aria-label="${d.getDate()} ${MOIS[d.getMonth()].toLowerCase()} ${d.getFullYear()}">${d.getDate()}</button>`;
  }
  cal.el.innerHTML = `<div class="cal-tete"><button type="button" class="cal-nav" data-cal="-1" aria-label="Mois précédent">‹</button><b>${MOIS[m - 1]} ${y}</b><button type="button" class="cal-nav" data-cal="1" aria-label="Mois suivant">›</button></div>
    <div class="cal-grille">${JOURS.map(j => `<span class="cal-j" aria-hidden="true">${j}</span>`).join('')}${cases}</div>
    <div class="cal-pied"><button type="button" class="btn petit" data-cal="auj">Aujourd’hui</button>${input.required ? '' : '<button type="button" class="btn petit" data-cal="vider">Effacer</button>'}</div>`;
  if (sens && !calme()) cal.el.classList.add('cal-' + (sens > 0 ? 'suivant' : 'precedent')), void cal.el.offsetWidth, cal.el.classList.remove('cal-suivant', 'cal-precedent'), cal.el.classList.add('cal-' + (sens > 0 ? 'suivant' : 'precedent'));
}
function choisirDate(iso) {
  const input = cal.input; input.value = iso;
  input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  fermerCalendrier(input.isConnected);
}
document.addEventListener('click', e => {
  if (cal && cal.el.contains(e.target)) {
    const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation();
    if (b.dataset.iso) return choisirDate(b.dataset.iso);
    const a = b.dataset.cal;
    if (a === 'auj') return choisirDate(AUJ);
    if (a === 'vider') return choisirDate('');
    if (a) { const t = cal.y * 12 + cal.m - 1 + Number(a); cal.y = Math.floor(t / 12); cal.m = t % 12 + 1; dessinerCalendrier(Number(a)); const f = cal.el.querySelector(`[data-cal="${a}"]`); if (f) f.focus(); }
    return;
  }
  const i = e.target.closest && e.target.closest('input[type=date]');
  if (i) { ouvrirCalendrier(i); return; }
  if (cal) fermerCalendrier();
}, true);
document.addEventListener('keydown', e => {
  const i = e.target.closest && e.target.closest('input[type=date]');
  if (i && (e.key === 'F4' || (e.altKey && e.key === 'ArrowDown') || e.key === 'Enter' && !cal)) { e.preventDefault(); ouvrirCalendrier(i); return; }
  if (!cal) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermerCalendrier(true); return; }
  const j = e.target.closest && e.target.closest('.calendrier .jour');
  if (j && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault(); const d = new Date(j.dataset.iso + 'T12:00'); d.setDate(d.getDate() + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]);
    const iso = Calc.iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
    if (d.getMonth() + 1 !== cal.m || d.getFullYear() !== cal.y) { cal.y = d.getFullYear(); cal.m = d.getMonth() + 1; dessinerCalendrier(); }
    const n = cal.el.querySelector(`.jour[data-iso="${iso}"]`); if (n) n.focus();
  }
}, true);
addEventListener('resize', () => fermerCalendrier());
$('#vue').addEventListener('scroll', () => fermerCalendrier(), { passive: true });

// ---------- Premier lancement : où ranger (ou retrouver) les données ? ----------
// ---------- Explorateur intégré : choisir un fichier .json ou un dossier, sans boîte de dialogue Windows ----------
function explorateur(mode, titre) {
  return new Promise(fini => {
    const ICO_D = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    const ICO_F = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>';
    const d = document.createElement('div'); d.id = 'mc-explo'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', titre);
    d.innerHTML = `<div class="ex-carte"><h2>${esc(titre)}</h2>
      <form class="ex-chemin"><input type="text" spellcheck="false" aria-label="Chemin" placeholder="ex. G:\\Mon Drive\\MesComptes"><button class="btn" type="submit">Aller</button></form>
      <div class="ex-raccourcis"></div><p class="ex-err" role="alert"></p><div class="ex-liste" tabindex="-1"></div>
      <div class="ex-pied"><span class="ex-aide faible">${mode === 'emplacement' ? 'Ouvrez le dossier voulu, ou cliquez sur un fichier MesComptes existant.' : ''}</span><button class="btn" data-ex="annuler">Annuler</button>${mode !== 'fichier' ? `<button class="btn fort" data-ex="ici">${mode === 'emplacement' ? 'Déplacer mes comptes ici' : 'Choisir ce dossier'}</button>` : ''}</div></div>`;
    document.body.appendChild(d);
    const champ = d.querySelector('.ex-chemin input'), liste = d.querySelector('.ex-liste'), err = d.querySelector('.ex-err'), rac = d.querySelector('.ex-raccourcis');
    let courant = '', dejaIci = null;
    const fermer = v => { d.remove(); document.removeEventListener('keydown', esc_); fini(v || null); };
    const esc_ = e => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } };
    document.addEventListener('keydown', esc_);
    async function aller(chemin) {
      err.textContent = '';
      let r; try { r = await (await fetch('/api/lister?chemin=' + encodeURIComponent(chemin || ''))).json(); } catch (e) { err.textContent = 'Lecture impossible.'; return; }
      if (!rac.childElementCount) rac.innerHTML = r.raccourcis.concat(r.lecteurs).map(x => `<button class="ex-r" data-c="${esc(x.chemin)}">${esc(x.nom)}</button>`).join('');
      if (r.erreur) { err.textContent = r.erreur; return; }
      courant = r.chemin || ''; champ.value = courant;
      const ici = d.querySelector('[data-ex=ici]'); if (ici) ici.disabled = !courant;
      dejaIci = (r.fichiers || []).find(x => /^mescomptes-donnees\.json$/i.test(x.nom)) || null;
      if (ici && mode === 'emplacement') ici.textContent = dejaIci ? 'Utiliser le fichier de ce dossier' : 'Déplacer mes comptes ici';
      if (!courant) { liste.innerHTML = `<p class="faible ex-vide">Choisissez un raccourci ou un lecteur ci-dessus${mode === 'fichier' ? ', ou collez le chemin du fichier' : ''}.</p>`; return; }
      const lignes = (r.parent ? [`<button class="ex-l" data-c="${esc(r.parent)}">${ICO_D}<span>.. (dossier parent)</span></button>`] : [])
        .concat((r.dossiers || []).map(x => `<button class="ex-l" data-c="${esc(x.chemin)}">${ICO_D}<span>${esc(x.nom)}</span></button>`))
        .concat((r.fichiers || []).map(x => `<button class="ex-l ex-f${/^mescomptes-donnees\.json$/i.test(x.nom) ? ' ex-bon' : ''}" data-f="${esc(x.chemin)}"${mode === 'dossier' || (mode === 'emplacement' && !/^mescomptes-donnees\.json$/i.test(x.nom)) ? ' disabled' : ''}>${ICO_F}<span>${esc(x.nom)}<small>${esc(x.modif || '')}</small></span></button>`));
      liste.innerHTML = lignes.length ? lignes.join('') : '<p class="faible ex-vide">Dossier vide.</p>';
      liste.scrollTop = 0;
    }
    d.addEventListener('click', e => {
      const c = e.target.closest('[data-c]'); if (c) return aller(c.dataset.c);
      const f = e.target.closest('[data-f]'); if (f && mode === 'fichier') return fermer(f.dataset.f);
      if (f && mode === 'emplacement') return fermer({ action: 'utiliser', chemin: f.dataset.f });
      const b = e.target.closest('[data-ex]'); if (!b) return;
      if (b.dataset.ex === 'annuler') fermer(); else if (b.dataset.ex === 'ici' && courant) fermer(mode !== 'emplacement' ? courant : dejaIci ? { action: 'utiliser', chemin: dejaIci.chemin } : { action: 'deplacer', chemin: courant });
    });
    d.querySelector('.ex-chemin').addEventListener('submit', e => { e.preventDefault(); const v = champ.value.trim().replace(/^"|"$/g, '');
      if (mode === 'fichier' && /\.json$/i.test(v)) return fermer(v); aller(v); });
    const depart = '';
    aller(depart).then(() => { const g = rac.querySelector('.ex-r'); if (g && /Google/.test(g.textContent)) aller(g.dataset.c); });
  });
}
async function changerEmplacement(corps) {
  if (S.enregistre === 'cours') await new Promise(r => setTimeout(r, 700)); // laisse finir l'enregistrement en cours
  try { const r = await fetch('/api/emplacement', { method: 'POST', body: JSON.stringify(corps) }); if (!r.ok) throw new Error(await r.text());
    toast('Emplacement changé.'); setTimeout(() => location.reload(), 600); }
  catch (e) { formulaire('Emplacement non changé', [], {}, () => {}, { ok: 'Compris', texte: e.message || 'Impossible d’utiliser cet emplacement.' }); }
}
function ecranEmplacement() {
  return new Promise(async fini => {
    document.documentElement.classList.remove('demarrage', 'lancement');
    const d = document.createElement('div'); d.id = 'mc-emplacement'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'emp-titre');
    d.innerHTML = `<div class="emp-carte"><div class="emp-tete"><img src="icone.svg" alt="" width="52" height="52"><div><h1 id="emp-titre">Bienvenue dans MesComptes</h1><p>Où sont rangés vos comptes ?</p></div></div>
      <div class="emp-corps"><p class="emp-cherche"><span class="emp-roue" aria-hidden="true"></span>Recherche de vos fichiers sur ce PC…</p></div></div>`;
    document.body.appendChild(d);
    let info; try { info = await (await fetch('/api/emplacements')).json(); } catch (e) { info = { trouves: [], onedrive: '' }; }
    const court = p => p.replace(/^.*?\\(OneDrive[^\\]*|Documents|Desktop|Bureau|Downloads|Téléchargements|AppData\\Roaming)\\/i, (m, a) => a + '\\');
    const corps = d.querySelector('.emp-corps');
    corps.innerHTML = `${info.trouves.length ? `<h2>Fichiers trouvés sur ce PC</h2><div class="emp-liste">${info.trouves.map((t, i) => `<button class="emp-f" data-i="${i}"><span class="emp-ico" aria-hidden="true">${Deco.icone(Deco.ICONES.tirelire)}</span><span class="emp-n"><b>${esc(court(t.chemin.replace(/[\\/][^\\/]+$/, '')))}</b><small>${t.ops >= 0 ? pl(t.ops, 'opération') + ', ' : ''}modifié le ${esc(t.modif)}</small></span><span class="emp-ok">Ouvrir</span></button>`).join('')}</div>` : '<p class="emp-rien">Aucun fichier MesComptes trouvé sur ce PC.</p>'}
      <button class="btn emp-parcourir">Choisir un autre fichier…</button>
      <h2>Ou commencer avec un nouveau fichier</h2>
      <div class="emp-choix" role="radiogroup" aria-label="Emplacement du nouveau fichier">
        ${info.onedrive ? `<label class="emp-r"><input type="radio" name="emp-ou" value="onedrive" checked><span><b>Dans OneDrive</b> <em>recommandé</em><small>Sauvegardé en ligne, retrouvable sur un autre PC et sur le téléphone.</small></span></label>` : ''}
        <label class="emp-r"><input type="radio" name="emp-ou" value="dossier"><span><b>Dans le dossier de mon choix</b><small>Google Drive, une clé USB, un dossier précis… Vous le choisissez à l’étape suivante.</small></span></label>
        <label class="emp-r"><input type="radio" name="emp-ou" value="pc"${info.onedrive ? '' : ' checked'}><span><b>Sur ce PC uniquement</b><small>Dans le dossier de l’application (AppData).</small></span></label>
      </div>
      <button class="btn fort emp-creer">Créer mon fichier</button>
      <p class="emp-err" role="alert"></p>`;
    const err = corps.querySelector('.emp-err');
    const choisir = async corpsReq => {
      err.textContent = '';
      try { const r = await fetch('/api/emplacement', { method: 'POST', body: JSON.stringify(corpsReq) }); if (!r.ok) throw new Error(await r.text());
        d.classList.add('emp-fin'); jouer('deverrou'); setTimeout(() => fini(), calme() ? 0 : 450); }
      catch (e) { err.textContent = e.message || 'Impossible d’utiliser ce fichier.'; } };
    corps.addEventListener('click', async e => {
      const f = e.target.closest('.emp-f'); if (f) return choisir({ action: 'utiliser', chemin: info.trouves[f.dataset.i].chemin });
      if (e.target.closest('.emp-parcourir')) { const c = await explorateur('fichier', 'Ouvrir un fichier de comptes'); if (c) choisir({ action: 'utiliser', chemin: c }); return; }
      if (e.target.closest('.emp-creer')) { const ou = (corps.querySelector('input[name=emp-ou]:checked') || {}).value || 'pc';
        if (ou === 'dossier') { const c = await explorateur('dossier', 'Dossier où ranger vos comptes'); if (c) choisir({ action: 'creer', ou, chemin: c }); return; }
        choisir({ action: 'creer', ou }); }
    });
    const premier = corps.querySelector('.emp-f, .emp-creer'); if (premier) premier.focus();
  });
}
// ---------- Démarrage ----------
(async function () {
  let majDebut = false;
  const r = await (await fetch('/api/data')).json();
  if (r.choisir) { await ecranEmplacement(); location.reload(); return; }
  S.data = normaliser(r.data); S.chemin = r.chemin; S.stamp = r.stamp || ''; C.base = JSON.stringify(r.data);
    appliquerTheme();
  if (!S.data.lookEncre) { S.data.lookEncre = true; S.data.theme = 'encre'; delete S.data.fond; try { localStorage.removeItem('mc-fond'); } catch (e) {} majDebut = true; appliquerTheme(); if (typeof appliquerFond === 'function') appliquerFond(); }
  if (S.data.debutSuivi === undefined) { const ms = S.data.ops.filter(o => o.annee > 0 && o.mois >= 1).map(o => o.annee * 12 + o.mois - 1); S.data.debutSuivi = ms.length ? Math.floor(Math.min(...ms) / 12) + '-' + String(Math.min(...ms) % 12 + 1).padStart(2, '0') : ''; majDebut = true; }
  if (r.premiere) S.data.graine = r.graine;
  const autos = autoPointer();
  if (S.data.pin || S.data.pinDelai) { delete S.data.pin; delete S.data.pinDelai; enregistrer(); } // option du code PIN retirée
  rendre();
  { const r = document.documentElement; // écran de démarrage, puis le menu descend et l'écran arrive
    if (r.classList.contains('demarrage')) setTimeout(() => { // la pièce a tourné, le menu descend : l'écran arrive ensuite
      r.classList.remove('demarrage'); const vue = $('#vue');
      C.derniereVue = S.vue; vue.classList.remove('entree'); void vue.offsetWidth; vue.classList.add('entree'); clearTimeout(C.finEntree); C.finEntree = setTimeout(() => vue.classList.remove('entree'), 2400);
      if (S.vue === 'synthese') { C.cleSlot = S.vue + '|' + S.an + '|' + S.mois; machineASous(vue); }

      recalerRepere(); setTimeout(() => { r.classList.remove('lancement'); recalerRepere(); preparerEcrans(); }, 1800); }, 1150);
    else setTimeout(preparerEcrans, 800); }
  // Nouvelle version livrée avec un classeur plus récent : proposer de le charger (une seule fois)
  if (!r.premiere && S.data.graine !== r.graine) {
    const g = normaliser(await (await fetch('/api/graine')).json()); g.graine = r.graine;
    S.data.graine = r.graine; enregistrer();
    if (g.ops.length) formulaire('Charger votre nouveau classeur ?', [], {}, () => modifier('Nouveau classeur chargé', () => { S.data = g; }),
      { ok: 'Charger le nouveau classeur', texte: `Cette version de MesComptes contient les données de votre dernier classeur Excel (${pl(g.ops.length, 'opération')}).\n\nL’application contient actuellement ${pl(S.data.ops.length, 'opération')}. Voulez-vous les remplacer par celles du nouveau classeur ? « Annuler » garde vos données actuelles.` });
  }
  if (majDebut && !r.premiere) enregistrer();
  if (C.autoModif && !autos) { enregistrer(); } // « déjà pointé » mémorisé : une opération supprimée ensuite ne revient pas
  if (autos) { enregistrer(); toast(`${pl(autos, 'prélèvement pointé', 'prélèvements pointés')} automatiquement.`); }
  if (r.premiere) { enregistrer(); if (S.data.ops.length) toast(`${pl(S.data.ops.length, 'opération importée', 'opérations importées')} depuis Excel.`); }
  let echecs = 0;
  const es = new EventSource('/api/alive');
  es.onopen = () => { echecs = 0; $('#arret').hidden = true; };
  es.onerror = () => { if (++echecs >= 3) $('#arret').hidden = false; };
  addEventListener('pagehide', () => navigator.sendBeacon('/api/bye'));
})();

// ---------- Boutons magnétiques : ils suivent légèrement la souris ----------
let aimant = null;
const lacher = () => { if (aimant) { aimant.style.translate = ''; aimant = null; } };
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || calme() || document.documentElement.classList.contains('lancement')) return lacher();
  const b = e.target.closest && e.target.closest('.btn:not(:disabled), #nav button');
  if (b !== aimant) lacher();
  if (!b) return;
  aimant = b; const r = b.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width - 0.5, fy = (e.clientY - r.top) / r.height - 0.5, k = b.closest('#nav') ? 3 : 5;
  b.style.translate = `${(fx * 2 * k).toFixed(1)}px ${(fy * 2 * k * 0.6).toFixed(1)}px`;
}, { passive: true });
document.addEventListener('pointerleave', lacher);
window.addEventListener('blur', lacher);

// ---------- Courbe du solde : un point suit la souris ----------
document.addEventListener('pointermove', e => {
  const c = e.target.closest && e.target.closest('.courbe[data-courbe]');
  if (C.courbeSuivie && C.courbeSuivie !== c) { C.courbeSuivie.classList.remove('suivi'); C.courbeSuivie = null; }
  if (!c) return; C.courbeSuivie = c;
  const D = c._d || (c._d = JSON.parse(c.dataset.courbe)), r = c.querySelector('svg').getBoundingClientRect();
  const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), d = Math.round(1 + f * (D.nb - 1));
  const v = d <= D.j ? D.v[d - 1] : D.v[D.j - 1] + (D.fin - D.v[D.j - 1]) * (d - D.j) / (D.nb - D.j);
  const X = (d - 1) / (D.nb - 1) * 100, Y = (86 - (v - D.y0) / (D.y1 - D.y0) * 80) / 90 * 100;
  const pt = c.querySelector('.courbe-curseur'), tr = c.querySelector('.courbe-trait'), bu = c.querySelector('.courbe-bulle');
  pt.style.left = tr.style.left = bu.style.left = X + '%'; pt.style.top = Y + '%';
  pt.classList.toggle('prev', d > D.j); pt.classList.toggle('neg', v < 0);
  bu.innerHTML = `<small>${d === D.nb && d > D.j ? 'Fin du mois (prévision)' : d + ' ' + D.mois + (d > D.j ? ' (prévision)' : d === D.j ? ' (aujourd’hui)' : '')}</small><b class="num${v < 0 ? ' neg' : ''}">${eur(v)}</b>`;
  bu.classList.toggle('a-droite', X > 80); bu.classList.toggle('a-gauche', X < 20);
  c.classList.add('suivi');
}, { passive: true });

// ---------- Anneau des dépenses : la part survolée se détache ----------
function anneauActif(a, i) {
  const svg = a.querySelector('svg'), arcs = a.querySelectorAll('.arc'), lis = a.querySelectorAll('.anneau-liste li'), tot = a.querySelector('.anneau-total'), leg = a.querySelector('.anneau-legende');
  if (tot._t == null) { tot._t = tot.textContent; leg._t = leg.textContent; }
  arcs.forEach((x, k) => x.classList.toggle('actif', k === i)); lis.forEach((x, k) => x.classList.toggle('actif', k === i));
  a.classList.toggle('survol', i != null);
  const t = i == null ? tot._t : arcs[i].dataset.v, l = i == null ? leg._t : arcs[i].dataset.nom;
  if (tot.textContent !== t) { tot.textContent = t; leg.textContent = l; svg.classList.remove('change'); void svg.getBoundingClientRect(); svg.classList.add('change'); }
}
document.addEventListener('pointerover', e => {
  const a = e.target.closest && e.target.closest('.anneau'); if (!a) return;
  const x = e.target.closest('.arc-zone, .anneau-liste li'), i = x ? Number(x.dataset.i) : null;
  clearTimeout(a._attente);
  if (i === a._actif) return;
  // la part ne change qu'après un court arrêt de la souris : en passant d'une part à l'autre, rien ne s'agite
  a._attente = setTimeout(() => { a._actif = i; anneauActif(a, i); }, a._actif == null ? 0 : 70);
});
document.addEventListener('pointerout', e => { const a = e.target.closest && e.target.closest('.anneau'); if (a && !a.contains(e.relatedTarget)) { clearTimeout(a._attente); a._attente = setTimeout(() => { a._actif = null; anneauActif(a, null); }, 120); } });

// ---------- Économie : les animations en boucle s'arrêtent quand la fenêtre n'est pas au premier plan ----------
const majPause = () => document.documentElement.classList.toggle('en-pause', document.hidden || !document.hasFocus());
document.addEventListener('visibilitychange', majPause); window.addEventListener('blur', majPause); window.addEventListener('focus', majPause);

// ---------- Liquid Glass : halo de lumière qui suit la souris derrière les panneaux ----------
(() => {
  const halo = document.createElement('div'); halo.id = 'halo'; halo.setAttribute('aria-hidden', 'true'); document.body.prepend(halo);
  let x = 0, y = 0, prevu = false;
  const verre = () => (document.documentElement.dataset.theme || '').startsWith('verre') && !calme();
  document.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !verre()) return; x = e.clientX; y = e.clientY;
    if (!prevu) { prevu = true; requestAnimationFrame(() => { prevu = false; halo.style.transform = `translate3d(${x - 260}px, ${y - 260}px, 0)`; halo.classList.add('visible'); }); } }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => halo.classList.remove('visible'));
  window.addEventListener('blur', () => halo.classList.remove('visible'));
})();
// ---------- Liquid Glass : le panneau cliqué s'enfonce légèrement ----------
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || calme() || !(document.documentElement.dataset.theme || '').startsWith('verre')) return;
  if (e.target.closest('input, select, textarea, [draggable=true], .courbe')) return;
  const b = e.target.closest('#vue .bloc'); if (!b) return;
  b.classList.add('presse'); const fin = () => { b.classList.remove('presse'); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); };
  addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
});

// ---------- Saisie de plusieurs opérations d'un coup (tableau + collage depuis la banque) ----------
function lireLignesCollees(txt) {
  const out = [];
  for (const brut of txt.split(/\r?\n/)) {
    const l = brut.trim(); if (!l) continue;
    let reste = l, date = '', montant = null;
    const md = reste.match(/(^|[\s;\t])(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?(?=$|[\s;\t])/);
    if (md) { const j = +md[2], m = +md[3]; let a = md[4] ? +md[4] : S.an; if (a < 100) a += 2000;
      if (j >= 1 && j <= 31 && m >= 1 && m <= 12) { date = Calc.iso(a, m, j); reste = reste.replace(md[0], md[1]); } }
    const nums = [...reste.matchAll(/([+-−]?\s?\d{1,3}(?:[\s  .]\d{3})*(?:,\d{1,2})|[+-−]?\s?\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)?(?=$|[\s;\t])/gi)];
    if (nums.length) { const n = nums[nums.length - 1]; montant = lireNombre(n[1].replace(/[\s  ]/g, '').replace('−', '-').replace(/\.(?=\d{3}(\D|$))/g, ''));
      reste = reste.slice(0, n.index) + reste.slice(n.index + n[0].length); }
    let lib = reste.replace(/[\t;]+/g, ' ').replace(/\s{2,}/g, ' ').trim().replace(/^((cb|carte|prlv|prelevement|prélèvement|sepa|paiement|achat|vir|virement)\s+)+/i, '').trim();
    if (lib && lib === lib.toUpperCase()) lib = lib.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase()); // « LECLERC DRIVE » → « Leclerc Drive »
    if (!lib && montant == null) continue;
    out.push({ date, lib, montant: montant == null ? null : Math.abs(montant), type: montant != null && montant > 0 && /^\+/.test(String(nums[nums.length - 1][1]).trim()) ? 'Revenu' : 'Dépense' });
  }
  return out;
}
function dialogueLot() {
  const sug = suggestions(), cles = [...sug.keys()].filter(k => k.length >= 3).sort((a, b) => b.length - a.length);
  const deviner = lib => { const k = Calc.cle(lib); if (!k) return null; return sug.get(k) || sug.get(cles.find(c => k.includes(c))) || null; };
  const vide = () => ({ on: true, date: '', type: 'À venir', lib: '', cat: '', montant: null, auto: false });
  const L = [vide(), vide(), vide()];
  const types = ['Dépense', 'Revenu', 'À venir', 'Épargne'];
  const ligneHTML = (r, i) => `<tr data-i="${i}" class="${r.on ? '' : 'off'}">
      <td><input type="checkbox" data-k="on"${r.on ? ' checked' : ''} aria-label="Ajouter cette ligne"></td>
      <td><input type="date" data-k="date" value="${esc(r.date)}" aria-label="Date"></td>
      <td><select data-k="type" aria-label="Type">${types.map(t => `<option${t === r.type ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
      <td><input type="text" data-k="lib" value="${esc(r.lib)}" placeholder="ex. Leclerc Drive" autocomplete="off" aria-label="Libellé"></td>
      <td><select data-k="cat" aria-label="Catégorie" class="${r.auto ? 'auto' : ''}">${optsCat(r.cat).map(([v, l]) => `<option value="${esc(v)}"${v === r.cat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>
      <td><input type="text" inputmode="decimal" data-k="montant" class="num" value="${r.montant == null ? '' : r.montant.toFixed(2).replace('.', ',')}" placeholder="0,00" aria-label="Montant"></td>
      <td class="etat-l"></td><td><button type="button" class="ico" data-suppr title="Retirer la ligne" aria-label="Retirer la ligne">×</button></td></tr>`;
  formulaire('Ajouter en lot', [], {}, () => {
    const ok = L.filter(r => r.on && r.lib.trim() && r.montant > 0);
    if (!ok.length) return;
    const neuves = ok.map(r => { const p = r.date ? Calc.pd(r.date) : null;
      return neuve({ id: nid('o'), mois: p ? p.m : S.mois, annee: p ? p.y : S.an, date: r.date, type: r.type, cat: r.cat, lib: r.lib.trim(), montant: Calc.r2(r.montant), compte: '', remplace: '' }); });
    jouer('piece');
    modifier(`${neuves.length} opération${neuves.length > 1 ? 's' : ''} ajoutée${neuves.length > 1 ? 's' : ''}`, () => S.data.ops.push(...neuves));
  }, { ok: 'Ajouter', texte: `Tapez vos opérations, ou collez des lignes copiées depuis votre banque ou Excel (date, libellé, montant). Sans date, elles vont en ${titreMois()}.`, liaison: form => {
    const dlg = form.closest('dialog'); dlg.classList.add('large-lot');
    form.querySelector('.grille').outerHTML = `<div class="lot"><table class="lot-t"><thead><tr><th></th><th>Date</th><th>Type</th><th>Libellé</th><th>Catégorie</th><th class="num">Montant</th><th>Vérification</th><th></th></tr></thead><tbody></tbody></table>
      <button type="button" class="btn petit" data-plus>+ Ajouter une ligne</button><span class="faible lot-astuce">Entrée passe à la ligne suivante. Ctrl+V colle plusieurs lignes d’un coup.</span></div>`;
    const tb = form.querySelector('.lot tbody'), btOk = form.querySelector('button[value=ok]');
    const dessiner = focus => { tb.innerHTML = L.map(ligneHTML).join(''); verifier(); if (focus) { const el = tb.querySelector(`tr[data-i="${focus[0]}"] [data-k="${focus[1]}"]`); if (el) el.focus(); } };
    const verifier = () => {
      const conso = {}, vus = new Map(); let total = 0, n = 0;
      L.forEach((r, i) => {
        const tr = tb.querySelector(`tr[data-i="${i}"]`); if (!tr) return; const cell = tr.querySelector('.etat-l'); tr.classList.toggle('off', !r.on);
        if (!r.lib.trim() && r.montant == null) { cell.innerHTML = ''; return; }
        const p = r.date ? Calc.pd(r.date) : { y: S.an, m: S.mois }, msgs = [];
        if (!(r.montant > 0)) msgs.push('<span class="etiq att">Montant manquant</span>');
        else if (r.on) { n++; total += r.type === 'Revenu' ? r.montant : -r.montant; }
        const k = Calc.cle(r.lib), cd = [p.y, p.m, r.type, Calc.norm(r.lib), (r.montant || 0).toFixed(2)].join('|');
        const ir = (r.type === 'Dépense' || r.type === 'Épargne') ? C.ctx.recIdx.get(k) : null, iv = r.type === 'Revenu' ? C.ctx.revIdx.get(k) : null;
        if (ir != null) msgs.push(`<span class="etiq bleu">Pointe « ${esc(S.data.recs[ir].lib)} »</span>`);
        if (iv != null) msgs.push(`<span class="etiq bleu">Pointe « ${esc(S.data.revs[iv].lib)} »</span>`);
        if (r.montant > 0 && (C.ctx.ops.some(x => Calc.cleDoublon(x) === cd) || vus.has(cd))) msgs.push('<span class="etiq att">Doublon possible</span>');
        vus.set(cd, i);
        if (r.on && r.montant > 0 && r.cat && (r.type === 'Dépense' || r.type === 'À venir')) {
          const c = anneeCalc(p.y).mois[p.m - 1].cats.find(x => x.nom === r.cat && x.budget > 0);
          if (c) { const ck = p.y + '|' + p.m + '|' + c.nom; conso[ck] = (conso[ck] || 0) + r.montant; const reste = c.dispo - conso[ck];
            msgs.push(reste >= 0 ? `<span class="etiq ok">${esc(c.nom)} : reste ${eur(reste)}</span>` : `<span class="etiq ko">${esc(c.nom)} : dépassé de ${eur(-reste)}</span>`); }
        }
        cell.innerHTML = msgs.join(' ') || '<span class="faible">—</span>';
      });
      btOk.textContent = n ? `Ajouter ${n} opération${n > 1 ? 's' : ''} (${eur(total)})` : 'Ajouter';
      btOk.disabled = !n;
    };
    const lire = (el) => { const tr = el.closest('tr'); if (!tr) return null; return [Number(tr.dataset.i), el.dataset.k]; };
    tb.addEventListener('input', e => { const a = lire(e.target); if (!a) return; const [i, k] = a, r = L[i];
      if (k === 'on') r.on = e.target.checked; else if (k === 'montant') { const v = lireNombre(e.target.value); r.montant = v == null || Number.isNaN(v) ? null : Math.abs(v); }
      else { r[k] = e.target.value; if (k === 'cat') { r.auto = false; e.target.classList.remove('auto'); } }
      if (i === L.length - 1 && (r.lib || r.montant != null)) { L.push(vide()); tb.insertAdjacentHTML('beforeend', ligneHTML(L[L.length - 1], L.length - 1)); }
      verifier(); });
    tb.addEventListener('change', e => { const a = lire(e.target); if (!a) return; const [i, k] = a, r = L[i];
      if (k === 'lib') { const g = deviner(r.lib); if (g && !r.cat) { if (g.cat && C.ctx.cats.has(Calc.norm(g.cat))) { r.cat = C.ctx.cats.get(Calc.norm(g.cat)).nom; r.auto = true; } if (g.type === 'Épargne' || g.type === 'Revenu') r.type = g.type;
        const tr = e.target.closest('tr'); tr.outerHTML = ligneHTML(r, i); } }
      verifier(); });
    tb.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.tagName === 'SELECT') return; e.preventDefault(); const a = lire(e.target); if (!a) return;
      e.target.dispatchEvent(new Event('change', { bubbles: true }));
      const i = a[0] + 1; if (i >= L.length) { L.push(vide()); tb.insertAdjacentHTML('beforeend', ligneHTML(L[i], i)); verifier(); }
      const el = tb.querySelector(`tr[data-i="${i}"] [data-k="lib"]`); if (el) el.focus(); });
    tb.addEventListener('click', e => { const b = e.target.closest('[data-suppr]'); if (!b) return; const i = Number(b.closest('tr').dataset.i); L.splice(i, 1); if (!L.length) L.push(vide()); dessiner(); });
    tb.addEventListener('paste', e => { const txt = (e.clipboardData || window.clipboardData).getData('text'); if (!/\n|\t|;/.test(txt.trim())) return;
      e.preventDefault(); const a = lire(e.target), lignes = lireLignesCollees(txt); if (!lignes.length) return;
      let i = a ? a[0] : L.length; // remplace les lignes vides à partir de la ligne où l'on colle
      for (const x of lignes) { const g = deviner(x.lib); const r = Object.assign(vide(), x);
        if (g) { if (g.cat && C.ctx.cats.has(Calc.norm(g.cat))) { r.cat = C.ctx.cats.get(Calc.norm(g.cat)).nom; r.auto = true; } if ((g.type === 'Épargne' || g.type === 'Revenu') && x.type !== 'Revenu') r.type = g.type; }
        while (i < L.length && (L[i].lib || L[i].montant != null)) i++;
        L.splice(i, i < L.length ? 1 : 0, r); i++; }
      if (L[L.length - 1].lib || L[L.length - 1].montant != null) L.push(vide());
      dessiner(); toast(`${lignes.length} ligne${lignes.length > 1 ? 's' : ''} collée${lignes.length > 1 ? 's' : ''} : vérifiez puis ajoutez.`); });
    form.querySelector('[data-plus]').onclick = () => { L.push(vide()); dessiner([L.length - 1, 'lib']); };
    dessiner([0, 'lib']);
  } });
}

// ---------- Changement de jour, application restée ouverte ----------
// À minuit (ou au retour sur la fenêtre le lendemain), l'application se recharge : les récurrentes en « Auto »
// dont la date est arrivée sont pointées, et toutes les dates du jour sont remises à jour.
setInterval(() => {
  if (Calc.aujourdhui() === AUJ) return;
  const occupe = ($('#dlg') && $('#dlg').open) || $('#bilan') || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  if (!occupe && S.enregistre !== 'cours') location.reload();
}, 60000);

// ---------- Transitions « morphing » : la tuile cliquée s'agrandit jusqu'à devenir l'écran ----------
const TUILE_VERS = { compte: 'operations', comptes: 'parametres', reste: 'annee', budgets: 'parametres', categories: 'annee', pointer: 'recurrentes', epargne: 'epargne', abonnements: 'recurrentes' };
function morphVers(vers, tuile) {
  const fin = () => { S.edition = false; S.vue = vers; C.derniereVue = vers; rendre(); $('#vue').scrollTop = 0; };
  if (!document.startViewTransition || calme() || !tuile) return fin();
  C.morphDe = tuile.dataset.tuile; tuile.style.viewTransitionName = 'morph';
  document.documentElement.classList.add('vt-morph');
  const t = document.startViewTransition(() => { tuile.style.viewTransitionName = ''; fin(); $('#vue').style.viewTransitionName = 'morph'; });
  t.finished.finally(() => { $('#vue').style.viewTransitionName = ''; document.documentElement.classList.remove('vt-morph'); });
}
function morphRetour() { // retour à la Synthèse : l'écran se replie dans sa tuile d'origine
  const k = C.morphDe; C.morphDe = null;
  const fin = () => { S.vue = 'synthese'; C.derniereVue = 'synthese'; rendre(); };
  if (!k || !document.startViewTransition || calme()) return false;
  $('#vue').style.viewTransitionName = 'morph'; document.documentElement.classList.add('vt-morph');
  const t = document.startViewTransition(() => { $('#vue').style.viewTransitionName = ''; fin(); const el = document.querySelector(`[data-tuile="${k}"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.style.viewTransitionName = 'morph'; } });
  t.finished.finally(() => { const el = document.querySelector(`[data-tuile="${k}"]`); if (el) el.style.viewTransitionName = ''; document.documentElement.classList.remove('vt-morph'); });
  return true;
}
document.addEventListener('click', e => {
  if (S.vue !== 'synthese' || S.edition) return;
  const t = e.target.closest('#vue [data-tuile]'); if (!t || !TUILE_VERS[t.dataset.tuile]) return;
  if (e.target.closest('button, a, input, select, label, summary, [data-act], [data-tip], .anneau, .courbe, .jauge-reste')) return; // les éléments actifs gardent leur rôle
  if (getSelection && String(getSelection()).length) return;
  morphVers(TUILE_VERS[t.dataset.tuile], t);
});
