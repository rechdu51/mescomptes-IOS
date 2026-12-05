'use strict';
/* MesComptes — décor : icônes et couleurs des catégories, anneau, courbe du solde, sons. */
const Deco = (function () {
  const cle = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Palette catégorielle validée (8 teintes, ordre fixe, réglées pour fond sombre)
  const PAL = { bleu: '#3987e5', orange: '#d95926', aqua: '#199e70', jaune: '#c98500', magenta: '#d55181', vert: '#2a9a2a', violet: '#9085e9', rouge: '#e66767' };
  const p = d => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  // [mots-clés, couleur, dessin]
  const REGLES = [
    [['logement', 'loyer', 'maison'], 'bleu', '<path d="M3 8.5L9 3.5l6 5"/><path d="M4.5 7.5V15h9V7.5"/><path d="M7.5 15v-4h3v4"/>'],
    [['aliment', 'course', 'supermarch'], 'orange', '<path d="M2.5 3h2l1.6 8.2h8l1.4-5.7H5"/><circle cx="7.3" cy="14.3" r="1.2"/><circle cx="12.8" cy="14.3" r="1.2"/>'],
    [['restau', 'ubereat', 'resto'], 'magenta', '<path d="M5 2.5v5.5M3.2 2.5v3.6a1.8 1.8 0 0 0 3.6 0V2.5M5 8v7.5"/><path d="M12.5 15.5V2.5c-1.8.8-2.8 2.8-2.8 5.2h2.8"/>'],
    [['jeux', 'jeu video', 'playstation', 'xbox'], 'vert', '<path d="M5.5 6h7a3.5 3.5 0 0 1 3.4 4.3l-.6 2.6a1.8 1.8 0 0 1-3 .8L10.8 12H7.2l-1.5 1.7a1.8 1.8 0 0 1-3-.8l-.6-2.6A3.5 3.5 0 0 1 5.5 6z"/><path d="M5.8 8.2v2M4.8 9.2h2"/><circle cx="12.3" cy="9.2" r=".6"/>'],
    [['loisir', 'sortie', 'cinema'], 'vert', '<path d="M3 6.5V4.5h12v2a2 2 0 0 0 0 4v2H3v-2a2 2 0 0 0 0-4z"/><path d="M9 5v1M9 8v1M9 11v1"/>'],
    [['abonnement', 'streaming', 'netflix'], 'violet', '<rect x="2.5" y="4" width="13" height="9.5" rx="2"/><path d="M7.5 6.8v4l3.4-2z"/>'],
    [['assurance', 'mutuelle'], 'aqua', '<path d="M9 2.5l5.5 2v4.2c0 3.3-2.3 5.7-5.5 6.8-3.2-1.1-5.5-3.5-5.5-6.8V4.5z"/><path d="M6.8 9l1.6 1.6L11.5 7.4"/>'],
    [['energie', 'eau', 'electric', 'gaz'], 'jaune', '<path d="M10 2.5L4.5 10H9l-1 5.5L13.5 8H9z"/>'],
    [['impot', 'taxe'], 'rouge', '<path d="M4.5 2.5h9v13l-1.8-1.2-1.8 1.2-1.9-1.2-1.8 1.2-1.7-1.2V2.5z"/><path d="M7 6.5h4M7 9.5h4"/>'],
    [['vetement', 'habit'], 'magenta', '<path d="M6.5 3L3 5l1.5 3L6 7.4V15h6V7.4l1.5.6L15 5l-3.5-2c-.5 1-1.4 1.6-2.5 1.6S7 4 6.5 3z"/>'],
    [['education', 'enfant', 'ecole'], 'bleu', '<path d="M1.8 7L9 3.8 16.2 7 9 10.2z"/><path d="M5 8.8v3.4c1.2 1.1 2.6 1.6 4 1.6s2.8-.5 4-1.6V8.8"/>'],
    [['cadeau', 'don'], 'rouge', '<rect x="3" y="7" width="12" height="8.5" rx="1"/><path d="M2.5 7h13M9 7v8.5M9 7C7.5 7 5.5 6.3 5.5 4.8 5.5 3.2 8 3.4 9 7zM9 7c1.5 0 3.5-.7 3.5-2.2 0-1.6-2.5-1.4-3.5 2.2z"/>'],
    [['credit conso', 'conso'], 'magenta', '<rect x="2" y="4" width="14" height="10" rx="2"/><path d="M2 7.5h14M5 11h3"/>'],
    [['credit', 'pret'], 'rouge', '<rect x="2" y="4" width="14" height="10" rx="2"/><path d="M2 7.5h14M5 11h3"/>'],
    [['banque', 'frais banc'], 'aqua', '<path d="M2.5 7L9 3l6.5 4z"/><path d="M4 7.5v6M7.3 7.5v6M10.7 7.5v6M14 7.5v6M2.5 15h13"/>'],
    [['carburant', 'essence', 'gasoil'], 'jaune', '<path d="M3.5 15.5V4a1.5 1.5 0 0 1 1.5-1.5h4.5A1.5 1.5 0 0 1 11 4v11.5M2.5 15.5h9.5M5.5 6h4"/><path d="M11 8h1.5a1 1 0 0 1 1 1v3.5a1 1 0 0 0 2 0V6.5L13.5 4.5"/>'],
    [['voiture', 'auto', 'transport', 'garage'], 'jaune', '<path d="M3 11.5l1.3-4A2 2 0 0 1 6.2 6h5.6a2 2 0 0 1 1.9 1.5l1.3 4"/><rect x="2" y="11" width="14" height="3.5" rx="1.2"/><path d="M4.5 14.5v1.3M13.5 14.5v1.3"/>'],
    [['epargne', 'livret'], 'aqua', '<ellipse cx="9" cy="5" rx="5.5" ry="2"/><path d="M3.5 5v4c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V5"/><path d="M3.5 9v4c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V9"/>'],
    [['salaire', 'paie', 'revenu'], 'vert', '<rect x="2" y="4.5" width="14" height="9" rx="1.5"/><circle cx="9" cy="9" r="2"/><path d="M4.5 7v4M13.5 7v4"/>'],
    [['vente', 'leboncoin', 'vinted'], 'orange', '<path d="M2.5 9.5V3h6.5l6.5 6.5-6.5 6.5z"/><circle cx="5.8" cy="6.3" r="1"/>'],
    [['rembourse'], 'violet', '<path d="M6 3.5L3 6.5l3 3"/><path d="M3 6.5h7.5a4 4 0 0 1 0 8H7.5"/>'],
    [['telephon', 'internet', 'mobile', 'box'], 'bleu', '<rect x="5" y="2" width="8" height="14" rx="1.8"/><path d="M8 13.5h2"/>'],
    [['coiffure', 'beaute'], 'magenta', '<circle cx="5" cy="5" r="2"/><circle cx="5" cy="13" r="2"/><path d="M6.6 6.2L15 13M6.6 11.8L15 5"/>'],
    [['achat', 'amazon', 'en ligne'], 'orange', '<path d="M3.5 6h11l-1 9.5h-9z"/><path d="M6.5 6V5a2.5 2.5 0 0 1 5 0v1"/>'],
    [['sante', 'medecin', 'pharma'], 'rouge', '<path d="M7 2.5h4v4.5h4.5v4H11v4.5H7V11H2.5V7H7z"/>'],
    [['divers', 'autre'], 'violet', '<circle cx="9" cy="9" r="6.5"/><circle cx="6" cy="9" r=".6" fill="currentColor"/><circle cx="9" cy="9" r=".6" fill="currentColor"/><circle cx="12" cy="9" r=".6" fill="currentColor"/>'],
  ];
  const ORDRE = Object.keys(PAL);
  // Galerie d'icônes : celles des catégories reconnues + des icônes en plus, au même trait
  const ICONES = {};
  REGLES.forEach(([mots, , d]) => { if (!ICONES[mots[0]]) ICONES[mots[0]] = d; });
  Object.assign(ICONES, {
    voyage: '<path d="M2.5 10.5l13-5.5-2 7-4-1.5-2 3-.8-3.8z"/><path d="M8.7 10.7l4.8-4.8"/>',
    animal: '<circle cx="5" cy="6.5" r="1.4"/><circle cx="9" cy="4.5" r="1.4"/><circle cx="13" cy="6.5" r="1.4"/><path d="M9 8.5c-2.5 0-4.5 2.3-4.5 4.3 0 1.4 1.2 2.2 2.4 2.2.9 0 1.4-.5 2.1-.5s1.2.5 2.1.5c1.2 0 2.4-.8 2.4-2.2 0-2-2-4.3-4.5-4.3z"/>',
    sport: '<path d="M2.5 9h13M4.5 6v6M13.5 6v6M2.5 7.5v3M15.5 7.5v3"/>',
    cafe: '<path d="M3 7h9v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M12 8h1.5a2 2 0 0 1 0 4H12M6 2.5v2M9 2.5v2"/>',
    livre: '<path d="M3 3.5h4.5A1.5 1.5 0 0 1 9 5v10a1.5 1.5 0 0 0-1.5-1.5H3zM15 3.5h-4.5A1.5 1.5 0 0 0 9 5v10a1.5 1.5 0 0 1 1.5-1.5H15z"/>',
    musique: '<path d="M7 13.5V4l8-1.5v9.5"/><circle cx="5" cy="13.5" r="2"/><circle cx="13" cy="12" r="2"/>',
    bricolage: '<path d="M11.5 2.5a3.5 3.5 0 0 0-3.3 4.7L2.8 12.6a1.6 1.6 0 0 0 2.3 2.3l5.4-5.4a3.5 3.5 0 0 0 4.6-4.6l-2 2-2-.5-.5-2z"/>',
    bebe: '<circle cx="9" cy="9" r="6.5"/><circle cx="6.8" cy="8" r=".6" fill="currentColor"/><circle cx="11.2" cy="8" r=".6" fill="currentColor"/><path d="M7 11.3c1.2 1 2.8 1 4 0M9 2.5c0 1.2.8 1.8 1.8 1.8"/>',
    jardin: '<path d="M9 15.5V8.5"/><path d="M9 8.5c0-3 2-5 5.5-5 0 3.5-2 5-5.5 5zM9 10.5c0-2.4-1.6-4-4.5-4 0 2.8 1.6 4 4.5 4z"/><path d="M5 15.5h8"/>',
    train: '<rect x="4" y="2.5" width="10" height="10" rx="2.5"/><path d="M4 8h10M6.5 15.5l1-3M11.5 15.5l-1-3"/><circle cx="6.8" cy="10.3" r=".6" fill="currentColor"/><circle cx="11.2" cy="10.3" r=".6" fill="currentColor"/>',
    velo: '<circle cx="4.5" cy="12" r="3"/><circle cx="13.5" cy="12" r="3"/><path d="M4.5 12l3-6h4l2 6M7.5 6l2.5 6M11 4.5h2"/>',
    coeur: '<path d="M9 15S2.5 11 2.5 6.8A3.3 3.3 0 0 1 9 5.3a3.3 3.3 0 0 1 6.5 1.5C15.5 11 9 15 9 15z"/>',
    etoile: '<path d="M9 2.5l2 4.2 4.5.6-3.3 3.1.8 4.5L9 12.7l-4 2.2.8-4.5-3.3-3.1 4.5-.6z"/>',
    maisonCle: '<path d="M3 8.5L9 3.5l6 5"/><path d="M4.5 7.5V15h9V7.5"/><circle cx="9" cy="10.5" r="1.5"/><path d="M9 12v2"/>',
    tirelire: '<path d="M3.5 9a5 4.5 0 0 1 10 0v2.5l1.5 1v1.5h-2.5l-1 1.5h-2l-.5-1H8l-.5 1h-2l-.8-2A4.5 4.5 0 0 1 3.5 9z"/><path d="M7.5 5.5h3M12 8.5h.01"/>',
    piece: '<circle cx="9" cy="9" r="6.5"/><path d="M11 6.5a3 3 0 1 0 0 5M6 8.3h4M6 9.8h4"/>',
    alcool: '<path d="M5.5 2.5h7l-.7 5a2.8 2.8 0 0 1-5.6 0z"/><path d="M9 10.5v5M6.5 15.5h5"/>',
    medicament: '<rect x="2.5" y="6.5" width="13" height="5" rx="2.5" transform="rotate(-35 9 9)"/><path d="M7.2 6.4l3.6 5.2"/>',
    ordinateur: '<rect x="3" y="3.5" width="12" height="8.5" rx="1.5"/><path d="M1.5 15h15M7.5 12v3M10.5 12v3"/>',
    parking: '<rect x="3" y="2.5" width="12" height="13" rx="2.5"/><path d="M7 13V5.5h2.5a2.2 2.2 0 0 1 0 4.4H7"/>',
  });
  let perso = {}; // réglages de l'utilisateur : { nomCatégorie: { icone, couleur } }
  const memo = new Map();
  function personnaliser(cats) { perso = {}; (cats || []).forEach(c => { if (c && (c.icone || c.couleur)) perso[cle(c.nom)] = { icone: c.icone, couleur: c.couleur }; }); memo.clear(); }
  function info(nom) {
    if (!nom) return null;
    if (memo.has(nom)) return memo.get(nom);
    const pc = perso[cle(nom)];
    if (pc && (pc.icone || pc.couleur)) { const base = infoAuto(nom); const res = { couleur: pc.couleur || base.couleur, dessin: pc.icone && ICONES[pc.icone] ? p(ICONES[pc.icone]) : base.dessin }; memo.set(nom, res); return res; }
    const res0 = infoAuto(nom); memo.set(nom, res0); return res0;
  }
  function infoAuto(nom) {
    const k = cle(nom); let r = REGLES.find(([mots]) => mots.some(m => k.includes(m)));
    let res;
    if (r) res = { couleur: PAL[r[1]], dessin: p(r[2]) };
    else { let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; res = { couleur: PAL[ORDRE[h % 8]], dessin: `<span class="cat-lettre">${(nom.trim()[0] || '?').toUpperCase()}</span>` }; }
    return res;
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function cat(nom, sansTexte) {
    const i = info(nom); if (!i) return esc(nom);
    return `<span class="cat"><span class="cat-ico" style="--c:${i.couleur}" aria-hidden="true">${i.dessin}</span>${sansTexte ? '' : `<span class="cat-nom">${esc(nom)}</span>`}</span>`;
  }

  // ---- Anneau des dépenses : 5 premières catégories + « Autres » ----
  function anneau(cats, total, eur, eur0, pct) {
    const L = cats.filter(c => c.total > 0.005).sort((a, b) => b.total - a.total);
    if (!L.length || !(total > 0)) return '';
    const tete = L.slice(0, 5), reste = L.slice(5).reduce((s, c) => s + c.total, 0);
    const parts = tete.map(c => ({ nom: c.nom, v: c.total, couleur: (info(c.nom) || {}).couleur || '#8391A7' }));
    if (reste > 0.005) parts.push({ nom: 'Autres', v: reste, couleur: 'var(--texte-3)', autres: L.length - 5 });
    const somme = parts.reduce((s, x) => s + x.v, 0), R = 52, C = 2 * Math.PI * R, ecart = parts.length > 1 ? 2.5 : 0;
    let deb = 0, arcs = '', zones = '';
    parts.forEach((x, i) => {
      const lg = Math.max(0.5, x.v / somme * C - ecart);
      const mi = (deb + lg / 2) / R;
      arcs += `<circle class="arc" data-i="${i}" data-v="${eur0(x.v)}" data-nom="${esc(x.autres ? 'Autres' : x.nom)}, ${pct(x.v / somme)}" cx="80" cy="80" r="${R}" fill="none" stroke="${x.couleur}" stroke-width="20" stroke-dasharray="${lg.toFixed(2)} ${(C - lg).toFixed(2)}" stroke-dashoffset="${(-deb).toFixed(2)}" style="--lg:${lg.toFixed(2)};--C:${C.toFixed(2)};--i:${i};--dx:${(Math.cos(mi) * 7).toFixed(2)}px;--dy:${(Math.sin(mi) * 7).toFixed(2)}px"/>`;
      // zone de survol fixe et sans trou : elle ne bouge pas quand la part se détache (sinon la part fuit la souris et tremble)
      const plein = x.v / somme * C;
      zones += `<circle class="arc-zone" data-i="${i}" cx="80" cy="80" r="${R}" fill="none" stroke="transparent" stroke-width="34" stroke-dasharray="${plein.toFixed(2)} ${(C - plein).toFixed(2)}" stroke-dashoffset="${(-deb).toFixed(2)}"/>`;
      deb += plein;
    });
    const leg = parts.map((x, i) => `<li data-i="${i}"><i style="background:${x.couleur}"></i><span>${x.autres ? `Autres (${x.autres})` : esc(x.nom)}</span><b class="num">${eur0(x.v)}</b><em>${pct(x.v / somme)}</em></li>`).join('');
    return `<div class="anneau"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Répartition des dépenses : ${parts.map(x => esc(x.nom) + ' ' + pct(x.v / somme)).join(', ')}"><g transform="rotate(-90 80 80)">${arcs}${zones}</g><text x="80" y="78" text-anchor="middle" class="anneau-total">${eur0(total)}</text><text x="80" y="96" text-anchor="middle" class="anneau-legende">dépensés</text></svg><ul class="anneau-liste">${leg}</ul></div>`;
  }

  // ---- Courbe du solde du mois : réel jusqu'à aujourd'hui, puis prévision en pointillés ----
  function courbeSolde(K, ops, auj, eur, MOIS, abrege) {
    const [y, m, j] = auj.split('-').map(Number), nb = new Date(y, m, 0).getDate();
    const fin = K.marge != null ? K.marge : K.finMois; // fin de mois affichée dans la tuile : budgets restants déduits
    const SG = { 'Revenu': 1, 'Remboursement': 1, 'Retrait épargne': 1, 'Dépense': -1, 'Épargne': -1, 'À venir': -1 };
    const mouv = Array(nb + 2).fill(0);
    for (const x of ops) { const o = x.o, sg = SG[o.type]; if (!sg || !o.date) continue; const [a, b, d] = o.date.split('-').map(Number); if (a === y && b === m && d <= j) mouv[d] += sg * (Number(o.montant) || 0); }
    const v = []; let bal = K.actuel; v[j] = bal;
    for (let d = j; d > 1; d--) { bal -= mouv[d]; v[d - 1] = bal; }
    const tous = v.slice(1, j + 1).concat([fin]), maxi = Math.max(...tous);
    const bas = Math.min(...tous), haut = maxi, marge = (haut - bas) * 0.15 || 10, y0 = bas - marge, y1 = haut + marge;
    const X = d => (d - 1) / (nb - 1) * 600, Y = val => 86 - (val - y0) / (y1 - y0) * 80;
    let ligne = '', aire = '';
    for (let d = 1; d <= j; d++) ligne += (d === 1 ? 'M' : 'L') + X(d).toFixed(1) + ',' + Y(v[d]).toFixed(1);
    aire = ligne + `L${X(j).toFixed(1)},90L0,90Z`;
    const prev = `M${X(j).toFixed(1)},${Y(v[j]).toFixed(1)}L600,${Y(fin).toFixed(1)}`;
    const zero = bas < 0 && haut > 0 ? `<line x1="0" x2="600" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="courbe-zero"/>` : '';
    const donnees = JSON.stringify({ v: v.slice(1, j + 1).map(x => Math.round(x * 100) / 100), j, nb, fin, y0, y1, mois: MOIS[m - 1].toLowerCase() });
    const pos = (d, val) => `left:${(X(d) / 6).toFixed(2)}%;top:${(Y(val) / 90 * 100).toFixed(2)}%`;
    return `<div class="courbe" data-courbe='${donnees}' role="img" aria-label="Solde du 1er au ${j} ${MOIS[m - 1].toLowerCase()}, de ${eur(v[1])} à ${eur(v[j])}, prévision ${eur(fin)} en fin de mois">
      <svg viewBox="0 0 600 90" preserveAspectRatio="none" aria-hidden="true"><path d="${aire}" class="courbe-aire"/>${zero}<path d="${ligne}" class="courbe-ligne" pathLength="1"/><path d="${prev}" class="courbe-prev"/></svg>
      <span class="courbe-trait" aria-hidden="true"></span><span class="courbe-curseur" aria-hidden="true"></span><div class="courbe-bulle" aria-hidden="true"></div>
      <span class="courbe-point" style="${pos(j, v[j])}"></span><span class="courbe-point fin ${fin < 0 ? 'neg' : ''}" style="${pos(nb, fin)}"></span>
      <div class="courbe-axe"><span>${j <= 3 ? 'aujourd’hui' : '1 ' + abrege}</span><span style="left:${(X(j) / 6).toFixed(2)}%">${j > 3 && j < nb - 3 ? 'aujourd’hui' : ''}</span><span>${j >= nb - 3 ? 'aujourd’hui' : nb + ' ' + abrege}</span></div></div>`; // en fin de mois, « aujourd’hui » remplace la date au lieu de la chevaucher
  }

  // ---- Illustrations maison : même trait, même page, une pièce ou un symbole en couleur d'accent ----
  const ILLU = {
    mois: '<rect x="22" y="14" width="64" height="64" rx="10" class="vi-page"/><path d="M34 34h40M34 46h28M34 58h34" class="vi-ligne"/><g class="vi-anime"><circle cx="88" cy="62" r="17" class="vi-piece"/><path d="M93 55.5a8 8 0 1 0 0 13M80 60h11M80 64.5h11" class="vi-trait"/></g>',
    recherche: '<rect x="22" y="14" width="64" height="64" rx="10" class="vi-page"/><path d="M34 34h40M34 46h28M34 58h20" class="vi-ligne"/><g class="vi-anime"><circle cx="84" cy="58" r="13" class="vi-piece"/><path d="M93.5 67.5L102 76" class="vi-trait" stroke-width="4"/><path d="M79 58h10" class="vi-trait"/></g>',
    fini: '<rect x="22" y="14" width="64" height="64" rx="10" class="vi-page"/><path d="M34 34h40M34 46h28M34 58h34" class="vi-ligne"/><g class="vi-anime"><circle cx="88" cy="62" r="17" class="vi-piece"/><path d="M80.5 62.5l5 5 10-10.5" class="vi-trait"/></g>',
    trophee: '<path d="M44 20h32v16a16 16 0 0 1-32 0z" class="vi-page"/><path d="M44 26h-7a7 7 0 0 0 7 11M76 26h7a7 7 0 0 1-7 11" class="vi-ligne" stroke-width="2.5"/><path d="M60 52v12M48 70h24" class="vi-ligne"/><g class="vi-anime"><circle cx="60" cy="33" r="9" class="vi-piece"/><path d="M60 28.5v9M56.5 31l3.5-3 3.5 3" class="vi-trait" stroke-width="2"/></g>',
    objectif: '<circle cx="54" cy="46" r="28" class="vi-page"/><circle cx="54" cy="46" r="17" class="vi-ligne" fill="none" stroke-width="2.5"/><g class="vi-anime"><circle cx="54" cy="46" r="7" class="vi-piece"/><path d="M58 42l22-22M74 18h7v7" class="vi-trait" stroke-width="2.5"/></g>',
  };
  const illu = type => `<svg class="vide-illu i-${type}" viewBox="0 0 120 90" aria-hidden="true">${ILLU[type] || ILLU.mois}</svg>`;

  // ---- Sons (synthétisés, sans fichier) ----
  let ac = null;
  function note(f, t, duree, vol, type) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + duree + 0.02);
  }
  // Bulle : note qui glisse de f0 vers f1 et s'éteint vite (même famille que le son d'ajout)
  function bulle(t, f0, f1, vol, montee = 0.015, duree = 0.018) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.setTargetAtTime(f1, t, montee);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.setTargetAtTime(0.0001, t + 0.004, duree);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.14);
  }
  function son(type) {
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { return; }
    const t = ac.currentTime + 0.01;
    if (type === 'piece') { // petite bulle douce : note grave qui monte vite puis s'éteint (0,07 s)
      const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(250, t); o.frequency.setTargetAtTime(550, t, 0.015);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.004); g.gain.setTargetAtTime(0.0001, t + 0.004, 0.018);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12); }
    else if (type === 'caisse') { note(1318.5, t, 1.1, 0.10); note(1975.5, t, 0.9, 0.05); note(2637, t, 0.5, 0.025); note(1568, t + 0.12, 1.0, 0.07); }
    else if (type === 'page') { // souffle de page : bruit filtré qui glisse vers l'aigu
      const n = Math.floor(ac.sampleRate * 0.22), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
      const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = buf;
      bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.2);
      g.gain.value = 0.10; src.connect(bp).connect(g).connect(ac.destination); src.start(t); }
    else if (type === 'pop') { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.05);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.11); }
    else if (type === 'fete') { bulle(t, 260, 560, 0.13); bulle(t + 0.09, 340, 720, 0.11); bulle(t + 0.18, 440, 940, 0.10); } // trois bulles qui montent
    else if (type === 'deverrou') { bulle(t, 250, 550, 0.14); bulle(t + 0.075, 380, 820, 0.11); }                       // double bulle douce
    else if (type === 'suppr') { bulle(t, 600, 230, 0.13, 0.02, 0.022); }                                                // bulle qui descend
    else if (type === 'mois') { // « tic » feutré, très bas et très court
      const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(); o.type = 'sine'; o.frequency.value = 520;
      lp.type = 'lowpass'; lp.frequency.value = 1400; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.003); g.gain.setTargetAtTime(0.0001, t + 0.003, 0.012);
      o.connect(lp).connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.06); }
  }
  return { cat, info, anneau, courbeSolde, son, illu, personnaliser, ICONES, PAL, icone: d => p(d) };
})();
