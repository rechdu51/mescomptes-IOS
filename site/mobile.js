'use strict';
/* MesComptes — version téléphone.
   Remplace le petit serveur de l'exe : les adresses /api/... sont traitées ici, dans le navigateur.
   Les données sont lues et écrites directement dans OneDrive (Microsoft Graph), ou gardées sur le téléphone. */
(function () {
  const CLE_CFG = 'mc-mobile', CLE_JETON = 'mc-mobile-jeton', CLE_CACHE = 'mc-mobile-cache', CLE_LOCAL = 'mc-mobile-donnees', CLE_PKCE = 'mc-mobile-pkce', CLE_ATTENTE = 'mc-mobile-gas-attente';
  const lire = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const cfg = Object.assign({ mode: '', clientId: '', chemin: 'MesComptes/MesComptes-donnees.json', tenant: 'consumers', gasUrl: '', gasCle: '' }, lire(CLE_CFG) || {});
  const RETOUR = location.origin + location.pathname;
  const PORTEE = 'Files.ReadWrite offline_access';
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  const vraiFetch = window.fetch.bind(window);
  const etat = { etag: '', fondUrl: '', horsLigne: false, attente: false };
  const GRAINE = { categories: [], ops: [], recs: [], revs: [], comptes: [], credits: [], objectifs: [] };

  // ---------- Connexion Microsoft (code + PKCE, sans bibliothèque) ----------
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const auth = () => `https://login.microsoftonline.com/${cfg.tenant || 'consumers'}/oauth2/v2.0/`;
  async function seConnecter() {
    const verif = b64url(crypto.getRandomValues(new Uint8Array(48))), etatOauth = b64url(crypto.getRandomValues(new Uint8Array(12)));
    const defi = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verif)));
    ecrire(CLE_PKCE, { verif, etat: etatOauth });
    const q = new URLSearchParams({ client_id: cfg.clientId, response_type: 'code', redirect_uri: RETOUR, scope: PORTEE, code_challenge: defi, code_challenge_method: 'S256', state: etatOauth, response_mode: 'query' });
    location.assign(auth() + 'authorize?' + q);
    return new Promise(() => {}); // la page part vers Microsoft
  }
  async function demanderJeton(corps) {
    const r = await vraiFetch(auth() + 'token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ client_id: cfg.clientId, scope: PORTEE }, corps)) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error_description ? j.error_description.split('\r\n')[0] : 'connexion refusée');
    const jeton = { acces: j.access_token, rafraichir: j.refresh_token, fin: Date.now() + (j.expires_in - 120) * 1000 };
    ecrire(CLE_JETON, jeton); return jeton;
  }
  async function retourDeConnexion() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return false;
    history.replaceState(null, '', RETOUR);
    if (q.has('error')) throw new Error(q.get('error_description') || q.get('error'));
    const p = lire(CLE_PKCE); ecrire(CLE_PKCE, null);
    if (!p || p.etat !== q.get('state')) throw new Error('la connexion a expiré, recommencez');
    await demanderJeton({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: RETOUR, code_verifier: p.verif });
    return true;
  }
  async function jeton() {
    let j = lire(CLE_JETON);
    if (j && j.acces && Date.now() < j.fin) return j.acces;
    if (j && j.rafraichir) { try { j = await demanderJeton({ grant_type: 'refresh_token', refresh_token: j.rafraichir }); return j.acces; } catch (e) { ecrire(CLE_JETON, null); } }
    return seConnecter();
  }
  async function graph(chemin, o = {}) {
    const t = await jeton();
    const r = await vraiFetch(GRAPH + chemin, Object.assign({}, o, { headers: Object.assign({ Authorization: 'Bearer ' + t }, o.headers || {}) }));
    if (r.status === 401) { ecrire(CLE_JETON, Object.assign(lire(CLE_JETON) || {}, { fin: 0 })); }
    return r;
  }
  const enc = p => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const dossierDe = p => p.split('/').filter(Boolean).slice(0, -1).join('/');

  // ---------- Lecture / écriture du fichier ----------
  async function lireOneDrive() {
    const r = await graph(`/me/drive/root:/${enc(cfg.chemin)}`);
    if (r.status === 404) throw new Error(`Fichier introuvable dans OneDrive : ${cfg.chemin}`);
    if (!r.ok) throw new Error('OneDrive ne répond pas (' + r.status + ')');
    const m = await r.json();
    const c = await vraiFetch(m['@microsoft.graph.downloadUrl'], { cache: 'no-store' });
    if (!c.ok) throw new Error('Téléchargement impossible');
    const texte = await c.text(); JSON.parse(texte);
    etat.etag = m.eTag; ecrire(CLE_CACHE, { etag: m.eTag, texte, quand: Date.now() });
    return texte;
  }
  async function ecrireOneDrive(texte, attendu) {
    const h = { 'Content-Type': 'application/json' }; if (attendu) h['If-Match'] = attendu;
    const r = await graph(`/me/drive/root:/${enc(cfg.chemin)}:/content`, { method: 'PUT', headers: h, body: texte });
    if (r.status === 412) return { conflit: true };
    if (!r.ok) throw new Error('Enregistrement OneDrive impossible (' + r.status + ')');
    const m = await r.json(); etat.etag = m.eTag; ecrire(CLE_CACHE, { etag: m.eTag, texte, quand: Date.now() });
    return { etag: m.eTag };
  }
  async function etagOneDrive() {
    const r = await graph(`/me/drive/root:/${enc(cfg.chemin)}?$select=eTag`);
    if (!r.ok) return etat.etag; return (await r.json()).eTag;
  }
  // Photo de fond personnelle : même dossier que les données, comme sur le PC
  async function chargerFond(v) {
    if (!v) return '';
    const cle = 'fond-' + v;
    try { const cache = await caches.open('mc-fond'), att = await cache.match('fond-attente');
      if (att) { await cache.put(cle, att.clone()); await cache.delete('fond-attente'); } } catch (e) {}
    try { const cache = await caches.open('mc-fond'), hit = await cache.match(cle); if (hit) return (etat.fondUrl = URL.createObjectURL(await hit.blob())); } catch (e) {}
    if (cfg.mode !== 'onedrive') return '';
    for (const ext of ['jpg', 'png', 'webp']) {
      const r = await graph(`/me/drive/root:/${enc(dossierDe(cfg.chemin) + '/fond-perso.' + ext)}:/content`);
      if (!r.ok) continue;
      const b = await r.blob();
      try { const cache = await caches.open('mc-fond'); await cache.put(cle, new Response(b)); } catch (e) {}
      return (etat.fondUrl = URL.createObjectURL(b));
    }
    return '';
  }


  // ---------- Mode « Mon Google Drive (via mon script) » : API JSON du script Apps Script (Code.gs) ----------
  // Lecture : GET adresse?cle=…&action=lire. Écriture : POST {cle, action:'ecrire', texte, attendu}.
  // Hors ligne : la dernière version lue est gardée, et les saisies sont mises en attente puis envoyées au retour du réseau.
  async function gasAppel(action, corps, adresse, cle) {
    adresse = adresse || cfg.gasUrl; cle = cle || cfg.gasCle;
    let r;
    try {
      if (corps) r = await vraiFetch(adresse, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ cle, action }, corps)), redirect: 'follow' });
      else r = await vraiFetch(adresse + (adresse.includes('?') ? '&' : '?') + 'cle=' + encodeURIComponent(cle) + '&action=' + action + '&_=' + Date.now(), { cache: 'no-store', redirect: 'follow' });
    } catch (e) { const x = new Error('pas de réseau'); x.reseau = true; throw x; }
    const t = await r.text(); let j;
    try { j = JSON.parse(t); } catch (e) { throw new Error('Réponse inattendue : vérifiez l’adresse (elle doit se terminer par /exec) et que le déploiement est réglé sur « Tout le monde ».'); }
    if (j.erreur === 'cle') { const x = new Error('Clé refusée : recopiez la clé affichée par « creerCleApi » dans le script.'); x.cle = true; throw x; }
    if (j.erreur) throw new Error('Le script a répondu une erreur (' + j.erreur + (j.message ? ' : ' + j.message : '') + ').');
    return j;
  }
  const gasCacheEcrire = (texte, stamp) => ecrire(CLE_CACHE, { stamp, texte, quand: Date.now() });
  async function lireGas() {
    const j = await gasAppel('lire');
    if (j.absent) throw new Error('Le fichier MesComptes-donnees.json est introuvable dans votre Google Drive (le script le cherche par son nom).');
    JSON.parse(j.texte); etat.stamp = j.stamp; etat.etag = j.stamp; etat.horsLigne = false;
    gasCacheEcrire(j.texte, j.stamp);
    return j.texte;
  }
  // Fusion simple si le fichier a changé pendant qu'on était hors ligne : on garde le fichier du serveur et on y ajoute nos nouvelles opérations
  function gasFusion(base, distant, attente) {
    const b = new Set((base.ops || []).map(o => o.id)), d = new Set((distant.ops || []).map(o => o.id));
    distant.ops = (distant.ops || []).concat((attente.ops || []).filter(o => o.id && !b.has(o.id) && !d.has(o.id)));
    return distant;
  }
  let envoiEnCours = null;
  function envoyerAttente() {
    if (cfg.mode !== 'gas') return Promise.resolve(false);
    if (envoiEnCours) return envoiEnCours;
    envoiEnCours = (async () => {
      const a = lire(CLE_ATTENTE); if (!a) { etat.attente = false; return false; }
      try {
        let r = await gasAppel('ecrire', { texte: a.texte, attendu: a.attendu });
        if (r.conflit) {
          const j = await gasAppel('lire'); let base = {}, att = {};
          try { base = JSON.parse((lire(CLE_CACHE) || {}).texte || '{}'); att = JSON.parse(a.texte); } catch (e) {}
          const fus = JSON.stringify(gasFusion(base, JSON.parse(j.texte), att));
          r = await gasAppel('ecrire', { texte: fus, attendu: j.stamp });
          if (r.conflit) return false;
          gasCacheEcrire(fus, r.stamp);
        } else {
          gasCacheEcrire(a.texte, r.stamp);
          // L'appli affiche déjà exactement ce qui vient d'être envoyé : on lui donne le nouveau tampon (pas de fausse alerte « modifié ailleurs »)
          try { if (typeof S !== 'undefined' && S.stamp === etat.stamp) S.stamp = r.stamp; } catch (e) {}
        }
        etat.stamp = etat.etag = r.stamp; ecrire(CLE_ATTENTE, null); etat.attente = false; etat.horsLigne = false;
        return true;
      } catch (e) { return false; }
    })().finally(() => { envoiEnCours = null; });
    return envoiEnCours;
  }
  addEventListener('online', () => { envoyerAttente(); });

  // ---------- Écran de configuration ----------
  function ecran(message) {
    return new Promise(resolve => {
      const d = document.createElement('div'); d.id = 'mc-config';
      d.innerHTML = `<div class="mcc-carte">
        <div class="mcc-tete"><img src="icone.svg" alt="" width="44" height="44"><div><h1>MesComptes</h1><p>Version téléphone</p></div></div>
        ${message ? `<p class="mcc-erreur" role="alert">${message.replace(/</g, '&lt;')}</p>` : ''}
        <h2>Mon Google Drive (via mon script)</h2>
        <label>Adresse du script (se termine par /exec)<input id="mcc-gurl" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${cfg.gasUrl}"></label>
        <label>Clé secrète<input id="mcc-gcle" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="la clé affichée par creerCleApi" value="${cfg.gasCle}"></label>
        <p class="mcc-info" id="mcc-gmsg" role="status" hidden></p>
        <button class="mcc-btn" id="mcc-gtest">Tester</button>
        <button class="mcc-btn fort" id="mcc-gok">Enregistrer et ouvrir mes comptes</button>
        <p class="mcc-note">Le même fichier que sur le PC : vos comptes sont retrouvés partout.</p>
        <h2>Lire mes comptes dans OneDrive</h2>
        <label>ID d’application (client)<input id="mcc-id" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="00000000-0000-0000-0000-000000000000" value="${cfg.clientId}"></label>
        <label>Fichier dans OneDrive<input id="mcc-chemin" autocomplete="off" autocapitalize="off" spellcheck="false" value="${cfg.chemin}"></label>
        <label>Type de compte<select id="mcc-tenant"><option value="consumers"${cfg.tenant === 'consumers' ? ' selected' : ''}>Compte Microsoft personnel</option><option value="organizations"${cfg.tenant === 'organizations' ? ' selected' : ''}>Compte professionnel ou scolaire</option><option value="common"${cfg.tenant === 'common' ? ' selected' : ''}>Les deux</option></select></label>
        <button class="mcc-btn fort" id="mcc-ok">Se connecter à OneDrive</button>
        <details><summary>Adresse de redirection à déclarer chez Microsoft</summary><p>Dans l’inscription de l’application (plateforme « Application monopage »), ajoutez exactement cette adresse :</p><code id="mcc-retour">${RETOUR}</code><button class="mcc-btn" id="mcc-copier">Copier l’adresse</button></details>
        <h2>Sans OneDrive</h2>
        <button class="mcc-btn" id="mcc-fichier">Ouvrir une sauvegarde (.json)</button>
        <button class="mcc-btn" id="mcc-vide">Commencer avec des comptes vides</button>
        <p class="mcc-note">Sans OneDrive, les données restent sur ce téléphone uniquement.</p>
      </div>`;
      document.body.appendChild(d);
      const fin = v => { d.remove(); resolve(v); };
      const gval = () => { let u = d.querySelector('#mcc-gurl').value.trim(), c = d.querySelector('#mcc-gcle').value.trim();
        if (!/^https:\/\/script\.google\.com\/.+\/exec/.test(u) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u)) { gmsg('Collez l’adresse du script : elle commence par https://script.google.com et se termine par /exec.', true); return null; }
        if (c.length < 16) { gmsg('Collez la clé secrète (longue suite de lettres et de chiffres).', true); return null; }
        return { u, c }; };
      const gmsg = (t, err) => { const p = d.querySelector('#mcc-gmsg'); p.hidden = false; p.textContent = t; p.className = err ? 'mcc-erreur' : 'mcc-info'; };
      d.querySelector('#mcc-gtest').onclick = async () => {
        const v = gval(); if (!v) return; gmsg('Test en cours…');
        try { const j = await gasAppel('lire', null, v.u, v.c); gmsg(j.absent ? 'Connexion réussie, mais le fichier MesComptes-donnees.json est introuvable dans votre Drive.' : 'Connexion réussie : vos comptes ont été trouvés.', !!j.absent); }
        catch (e) { gmsg(e.reseau ? 'Pas de réseau : vérifiez votre connexion et l’adresse.' : e.message, true); }
      };
      d.querySelector('#mcc-gok').onclick = async () => {
        const v = gval(); if (!v) return; gmsg('Connexion…');
        try { const j = await gasAppel('lire', null, v.u, v.c); if (j.absent) throw new Error('Le fichier MesComptes-donnees.json est introuvable dans votre Google Drive.');
          Object.assign(cfg, { mode: 'gas', gasUrl: v.u, gasCle: v.c }); ecrire(CLE_CFG, cfg); ecrire(CLE_ATTENTE, null);
          etat.stamp = etat.etag = j.stamp; gasCacheEcrire(j.texte, j.stamp); fin(j.texte); }
        catch (e) { gmsg(e.reseau ? 'Pas de réseau : vérifiez votre connexion et l’adresse.' : e.message, true); }
      };
      d.querySelector('#mcc-ok').onclick = () => {
        const id = d.querySelector('#mcc-id').value.trim(), ch = d.querySelector('#mcc-chemin').value.trim().replace(/^\/+/, '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) { d.querySelector('#mcc-id').focus(); d.querySelector('#mcc-id').setCustomValidity('x'); d.querySelector('#mcc-id').reportValidity && alertInline(d, 'Collez l’ID d’application (36 caractères) donné par Microsoft.'); return; }
        if (!/\.json$/i.test(ch)) return alertInline(d, 'Le chemin doit finir par .json, par exemple MesComptes/MesComptes-donnees.json');
        Object.assign(cfg, { mode: 'onedrive', clientId: id, chemin: ch, tenant: d.querySelector('#mcc-tenant').value }); ecrire(CLE_CFG, cfg); ecrire(CLE_JETON, null); ecrire(CLE_CACHE, null);
        seConnecter();
      };
      d.querySelector('#mcc-copier').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(RETOUR).then(() => { d.querySelector('#mcc-copier').textContent = 'Adresse copiée'; }); };
      d.querySelector('#mcc-fichier').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
        i.onchange = async () => { try { const t = await i.files[0].text(), j = JSON.parse(t); if (!Array.isArray(j.ops)) throw 0; Object.assign(cfg, { mode: 'local' }); ecrire(CLE_CFG, cfg); ecrire(CLE_LOCAL, t); fin(t); } catch (e) { alertInline(d, 'Ce fichier n’est pas une sauvegarde MesComptes.'); } };
        i.click(); };
      d.querySelector('#mcc-vide').onclick = () => { Object.assign(cfg, { mode: 'local' }); ecrire(CLE_CFG, cfg); const t = JSON.stringify(GRAINE); ecrire(CLE_LOCAL, t); fin(t); };
    });
  }
  function alertInline(d, txt) { let p = d.querySelector('.mcc-erreur'); if (!p) { p = document.createElement('p'); p.className = 'mcc-erreur'; p.setAttribute('role', 'alert'); d.querySelector('.mcc-tete').after(p); } p.textContent = txt; }

  // ---------- Démarrage : on obtient les données avant que l'appli ne les demande ----------
  const pret = (async () => {
    try {
      if (await retourDeConnexion()) { cfg.mode = 'onedrive'; ecrire(CLE_CFG, cfg); }
    } catch (e) { return ecran('Connexion à Microsoft impossible : ' + e.message); }
    if (cfg.mode === 'local') { const t = localStorage.getItem(CLE_LOCAL); if (t) return t; }
    if (cfg.mode === 'onedrive' && cfg.clientId) {
      try { return await lireOneDrive(); }
      catch (e) {
        const c = lire(CLE_CACHE);
        if (c && !navigator.onLine) { etat.etag = c.etag; etat.horsLigne = true; return c.texte; }
        return ecran(e.message);
      }
    }
    if (cfg.mode === 'gas' && cfg.gasUrl) {
      // Ouverture instantanée : on affiche la copie gardée sur le téléphone, puis on vérifie le Drive en arrière-plan
      const c0 = lire(CLE_CACHE), a0 = lire(CLE_ATTENTE);
      if (c0 || a0) {
        etat.stamp = etat.etag = c0 ? c0.stamp : ''; etat.attente = !!a0;
        setTimeout(async () => {
          await envoyerAttente();
          try { window.majEtat && window.majEtat(); window.synchroniser && window.synchroniser(); } catch (e) {}
        }, 1200);
        return a0 ? a0.texte : c0.texte;
      }
      try { await envoyerAttente(); return await lireGas(); }
      catch (e) {
        const c = lire(CLE_CACHE), a = lire(CLE_ATTENTE);
        if (e.reseau && (c || a)) { etat.stamp = etat.etag = c ? c.stamp : ''; etat.horsLigne = true; etat.attente = !!a; return a ? a.texte : c.texte; }
        return ecran(e.message);
      }
    }
    return ecran('');
  })();

  // ---------- Les adresses /api/... de l'exe ----------
  const rep = (corps, statut = 200, type = 'application/json') => new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), { status: statut, headers: { 'Content-Type': type + '; charset=utf-8' } });
  // Pas de réseau : la saisie est gardée sur le téléphone et sera envoyée au retour du réseau
  function mettreEnAttente(texte) {
    const a = lire(CLE_ATTENTE);
    ecrire(CLE_ATTENTE, { texte, attendu: a ? a.attendu : etat.stamp, quand: Date.now() });
    etat.attente = true; etat.horsLigne = true;
    return rep({ stamp: etat.stamp });
  }
  async function api(route, meth, o) {
    if (route === 'data' && meth === 'GET') {
      let t = await pret;
      if (cfg.mode === 'gas') {
        if (o && o.cache === 'no-store') {
          if (!(await envoyerAttente()) && lire(CLE_ATTENTE)) { const a = lire(CLE_ATTENTE); t = a.texte; }
          else { try { t = await lireGas(); } catch (e) { if (!e.reseau) throw e; etat.horsLigne = true; } }
        }
        return rep(`{"chemin":"Google Drive › MesComptes","premiere":false,"graine":${JSON.stringify((JSON.parse(t).graine) || '')},"stamp":${JSON.stringify(etat.stamp || '')},"data":${t}}`);
      }
      if (o && o.cache === 'no-store' && cfg.mode === 'onedrive') { const n = await lireOneDrive(); return rep(`{"chemin":${JSON.stringify('OneDrive › ' + cfg.chemin)},"premiere":false,"graine":"","stamp":${JSON.stringify(etat.etag)},"data":${n}}`); }
      const d = JSON.parse(t);
      return rep(`{"chemin":${JSON.stringify(cfg.mode === 'onedrive' ? 'OneDrive › ' + cfg.chemin : 'Ce téléphone')},"premiere":false,"graine":${JSON.stringify(d.graine || '')},"stamp":${JSON.stringify(cfg.mode === 'onedrive' ? etat.etag : 'local')},"data":${t}}`);
    }
    if (route === 'data' && meth === 'POST') {
      const texte = o.body;
      if (cfg.mode === 'gas') {
        const h = o.headers || {}, att = h['X-Stamp'] || etat.stamp;
        if (lire(CLE_ATTENTE)) { const ok = await envoyerAttente(); if (!ok) return mettreEnAttente(texte); }
        let r;
        try { r = await gasAppel('ecrire', { texte, attendu: att }); }
        catch (e) { if (e.reseau) return mettreEnAttente(texte); throw e; }
        if (r.conflit) return rep('conflit', 409, 'text/plain');
        etat.stamp = etat.etag = r.stamp; etat.horsLigne = false; gasCacheEcrire(texte, r.stamp);
        return rep({ stamp: r.stamp });
      }
      if (cfg.mode === 'onedrive') {
        const h = o.headers || {}, att = h['X-Stamp'] || etat.etag;
        const r = await ecrireOneDrive(texte, att);
        if (r.conflit) return rep('conflit', 409, 'text/plain');
        return rep({ stamp: r.etag });
      }
      ecrire(CLE_LOCAL, null); localStorage.setItem(CLE_LOCAL, texte); return rep({ stamp: 'local' });
    }
    if (route === 'stamp' && cfg.mode === 'gas') {
      if (lire(CLE_ATTENTE)) { await envoyerAttente(); if (lire(CLE_ATTENTE)) return rep(etat.stamp, 200, 'text/plain'); }
      try { const j = await gasAppel('stamp'); etat.horsLigne = false; return rep(j.stamp, 200, 'text/plain'); } catch (e) { return rep(etat.stamp, 200, 'text/plain'); }
    }
    if (route === 'stamp') return rep(cfg.mode === 'onedrive' ? await etagOneDrive() : 'local', 200, 'text/plain');
    if (route === 'graine') return rep(GRAINE);
    if (route === 'onedrive') return rep({ dispo: false, mobile: true });
    if (route === 'fond') {
      if (meth === 'POST' && cfg.mode === 'onedrive') {
        const ext = /png/.test(o.headers['Content-Type']) ? 'png' : /webp/.test(o.headers['Content-Type']) ? 'webp' : 'jpg';
        const r = await graph(`/me/drive/root:/${enc(dossierDe(cfg.chemin) + '/fond-perso.' + ext)}:/content`, { method: 'PUT', headers: { 'Content-Type': o.headers['Content-Type'] }, body: o.body });
        if (!r.ok) return rep('Envoi de l’image impossible', 500, 'text/plain');
        try { const cache = await caches.open('mc-fond'); await cache.put('fond-attente', new Response(o.body)); } catch (e) {}
        return rep('ok', 200, 'text/plain');
      }
      if (meth === 'POST') { try { const cache = await caches.open('mc-fond'); await cache.put('fond-attente', new Response(o.body)); } catch (e) {} return rep('ok', 200, 'text/plain'); }
      return rep('ok', 200, 'text/plain');
    }
    return rep('Indisponible sur téléphone', 400, 'text/plain');
  }
  window.fetch = function (entree, o) {
    const u = typeof entree === 'string' ? entree : entree && entree.url || '';
    const abs = new URL(u, location.href);
    const m = abs.origin === location.origin && abs.pathname.match(/\/api\/([a-z/]+)$/);
    if (!m) return vraiFetch(entree, o);
    return api(m[1], ((o && o.method) || 'GET').toUpperCase(), o || {}).catch(e => rep(String(e && e.message || e), 500, 'text/plain'));
  };
  // L'exe signale qu'il tourne toujours ; ici, il n'y a rien à surveiller
  const VraiES = window.EventSource;
  window.EventSource = function (u) { if (!/\/api\/alive/.test(u)) return new VraiES(u); const s = { close() {} }; setTimeout(() => s.onopen && s.onopen(), 0); return s; };
  const vraiBeacon = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (u, d) => /\/api\//.test(u) ? true : vraiBeacon(u, d);

  window.MC_MOBILE = {
    cfg, etat, chargerFond, envoyerAttente,
    deconnecter() { ecrire(CLE_JETON, null); ecrire(CLE_CACHE, null); ecrire(CLE_ATTENTE, null); Object.assign(cfg, { mode: '' }); ecrire(CLE_CFG, cfg); location.replace(RETOUR); },
    reconfigurer() { Object.assign(cfg, { mode: '' }); ecrire(CLE_CFG, cfg); location.replace(RETOUR); },
  };
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
