'use strict';
/* MesComptes — import d'un relevé bancaire (Crédit Agricole : export Excel ou CSV) et rapprochement avec les opérations.
   Tout se passe dans le navigateur : le fichier n'est envoyé nulle part. */
const Releve = (() => {
  // ---------- Lecture d'un .xlsx (zip + XML) sans bibliothèque ----------
  async function inflate(octets) {
    const ds = new DecompressionStream('deflate-raw');
    const flux = new Blob([octets]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(flux).arrayBuffer());
  }
  async function lireZip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), fichiers = {};
    let fin = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx).');
    let p = v.getUint32(fin + 16, true); const n = v.getUint16(fin + 10, true);
    for (let k = 0; k < n; k++) {
      const meth = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln));
      const debut = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.subarray(debut, debut + taille);
      fichiers[nom] = { meth, data };
      p += 46 + ln + le + lc;
    }
    const lire = async nom => { const f = fichiers[nom]; if (!f) return null; return new TextDecoder().decode(f.meth === 8 ? await inflate(f.data) : f.data); };
    return { lire, noms: Object.keys(fichiers) };
  }
  const colIdx = ref => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  async function lignesXlsx(buf) {
    const z = await lireZip(buf), xml = s => new DOMParser().parseFromString(s, 'application/xml');
    const ss = await z.lire('xl/sharedStrings.xml'), partages = ss ? [...xml(ss).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const nomFeuille = z.noms.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
    const doc = xml(await z.lire(nomFeuille)), L = [];
    for (const row of doc.getElementsByTagName('row')) {
      const r = []; for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0];
        let val = vEl ? vEl.textContent : is ? is.textContent : '';
        if (t === 's') val = partages[Number(val)] || ''; else if (t !== 'str' && t !== 'inlineStr' && val !== '' && !isNaN(val)) val = Number(val);
        r[colIdx(c.getAttribute('r') || '')] = val;
      }
      L.push(r);
    }
    return L;
  }
  function lignesCsv(txt) {
    const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const L = []; let r = [], cel = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"' && txt[i + 1] === '"') { cel += '"'; i++; } else if (ch === '"') q = false; else cel += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { r.push(cel); cel = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; r.push(cel); L.push(r); r = []; cel = ''; } else cel += ch;
    }
    if (cel || r.length) { r.push(cel); L.push(r); }
    return L;
  }

  // ---------- Interprétation : en-têtes, dates, montants, solde ----------
  const nb = v => { if (typeof v === 'number') return v; const s = String(v == null ? '' : v).replace(/[\s  €]/g, '').replace(',', '.'); return s === '' || isNaN(s) ? null : Number(s); };
  const dateIso = v => {
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return d.toISOString().slice(0, 10); }
    const m = String(v || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (!m) return null;
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  };
  const norme = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function interpreter(L) {
    let solde = null, dateSolde = null, du = null, au = null, tete = -1, cD = -1, cL = -1, cDe = -1, cCr = -1, cM = -1;
    L.forEach((r, i) => {
      const txt = Array.from(r || [], x => x == null ? '' : String(x));
      const j = txt.findIndex(x => /^solde\b/i.test(x.trim()));
      if (j >= 0 && solde == null) { const d = txt[j].match(/(\d{2}\/\d{2}\/\d{4})/); for (let k = j; k < txt.length; k++) { const v = nb(k === j ? txt[j].replace(/^.*?(\d{2}\/\d{2}\/\d{4})/, '') : txt[k]); if (v != null && k > j) { solde = v; break; } } if (d) dateSolde = dateIso(d[1]); }
      const per = txt.join(' ').match(/entre le (\d{2}\/\d{2}\/\d{4}) et le (\d{2}\/\d{2}\/\d{4})/i); if (per) { du = dateIso(per[1]); au = dateIso(per[2]); }
      if (tete < 0) { const n = txt.map(norme); const d = n.findIndex(x => /^date/.test(x)), l = n.findIndex(x => /libell|description|intitul/.test(x));
        if (d >= 0 && l >= 0) { tete = i; cD = d; cL = l; cDe = n.findIndex(x => /debit/.test(x)); cCr = n.findIndex(x => /credit/.test(x)); cM = n.findIndex(x => /^montant/.test(x)); } }
    });
    if (tete < 0) throw new Error('Impossible de trouver les colonnes « Date » et « Libellé » dans ce fichier.');
    const lignes = [];
    for (let i = tete + 1; i < L.length; i++) {
      const r = L[i] || [], date = dateIso(r[cD]); if (!date) continue;
      let m = null;
      if (cM >= 0) m = nb(r[cM]);
      else { const de = nb(r[cDe]), cr = nb(r[cCr]); m = (cr || 0) - Math.abs(de || 0); if (de == null && cr == null) m = null; }
      if (m == null || Math.abs(m) < 0.005) continue;
      const brut = String(r[cL] || '').split('\n')[0].trim();
      lignes.push({ n: lignes.length, date, brut, lib: nettoyer(brut), montant: Math.round(m * 100) / 100 });
    }
    if (!lignes.length) throw new Error('Aucune opération trouvée dans ce fichier.');
    const dates = lignes.map(l => l.date).sort();
    return { lignes, solde, dateSolde: dateSolde || dates[dates.length - 1], du: du || dates[0], au: au || dates[dates.length - 1] };
  }
  // « Paiement par carte - X8526 E.LECLERC WEB ST BRI 17/11 - E.Leclerc » → « E.Leclerc »
  function nettoyer(s) {
    let t = s.replace(/\s+/g, ' ').trim(), marque = '';
    const parts = t.split(' - ').map(x => x.trim()).filter(Boolean);
    if (/^paiement par carte/i.test(parts[0] || '')) { marque = parts[2] || ''; t = (parts[1] || '').replace(/^X\d{4}\s*/i, '').replace(/\s+\d{2}\/\d{2}$/, ''); }
    else if (/^pr[ée]l[èe]vement/i.test(parts[0] || '')) { t = parts[2] || parts[1] || t; t = t.replace(/\s+(S\.?a\.?r\.?l\.?|SAS|SA|et Cie.*)$/i, ''); }
    else if (/^virement/i.test(parts[0] || '')) { const de = (parts[1] || '').match(/(?:de|DE)\s+(.+)$/); t = 'Virement' + (de ? ' ' + de[1] : ''); }
    else if (/^retrait/i.test(parts[0] || '')) t = 'Retrait espèces';
    else t = parts.length > 1 ? parts[1] : parts[0];
    t = marque && marque.length >= 3 ? marque : t;
    return t.toLowerCase().replace(/(^|[\s.'’-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\s+(Reims|St Bri.*|Web.*)$/i, '').trim().slice(0, 40) || s.slice(0, 40);
  }
  async function lire(fichier) {
    const nom = fichier.name.toLowerCase();
    if (/\.xlsx$/.test(nom)) return interpreter(await lignesXlsx(await fichier.arrayBuffer()));
    if (/\.(csv|txt)$/.test(nom)) { const b = await fichier.arrayBuffer(); let t = new TextDecoder('utf-8').decode(b); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(b); return interpreter(lignesCsv(t.replace(/^﻿/, ''))); }
    throw new Error('Format non reconnu : utilisez l’export Excel (.xlsx) ou CSV de votre banque.');
  }

  // ---------- Rapprochement ----------
  const mots = s => new Set(norme(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !/^(paiement|carte|prelevement|virement|web|europe|faveur|inst)$/.test(w)));
  const proche = (a, b) => { const A = mots(a), B = mots(b); if (!A.size || !B.size) return 0; let n = 0; A.forEach(w => { if ([...B].some(x => x.startsWith(w) || w.startsWith(x))) n++; }); return n / Math.min(A.size, B.size); };
  const jours = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  const decale = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  const SG = { 'Revenu': 1, 'Remboursement': 1, 'Retrait épargne': 1, 'Dépense': -1, 'Épargne': -1, 'À venir': -1 };
  function rapprocher(R, ops) {
    const d0 = decale(R.du, -10), d1 = decale(R.au, 5), moisDe = iso => iso.slice(0, 7);
    const moisPer = new Set(); for (let d = R.du; d <= R.au; d = decale(d, 1)) moisPer.add(moisDe(d));
    const cand = ops.filter(o => SG[o.type] && (!o.cc || o.cc === 'principal') && (o.date ? o.date >= d0 && o.date <= d1 : moisPer.has(`${o.annee}-${String(o.mois).padStart(2, '0')}`)))
      .map(o => ({ o, v: SG[o.type] * Math.abs(Number(String(o.montant).replace(',', '.')) || 0) }));
    // 1. Même montant, date la plus proche
    const paires = [];
    R.lignes.forEach(b => cand.forEach((a, j) => { if (Math.abs(a.v - b.montant) >= 0.005) return;
      const ecart = a.o.date ? Math.abs(jours(a.o.date, b.date)) : 4; if (ecart > 10) return;
      paires.push({ b: b.n, j, cout: ecart * 10 - proche(a.o.lib, b.lib) * 5 + (a.o.banque && a.o.banque !== b.date ? 50 : 0) }); }));
    paires.sort((x, y) => x.cout - y.cout);
    const prisB = new Map(), prisA = new Set();
    paires.forEach(p => { if (prisB.has(p.b) || prisA.has(p.j)) return; prisB.set(p.b, p.j); prisA.add(p.j); });
    const trouvees = [...prisB.entries()].map(([b, j]) => ({ b: R.lignes[b], o: cand[j].o }));
    // 2. Montant différent : même sens, dates proches, libellés voisins
    const restB = R.lignes.filter(b => !prisB.has(b.n)), restA = cand.map((a, j) => ({ a, j })).filter(x => !prisA.has(x.j));
    const differents = [];
    restB.forEach(b => { let mieux = null;
      restA.forEach(x => { if (prisA.has(x.j) || Math.sign(x.a.v) !== Math.sign(b.montant) || x.a.o.type === 'À venir') return;
        const e = x.a.o.date ? Math.abs(jours(x.a.o.date, b.date)) : 5, s = proche(x.a.o.lib, b.lib), r = Math.abs(x.a.v - b.montant) / Math.max(Math.abs(b.montant), 1);
        if (e <= 4 && s >= 0.5 && r <= 0.35 && (!mieux || e - s < mieux.score)) mieux = { x, score: e - s }; });
      if (mieux) { prisA.add(mieux.x.j); prisB.set(b.n, mieux.x.j); differents.push({ b, o: mieux.x.a.o }); } });
    const absentes = R.lignes.filter(b => !prisB.has(b.n));
    const enTrop = cand.filter((a, j) => !prisA.has(j) && a.o.type !== 'À venir' && a.o.date && a.o.date >= R.du && a.o.date <= R.au).map(a => a.o);
    const aVenir = cand.filter((a, j) => !prisA.has(j) && a.o.type === 'À venir').map(a => a.o);
    return { trouvees, differents, absentes, enTrop, aVenir };
  }
  // Catégorie devinée d'après les opérations déjà saisies au libellé proche
  function devinerCat(lib, montant, ops) {
    const comptes = new Map();
    ops.forEach(o => { if (!o.cat || Math.sign(SG[o.type] || 0) !== Math.sign(montant)) return; const s = proche(o.lib, lib); if (s >= 0.5) comptes.set(o.cat, (comptes.get(o.cat) || 0) + s); });
    let best = '', n = 0; comptes.forEach((v, k) => { if (v > n) { n = v; best = k; } }); return best;
  }
  return { lire, rapprocher, devinerCat, nettoyer, interpreter, lignesCsv };
})();
if (typeof module !== 'undefined') module.exports = Releve;
