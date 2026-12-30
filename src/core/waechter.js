'use strict';
// Profilwächter: merkt sich den letzten bekannten Stand aller eigenen Profile, sichert ihn täglich und meldet,
// wenn außerhalb von Orca-Buddy etwas verschwindet oder sich ändert.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { writeAtomic, markInfo, META, KINDS } = require('./orca');
const TAGE = 30; const GEHEIM = /apikey|password|printhost_user|printhost_cafile/;
const tag = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lesen = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

class Waechter {
  // tageRoot: anderer Ordner für die Tagessicherungen, der letzte bekannte Stand bleibt immer bei der App
  constructor(root, store, tageRoot) {
    this.store = store; this.dir = path.join(root, crypto.createHash('sha1').update(store.userDir).digest('hex').slice(0, 10));
    this.standDatei = path.join(this.dir, 'stand.json');
    this.tageDir = tageRoot ? path.join(tageRoot, path.basename(this.dir)) : path.join(this.dir, 'Tage');
  }
  // Frisch von der Platte, damit auch Änderungen durch Orca selbst auffallen
  aktuell() {
    const out = {};
    for (const kind of KINDS) for (const sub of ['', 'base']) {
      const d = path.join(this.store.userDir, kind, sub); if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) try { const t = fs.readFileSync(path.join(d, f), 'utf8'); JSON.parse(t); out[[kind, sub, f].filter(Boolean).join('/')] = t; } catch { /* wird gerade geschrieben */ }
    }
    return out;
  }
  schreiben(files) { fs.mkdirSync(this.dir, { recursive: true }); writeAtomic(this.standDatei, JSON.stringify({ date: new Date().toISOString(), files })); }

  static vergleich(alt, neu) {
    const out = [];
    for (const [id, t] of Object.entries(alt)) {
      const a = JSON.parse(t); const kind = id.split('/')[0]; const name = a.name || path.basename(id, '.json');
      if (!(id in neu)) { out.push({ id, kind, name, art: 'fehlt', keys: [] }); continue; }
      if (neu[id] === t) continue;
      const b = JSON.parse(neu[id]); const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => (!META.has(k) || k === 'inherits') && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      if (keys.length) out.push({ id, kind, name, art: 'geändert', keys: keys.map((k) => ({ key: k, alt: GEHEIM.test(k) ? '(geheim)' : a[k] ?? null, neu: GEHEIM.test(k) ? '(geheim)' : b[k] ?? null })) });
    }
    return out;
  }
  // Tagessicherung und Vergleich. Neue Profile gelten sofort als bekannt.
  pruefen(extra = []) {
    const jetzt = this.aktuell(); const stand = lesen(this.standDatei);
    if (Object.keys(jetzt).length) this.tagessicherung(jetzt, extra);
    if (!stand) { this.schreiben(jetzt); return []; }
    const befund = Waechter.vergleich(stand.files, jetzt); const offen = new Set(befund.map((b) => b.id));
    const neu = { ...stand.files }; for (const [id, t] of Object.entries(jetzt)) if (!offen.has(id)) neu[id] = t;
    if (JSON.stringify(neu) !== JSON.stringify(stand.files)) this.schreiben(neu);
    return befund;
  }
  tagessicherung(files, extra) {
    const d = this.tageDir; const f = path.join(d, `${tag()}.json`); if (fs.existsSync(f)) return;
    fs.mkdirSync(d, { recursive: true });
    const daten = {}; for (const x of extra) if (fs.existsSync(x)) daten[path.basename(x)] = fs.readFileSync(x, 'utf8');
    writeAtomic(f, JSON.stringify({ date: new Date().toISOString(), files, daten }));
    for (const alt of fs.readdirSync(d).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort().slice(0, -TAGE)) fs.rmSync(path.join(d, alt));
  }
  // Nach eigenen Änderungen oder „ist in Ordnung“: aktueller Stand gilt. ids weglassen = alles.
  annehmen(ids) {
    const jetzt = this.aktuell(); const alt = lesen(this.standDatei)?.files || {};
    if (!ids) return this.schreiben(jetzt);
    for (const id of ids) if (id in jetzt) alt[id] = jetzt[id]; else delete alt[id];
    this.schreiben(alt);
  }
  id(kind, name) { const p = this.store.own[kind]?.get(name); return p ? path.relative(this.store.userDir, p.file).split(path.sep).join('/') : null; }

  tage() { const d = this.tageDir; return fs.existsSync(d) ? fs.readdirSync(d).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x)).map((x) => x.slice(0, -5)).sort().reverse() : []; }
  tagFiles(t) { if (!/^\d{4}-\d\d-\d\d$/.test(t)) throw new Error('Ungültiger Tag'); const j = lesen(path.join(this.tageDir, `${t}.json`)); if (!j) throw new Error('Diese Tagessicherung ist nicht lesbar'); return j.files; }
  tagVergleich(t) { return Waechter.vergleich(this.tagFiles(t), this.aktuell()); }

  // Ein Profil aus dem letzten bekannten Stand oder einer Tagessicherung zurückholen
  zurueckholen(id, t) {
    const files = t ? this.tagFiles(t) : lesen(this.standDatei)?.files || {}; const text = Object.hasOwn(files, id) ? files[id] : null;
    if (text === null) throw new Error('Von diesem Profil gibt es keinen gesicherten Stand');
    const file = path.join(this.store.userDir, ...id.split('/')); if (path.relative(this.store.userDir, file).startsWith('..')) throw new Error('Ungültiger Pfad');
    const info = file.replace(/\.json$/, '.info'); const war = fs.existsSync(file);
    this.store.backup([file, info], `Vor dem Zurückholen: ${path.basename(id, '.json')}`);
    fs.mkdirSync(path.dirname(file), { recursive: true }); writeAtomic(file, text);
    // Gelöschte Profile kommen als neue zurück: ohne .info meldet Orca sie beim Start selbst in der Cloud an
    if (fs.existsSync(info)) { if (war) writeAtomic(info, markInfo(fs.readFileSync(info, 'utf8'), 'update')); else fs.rmSync(info); }
    this.store.load(); this.annehmen([id]);
  }
}
module.exports = { Waechter };
