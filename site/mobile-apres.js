/* MesComptes — version téléphone : ajustements chargés après app.js (avant que l'appli ait ses données). */
(function () {
  const M = window.MC_MOBILE;
  // iPad / tablette (grand écran) : mise en page du PC, sauf si « Comme sur le téléphone » a été choisi dans Paramètres
  const grand = Math.min(screen.width, screen.height) >= 700;
  let aff = null; try { aff = localStorage.getItem('mc-affichage'); } catch (e) {}
  window.MC_GRAND_ECRAN = grand; window.MC_TABLETTE = grand && aff !== 'telephone';
  document.documentElement.classList.toggle('tablette', window.MC_TABLETTE);
  document.documentElement.classList.toggle('mobile', !window.MC_TABLETTE);
  // Paramètres > Mes données : l'état de la connexion OneDrive remplace la copie de l'exe
  blocStockages = function () { return blocOneDrive(); }; // téléphone : la connexion au stockage en ligne remplace les emplacements du PC
  blocOneDrive = function () {
    const c = M.cfg;
    if (c.mode === 'gas') return `<div class="onedrive"><div class="liste-simple">
      <div><span>Lu et enregistré dans Google Drive (via mon script)<br><span class="faible">Le même fichier que sur le PC : il retrouve chaque modification automatiquement.${M.etat.attente ? ' <b>Hors ligne : vos dernières saisies sont gardées sur ce téléphone et seront envoyées au retour du réseau.</b>' : M.etat.horsLigne ? ' <b>Hors ligne : ouverture de la dernière copie lue.</b>' : ''}</span></span>
        <span class="outils"><button class="btn petit" data-act="mobDeconnecter">Se déconnecter</button></span></div>
      <div><span>Changer l’adresse ou la clé</span><button class="btn petit" data-act="mobConfig">Modifier</button></div>
    </div></div>`;
    if (c.mode === 'gdrive') return `<div class="onedrive"><div class="liste-simple"><div><span>Lu et enregistré dans Google Drive<br><span class="faible">Dossier MesComptes. Le PC retrouve chaque modification automatiquement.${M.etat.horsLigne ? ' <b>Hors ligne : ouverture de la dernière copie.</b>' : ''}</span></span></div></div></div>`;
    const od = c.mode === 'onedrive';
    return `<div class="onedrive"><div class="liste-simple">
      <div><span>${od ? 'Lu et enregistré dans OneDrive' : 'Données gardées sur ce téléphone'}<br><span class="faible">${od ? 'Chaque modification est enregistrée dans votre OneDrive : le PC la retrouve automatiquement.' + (M.etat.horsLigne ? ' <b>Hors ligne : ouverture de la dernière copie.</b>' : '') : 'Elles ne sont pas partagées avec le PC. Connectez OneDrive pour retrouver les mêmes comptes partout.'}</span></span>
        <span class="outils">${od ? '<button class="btn petit" data-act="mobDeconnecter">Se déconnecter</button>' : '<button class="btn petit fort" data-act="mobConfig">Connecter OneDrive</button>'}</span></div>
      ${od ? '<div><span>Changer de fichier ou de compte</span><button class="btn petit" data-act="mobConfig">Modifier</button></div>' : ''}
    </div></div>`;
  };
  ACT.mobDeconnecter = () => confirmer(M.cfg.mode === 'gas' ? 'Se déconnecter de Google Drive ?' : 'Se déconnecter de OneDrive ?', 'Vos données restent dans votre Drive. Il faudra ressaisir l’adresse et la clé pour les voir sur ce téléphone.', 'Se déconnecter', () => M.deconnecter());
  ACT.mobConfig = () => M.reconfigurer();
  // Photo de fond : téléchargée depuis le dossier OneDrive des données
  const fondOrig = appliquerFond;
  appliquerFond = function () {
    fondOrig();
    const v = S.data && S.data.fondPhoto, r = document.documentElement;
    if (!v) return;
    r.style.removeProperty('--fond-photo');
    M.chargerFond(v).then(u => { if (u && S.data.fondPhoto === v) r.style.setProperty('--fond-photo', `url("${u}")`); });
  };
})();
// Bande des mois : le mois affiché reste visible au centre
(function () {
  const centrer = () => { const b = document.querySelector('#regle .mois'), m = b && b.querySelector('.m.ici'); if (!m) return;
    const x = m.offsetLeft - (b.clientWidth - m.offsetWidth) / 2; if (Math.abs(b.scrollLeft - x) > 4) b.scrollTo({ left: x, behavior: C.moisCentre ? 'smooth' : 'auto' }); C.moisCentre = true; };
  const orig = rendre; rendre = function () { const r = orig.apply(this, arguments); requestAnimationFrame(centrer); return r; };
  // La règle des mois est aussi redessinée hors de rendre() : on recentre à chaque fois
  const regle = document.getElementById('regle'); if (regle) new MutationObserver(() => requestAnimationFrame(centrer)).observe(regle, { childList: true });
  addEventListener('resize', () => requestAnimationFrame(centrer));
  // Pendant l'animation de lancement, la bande ne défile pas encore : on recentre quand elle se termine
  new MutationObserver(() => { if (!document.documentElement.classList.contains('lancement')) requestAnimationFrame(centrer); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
})();

// =====================================================================
// Améliorations téléphone : thème par appareil, saisie rapide, gestes, tuiles repliables, vibration
// =====================================================================
(function () {
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };

  // ---------- 1. Thème propre à ce téléphone (ou suivre le mode clair / sombre du téléphone) ----------
  const CLE_TH = 'mc-theme-appareil', sombre = matchMedia('(prefers-color-scheme: dark)');
  const te0 = themeEffectif;
  themeEffectif = function () { const p = ls.get(CLE_TH) || ''; if (p === 'systeme') return sombre.matches ? 'encre' : 'encre-clair'; if (p && THEMES.some(t => t[0] === p)) return p; return te0(); };
  sombre.addEventListener('change', () => { if (ls.get(CLE_TH) === 'systeme') appliquerTheme(); });
  if (S.data && (ls.get(CLE_TH) || '') && themeEffectif() !== document.documentElement.dataset.theme) appliquerTheme(); // l'appli a pu démarrer avant ce fichier
  function blocThemeAppareil() {
    const sel = document.querySelector('#vue select[data-chg=theme]'); if (!sel || document.getElementById('mc-th-app')) return;
    const p = ls.get(CLE_TH) || '';
    const boite = document.createElement('div'); boite.className = 'mc-appareil'; sel.closest('.titre').after(boite);
    const l = document.createElement('label'); l.className = 'mc-th-app';
    l.innerHTML = `Thème sur ce téléphone <select id="mc-th-app">${[['', 'Comme le PC'], ['systeme', 'Suivre le téléphone (clair / sombre)']].concat(THEMES).map(([k, n]) => `<option value="${k}"${k === p ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
    boite.appendChild(l);
    l.querySelector('select').addEventListener('change', e => { ls.set(CLE_TH, e.target.value || null); transitionTheme ? transitionTheme(() => appliquerTheme()) : appliquerTheme(); });
  }

  // ---------- iPhone : Safari (iOS 26) pose un dégradé flou sous l'heure et la batterie, par-dessus le haut de la page.
  // Dans la version Google, la page ne sait pas où s'arrête cette zone : on descend l'en-tête pour que le flou ne tombe que sur un fond uni.
  const CLE_HAUT = 'mc-marge-haut', ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function margeHaut() {
    const p = ls.get(CLE_HAUT) || 'auto', dansCadre = window.top !== window;
    const appli = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    const auto = ios && dansCadre && !appli && window.innerHeight >= screen.height - 90;
    const oui = p === 'oui' || (p === 'auto' && auto);
    document.documentElement.classList.toggle('mc-haut', oui);
  }
  // Appli installée (écran d'accueil) : bug d'iOS, après la fermeture du clavier la fenêtre reste plus courte
  // et une bande noire apparaît en bas. On mémorise la plus grande hauteur vue ; si elle n'est pas revenue,
  // on force iOS à remesurer en masquant puis réaffichant l'appli un instant.
  const appliInstallee = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  document.documentElement.classList.toggle('mc-appli', appliInstallee);
  if (appliInstallee) {
    let hMax = innerHeight; // plus grande hauteur réellement vue (sans clavier)
    const reparerHauteur = () => {
      if (innerHeight >= hMax - 4) { hMax = Math.max(hMax, innerHeight); return; }
      const app = document.getElementById('app'), vue = document.getElementById('vue'); if (!app) return;
      const y = vue ? vue.scrollTop : 0;
      app.style.display = 'none'; void app.offsetHeight; app.style.display = '';
      if (vue) vue.scrollTop = y;
      setTimeout(() => { hMax = Math.max(hMax, innerHeight); }, 50);
    };
    addEventListener('resize', () => { if (!document.activeElement || !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) hMax = Math.max(hMax, innerHeight); });
    document.addEventListener('focusout', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { setTimeout(reparerHauteur, 140); setTimeout(reparerHauteur, 600); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(reparerHauteur, 300); });
    addEventListener('pageshow', () => setTimeout(reparerHauteur, 300));
    addEventListener('orientationchange', () => setTimeout(() => { hMax = innerHeight; }, 400));
  }
  // Distance entre le haut de la barre d'onglets et le bas de la page : le bouton + et les messages se posent au-dessus
  const stNav = document.createElement('style'); stNav.id = 'mc-nav-h'; document.head.appendChild(stNav);
  const hNav = () => { const n = document.getElementById('nav'); if (!n) return;
    const h = Math.round(document.body.getBoundingClientRect().bottom - n.getBoundingClientRect().top);
    if (h > 0) stNav.textContent = `body{--au-dessus-nav:${h}px}`; };
  hNav(); addEventListener('resize', hNav); setTimeout(hNav, 300); setTimeout(hNav, 1500);
  if (window.ResizeObserver) { const n = document.getElementById('nav'); if (n) new ResizeObserver(hNav).observe(n); new ResizeObserver(hNav).observe(document.body); }
  margeHaut(); addEventListener('resize', margeHaut); addEventListener('orientationchange', () => setTimeout(margeHaut, 300));
  function blocMargeHaut() {
    const ap = document.getElementById('mc-th-app'); if (!ap || document.getElementById('mc-marge')) return;
    const p = ls.get(CLE_HAUT) || 'auto', l = document.createElement('label'); l.className = 'mc-th-app';
    l.innerHTML = `Espace sous l’heure (iPhone) <select id="mc-marge">${[['auto', 'Automatique'], ['oui', 'Oui'], ['non', 'Non']].map(([k, n]) => `<option value="${k}"${k === p ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
    ap.closest('.mc-appareil').appendChild(l);
    l.querySelector('select').addEventListener('change', e => { ls.set(CLE_HAUT, e.target.value === 'auto' ? null : e.target.value); margeHaut(); });
  }

  // ---------- 7. Petite vibration sur les actions qui comptent (Android) ----------
  if (navigator.vibrate) { const s0 = Deco.son; Deco.son = function (t) { const m = { piece: 12, caisse: 12, pop: 8, deverrou: 10, suppr: [8, 40, 8], fete: [20, 50, 20, 50, 30] }; if (m[t] && !(S.data && S.data.sons === false)) navigator.vibrate(m[t]); return s0.apply(this, arguments); }; }

  // Fenêtre « Payé le… » : « Autre date… » ouvre directement le calendrier de l'iPhone et valide dès qu'un jour est choisi
  document.addEventListener('pointerdown', e => { const i = e.target.closest && e.target.closest('.cd-autre input'); if (i && !i.dataset.vu) { i.dataset.vu = 1; i.value = ''; } }, true);
  document.addEventListener('change', e => { const i = e.target.closest && e.target.closest('.cd-autre input'); if (i && i.value) i.form.requestSubmit(); });

  // ---------- État de l'enregistrement (version iPhone reliée au Drive par le script) ----------
  const MM = window.MC_MOBILE;
  if (MM && MM.cfg.mode === 'gas') {
    const majEtat0 = window.majEtat;
    window.majEtat = function () {
      majEtat0();
      const el = document.getElementById('etat'); if (!el || S.enregistre === 'cours') return;
      const att = MM.etat.attente, err = S.enregistre === 'erreur';
      el.textContent = att ? 'En attente' : err ? 'Échec, réessayer' : 'Sur le Drive';
      el.title = att ? 'Pas de réseau : tes saisies sont gardées sur le téléphone et partiront toutes seules au retour du réseau. Toucher pour réessayer maintenant.'
        : err ? 'L’enregistrement sur le Drive a échoué. Toucher pour réessayer.' : 'Tout est enregistré sur ton Google Drive.';
      el.style.color = att ? 'var(--att,#E0A33A)' : err ? 'var(--rouge)' : '';
      el.classList.toggle('mc-etat-action', att || err);
    };
    const reessayer = async () => {
      if (MM.etat.attente) { const ok = await MM.envoyerAttente(); toast(ok ? 'Envoyé sur le Drive.' : 'Toujours pas de réseau. Nouvel essai automatique plus tard.'); }
      else if (S.enregistre === 'erreur') enregistrer();
      window.majEtat();
    };
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#etat.mc-etat-action')) reessayer(); });
    addEventListener('online', () => setTimeout(async () => { await MM.envoyerAttente(); window.majEtat(); }, 1500));
    setInterval(() => { if (!document.hidden) window.majEtat(); }, 5000);
  }

  // ---------- Nouvelle version publiée : bandeau « Mettre à jour » ----------
  const versionIci = (document.querySelector('meta[name=mc-version]') || {}).content;
  if (versionIci) {
    let bandeau = null;
    const verifierVersion = async () => {
      if (bandeau || !navigator.onLine) return;
      try {
        const v = (await (await fetch('version.txt?_=' + Date.now(), { cache: 'no-store' })).text()).trim();
        if (!/^\d+$/.test(v) || v === versionIci) return;
        bandeau = document.createElement('div'); bandeau.id = 'mc-maj'; bandeau.setAttribute('role', 'status');
        bandeau.innerHTML = '<span>Nouvelle version disponible.</span><button type="button" class="btn petit fort">Mettre à jour</button>';
        bandeau.querySelector('button').onclick = async () => { bandeau.querySelector('button').disabled = true;
          try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('mc-appli')).map(k => caches.delete(k))); } catch (e) {}
          try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (e) {}
          location.reload(); };
        document.body.appendChild(bandeau);
      } catch (e) {}
    };
    setTimeout(verifierVersion, 3000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(verifierVersion, 800); });
    setInterval(verifierVersion, 15 * 60000);
  }

  // ---------- Pastille sur l'icône de l'écran d'accueil : nombre d'opérations à pointer ----------
  const CLE_PAST = 'mc-pastille-icone', pastillePossible = 'setAppBadge' in navigator && (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches);
  function majPastilleIcone() {
    if (!pastillePossible) return;
    try {
      if (ls.get(CLE_PAST) !== '1' || (window.Notification && Notification.permission !== 'granted')) { navigator.clearAppBadge().catch(() => {}); return; }
      const p = document.querySelector('#nav button[data-v=operations] .pastille'), n = p ? parseInt(p.textContent, 10) || 0 : 0;
      (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
    } catch (e) {}
  }
  function blocPastille() {
    if (!pastillePossible || document.getElementById('mc-past')) return;
    const boite = document.querySelector('#vue .mc-appareil'); if (!boite) return;
    const l = document.createElement('label'); l.className = 'mc-past-l'; l.id = 'mc-past';
    l.innerHTML = '<input type="checkbox"> Afficher sur l’icône le nombre d’opérations à pointer';
    const c = l.querySelector('input'); c.checked = ls.get(CLE_PAST) === '1' && (!window.Notification || Notification.permission === 'granted');
    c.addEventListener('change', async () => {
      if (c.checked && window.Notification && Notification.permission !== 'granted') {
        let r = 'denied'; try { r = await Notification.requestPermission(); } catch (e) {}
        if (r !== 'granted') { c.checked = false; toast('iOS n’a pas donné l’autorisation. Réglages › Notifications › MesComptes pour l’activer.'); return; }
      }
      ls.set(CLE_PAST, c.checked ? '1' : null); majPastilleIcone();
      toast(c.checked ? 'Le nombre à pointer s’affichera sur l’icône.' : 'Pastille de l’icône retirée.');
    });
    boite.appendChild(l);
  }
  document.addEventListener('visibilitychange', majPastilleIcone);

  // ---------- Grand écran : choix de l'affichage (comme sur le PC / comme sur le téléphone) ----------
  function blocAffichage() {
    if (!window.MC_GRAND_ECRAN || document.getElementById('mc-aff')) return;
    const sel = document.querySelector('#vue select[data-chg=theme]'); if (!sel) return;
    let boite = document.querySelector('#vue .mc-appareil');
    if (!boite) { boite = document.createElement('div'); boite.className = 'mc-appareil'; sel.closest('.titre').after(boite); }
    const l = document.createElement('label'); l.className = 'mc-th-app';
    l.innerHTML = `Affichage sur cette tablette <select id="mc-aff"><option value="">Comme sur le PC</option><option value="telephone"${window.MC_TABLETTE ? '' : ' selected'}>Comme sur le téléphone</option></select>`;
    boite.appendChild(l);
    l.querySelector('select').addEventListener('change', e => { ls.set('mc-affichage', e.target.value || null); location.reload(); });
  }
  window.MC_blocAffichage = blocAffichage;
  if (window.MC_TABLETTE) { // tablette : pas de bouton « + », de gestes ni de tuiles repliées (réservés au téléphone)
    new MutationObserver(() => { if (S.vue === 'parametres') blocAffichage(); }).observe(document.getElementById('vue'), { childList: true, subtree: true });
    return;
  }

  // ---------- 3. Bouton « + » et feuille de saisie rapide ----------
  const plus = document.createElement('button'); plus.id = 'mc-plus'; plus.type = 'button'; plus.setAttribute('aria-label', 'Ajouter une opération');
  plus.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  document.body.appendChild(plus);
  const fe = document.createElement('dialog'); fe.id = 'mc-feuille'; fe.setAttribute('aria-label', 'Ajouter une opération');
  document.body.appendChild(fe);
  const TYPES = [['Dépense', 'Dépense'], ['Revenu', 'Revenu'], ['À venir', 'À venir']];
  let feType = 'À venir', catManuelle = false;
  function devinerCat(lib) {
    const k = Calc.cle(lib); if (k.length < 3) return null;
    const freq = new Map();
    S.data.ops.forEach(o => { if (!o.lib || !o.cat) return; const kk = Calc.cle(o.lib); if (kk !== k && !kk.startsWith(k)) return; const c = o.type + '|' + o.cat; freq.set(c, (freq.get(c) || 0) + (kk === k ? 3 : 1)); });
    let b = '', n = 0; freq.forEach((v, c) => { if (v > n) { n = v; b = c; } });
    if (b) { const [t, c] = b.split('|'); return { type: t, cat: c }; }
    const c = Releve.devinerCat(lib, -1, S.data.ops); return c ? { cat: c } : null;
  }
  function ouvrirFeuille() {
    const t = Calc.pd(AUJ), ceMois = S.an === t.y && S.mois === t.m;
    const libs = [...new Set(S.data.ops.slice(-400).reverse().map(o => o.lib).filter(Boolean))].slice(0, 200);
    feType = 'À venir'; catManuelle = false;
    fe.innerHTML = `<form method="dialog" class="fe" novalidate>
      <div class="fe-poignee" aria-hidden="true"></div>
      <h2>Nouvelle opération <small>${MOIS[S.mois - 1].toLowerCase()} ${S.an}</small></h2>
      <div class="fe-types" role="radiogroup" aria-label="Type">${TYPES.map(([k, n]) => `<button type="button" role="radio" data-t="${k}" aria-checked="${k === feType}" class="${k === feType ? 'on' : ''}">${n}</button>`).join('')}</div>
      <label class="fe-montant"><span>Montant</span><span class="fe-m"><input id="fe-m" inputmode="decimal" autocomplete="off" placeholder="0,00" enterkeyhint="next"><b>€</b></span></label>
      <label>Libellé<input id="fe-l" list="fe-libs" autocomplete="off" autocapitalize="sentences" placeholder="ex. Leclerc Drive" enterkeyhint="done"></label>
      <datalist id="fe-libs">${libs.map(l => `<option value="${esc(l)}">`).join('')}</datalist>
      <div class="fe-ligne"><label>Catégorie<select id="fe-c"><option value="">Aucune</option>${S.data.categories.map(c => `<option>${esc(c.nom)}</option>`).join('')}</select></label></div>
      <div class="fe-dates"><span class="faible">Date :</span><button type="button" class="fe-j" data-j="">inconnue</button><button type="button" class="fe-j" data-j="0">aujourd’hui</button><button type="button" class="fe-j" data-j="1">hier</button><label class="fe-j fe-j-autre" data-j="autre"><span>autre date</span><input type="date" id="fe-d" value="" aria-label="Autre date"></label></div>
      <details class="fe-plus"><summary>Note ou étiquette</summary>
        <label>Note<input id="fe-n" autocomplete="off" autocapitalize="sentences" placeholder="ex. cadeau anniversaire de Léa"></label>
        <label>Étiquettes<input id="fe-t" list="fe-tags" autocomplete="off" autocapitalize="none" placeholder="ex. vacances 2027, Noël"></label>
        <datalist id="fe-tags">${tousTags().map(t => `<option value="${esc(t.nom)}">`).join('')}</datalist></details>
      <p class="fe-err" role="alert"></p>
      <div class="fe-act"><button type="button" class="btn" data-fe="annuler">Annuler</button><button type="submit" class="btn fort">Ajouter</button></div>
    </form>`;
    const f = fe.querySelector('form'), m = f.querySelector('#fe-m'), l = f.querySelector('#fe-l'), c = f.querySelector('#fe-c'), err = f.querySelector('.fe-err');
    // Date laissée vide par défaut (date de prélèvement inconnue) ; raccourcis aujourd'hui / hier / vider
    // « autre date » : le champ date est posé, invisible, sur la pastille ; un seul calendrier, celui de l'iPhone
    const champD = f.querySelector('#fe-d'), txtAutre = f.querySelector('.fe-j-autre span'), AB = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const jourMoins = n => { const t = Calc.pd(AUJ), d = new Date(t.y, t.m - 1, t.d - n); return Calc.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
    const majJ = () => { const v = champD.value, std = !v || v === jourMoins(0) || v === jourMoins(1);
      f.querySelectorAll('.fe-j').forEach(b => { const j = b.dataset.j; b.classList.toggle('on', j === 'autre' ? !std : j === '' ? !v : v === jourMoins(+j)); });
      txtAutre.textContent = std ? 'autre date' : (p => `le ${p.d} ${AB[p.m - 1]}`)(Calc.pd(v)); };
    f.querySelector('.fe-dates').addEventListener('click', e => { const b = e.target.closest('.fe-j'); if (!b || b.dataset.j === 'autre') return;
      champD.value = b.dataset.j === '' ? '' : jourMoins(+b.dataset.j); majJ(); });
    champD.addEventListener('change', majJ);
    champD.addEventListener('input', majJ); majJ();
    const choisirType = k => { feType = k; f.querySelectorAll('[data-t]').forEach(b => { const on = b.dataset.t === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); };
    f.querySelector('.fe-types').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) choisirType(b.dataset.t); });
    let att = 0;
    l.addEventListener('input', () => { clearTimeout(att); att = setTimeout(() => { if (catManuelle) return; const g = devinerCat(l.value); if (!g) return;
      if (g.cat && S.data.categories.some(x => x.nom === g.cat) && c.value !== g.cat) { c.value = g.cat; c.classList.remove('devinee'); void c.offsetWidth; c.classList.add('devinee'); }
      if (g.type === 'Revenu' && feType !== 'Revenu') choisirType('Revenu'); }, 180); });
    c.addEventListener('change', () => { catManuelle = true; c.classList.remove('devinee'); });
    f.querySelector('[data-fe=annuler]').onclick = () => fermerFeuille();
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = lireNombre(m.value);
      if (v == null || isNaN(v) || v <= 0) { err.textContent = 'Indiquez un montant.'; m.focus(); return; }
      const date = f.querySelector('#fe-d').value, o = { id: nid('o'), mois: S.mois, annee: S.an, date, type: feType, cat: c.value, lib: l.value.trim(), montant: v, compte: '' };
      const note = f.querySelector('#fe-n').value.trim(), tags = lireTags(f.querySelector('#fe-t').value); if (note) o.note = note; if (tags) o.tags = tags;
      if (date) { const p = Calc.pd(date); o.mois = p.m; o.annee = p.y; }
      const cl = Calc.cle(o.lib), ir = o.type === 'Dépense' ? C.ctx.recIdx.get(cl) : null, iv = o.type === 'Revenu' ? C.ctx.revIdx.get(cl) : null;
      const msg = ir != null ? `« ${S.data.recs[ir].lib} » marqué payé pour ${MOIS[o.mois - 1].toLowerCase()}` : iv != null ? `« ${S.data.revs[iv].lib} » reçu pour ${MOIS[o.mois - 1].toLowerCase()}` : `${o.lib || o.type} ajouté : ${eur(v)}`;
      C.nouvelle = o.id; jouer('piece');
      fermerFeuille(() => modifier(msg, () => S.data.ops.push(neuve(o))));
    });
    fe.showModal(); document.documentElement.classList.add('feuille-ouverte');
    morph(true);
    setTimeout(() => m.focus({ preventScroll: true }), calme() ? 60 : 450); // après l'ouverture : le clavier ne fait plus bouger la fenêtre pendant l'animation
  }
  // La feuille sort du bouton « + » (et y rentre à la fermeture). Uniquement transform et opacité, que l'iPhone anime
  // sur la carte graphique : la feuille part de la taille et de la place du bouton (FLIP), un voile de la couleur du bouton s'efface.
  function morph(ouvrir) {
    if (calme() || !fe.animate) return null;
    fe.classList.add('morph'); // avant de mesurer : coupe la glissade CSS, sinon la feuille est mesurée sous l'écran
    const F = plus.getBoundingClientRect(), S = fe.getBoundingClientRect(), f = fe.querySelector('form');
    const de = `translate(${F.left - S.left}px, ${F.top - S.top}px) scale(${F.width / S.width}, ${F.height / S.height})`;
    let voile = fe.querySelector('.fe-voile'); if (!voile) { voile = document.createElement('div'); voile.className = 'fe-voile'; fe.prepend(voile); }
    voile.style.background = getComputedStyle(plus).backgroundColor;
    fe.classList.add('morph');
    const dur = ouvrir ? 380 : 280, ease = ouvrir ? 'cubic-bezier(.2,.85,.25,1)' : 'cubic-bezier(.4,0,.6,1)';
    const a = fe.animate({ transform: ouvrir ? [de, 'none'] : ['none', de], borderRadius: ouvrir ? ['28px', '24px 24px 0 0'] : ['24px 24px 0 0', '28px'] }, { duration: dur, easing: ease, fill: 'both' });
    voile.animate({ opacity: ouvrir ? [1, 0] : [0, 1] }, { duration: ouvrir ? dur * .6 : dur, easing: 'linear', fill: 'both' });
    if (f) f.animate({ opacity: ouvrir ? [0, 0, 1] : [1, 0, 0] }, { duration: dur, easing: 'linear', fill: 'both' });
    plus.animate({ opacity: ouvrir ? [1, 0] : [0, 0, 1] }, { duration: ouvrir ? 120 : dur + 80, easing: 'linear', fill: ouvrir ? 'forwards' : 'none' });
    a.onfinish = () => { if (ouvrir) { a.cancel(); voile.getAnimations().forEach(x => x.cancel()); voile.style.opacity = '0'; f && f.getAnimations().forEach(x => x.cancel()); } };
    return a;
  }
  function fermerFeuille(apres) {
    document.documentElement.classList.remove('feuille-ouverte');
    if (calme()) { fe.close(); apres && apres(); return; }
    const fin = () => { fe.close(); fe.classList.remove('morph'); fe.getAnimations().forEach(x => x.cancel()); const f = fe.querySelector('form'), v = fe.querySelector('.fe-voile'); f && f.getAnimations().forEach(x => x.cancel()); v && v.getAnimations().forEach(x => x.cancel()); plus.getAnimations().forEach(x => x.cancel()); apres && apres(); };
    const a = morph(false); if (a) { a.onfinish = fin; return; }
    fe.classList.add('sortie'); setTimeout(() => { fe.classList.remove('sortie'); fin(); }, 200);
  }
  fe.addEventListener('cancel', e => { e.preventDefault(); fermerFeuille(); });
  fe.addEventListener('click', e => { if (e.target === fe) fermerFeuille(); });
  plus.addEventListener('click', ouvrirFeuille);

  // ---------- 4. Glisser une opération : à droite « Payé » (à venir), à gauche « Supprimer » ----------
  let gl = null;
  const vue = document.getElementById('vue');
  vue.addEventListener('touchstart', e => {
    const tr = e.target.closest('#ops tr[data-oid]'); if (!tr || e.touches.length !== 1 || e.target.closest('button:not(.lien-lib), a, input, select')) { gl = null; return; }
    gl = { tr, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, sens: null, avenir: tr.classList.contains('avenir') };
  }, { passive: true });
  vue.addEventListener('touchmove', e => {
    if (!gl) return; const t = e.touches[0], dx = t.clientX - gl.x, dy = t.clientY - gl.y;
    if (!gl.sens) { if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; gl.sens = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v'; }
    if (gl.sens !== 'h') return;
    e.preventDefault();
    gl.dx = dx > 0 && !gl.avenir ? Math.min(dx, 24) * 0.4 : Math.max(-140, Math.min(140, dx));
    gl.tr.style.transform = `translateX(${gl.dx}px)`; gl.tr.style.transition = 'none';
    gl.tr.classList.toggle('glisse-suppr', gl.dx < -80); gl.tr.classList.toggle('glisse-paye', gl.dx > 80);
    gl.tr.style.setProperty('--glisse', Math.min(1, Math.abs(gl.dx) / 80));
    gl.tr.dataset.glisse = gl.dx < 0 ? 'g' : 'd';
  }, { passive: false });
  const finGlisse = () => {
    if (!gl) return; const { tr, dx, sens } = gl; gl = null; if (sens !== 'h') return;
    tr.style.transition = ''; tr.style.transform = ''; tr.classList.remove('glisse-suppr', 'glisse-paye'); delete tr.dataset.glisse;
    if (dx < -80) ACT.opSupprimer({ id: tr.dataset.oid });
    else if (dx > 80 && tr.classList.contains('avenir')) ACT.opPaye({ id: tr.dataset.oid });
  };
  vue.addEventListener('touchend', finGlisse); vue.addEventListener('touchcancel', finGlisse);

  // ---------- 5. Tirer vers le bas pour actualiser ----------
  const ind = document.createElement('div'); ind.id = 'mc-tirer'; ind.setAttribute('aria-hidden', 'true'); ind.innerHTML = '<span class="mc-tirer-roue"></span><span class="mc-tirer-txt">Tirer pour actualiser</span>';
  document.body.appendChild(ind);
  let ti = null;
  vue.addEventListener('touchstart', e => { ti = vue.scrollTop <= 0 && e.touches.length === 1 && !e.target.closest('#ops tr[data-oid]') ? { y: e.touches[0].clientY, d: 0 } : null; }, { passive: true });
  vue.addEventListener('touchmove', e => {
    if (!ti) return; const d = e.touches[0].clientY - ti.y; if (d <= 0 || vue.scrollTop > 0) { ti.d = 0; ind.style.transform = ''; ind.classList.remove('visible'); return; }
    ti.d = d; const h = Math.min(90, d * 0.5);
    ind.classList.add('visible'); ind.style.transform = `translate(-50%, ${h}px)`; ind.style.setProperty('--tour', `${d * 2}deg`);
    ind.querySelector('.mc-tirer-txt').textContent = h >= 60 ? 'Relâcher pour actualiser' : 'Tirer pour actualiser';
  }, { passive: true });
  vue.addEventListener('touchend', async () => {
    if (!ti) return; const pret = ti.d * 0.5 >= 60; ti = null;
    if (!pret) { ind.style.transform = ''; ind.classList.remove('visible'); return; }
    ind.classList.add('charge'); ind.querySelector('.mc-tirer-txt').textContent = 'Actualisation…'; ind.style.transform = 'translate(-50%, 60px)';
    const avant = S.stamp; try { await synchroniser(); } catch (e) {}
    if (S.stamp === avant) toast('À jour.');
    ind.classList.remove('charge', 'visible'); ind.style.transform = '';
  });

  // ---------- 6. Synthèse : tuiles secondaires repliées, ouvertes d'un toucher ----------
  const SECONDAIRES = ['defis', 'categories', 'abonnements', 'epargne'], CLE_OUV = 'mc-tuiles-ouvertes';
  const ouvertes = () => { try { return new Set(JSON.parse(ls.get(CLE_OUV) || '[]')); } catch (e) { return new Set(); } };
  const majOuvertes = () => { const o = ouvertes(); SECONDAIRES.forEach(k => document.documentElement.classList.toggle('mc-ouv-' + k, o.has(k))); };
  majOuvertes();
  window.mcOuvrirTuile = k => { if (!SECONDAIRES.includes(k)) return; const o = ouvertes(); if (o.has(k)) return; o.add(k); ls.set(CLE_OUV, JSON.stringify([...o])); majOuvertes(); replier(); };
  // Résumé d'une ligne affiché sous le titre d'une tuile repliée
  function resume(k) {
    const M = C.M; if (!M) return '';
    if (k === 'categories') { const L = M.cats.filter(c => c.total > 0.005).sort((a, b) => b.total - a.total); return L.length ? `${eur0(M.totalDep)} ce mois, ${L[0].nom} en tête` : 'Aucune dépense ce mois'; }
    if (k === 'epargne') return `Épargne ${eur0(C.ep.total)}, capital restant dû ${eur0(C.cred.restant)}`;
    if (k === 'defis') { const n = (S.data.defis || []).filter(d => d.fin >= AUJ).length; return n ? pl(n, 'défi') + ' en cours' : 'Aucun défi en cours'; }
    if (k === 'abonnements') { const L = S.data.recs.map((r, i) => ({ r, e: M.recs[i] })).filter(x => Calc.cle(x.r.cat).includes('abonnement') && x.e && x.e.v > 0.005);
      return L.length ? `${pl(L.length, 'abonnement')}, ${eur0(L.reduce((t, x) => t + x.e.v, 0))} par mois` : 'Aucun abonnement suivi'; }
    return '';
  }
  function replier() {
    if (S.vue !== 'synthese' || S.edition) return;
    const ouv = ouvertes();
    SECONDAIRES.forEach(k => { const b = document.querySelector(`#vue .bloc[data-tuile="${k}"]`); if (!b) return;
      const t = b.querySelector('.titre'); if (!t) return;
      let bt = t.querySelector('.mc-replier');
      if (!bt) { bt = document.createElement('button'); bt.type = 'button'; bt.className = 'mc-replier'; bt.dataset.k = k;
        bt.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
        t.appendChild(bt); }
      let r = b.querySelector(':scope > .mc-resume'); if (!r) { r = document.createElement('p'); r.className = 'mc-resume'; t.after(r); }
      const txt = resume(k); if (r.textContent !== txt) r.textContent = txt;
      const o = ouv.has(k); bt.setAttribute('aria-expanded', o); bt.setAttribute('aria-label', (o ? 'Replier ' : 'Déplier ') + (TUILES[k] || k));
    });
  }
  vue.addEventListener('click', e => { const bt = e.target.closest('.mc-replier'); if (!bt) return; e.stopPropagation(); e.preventDefault();
    const o = ouvertes(), k = bt.dataset.k; o.has(k) ? o.delete(k) : o.add(k); ls.set(CLE_OUV, JSON.stringify([...o])); majOuvertes(); replier(); }, true);

  // Après chaque affichage d'écran
  // Tableaux par mois (Année, Épargne) : on fait défiler jusqu'au mois affiché, au lieu de janvier
  function defilerMois() {
    if (S.vue !== 'annee' && S.vue !== 'epargne') return;
    const ab = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'][S.mois - 1];
    document.querySelectorAll('#vue .defile').forEach(d => {
      if (d.dataset.mcDefile === S.an + '-' + S.mois || d.scrollWidth <= d.clientWidth + 4) return;
      const th = [...d.querySelectorAll('thead th')].find(x => x.textContent.trim() === ab); if (!th) return;
      const lt = d.querySelector('table.tab-annee thead th:last-child'), marge = lt ? lt.offsetWidth + 8 : 60; // colonne Total collée à droite : le mois doit rester visible à sa gauche
      d.scrollLeft = Math.max(0, th.offsetLeft + th.offsetWidth - d.clientWidth + marge); d.dataset.mcDefile = S.an + '-' + S.mois;
    });
  }
  let prevu = 0;
  replier();
  replier();
  new MutationObserver(() => { cancelAnimationFrame(prevu); prevu = requestAnimationFrame(() => { replier(); if (S.vue === 'parametres') { blocThemeAppareil(); blocMargeHaut(); blocPastille(); blocAffichage(); } majPastilleIcone(); defilerMois(); plus.hidden = !['synthese', 'operations'].includes(S.vue); }); }).observe(vue, { childList: true, subtree: true });
})();

// ---------- Menu « ⋯ » d'une opération : modifier, dupliquer, supprimer (supprimer à l'écart, bien visible) ----------
(function () {
  if (window.MC_TABLETTE) return; // tablette : les boutons du PC restent affichés
  const fermer = () => { const m = document.getElementById('mc-menu-op'); if (m) m.remove(); document.removeEventListener('pointerdown', dehors, true); };
  let tout = null; // touche sur le « ⋯ » déjà ouvert : le menu se ferme sans se rouvrir
  const dehors = e => { const m = document.getElementById('mc-menu-op'); if (m && !m.contains(e.target)) { const b = e.target.closest('[data-act=opMenu]'); tout = b && b.dataset.id === m.dataset.id ? { id: m.dataset.id, t: Date.now() } : null; fermer(); } };
  ACT.opMenu = d => {
    const bt = document.querySelector(`#ops [data-act=opMenu][data-id="${d.id}"]`), deja = document.getElementById('mc-menu-op');
    if (tout && tout.id === d.id && Date.now() - tout.t < 600) { tout = null; return; }
    fermer(); if (!bt || (deja && deja.dataset.id === d.id)) return;
    const m = document.createElement('div'); m.id = 'mc-menu-op'; m.dataset.id = d.id; m.setAttribute('role', 'menu');
    m.innerHTML = `<button type="button" role="menuitem" data-act="opModifier" data-id="${esc(d.id)}">Modifier</button><button type="button" role="menuitem" data-act="opCopier" data-id="${esc(d.id)}">Dupliquer dans le mois affiché</button><button type="button" role="menuitem" class="danger" data-act="opSupprimer" data-id="${esc(d.id)}">Supprimer</button>`;
    document.body.appendChild(m);
    const r = bt.getBoundingClientRect(), h = m.offsetHeight, w = m.offsetWidth;
    m.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.right - w)) + 'px';
    m.style.top = (r.bottom + 4 + h > innerHeight - 96 ? Math.max(10, r.top - h - 4) : r.bottom + 4) + 'px';
    m.addEventListener('click', () => setTimeout(fermer, 0));
    setTimeout(() => document.addEventListener('pointerdown', dehors, true), 0);
  };
  document.getElementById('vue').addEventListener('scroll', fermer, { passive: true });
})();
