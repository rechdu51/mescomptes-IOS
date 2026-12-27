// Moteur de calcul : reprend les règles du classeur Suivi_Budget.xlsx.
// Utilisable dans le navigateur (window.Calc) et sous Node (tests).
const Calc = (function () {
  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const TYPES = ['Dépense', 'Revenu', 'À venir', 'Remboursement', 'Épargne', 'Retrait épargne', 'Virement interne'];

  const norm = s => (s == null ? '' : String(s)).trim().toLowerCase();
  const Calc0 = { norm };
  // Clé tolérante pour reconnaître un libellé : sans majuscules, accents, espaces ni ponctuation (« Uber Eat » = « ubereat »)
  const cle = s => (s == null ? '' : String(s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const estEpargne = c => { const n = norm(c); return n === 'epargne' || n === 'épargne'; };
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const r2 = x => { const s = x < 0 ? -1 : 1; return s * Math.round((Math.abs(x) + 1e-9) * 100) / 100; };

  // ---- Dates (chaînes AAAA-MM-JJ) ----
  const pd = iso => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; };
  const p2 = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
  const joursMois = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function edate(d, n) {
    const a = pd(d); const t = a.y * 12 + (a.m - 1) + n;
    const y = Math.floor(t / 12), m = t % 12 + 1;
    return iso(y, m, Math.min(a.d, joursMois(y, m)));
  }
  const ecartMois = (a, b) => (pd(a).y - pd(b).y) * 12 + pd(a).m - pd(b).m; // a - b
  function aujourdhui() { const n = new Date(); return iso(n.getFullYear(), n.getMonth() + 1, n.getDate()); }

  // ---- Fonctions financières (équivalents VPM, NPM, TAUX d'Excel) ----
  const pmt = (i, n, pv) => (i === 0 ? pv / n : pv * i / (1 - Math.pow(1 + i, -n)));
  function nper(i, p, pv) { // nombre d'échéances pour rembourser pv avec une mensualité p
    if (i === 0) return pv / p;
    const x = 1 - pv * i / p;
    if (!(x > 0)) return NaN;
    return -Math.log(x) / Math.log(1 + i);
  }
  function rate(n, p, pv) { // taux périodique tel que pmt(i, n, pv) = p
    if (!(p > 0) || !(pv > 0) || !(n > 0)) return NaN;
    if (p * n <= pv) return 0;
    let lo = 0, hi = 1;
    for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (pmt(mid, n, pv) > p) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  }

  // ---- Contexte : colonnes « auto » de l'onglet Saisie ----
  function contexte(data, strict) {
    const norm = strict ? Calc0.norm : cle; // strict = comparaison exacte d'Excel (tests)
    const cats = new Map(); (data.categories || []).forEach(c => { if (!cats.has(Calc0.norm(c.nom))) cats.set(Calc0.norm(c.nom), c); });
    const recIdx = new Map(); (data.recs || []).forEach((r, i) => { if (r.lib && !recIdx.has(norm(r.lib))) recIdx.set(norm(r.lib), i); });
    const revIdx = new Map(); (data.revs || []).forEach((r, i) => { if (r.lib && !revIdx.has(norm(r.lib))) revIdx.set(norm(r.lib), i); });
    const recEp = (data.recs || []).findIndex(r => estEpargne(r.cat));
    const ops = (data.ops || []).map(o => {
      const x = { o };
      x.an = o.annee > 0 ? o.annee : (o.date ? pd(o.date).y : null);           // Année retenue
      const c = cats.get(Calc0.norm(o.cat));
      x.credit = o.type === 'Dépense' && !!o.cat && !!(c && c.credit);            // Crédit ?
      x.nomCredit = x.credit ? (o.lib || o.cat) : '';
      x.rec = -1;                                                                 // récurrente remplacée
      if (o.type === 'Dépense' || o.type === 'Épargne') {
        const cle = norm(o.remplace || o.lib);
        if (cle && recIdx.has(cle)) x.rec = recIdx.get(cle);
        else if (o.type === 'Épargne' && strict) { // comportement d'Excel (tests) : un versement sans libellé connu remplace la 1re récurrente d'épargne
          if (o.compte && recIdx.has(norm(o.compte))) x.rec = recIdx.get(norm(o.compte));
          else x.rec = recEp;
        } // sinon (appli) : versement en plus, rattaché seulement par son libellé ou son champ « remplace »
      }
      x.rev = (o.type === 'Revenu' && o.lib && revIdx.has(norm(o.lib))) ? revIdx.get(norm(o.lib)) : -1;
      return x;
    });
    // Appli (pas le mode strict) : un versement d'épargne saisi sous un autre libellé (« Mise de coté » 550 € pour une récurrente « Epargne » de 500 €)
    // remplace la récurrente d'épargne du mois si celle-ci n'a encore rien, même compte (ou récurrente sans compte), montant ≥ 90 % du prévu.
    // Le versement de « Équilibrer » n'est jamais rattaché. La première opération qui convient (par date) est retenue ; les autres s'ajoutent.
    if (!strict) {
      const eps = (data.recs || []).map((r, i) => i).filter(i => estEpargne(data.recs[i].cat)), pris = new Set(), refus = cle('Mise de côté fin de mois');
      const mk = (i, x) => i + '|' + x.an + '|' + x.o.mois;
      ops.forEach(x => { if (x.o.type === 'Épargne' && x.rec >= 0) pris.add(mk(x.rec, x)); });
      ops.map((x, j) => [x, j]).filter(([x]) => x.o.type === 'Épargne' && x.rec < 0 && x.an != null && x.o.mois >= 1 && cle(x.o.lib) !== refus)
        .sort((a, b) => (a[0].o.date || '9999').localeCompare(b[0].o.date || '9999') || a[1] - b[1]).forEach(([x]) => {
          for (const i of eps) { const r = data.recs[i], k = mk(i, x);
            if (pris.has(k) || r.actif === false || (r.compte && cle(r.compte) !== cle(x.o.compte)) || !(num(x.o.montant) >= 0.9 * num(r.montant))) continue;
            x.rec = i; pris.add(k); break; } });
    }
    return { data, cats, recIdx, revIdx, ops, k: norm, strict: !!strict };
  }

  // Échéances des crédits qui n'ont pas de dépense récurrente à leur nom (paiements en 4 fois, crédits saisis seulement
  // dans Crédits) : elles comptent dans les prévisions du mois en cours et des mois suivants, jusqu'à ce qu'on les paie.
  // Une échéance est payée si une dépense du mois porte le nom du crédit, ou le nom de l'organisme avec le même montant.
  function echeancesCredits(ctx, auj) {
    if (ctx.strict || !(ctx.data.credits || []).length) return [];
    const T = pd(auj || aujourdhui()), courant = T.y * 12 + T.m, out = [];
    const liees = new Set((ctx.data.recs || []).filter(r => r.actif !== false).map(r => cle(r.lib)));
    for (const c of ctx.data.credits) {
      const k = cle(c.nom); if (!k || liees.has(k) || c.solde) continue;
      const r = credit(ctx, c, auj), tab = r && r.ech ? echeancier(r.ech) : null; if (!tab) continue;
      const org = cle(c.organisme || '');
      for (const l of tab.lignes) {
        const D = pd(l.date), ym = D.y * 12 + D.m; if (ym < courant) continue;
        const v = r2(l.total), payee = ctx.ops.find(x => x.o.type === 'Dépense' && x.an === D.y && x.o.mois === D.m
          && (cle(x.o.lib) === k || cle(x.o.remplace) === k || (org && cle(x.o.lib).includes(org) && Math.abs(num(x.o.montant) - v) < 0.011)));
        const av = !payee && ctx.ops.find(x => x.o.type === 'À venir' && x.an === D.y && x.o.mois === D.m && cle(x.o.lib) === k); // déjà déduite du solde, pas encore pointée
        out.push({ id: c.id, nom: c.nom, organisme: c.organisme || '', date: l.date, annee: D.y, mois: D.m, v, n: l.n, total: tab.lignes.length, payee: !!payee, avenir: !!av, opId: av ? av.o.id : null });
      }
    }
    return out;
  }

  // Montants mensuels d'une liste récurrente pour une année : [{v:[12], saisi:[12], force:[12]}]
  function grille(ctx, liste, champ, annee) {
    const ym = t => (t ? Number(t.slice(0, 4)) * 12 + Number(t.slice(5, 7)) : 0), suivi = ym(ctx.data.debutSuivi);
    return (liste || []).map((r, i) => {
      const v = [], saisi = [], force = [], prevu = [];
      const deb = Math.max(suivi, ym(r.debut)), fin = ym(r.fin); // période où le montant prévu compte
      for (let m = 1; m <= 12; m++) {
        let n = 0, s = 0;
        for (const x of ctx.ops) if (x[champ] === i && x.o.mois === m && x.an === annee) { n++; s += num(x.o.montant); }
        const f = r.forces && r.forces[annee + '-' + m];
        const dans = annee * 12 + m >= deb && (!fin || annee * 12 + m <= fin);
        saisi.push(n > 0); force.push(typeof f === 'number'); prevu.push(r.actif && dans ? num(r.montant) : 0);
        v.push(typeof f === 'number' ? f : (n > 0 ? s : prevu[m - 1]));
      }
      return { v, saisi, force, prevu };
    });
  }

  function annee(ctx, an, auj) {
    const T = pd(auj || aujourdhui());
    const d = ctx.data;
    const gRec = grille(ctx, d.recs, 'rec', an), gRev = grille(ctx, d.revs, 'rev', an);
    const recCredit = (d.recs || []).map(r => { const c = ctx.cats.get(norm(r.cat)); return !!(r.cat && c && c.credit); });
    const ech = echeancesCredits(ctx, auj);
    const mois = [];
    for (let m = 1; m <= 12; m++) {
      const k = m - 1;
      const L = ctx.ops.filter(x => x.o.mois === m && x.an === an);
      const somme = f => L.reduce((s, x) => s + (f(x) ? num(x.o.montant) : 0), 0);
      const R = {};
      R.revenus = somme(x => x.o.type === 'Revenu' && x.rev < 0) + gRev.reduce((s, g) => s + g.v[k], 0);
      R.depRec = d.recs.reduce((s, r, i) => s + (!estEpargne(r.cat) && !recCredit[i] ? gRec[i].v[k] : 0), 0);
      R.depPonct = somme(x => x.o.type === 'Dépense' && !x.credit && x.rec < 0) - somme(x => x.o.type === 'Remboursement');
      const recCred = d.recs.reduce((s, r, i) => s + (recCredit[i] ? gRec[i].v[k] : 0), 0);
      R.echCredits = ech.filter(e => e.annee === an && e.mois === m);
      const echDues = R.echCredits.reduce((s, e) => s + (e.payee ? 0 : e.v), 0);
      R.credits = somme(x => x.credit && x.rec < 0) + recCred + echDues;
      R.sorties = R.depRec + R.depPonct + R.credits;
      const echAv = new Set(R.echCredits.filter(e => e.avenir).map(e => cle(e.nom))); // « à venir » d'une échéance de crédit : déjà comptée dans les crédits
      // Un « à venir » au nom d'une récurrente n'est écarté que s'il tient lieu de cette récurrente ce mois-ci
      // (récurrente active, prévue et pas encore payée) ; sinon (récurrente désactivée, ou déjà payée ce mois) il compte normalement,
      // y compris dans le budget de sa catégorie.
      const tientLieuRec = x => { const ri = ctx.recIdx.get(ctx.k(x.o.lib)); if (ri == null) return false; const g = gRec[ri];
        return ctx.strict || (g.prevu[k] > 0.005 && !g.saisi[k]) || g.force[k]; };
      const av = L.filter(x => x.o.type === 'À venir' && !tientLieuRec(x) && !echAv.has(cle(x.o.lib)));
      const avSet = new Set(av);
      R.aVenir = av.reduce((s, x) => s + num(x.o.montant), 0);
      R.epargne = somme(x => x.o.type === 'Épargne' && x.rec < 0) - somme(x => x.o.type === 'Retrait épargne')
        + d.recs.reduce((s, r, i) => s + (estEpargne(r.cat) ? gRec[i].v[k] : 0), 0);
      R.termine = an < T.y || (an === T.y && m < T.m);             // mois terminé : budgets non dépensés libérés
      R.resteAnnuel = R.revenus - R.sorties - R.epargne;           // Vue annuelle (sans « à venir »)
      const message = () => R.reste < -0.005 ? { niveau: 'alerte', texte: 'Ce mois-ci vous dépensez plus que vous ne gagnez' }
        : R.revenus === 0 ? { niveau: 'info', texte: 'Aucun revenu ce mois-ci' }
        : R.reste < 0.1 * R.revenus ? { niveau: 'attention', texte: 'Moins de 10 % des revenus restants' }
        : { niveau: 'ok', texte: 'Budget du mois équilibré' };
      // Suivi des récurrentes
      // Récurrente déjà ajoutée en « à venir » (jour de prélèvement) : elle est déduite du solde, pas encore payée
      const avRec = new Set(L.filter(x => x.o.type === 'À venir' && ctx.recIdx.has(ctx.k(x.o.lib))).map(x => ctx.recIdx.get(ctx.k(x.o.lib))));
      R.recs = d.recs.map((r, i) => { const v = gRec[i].v[k]; const etat = v === 0 ? '' : (gRec[i].saisi[k] ? 'paye' : avRec.has(i) ? 'avenir' : 'apasser'); return { i, v, etat, reste: etat === 'apasser' ? v : 0 }; });
      R.revs = d.revs.map((r, i) => { const v = gRev[i].v[k]; return { i, v, etat: v === 0 ? '' : (gRev[i].saisi[k] ? 'recu' : 'attente') }; });
      R.resteAPayer = R.recs.reduce((s, x) => s + x.reste, 0) + R.echCredits.reduce((s, e) => s + (e.payee || e.avenir ? 0 : e.v), 0);
      R.nAPasser = R.recs.filter(x => x.etat === 'apasser').length + R.echCredits.filter(e => !e.payee && !e.avenir).length; // comme resteAPayer : une échéance déjà « à venir » n'est plus à passer
      R.recPrevus = R.recs.filter(x => x.v > 0).length;
      R.recPasses = R.recs.filter(x => x.v > 0 && gRec[x.i].saisi[k]).length;
      R.revPrevus = R.revs.filter(x => x.v > 0).length;
      R.revRecus = R.revs.filter(x => x.v > 0 && gRev[x.i].saisi[k]).length;
      // Dépenses par catégorie
      // Échéances de crédit dues : catégorie crédit du type de prêt (Immobilier → « immo », sinon « conso », sinon la première catégorie crédit)
      const catsCred = d.categories.filter(c => c.credit), echParCat = new Map();
      R.echCredits.forEach(e => { if (e.payee) return; const cr = (d.credits || []).find(x => x.id === e.id);
        const ce = (catsCred.find(c => (cr && cr.genre === 'Immobilier' ? /immo/i : /conso/i).test(c.nom)) || catsCred[0]); if (!ce) return;
        echParCat.set(norm(ce.nom), (echParCat.get(norm(ce.nom)) || 0) + e.v); });
      const liberes = new Set(((d.budgetsLiberes || {})[an + '-' + String(m).padStart(2, '0')] || []).map(norm));
      R.cats = d.categories.map(c => {
        const rec = estEpargne(c.nom) ? 0 : d.recs.reduce((s, r, i) => s + (norm(r.cat) === norm(c.nom) ? gRec[i].v[k] : 0), 0);
        const ponct = somme(x => x.o.type === 'Dépense' && norm(x.o.cat) === norm(c.nom) && x.rec < 0) + (echParCat.get(norm(c.nom)) || 0)
          - somme(x => x.o.type === 'Remboursement' && norm(x.o.cat) === norm(c.nom));
        const budget = typeof c.budget === 'number' ? c.budget : null;
        const aVenir = somme(x => avSet.has(x) && norm(x.o.cat) === norm(c.nom)); // mêmes « à venir » que R.aVenir : ceux d'une récurrente ou d'une échéance de crédit sont déjà comptés
        const total = rec + ponct;
        // Budget restant : réservé dans le reste à vivre tant que le mois n'est pas terminé
        // « Libéré » (choix de l'utilisateur) : ce qui reste du budget retourne au compte avant la fin du mois
        const libere = budget > 0 && !R.termine && liberes.has(norm(c.nom));
        const reserve = (budget > 0 && !R.termine && !libere) ? Math.max(0, budget - total - aVenir) : 0;
        return { nom: c.nom, rec, ponct, total, budget, aVenir, dispo: budget > 0 ? budget - total - aVenir : null, reserve, libere };
      });
      const sRec = R.cats.reduce((s, c) => s + c.rec, 0), sPonct = R.cats.reduce((s, c) => s + c.ponct, 0);
      R.sansCat = { nom: 'Sans catégorie', rec: R.depRec + recCred - sRec, ponct: R.depPonct + R.credits - recCred - sPonct, budget: null }; // les échéances dues sans catégorie crédit restent ici
      R.sansCat.total = R.sansCat.rec + R.sansCat.ponct;
      R.totalDep = R.cats.reduce((s, c) => s + c.total, 0) + R.sansCat.total;
      R.cats.concat([R.sansCat]).forEach(c => {
        c.pct = R.totalDep ? c.total / R.totalDep : null;
        const engage = c.total + (ctx.strict ? 0 : (c.aVenir || 0)); // les « à venir » de la catégorie sont déjà pris sur son budget
        c.resteBudget = c.budget == null ? null : c.budget - engage;
        c.conso = c.budget ? engage / c.budget : null;
      });
      R.budgetTotal = R.cats.reduce((s, c) => s + num(c.budget), 0);
      R.budgetUtilise = R.cats.reduce((s, c) => s + (c.budget > 0 ? c.total + (ctx.strict ? 0 : c.aVenir || 0) : 0), 0);
      R.depassements = R.cats.filter(c => c.resteBudget != null && c.resteBudget < -0.005).length;
      R.budgetsRestants = R.cats.reduce((s, c) => s + c.reserve, 0);
      R.reste = R.revenus - R.sorties - R.epargne - R.aVenir - R.budgetsRestants;   // Synthèse (mois affiché)
      R.message = message();
      R.top = R.cats.filter(c => c.total > 0).sort((a, b) => b.total - a.total).slice(0, 8);
      mois.push(R);
    }
    return { an, mois, gRec, gRev, recCredit };
  }

  // ---- Épargne ----
  function epargne(ctx, an, auj) {
    const d = ctx.data;
    const net = (x) => x.o.type === 'Épargne' ? num(x.o.montant) : x.o.type === 'Retrait épargne' ? -num(x.o.montant) : 0;
    // Soldes et total : toutes les opérations jusqu'au mois en cours inclus (pas les versements prévus des mois futurs), quelle que soit l'année affichée.
    // Seule la ventilation par mois (tableau) dépend de l'année affichée.
    const T = pd(auj || aujourdhui()), limite = T.y * 12 + T.m, jusquIci = x => x.an == null || !(x.o.mois >= 1) || x.an * 12 + x.o.mois <= limite;
    const comptes = d.comptes.map(c => {
      const v = Array(12).fill(0); let tout = 0;
      for (const x of ctx.ops) {
        if (norm(x.o.compte) !== norm(c.nom)) continue;
        const n = net(x); if (jusquIci(x)) tout += n;
        if (x.an === an && x.o.mois >= 1 && x.o.mois <= 12) v[x.o.mois - 1] += n;
      }
      return { c, v, net: v.reduce((a, b) => a + b, 0), solde: num(c.depart) + tout };
    });
    const sans = Array(12).fill(0);
    for (const x of ctx.ops) if (x.an === an && x.o.mois >= 1 && x.o.mois <= 12) sans[x.o.mois - 1] += net(x);
    comptes.forEach(k => k.v.forEach((val, i) => { sans[i] -= val; }));
    const sansNet = sans.reduce((a, b) => a + b, 0);
    const noms = new Set(d.comptes.map(c => norm(c.nom))); let sansTout = 0; // versements sans compte, jusqu'au mois en cours
    for (const x of ctx.ops) if (!noms.has(norm(x.o.compte)) && jusquIci(x)) sansTout += net(x);
    const objectifs = d.objectifs.map(o => {
      const k = o.compte ? comptes.find(k => norm(k.c.nom) === norm(o.compte)) : null;
      const epargne = o.compte ? (k ? k.solde : 0) : num(o.hors);
      const cible = num(o.cible);
      const r = { o, epargne };
      r.pct = cible ? Math.min(1, Math.max(0, epargne / cible)) : null;
      r.reste = cible ? Math.max(0, cible - epargne) : null;
      r.moisRestants = o.date ? Math.max(0, ecartMois(o.date, auj)) : null;
      r.parMois = (r.reste == null || r.moisRestants == null) ? null : (r.reste === 0 ? 0 : (r.moisRestants === 0 ? r.reste : r.reste / r.moisRestants));
      r.statut = r.reste === 0 ? 'Atteint' : (o.date && o.date < auj ? 'Date dépassée' : 'En cours');
      return r;
    });
    return { comptes, sans, sansNet, sansTout, objectifs, total: comptes.reduce((s, k) => s + k.solde, 0) + sansTout };
  }

  // ---- Crédits ----
  function credit(ctx, c, auj, modeExcel) {
    const d = ctx.data, T = pd(auj);
    const C = num(c.capital), E = num(c.duree), G = num(c.assurance), H = num(c.premiere), I = num(c.mensManuelle), J = num(c.restantConnu);
    const F = c.date1 || '', K = c.dateRestant || '';
    const r = { c };
    // Mensualité trouvée : dépense récurrente du même nom, sinon dernière ligne de Saisie de ce crédit
    const rec = d.recs.find(x => cle(x.lib) === cle(c.nom));
    let trouvee = null;
    if (rec) trouvee = num(rec.montant);
    else { const l = ctx.ops.filter(x => x.credit && norm(x.nomCredit) === norm(c.nom)); if (l.length) trouvee = num(l[l.length - 1].o.montant); }
    r.trouvee = trouvee;
    const base = I > 0 ? I : trouvee;
    // Taux retenu
    let N = null;
    if (typeof c.taux === 'number') N = c.taux;
    else if (base != null && C > 0 && E > 0) { const t = rate(E, base - G, C); if (isFinite(t)) N = Math.max(0, t * 12); }
    r.taux = N;
    r.theorique = (N == null || !C || !E) ? null : (N === 0 ? C / E : pmt(N / 12, E, C)) + G;
    const M = base != null ? base : r.theorique;
    r.mensualite = M;
    // Relevés du capital restant dû
    const rel = d.releves.filter(v => norm(v.credit) === norm(c.nom) && v.date);
    const Z = rel.length ? rel.map(v => v.date).sort().pop() : '';
    const AA = Z ? rel.filter(v => v.date === Z).reduce((s, v) => s + num(v.montant), 0) : null;
    const AB = (J > 0 && K) ? ((Z && Z > K) ? Z : K) : Z;                 // date de départ du calcul
    const AC = !AB ? null : ((J > 0 && K && AB === K) ? J : AA);          // montant de départ
    const AD = F ? pd(F).d : (AB ? pd(AB).d : null);                       // jour d'échéance
    r.depart = AB; r.montantDepart = AC;
    r.source = AB ? ((J > 0 && AB === K) ? 'Restant dû saisi' : 'Dernier relevé') : ((C > 0 && E > 0 && F) ? 'Capital initial' : 'Incomplet');
    const incomplet = r.source === 'Incomplet';
    const depuis = (ref, jour) => ecartMois(auj, ref) + (T.d >= jour ? 1 : 0);
    let R = null;
    if (!incomplet) {
      if (!AB) R = Math.max(0, Math.min(E, depuis(F, pd(F).d)));
      else if (F && F > AB) R = Math.max(0, depuis(F, pd(F).d));
      else R = Math.max(0, depuis(AB, AD) - (pd(AB).d >= AD ? 1 : 0));
    }
    r.passees = R;
    const i = N == null ? null : N / 12, hors = M == null ? null : M - G;
    let S = null;
    if (!incomplet && N != null && M != null) {
      if (!AB && R >= E) S = 0;
      else { const P0 = AB ? AC : C; S = r2(Math.max(0, N === 0 ? P0 - hors * R : P0 * Math.pow(1 + i, R) - hors * (Math.pow(1 + i, R) - 1) / i)); }
    }
    r.restant = S;
    const np = (S != null && S > 0) ? nper(i, hors, S) : NaN;
    let Tn = null;
    if (S != null) { if (S === 0) Tn = 0; else if (!AB) Tn = Math.max(0, E - R); else if (isFinite(np)) Tn = Math.ceil(r2(np) - 1e-9); }
    r.restantes = Tn;
    r.fin = null;
    if (Tn) {
      if (!AB) r.fin = edate(F, E - 1);
      else { const b = F || AB; const proch = (F && auj < F) ? F : edate(b, ecartMois(auj, b) + (T.d >= pd(b).d ? 1 : 0)); r.fin = edate(proch, Tn - 1); }
    }
    r.pctRembourse = (S == null || !C) ? null : 1 - S / C;
    r.coutInterets = (M == null || !C || !E) ? null : r2(hors * E - C + (H > 0 ? H - M : 0));
    r.interetsRestants = (S == null || Tn == null) ? null : r2(Math.max(0, (isFinite(np) ? hors * np - S : 0) + (H > 0 && R === 0 && !AB ? H - M : 0)));
    r.statut = S == null ? '' : (S === 0 ? 'Terminé' : (F && auj < F ? 'À venir' : 'En cours'));
    r.controle = M == null ? 'Indiquez la mensualité' : N == null ? 'Indiquez le taux' : incomplet ? 'Indiquez capital + date, ou restant dû'
      : r.theorique == null ? 'OK (calcul sur restant dû)' : Math.abs(M - r.theorique) <= 1 ? 'OK'
      : (I > 0 ? 'Mensualité saisie utilisée' : 'Mensualité réelle utilisée') + ' (écart ' + (M - r.theorique).toFixed(2).replace('.', ',') + ' €)';
    // Paramètres de l'échéancier
    r.ech = {
      depart: AB ? AC : (C || null), taux: N, horsAssurance: hors, assurance: G,
      premiere: (!H || AB) ? null : H,
      date1: !AB ? (F || null) : ((F && F > AB) ? F : edate(F || AB, ecartMois(AB, F || AB) + (pd(AB).d >= AD ? 1 : 0))),
      n: (N == null || M == null) ? null : (!AB ? (E || null) : (() => { const x = nper(i, hors, AC); return isFinite(x) ? Math.ceil(r2(x) - 1e-9) : null; })()),
    };
    // Suivi d'après les mensualités saisies dans Opérations : chaque paiement saisi réduit le restant dû
    // de sa part de capital (paiement − assurance − intérêts du mois sur le restant dû).
    r.suivi = null;
    if (!modeExcel && S != null && r.ech.date1 && r.ech.depart != null) {
      const ym = d => pd(d).y * 12 + pd(d).m - 1, debut = ym(r.ech.date1), courant = T.y * 12 + T.m - 1, k = cle(c.nom);
      const pay = new Map(); let avant = null; // avant : dernière mensualité déjà comprise dans le restant dû saisi
      for (const x of ctx.ops) {
        const o = x.o;
        if (o.type !== 'Dépense' || x.an == null || !(o.mois >= 1) || !k) continue;
        if (cle(o.lib) !== k && cle(o.remplace) !== k && !(x.credit && cle(x.nomCredit) === k)) continue;
        const m = x.an * 12 + o.mois - 1;
        if (m < debut) { if (!avant || m > avant.m || (m === avant.m && (o.date || '') > (avant.date || ''))) avant = { m, date: o.date || '', montant: num(o.montant) }; continue; }
        if (m > courant) continue;
        const p = pay.get(m) || { montant: 0, date: '' }; p.montant += num(o.montant); if (o.date) p.date = o.date; pay.set(m, p);
      }
      if (pay.size) {
        const premier = Math.min(...pay.keys());
        let bal = r.ech.depart, n = 0, dernierM = debut - 1, dernier = null, interetsPayes = 0;
        for (let m = debut; m <= courant && bal > 0.005; m++) {
          let verse;
          if (m < premier) verse = hors;                          // avant vos premières saisies : échéances supposées payées
          else if (pay.has(m)) verse = pay.get(m).montant - G;    // montant réellement saisi
          else continue;                                          // rien de saisi ce mois-là : pas de déduction
          const interets = r2(bal * i), capital = Math.min(bal, r2(verse - interets));
          bal = r2(bal - capital); n++; dernierM = m; interetsPayes += interets;
          if (m >= premier) { const yy = Math.floor(m / 12), mm = m % 12 + 1, jj = F ? pd(F).d : pd(r.ech.date1).d, sansDate = !pay.get(m).date;
            dernier = { mois: mm, annee: yy, date: pay.get(m).date || iso(yy, mm, Math.min(jj, joursMois(yy, mm))), dateEcheance: sansDate, montant: pay.get(m).montant, interets, capital, assurance: G }; }
        }
        S = Math.max(0, bal); r.restant = S; r.passees = n;
        const np2 = S > 0 ? nper(i, hors, S) : NaN;
        r.restantes = S === 0 ? 0 : (isFinite(np2) ? Math.ceil(r2(np2) - 1e-9) : null);
        const prochain = Math.max(dernierM + 1, pay.has(courant) ? courant + 1 : courant);
        const datees = [...pay.entries()].filter(e => e[1].date).sort((x, y) => x[0] - y[0]), derniereDate = datees.length ? datees[datees.length - 1][1].date : '';
        const jour = derniereDate ? pd(derniereDate).d : F ? pd(F).d : pd(r.ech.date1).d, py = Math.floor(prochain / 12), pm = prochain % 12 + 1;
        r.prochaine = S > 0 ? iso(py, pm, Math.min(jour, joursMois(py, pm))) : null;
        r.fin = r.restantes ? edate(r.prochaine, r.restantes - 1) : null;
        r.pctRembourse = C ? 1 - S / C : null;
        r.interetsRestants = r2(Math.max(0, isFinite(np2) ? hors * np2 - S : 0));
        r.statut = S === 0 ? 'Terminé' : 'En cours';
        r.suivi = { depuisMois: premier % 12 + 1, depuisAnnee: Math.floor(premier / 12), dernier, moisCourantSaisi: pay.has(courant) };
      } else if (avant) {
        const yy = Math.floor(avant.m / 12), mm = avant.m % 12 + 1, jj = F ? pd(F).d : pd(r.ech.date1).d;
        r.suivi = { inclus: r.depart || true, dernier: { mois: mm, annee: yy, date: avant.date || iso(yy, mm, Math.min(jj, joursMois(yy, mm))), dateEcheance: !avant.date, montant: avant.montant }, moisCourantSaisi: avant.m === courant };
      }
    }
    // Progression affichée : sur le capital emprunté, sinon sur un capital estimé (mensualité, taux, durée), sinon depuis le restant dû connu
    r.progres = null;
    if (S != null) {
      const borne = v => Math.max(0, Math.min(1, v));
      if (C > 0) r.progres = { pct: borne(1 - S / C), texte: 'remboursé' };
      else if (E > 0 && N != null && hors > 0) { const cap = N === 0 ? hors * E : hors * (1 - Math.pow(1 + i, -E)) / i; r.progres = { pct: borne(1 - S / cap), texte: 'remboursé', estime: r2(cap) }; }
      else if (AC > 0) r.progres = { pct: borne(1 - S / AC), texte: 'remboursé depuis le ' + AB.split('-').reverse().join('/') };
    }
    return r;
  }

  function credits(ctx, auj, modeExcel) {
    const liste = ctx.data.credits.map(c => credit(ctx, c, auj, modeExcel));
    const mens = liste.reduce((s, r) => s + (r.statut === 'En cours' || r.statut === '' ? num(r.mensualite) : 0), 0);
    const revenus = ctx.data.revs.reduce((s, r) => s + (r.actif ? num(r.montant) : 0), 0);
    return {
      liste, mensualites: mens, revenus, endettement: revenus ? mens / revenus : null,
      restant: liste.reduce((s, r) => s + num(r.restant), 0),
      interetsRestants: liste.reduce((s, r) => s + num(r.interetsRestants), 0),
    };
  }

  // Tableau d'amortissement
  function echeancier(e) {
    if (e.depart == null || e.taux == null || !e.n || !e.date1 || e.horsAssurance == null) return null;
    const lignes = []; let G = e.depart;
    // Crédit à 0 % (paiement en 4 fois PayPal, Cetelem…) : le capital est partagé au centime près et les centimes
    // en trop vont aux premières échéances, comme les organismes : 169,90 € en 4 = 42,48 + 42,48 + 42,47 + 42,47
    const zero = !e.taux && !(e.premiere > 0), cts = Math.round(e.depart * 100), baseCts = Math.floor(cts / e.n), resteCts = cts - baseCts * e.n;
    for (let k = 1; k <= Math.min(e.n, 480); k++) {
      const base = r2(G * e.taux / 12);
      const interets = k === 1 ? r2(base + (e.premiere > 0 ? e.premiere - (e.horsAssurance + e.assurance) : 0)) : base;
      const capital = zero ? (k === e.n ? r2(G) : (baseCts + (k <= resteCts ? 1 : 0)) / 100) : k === e.n ? G : Math.min(G, r2(e.horsAssurance - base));
      G = zero ? r2(G - capital) : G - capital;
      lignes.push({ n: k, date: edate(e.date1, k - 1), interets, capital, assurance: e.assurance, total: interets + capital + e.assurance, restant: G });
    }
    const s = f => lignes.reduce((a, l) => a + l[f], 0);
    return { lignes, interets: s('interets'), assurance: s('assurance'), rembourse: s('total') };
  }

  // Simulation de remboursement anticipé
  function simulation(e, tab, montant, date, genre) {
    if (!tab || !date || !(montant > 0)) return null;
    const payees = tab.lignes.filter(l => l.date <= date).length;
    const avant = payees === 0 ? e.depart : tab.lignes[payees - 1].restant;
    const rembourse = Math.min(montant, avant), nouveau = avant - rembourse;
    const restantes = e.n - payees;
    const interetsRestants = tab.lignes.filter(l => l.n > payees).reduce((s, l) => s + l.interets, 0);
    const i = e.taux / 12, p = e.horsAssurance;
    const np = nouveau <= 0 ? 0 : nper(i, p, nouveau);
    const A = { duree: nouveau <= 0 ? 0 : Math.ceil(np - 1e-9) };
    A.fin = A.duree ? edate(e.date1, payees + A.duree - 1) : null;
    A.economie = Math.max(0, interetsRestants - (nouveau <= 0 ? 0 : p * np - nouveau));
    const B = {};
    B.mensualite = restantes ? (i === 0 ? nouveau / restantes : pmt(i, restantes, nouveau)) : null;
    B.economie = B.mensualite == null ? null : Math.max(0, interetsRestants - (B.mensualite * restantes - nouveau));
    const indemnites = genre === 'Immobilier' ? Math.min(rembourse * e.taux / 2, 0.03 * avant) : (rembourse <= 10000 ? 0 : rembourse * (restantes > 12 ? 0.01 : 0.005));
    A.gain = A.economie - indemnites; B.gain = B.economie == null ? null : B.economie - indemnites;
    return { payees, avant, rembourse, nouveau, restantes, interetsRestants, A, B, indemnites };
  }

  // Dépenses qui reviennent d'un mois sur l'autre sans figurer dans les récurrentes
  function habitudes(ctx) {
    const g = new Map(), ign = new Set(ctx.data.ignores || []);
    for (const x of ctx.ops) {
      if ((x.o.type !== 'Dépense' && x.o.type !== 'À venir') || x.rec >= 0 || ctx.recIdx.has(cle(x.o.lib)) || !x.o.lib || x.an == null) continue;
      const k = cle(x.o.lib); if (!k || ign.has(k)) continue;
      if (!g.has(k)) g.set(k, { cle: k, lib: x.o.lib, cat: x.o.cat, mois: new Set(), n: 0, min: Infinity, max: 0, dernier: 0, jour: null });
      const h = g.get(k); h.mois.add(x.an * 12 + x.o.mois); h.n++; const v = num(x.o.montant);
      h.min = Math.min(h.min, v); h.max = Math.max(h.max, v); h.dernier = v; h.cat = x.o.cat || h.cat; if (x.o.date) h.jour = pd(x.o.date).d;
    }
    return [...g.values()].filter(h => h.mois.size >= 2 && h.n <= h.mois.size * 1.5 && h.min > 0).map(h => Object.assign(h, { nbMois: h.mois.size }));
  }

  // Compte courant : solde indiqué par l'utilisateur + opérations passées depuis, puis prévision de fin de mois
  const SIGNE = { 'Revenu': 1, 'Remboursement': 1, 'Retrait épargne': 1, 'Dépense': -1, 'Épargne': -1 };
  // Mouvement d'une opération sur un compte courant donné ('principal' ou l'identifiant d'un autre compte)
  const signeSur = (o, id) => {
    const src = o.cc || 'principal';
    if (o.type === 'À venir') return src === id ? -1 : 0;
    if (o.type === 'Virement interne') return o.vers ? (o.vers === id ? 1 : src === id ? -1 : 0) : 0;
    return src === id ? (SIGNE[o.type] || 0) : 0;
  };
  // Solde d'un compte : solde indiqué + opérations passées depuis cette date
  function flux(ctx, id, s, auj) {
    const ref = s.date || auj, R = pd(ref), ts = s.ts || 0; let f = 0, n = 0, fAv = 0, fAvNon = 0;
    // Le solde ne tient compte que du mois en cours : ce qui est déjà saisi pour les mois suivants n'y entre pas
    const A = pd(auj), limite = A.y * 12 + A.m;
    // Pointage fait lors de la mise à jour : certaines opérations n'étaient pas encore (ou déjà) sur le relevé, quelle que soit leur date
    const pasEncore = new Set(s.nonDebites || []), deja = new Set(s.dejaDebites || []);
    for (const x of ctx.ops) {
      const o = x.o, sg = signeSur(o, id); if (!sg) continue;
      if (o.date) { const D = pd(o.date); if (D.y * 12 + D.m > limite) continue; }
      else if (x.an != null && o.mois >= 1 && x.an * 12 + o.mois > limite) continue;
      let apres = false;
      if (o.type === 'À venir') { fAv += num(o.montant); if (!deja.has(o.id)) { f -= num(o.montant); fAvNon += num(o.montant); n++; } continue; } // pas encore passée en banque : déjà retirée du solde
      if (pasEncore.has(o.id)) apres = true;
      else if (deja.has(o.id)) apres = false;
      else if (o.date) apres = o.date > ref || (o.date === ref && (o.cree || 0) > ts);
      else if (x.an != null && o.mois >= 1) { const a = x.an * 12 + o.mois, b = R.y * 12 + R.m; apres = a > b || (a === b && (o.cree || 0) > ts); }
      if (apres) { f += sg * num(o.montant); n++; }
    }
    return { ref, f, n, fAv, fAvNon };
  }
  function soldeCompte(ctx, c, auj) {
    if (!c || !c.solde || typeof c.solde.montant !== 'number') return null;
    const r = flux(ctx, c.id, c.solde, auj); return { ref: r.ref, depart: c.solde.montant, n: r.n, actuel: r2(c.solde.montant + r.f) };
  }
  function compte(ctx, auj, M) {
    const s = ctx.data.solde; if (!s || typeof s.montant !== 'number') return null;
    const { ref, f: flux0, n, fAv, fAvNon } = flux(ctx, 'principal', s, auj), fluxTotal = flux0;
    const actuel = s.montant + fluxTotal;
    const aRecevoir = M.revs.reduce((t, x) => t + (x.etat === 'attente' ? x.v : 0), 0);
    // Les dépenses « À venir » sont déjà retirées du solde : on ne retire ici que celles qui n'y sont pas (autre compte…)
    const aVenir = Math.max(0, r2(M.aVenir - fAv));
    const finMois = actuel - M.resteAPayer - aVenir + aRecevoir;
    return { ref, depart: s.montant, flux: fluxTotal, n, actuel, aPayer: M.resteAPayer, aVenir, aVenirDeduit: r2(fAv), banque: r2(actuel + fAvNon), aRecevoir, finMois, budgets: M.budgetsRestants, marge: finMois - M.budgetsRestants };
  }

  // Doublons possibles : même mois, même année, même libellé, même montant
  const cleDoublon = x => [x.an, x.o.mois, x.o.type, norm(x.o.lib), num(x.o.montant).toFixed(2)].join('|');
  function doublons(ctx) {
    const vus = new Map(), ids = new Set();
    for (const x of ctx.ops) {
      if (!x.o.lib || x.o.pasDoublon) continue; // pasDoublon : l'utilisateur a confirmé que la ligne est voulue
      const k = cleDoublon(x);
      if (vus.has(k)) { ids.add(x.o.id); ids.add(vus.get(k)); } else vus.set(k, x.o.id);
    }
    return ids;
  }

  return { MOIS, TYPES, norm, estEpargne, num, r2, pd, iso, joursMois, edate, ecartMois, aujourdhui, pmt, nper, rate, cle, cleDoublon, compte, soldeCompte, echeancesCredits, habitudes, contexte, annee, epargne, credit, credits, echeancier, simulation, doublons };
})();
if (typeof module !== 'undefined') module.exports = Calc;
