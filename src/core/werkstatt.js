'use strict';
// Spulen, Druckverlauf, Rezepte und Wartung. Alles liegt in einer Datei neben der Filamentdatenbank: So sind
// „Druck eingetragen“ und „Spule heruntergezählt“ immer ein einziger Schreibvorgang.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { writeAtomic } = require('./orca');
const DATEI = 'orca-buddy-werkstatt.json'; const FOTOS = 'Druckfotos';
const r1 = (n) => Math.round(n * 10) / 10; const r2 = (n) => Math.round(n * 100) / 100;
const zahl = (v, name, min = 0, max = 1e6) => { const n = Number(String(v ?? '').trim().replace(',', '.')); if (String(v ?? '').trim() === '' || !Number.isFinite(n) || n < min || n > max) throw new Error(`${name}: bitte eine Zahl von ${min} bis ${max} eingeben`); return n; };
const optional = (v, name) => (v === '' || v === null || v === undefined ? null : zahl(v, name));
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const DICHTE = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, PA: 1.14, PC: 1.2 };
const gramm = (mm, typ) => mm * Math.PI * 0.875 ** 2 / 1000 * (DICHTE[String(typ || '').split('-')[0]] || 1.24);
const text = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
// Creality nennt für den K2 Wochen und Monate; umgerechnet mit 8 Druckstunden am Tag
const WARTUNG = [['Lüfter entstauben', 56], ['X-Führung reinigen und leicht ölen', 240], ['Führungen und Spindeln von Y und Z reinigen und fetten', 720], ['Luftfilter wechseln', 720], ['Schwingungen neu vermessen (Input Shaping)', 240], ['Filamentschneider prüfen', 100], ['Düse und Düsenreiniger prüfen', 56]];

class Werkstatt {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, DATEI); this.load(); }
  load() {
    const d = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
    this.d = { version: 1, naechste: 1, spulen: [], drucke: {}, rezepte: [], wartung: [], stunden: {}, ...d }; this.seen = mtime(this.file);
  }
  // Immer vom neuesten Stand auf der Platte ausgehen: Der Ordner kann auf mehreren Rechnern liegen
  aendern(fn) {
    if (mtime(this.file) !== this.seen) this.load();
    const vorher = JSON.stringify(this.d);
    try { const r = fn(this.d); if (JSON.stringify(this.d) !== vorher) { writeAtomic(this.file, JSON.stringify(this.d, null, 1)); this.seen = mtime(this.file); } return r; } catch (e) { this.d = JSON.parse(vorher); throw e; }
  }

  // ---------- Spulen
  spule(id) { const s = this.d.spulen.find((x) => x.id === id); if (!s) throw new Error('Diese Spule gibt es nicht'); return s; }
  spuleAnlegen(profil, o = {}) {
    return this.aendern((d) => {
      if (!text(profil)) throw new Error('Zu welchem Filament gehört die Spule?');
      const id = `S${String(d.naechste++).padStart(3, '0')}`;
      const s = { id, profil: text(profil, 300), angelegt: new Date().toISOString(), voll: 1000, rest: 1000, leer: null, preis: null, ort: '', gekauft: '', warnung: 150, notiz: '', aktiv: !d.spulen.some((x) => x.profil === profil && x.aktiv && x.rest > 0) };
      d.spulen.push(s); if (o.rest === undefined && o.voll !== undefined) o = { ...o, rest: o.voll }; this.setzen(s, o); return id;
    });
  }
  setzen(s, o) {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'voll') s.voll = zahl(v, 'Inhalt', 1, 20000); else if (k === 'rest') s.rest = zahl(v, 'Restmenge', 0, 20000); else if (k === 'warnung') s.warnung = zahl(v, 'Warnung', 0, 20000);
      else if (k === 'leer') s.leer = optional(v, 'Leergewicht'); else if (k === 'preis') s.preis = optional(v, 'Preis');
      else if (['ort', 'gekauft', 'notiz'].includes(k)) s[k] = text(v); else throw new Error(`Das Feld „${k}“ gibt es bei Spulen nicht`);
    }
  }
  spuleAendern(id, o) { return this.aendern(() => this.setzen(this.spule(id), o)); }
  spuleWiegen(id, brutto, leer) { return this.aendern(() => { const s = this.spule(id); const l = zahl(leer, 'Leergewicht', 0, 5000); const n = zahl(brutto, 'Gewicht', 0, 20000) - l; if (n < 0) throw new Error('Das Gewicht ist kleiner als die leere Spule'); s.leer = l; s.rest = r1(n); }); }
  spuleAktiv(id) { return this.aendern((d) => { const s = this.spule(id); for (const x of d.spulen) if (x.profil === s.profil) x.aktiv = x === s; }); }
  spuleWeg(id) { return this.aendern((d) => { this.spule(id); d.spulen = d.spulen.filter((x) => x.id !== id); }); }
  // Summe je Filament und daraus die Ampel
  bestand() {
    const out = {};
    for (const s of this.d.spulen) { const b = (out[s.profil] ??= { rest: 0, spulen: 0, warnung: 0 }); b.rest = r1(b.rest + s.rest); if (s.rest > 0) b.spulen++; b.warnung = Math.max(b.warnung, s.warnung); }
    for (const b of Object.values(out)) b.ampel = b.rest <= 0 ? 'r' : b.rest <= b.warnung ? 'y' : 'g';
    return out;
  }

  // ---------- Druckverlauf
  static key(j) { return `${j.job_id}-${Math.floor(Number(j.start_time) || 0)}`; }
  kennt(j) { return Object.hasOwn(this.d.drucke, Werkstatt.key(j)); }
  // Bucht ein Filament eines Drucks genau einmal ab, erst von der Spule in Gebrauch, dann von der nächsten
  buchen(d, druck, f) {
    this.zurueckbuchen(d, f); if (!f.profil || !(f.g > 0)) return;
    const ende = druck.ende * 1000; let offen = f.g;
    const passend = d.spulen.filter((s) => s.profil === f.profil && s.rest > 0 && Date.parse(s.angelegt) <= ende).sort((a, b) => (b.aktiv ? 1 : 0) - (a.aktiv ? 1 : 0) || a.angelegt.localeCompare(b.angelegt));
    for (const s of passend) { const g = Math.min(offen, s.rest); s.rest = r2(s.rest - g); f.buchungen.push({ spule: s.id, g: r2(g) }); offen -= g; if (s.rest <= 0) { s.rest = 0; s.aktiv = false; const n = passend.find((x) => x.rest > 0); if (n) n.aktiv = true; } if (offen <= 0.001) break; }
    let preis = 0; let ok = f.buchungen.length > 0 && offen <= 0.001;
    for (const b of f.buchungen) { const s = d.spulen.find((x) => x.id === b.spule); if (s.preis === null) ok = false; else preis += b.g * s.preis / s.voll; }
    f.kosten = ok ? r2(preis) : f.kostenOrca ?? null;
  }
  zurueckbuchen(d, f) { for (const b of f.buchungen || []) { const s = d.spulen.find((x) => x.id === b.spule); if (s) s.rest = r2(s.rest + b.g); } f.buchungen = []; f.kosten = f.kostenOrca ?? null; }

  // jobs: [{ job, info }] mit info aus der Druckdatei oder null
  eintragen(jobs, modell) {
    return this.aendern((d) => {
      let neu = 0;
      for (const { job, info } of [...jobs].sort((a, b) => a.job.start_time - b.job.start_time)) {
        const key = Werkstatt.key(job); if (Object.hasOwn(d.drucke, key)) continue;
        const mm = Number(job.filament_used) || 0; const fertig = job.status === 'completed'; const teile = (info?.filamente || []).filter((f) => f.g > 0); const planMm = teile.reduce((a, f) => a + f.mm, 0);
        // Der Drucker misst die wirklich geförderte Fadenlänge, auch das Spülen beim Farbwechsel, das in der Druckdatei fehlt.
        // Danach wird das Gewicht hochgerechnet, bei Abbruch entsprechend herunter.
        const anteil = !planMm || (fertig && !(mm > 0)) ? 1 : fertig ? Math.min(3, Math.max(1, mm / planMm)) : Math.min(3, mm / planMm);
        const druck = { datei: job.filename, modell, start: Number(job.start_time) || 0, ende: Number(job.end_time) || Number(job.start_time) || 0, status: job.status, dauer: Number(job.print_duration) || 0, prozess: info?.prozess || '', maschine: info?.maschine || '', werte: info?.werte || {}, ergebnis: '', notiz: '', foto: '', genau: !!info && fertig,
          filamente: teile.length ? teile.map((f) => ({ profil: f.profil, typ: f.typ, farbe: f.farbe, g: r2(f.g * anteil), kostenOrca: f.kosten ? r2(f.kosten * anteil) : null, buchungen: [] })) : mm > 0 ? [{ profil: '', typ: '', farbe: '', g: r2(gramm(mm)), kostenOrca: null, buchungen: [] }] : [] };
        for (const f of druck.filamente) this.buchen(d, druck, f);
        d.drucke[key] = druck; neu++;
      }
      return neu;
    });
  }
  druck(key) { if (!Object.hasOwn(this.d.drucke, key)) throw new Error('Diesen Druck gibt es nicht'); return this.d.drucke[key]; }
  druckAendern(key, o) {
    return this.aendern(() => { const x = this.druck(key); if ('ergebnis' in o) { if (!['', 'gut', 'schlecht'].includes(o.ergebnis)) throw new Error('Das Ergebnis ist gut, schlecht oder leer'); x.ergebnis = o.ergebnis; } if ('notiz' in o) x.notiz = text(o.notiz); if ('foto' in o) x.foto = path.basename(String(o.foto)); });
  }
  zuordnen(key, nr, profil, g) { return this.aendern((d) => { const x = this.druck(key); const f = x.filamente[nr]; if (!f) throw new Error('Dieses Filament gibt es im Druck nicht'); this.zurueckbuchen(d, f); f.profil = text(profil, 300); if (g !== undefined) f.g = zahl(g, 'Verbrauch', 0, 20000); this.buchen(d, x, f); }); }
  drucke() { return Object.entries(this.d.drucke).map(([key, x]) => ({ key, ...x, g: r1(x.filamente.reduce((a, f) => a + f.g, 0)), kosten: x.filamente.some((f) => f.kosten !== null) ? r2(x.filamente.reduce((a, f) => a + (f.kosten || 0), 0)) : null })).sort((a, b) => b.start - a.start); }
  fotoPfad(key) { const f = this.druck(key).foto; return f ? path.join(this.dir, FOTOS, path.basename(f)) : ''; }
  fotoSpeichern(key, jpeg) {
    this.druck(key); const dir = path.join(this.dir, FOTOS); fs.mkdirSync(dir, { recursive: true });
    const name = `${key.replace(/[^\w-]/g, '_')}-${crypto.randomBytes(3).toString('hex')}.jpg`; const alt = this.fotoPfad(key);
    writeAtomic(path.join(dir, name), jpeg); this.druckAendern(key, { foto: name }); if (alt) fs.rmSync(alt, { force: true });
  }

  // ---------- Rezepte
  rezeptSpeichern(o) {
    return this.aendern((d) => {
      const r = { id: o.id || crypto.randomBytes(4).toString('hex'), name: text(o.name, 200), maschine: text(o.maschine, 300), prozess: text(o.prozess, 300), filamente: (o.filamente || []).map((x) => text(x, 300)).filter(Boolean).slice(0, 16), notiz: text(o.notiz) };
      if (!r.name) throw new Error('Bitte gib dem Rezept einen Namen'); if (!r.maschine || !r.prozess || !r.filamente.length) throw new Error('Ein Rezept braucht Drucker, Druckprofil und mindestens ein Filament');
      const i = d.rezepte.findIndex((x) => x.id === r.id); if (i < 0) d.rezepte.push(r); else d.rezepte[i] = r; return r.id;
    });
  }
  rezept(id) { const r = this.d.rezepte.find((x) => x.id === id); if (!r) throw new Error('Dieses Rezept gibt es nicht'); return r; }
  rezeptWeg(id) { return this.aendern((d) => { this.rezept(id); d.rezepte = d.rezepte.filter((x) => x.id !== id); }); }

  // ---------- Wartung
  setStunden(modell, h) { return this.aendern((d) => { if (Math.abs((d.stunden[modell]?.h ?? -1) - h) >= 0.05) d.stunden[modell] = { h: r2(h), am: new Date().toISOString() }; }); }
  stunden(modell) { return this.d.stunden[modell]?.h ?? r2(Object.values(this.d.drucke).filter((x) => x.modell === modell).reduce((a, x) => a + x.dauer, 0) / 3600); }
  // Zähler, die der Drucker selbst führt (nur zum Anzeigen, zurückgesetzt werden sie am Drucker)
  setZaehler(modell, liste) { if (!liste?.length || JSON.stringify(this.d.zaehler?.[modell]?.liste) === JSON.stringify(liste)) return; this.aendern((d) => { (d.zaehler ??= {})[modell] = { am: new Date().toISOString(), liste }; }); }
  wartung(modell, jetzt = Date.now()) {
    const h = this.stunden(modell);
    return this.d.wartung.filter((w) => w.modell === modell).map((w) => {
      const seitH = h >= w.beiH ? h - w.beiH : h; const seitT = (jetzt - Date.parse(w.am)) / 864e5; // Zähler am Drucker zurückgesetzt: ab null weiter
      const anteil = Math.max(w.stunden ? seitH / w.stunden : 0, w.tage ? seitT / w.tage : 0);
      return { ...w, seitH: r1(seitH), seitT: Math.floor(seitT), anteil, faellig: anteil >= 1 };
    }).sort((a, b) => b.anteil - a.anteil);
  }
  wartungSpeichern(modell, o) {
    return this.aendern((d) => {
      const name = text(o.name, 200); const stunden = optional(o.stunden, 'Druckstunden'); const tage = optional(o.tage, 'Tage');
      if (!name) throw new Error('Bitte gib der Aufgabe einen Namen'); if (!stunden && !tage) throw new Error('Trage Druckstunden oder Tage ein');
      const w = d.wartung.find((x) => x.id === o.id);
      if (w) Object.assign(w, { name, stunden, tage }); else d.wartung.push({ id: crypto.randomBytes(4).toString('hex'), modell, name, stunden, tage, beiH: this.stunden(modell), am: new Date().toISOString() });
    });
  }
  wartungVorschlag(modell) { return this.aendern(() => { for (const [name, stunden] of WARTUNG) if (!this.d.wartung.some((w) => w.modell === modell && w.name === name)) this.wartungAnhaengen(modell, name, stunden); }); }
  wartungAnhaengen(modell, name, stunden) { this.d.wartung.push({ id: crypto.randomBytes(4).toString('hex'), modell, name, stunden, tage: null, beiH: this.stunden(modell), am: new Date().toISOString() }); }
  wartungErledigt(id) { return this.aendern((d) => { const w = d.wartung.find((x) => x.id === id); if (!w) throw new Error('Diese Aufgabe gibt es nicht'); w.beiH = this.stunden(w.modell); w.am = new Date().toISOString(); }); }
  wartungWeg(id) { return this.aendern((d) => { d.wartung = d.wartung.filter((x) => x.id !== id); }); }
}
module.exports = { Werkstatt, DATEI, gramm };
