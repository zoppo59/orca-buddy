'use strict';
// Zugriff auf OrcaSlicers Datenordner: Profile lesen, Erbkette auflösen, sichern, schreiben.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parseOpc } = require('./opc');
const { normalize, same } = require('./values');

const KINDS = ['machine', 'process', 'filament'];
const META = new Set(['name', 'inherits', 'from', 'version', 'type', 'setting_id', 'filament_id', 'instantiation', 'is_custom_defined',
  'print_settings_id', 'filament_settings_id', 'printer_settings_id', 'base_id', 'user_id', 'updated_time']);
const ID_KEY = { machine: 'printer_settings_id', process: 'print_settings_id', filament: 'filament_settings_id' };
const BAD_CHARS = /[<>[\]:/\\|?*"]/;
const stamp = () => {
  const d = new Date(); const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
};

// Erst daneben schreiben, dann umbenennen: so bleibt bei einem Abbruch nie eine halbe Datei zurück.
function writeAtomic(file, data) {
  const tmp = `${file}.ob-${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

function readConf(dir) {
  // In der Datei stehen auch Zugangscodes. Nur die vier benötigten Angaben verlassen diese Funktion.
  const t = fs.readFileSync(path.join(dir, 'OrcaSlicer.conf'), 'utf8');
  const j = JSON.parse(t.slice(0, t.lastIndexOf('}') + 1));
  return { folder: j.app?.preset_folder || '', version: j.app?.version || '', machine: j.presets?.machine || '',
    // Drucker, die in Orca eingerichtet sind, mit ihren Düsen
    models: (Array.isArray(j.models) ? j.models : []).map((m) => ({ vendor: String(m.vendor || ''), model: String(m.model || ''), nozzles: (String(m.nozzle_diameter || '').match(/[\d.]+/g) || []).map(Number) })) };
}

// Zuletzt in Orca gewählte Kombination je Drucker. Zugangscodes derselben Datei bleiben unberührt und werden nie herausgegeben.
const md5 = (t) => crypto.createHash('md5').update(t).digest('hex').toUpperCase();
function confTeile(dir) {
  const file = path.join(dir, 'OrcaSlicer.conf'); const raw = fs.readFileSync(file, 'utf8'); const t = raw.replace(/\r\n/g, '\n'); const end = t.lastIndexOf('}') + 1;
  return { file, raw, text: t.slice(0, end), rest: t.slice(end), crlf: raw.includes('\r\n') };
}
const platz = (i) => (i ? `filament_${String(i).padStart(2, '0')}` : 'filament');

const innerhalb = (ordner, datei) => { const r = path.relative(path.resolve(ordner), path.resolve(datei)); return !!r && !path.isAbsolute(r) && r.split(path.sep)[0] !== '..'; };

class OrcaStore {
  constructor({ dir, backupDir, confDir, schema }) {
    this.dir = dir; this.backupDir = backupDir; this.confDir = confDir || backupDir; this.schema = schema.kinds; this.warnings = [];
  }

  load() {
    this.warnings = [];
    this.conf = readConf(this.dir);
    this.userId = this.conf.folder || 'default';
    if (path.basename(this.userId) !== this.userId) throw new Error('Unerwarteter Profilordner in OrcaSlicer.conf');
    this.userDir = path.join(this.dir, 'user', this.userId);
    this.vendors = [];
    this.own = { machine: new Map(), process: new Map(), filament: new Map() };
    const sys = path.join(this.dir, 'system');
    for (const f of fs.readdirSync(sys).filter((x) => x.endsWith('.opc')).sort()) {
      try {
        const v = parseOpc(fs.readFileSync(path.join(sys, f)));
        for (const k of KINDS) v[k] = new Map(v[k].map((e) => [e.name, e]));
        this.vendors.push(v);
      } catch (e) { this.warnings.push(`${f}: ${e.message}`); }
    }
    if (!this.vendors.length) this.warnings.push('Keine lesbaren Systemprofile gefunden. Orca-Buddy braucht OrcaSlicer 2.5 oder neuer.');
    for (const kind of KINDS) {
      const d = path.join(this.userDir, kind);
      for (const sub of [d, path.join(d, 'base')]) {
        if (!fs.existsSync(sub)) continue;
        for (const f of fs.readdirSync(sub).filter((x) => x.endsWith('.json'))) {
          const file = path.join(sub, f);
          try {
            const raw = fs.readFileSync(file, 'utf8');
            const json = JSON.parse(raw);
            const name = json.name || f.slice(0, -5);
            this.own[kind].set(name, { name, file, json, raw });
          } catch (e) { this.warnings.push(`${f}: nicht lesbar (${e.message})`); }
        }
      }
    }
    this.cache = new Map();
    return this;
  }

  findSystem(kind, name, prefer) {
    const order = [...this.vendors].sort((a, b) => rank(a) - rank(b));
    function rank(v) { return v === prefer ? 0 : v.vendor === 'OrcaFilamentLibrary' ? 2 : 1; }
    for (const v of order) {
      const e = v[kind].get(name) || [...v[kind].values()].find((x) => x.renamedFrom.includes(name));
      if (e) return { entry: e, vendor: v };
    }
    return null;
  }

  // Liefert alle wirksamen Werte samt Herkunft: { chain, values: { key: { value, from } } }
  resolveSystem(kind, name, prefer, seen = new Set()) {
    const hit = this.findSystem(kind, name, prefer);
    if (!hit || seen.has(hit.entry)) return { chain: [{ name, missing: true }], values: {} };
    const ck = `${hit.vendor.vendor}|${kind}|${hit.entry.name}`;
    if (this.cache.has(ck)) return this.cache.get(ck);
    const next = new Set(seen).add(hit.entry);
    const { entry, vendor } = hit;
    const parent = entry.inherits ? this.resolveSystem(kind, entry.inherits, vendor, next) : { chain: [], values: {} };
    const values = { ...parent.values };
    for (const inc of entry.includes) Object.assign(values, this.resolveSystem(kind, inc, vendor, next).values);
    for (const [k, v] of Object.entries(entry.values)) values[k] = { value: this.fillNil(kind, k, v, values[k]?.value), from: entry.name };
    const out = { chain: [{ name: entry.name, vendor: vendor.vendor }, ...parent.chain], values };
    this.cache.set(ck, out);
    return out;
  }

  // „nil“ heißt bei Überschreibungen „Wert vom Drucker“, sonst „diesen Eintrag erben“.
  fillNil(kind, key, value, inherited) {
    if (!Array.isArray(value) || !value.includes('nil') || this.schema[kind][key]?.nullable || !Array.isArray(inherited)) return value;
    return value.map((v, i) => (v === 'nil' ? inherited[i] ?? inherited[0] : v));
  }

  resolve(kind, name) {
    const own = this.own[kind]?.get(name);
    if (!own) { const r = this.resolveSystem(kind, name); return { ...r, own: {}, inherited: r.values, user: false }; }
    const inh = own.json.inherits || '';
    const parent = inh ? this.resolveSystem(kind, inh) : { chain: [], values: {} };
    const values = { ...parent.values }; const ownVals = {};
    for (const [k, v] of Object.entries(own.json)) {
      if (META.has(k)) continue;
      ownVals[k] = v;
      values[k] = { value: this.fillNil(kind, k, v, parent.values[k]?.value), from: name };
    }
    return { chain: [{ name, user: true }, ...parent.chain], values, own: ownVals, inherited: parent.values, user: true };
  }

  value(kind, name, key) { return this.resolve(kind, name).values[key]?.value; }

  exists(kind, name) { return this.own[kind].has(name) || !!this.findSystem(kind, name); }

  compatible(kind, name, printer) {
    if (!printer || kind === 'machine') return true;
    const list = this.value(kind, name, 'compatible_printers');
    if (!Array.isArray(list) || !list.length) return true;
    return list.includes(printer) || (this.own.machine.has(printer) && list.includes(this.own.machine.get(printer).json.inherits));
  }

  // Drucker: eigene Profile, alle Düsengrößen der Modelle, auf denen sie beruhen, und was in Orca eingerichtet ist.
  printers() {
    const out = []; const models = new Set();
    for (const p of this.own.machine.values()) {
      const r = this.resolve('machine', p.name);
      const model = String(r.values.printer_model?.value || p.json.inherits || p.name);
      models.add(model);
      out.push({ name: p.name, user: true, base: p.json.inherits || '', model, nozzle: String([].concat(r.values.nozzle_diameter?.value ?? '')[0] ?? '') });
    }
    const active = this.conf.machine && this.findSystem('machine', this.conf.machine);
    if (active) models.add(String(this.value('machine', active.entry.name, 'printer_model') || ''));
    for (const v of this.vendors) for (const e of v.machine.values()) {
      if (!e.instantiation) continue;
      const r = this.resolveSystem('machine', e.name, v);
      const model = String(r.values.printer_model?.value || '');
      const nozzle = String([].concat(r.values.nozzle_diameter?.value ?? '')[0] ?? '');
      if (models.has(model) || this.conf.models.some((m) => m.model === model && m.vendor === v.vendor && m.nozzles.includes(Number(nozzle)))) out.push({ name: e.name, user: false, base: '', model, nozzle });
    }
    return out.sort((a, b) => a.model.localeCompare(b.model) || a.nozzle.localeCompare(b.nozzle) || b.user - a.user || a.name.localeCompare(b.name));
  }

  list(kind, printer) {
    if (kind === 'machine') return this.printers();
    const out = [];
    for (const p of this.own[kind].values()) {
      out.push({ name: p.name, user: true, base: p.json.inherits || '', count: Object.keys(this.resolve(kind, p.name).own).length, compatible: this.compatible(kind, p.name, printer) });
    }
    for (const v of this.vendors) for (const e of v[kind].values()) {
      if (e.instantiation && this.compatible(kind, e.name, printer)) {
        // Allgemeine Bibliotheksprofile nur zeigen, wenn es kein Profil des Herstellers mit gleichem Namen gibt
        out.push({ name: e.name, user: false, base: e.inherits, vendor: v.vendor, compatible: true });
      }
    }
    return out.sort((a, b) => b.user - a.user || a.name.localeCompare(b.name, 'de'));
  }

  get(kind, name) {
    const r = this.resolve(kind, name);
    if (r.chain[0]?.missing) throw new Error(`Profil „${name}“ gibt es nicht`);
    return { kind, name, ...r };
  }

  // Was Orca beim nächsten Start vorwählt: { maschine, prozess, filamente }
  auswahl() {
    const j = JSON.parse(confTeile(this.dir).text); const maschine = j.presets?.machine || ''; const e = (j.orca_presets || []).find((x) => x.machine === maschine) || {}; const filamente = [];
    for (let i = 0; i < 64 && typeof e[platz(i)] === 'string' && e[platz(i)]; i++) filamente.push(e[platz(i)]);
    return { maschine, prozess: e.process || '', filamente, bekannt: (j.orca_presets || []).map((x) => x.machine) };
  }
  // farben: je Filamentplatz #RRGGBB oder leer (= Farbe in Orca lassen)
  vorwaehlen({ maschine, prozess, filamente }, farben = []) {
    for (const [k, n] of [['machine', maschine], ['process', prozess], ...filamente.map((f) => ['filament', f])]) {
      if (!this.exists(k, n)) throw new Error(`Das Profil „${n}“ gibt es nicht mehr`);
      if (!this.compatible(k, n, maschine)) throw new Error(`„${n}“ passt laut Orca nicht zum Drucker „${maschine}“`);
    }
    const c = confTeile(this.dir); const j = JSON.parse(c.text);
    // Nur schreiben, wenn wir die Datei Zeichen für Zeichen so wiedergeben können, wie Orca sie angelegt hat
    if (JSON.stringify(j, null, '\t') !== c.text || c.rest !== `\n# MD5 checksum ${md5(c.text)}\n`) throw new Error('OrcaSlicer.conf ist anders aufgebaut als erwartet. Orca-Buddy ändert sie deshalb nicht. Starte Orca einmal, schließe es und versuche es noch einmal.');
    (j.presets ??= {}).machine = maschine; j.orca_presets ??= []; let e = j.orca_presets.find((x) => x.machine === maschine); if (!e) j.orca_presets.push(e = { machine: maschine });
    let alt = 0; while (e[platz(alt)]) alt++;
    e.process = prozess; const neueFarbe = filamente.map((f, i) => (e[platz(i)] === f ? '' : farben[i])); filamente.forEach((f, i) => { e[platz(i)] = f; }); // gleiche Spule behält ihre Farbe aus Orca
    const n = Math.max(alt, filamente.length); let andereFarbe = false;
    for (const k of ['filament_colors', 'filament_multi_colors']) { const l = String(e[k] || '').split(','); while (l.length < n) l.push(''); l.length = n; e[k] = l.map((x, i) => { const neu = neueFarbe[i] || x || '#26A69A'; if (neu.toUpperCase() !== x.toUpperCase()) andereFarbe = true; return neu; }).join(','); }
    // Mehr Plätze als bisher: Spülmengen und Mischlisten passen nicht mehr, Orca legt sie neu an
    if (n > alt) for (const k of Object.keys(e)) if (/^(flush_volumes|filament_is_mixed|filament_mixed|filament_color_types)/.test(k)) delete e[k];
    e = Object.fromEntries(Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1))); j.orca_presets = j.orca_presets.map((x) => (x.machine === maschine ? e : x));
    const text = JSON.stringify(j, null, '\t'); let out = `${text}\n# MD5 checksum ${md5(text)}\n`; if (c.crlf) out = out.replace(/\n/g, '\r\n');
    fs.mkdirSync(this.confDir, { recursive: true }); fs.writeFileSync(path.join(this.confDir, 'OrcaSlicer.conf.vorher'), c.raw); // enthält Zugangscodes, deshalb nur eine einzige Kopie und nie im gewählten Sicherungsordner
    writeAtomic(c.file, out); this.conf = readConf(this.dir); return { andereFarbe };
  }

  check(kind, changes) {
    const out = {};
    for (const [key, raw] of Object.entries(changes)) {
      const def = this.schema[kind]?.[key];
      if (!def || META.has(key)) throw new Error(`Die Einstellung „${key}“ gibt es hier nicht`);
      out[key] = raw === null ? null : normalize(def, raw);
    }
    return out;
  }

  // Sichert die betroffenen Dateien in einen Ordner mit Zeitstempel. files: absolute Pfade.
  backup(files, note) {
    // Zwei Sicherungen in derselben Millisekunde dürfen sich nicht überschreiben
    fs.mkdirSync(this.backupDir, { recursive: true });
    let id = stamp(); while (fs.existsSync(path.join(this.backupDir, id))) id = stamp();
    const dir = path.join(this.backupDir, id); fs.mkdirSync(dir);
    const items = files.map((f, i) => {
      const there = fs.existsSync(f);
      if (there) fs.copyFileSync(f, path.join(dir, String(i)));
      return { file: f, there };
    });
    fs.writeFileSync(path.join(dir, 'inhalt.json'), JSON.stringify({ id, date: new Date().toISOString(), note, items }, null, 1));
    return id;
  }

  backups() {
    if (!fs.existsSync(this.backupDir)) return [];
    return fs.readdirSync(this.backupDir).filter((d) => !d.endsWith('.teil')).sort().reverse().flatMap((d) => {
      try { const j = JSON.parse(fs.readFileSync(path.join(this.backupDir, d, 'inhalt.json'), 'utf8')); return [{ id: d, date: j.date, note: j.note, files: j.items.length }]; } catch { return []; }
    });
  }

  // ordner: nur dorthin wird zurückgeschrieben. Ein Sicherungsordner in der Cloud kann Fremdes enthalten.
  restore(id, ordner) {
    if (path.basename(id) !== id) throw new Error('Ungültige Sicherung');
    const dir = path.join(this.backupDir, id);
    const { items, note } = JSON.parse(fs.readFileSync(path.join(dir, 'inhalt.json'), 'utf8'));
    if (ordner && !items.every((i) => ordner.some((o) => innerhalb(o, i.file)))) throw new Error('Diese Sicherung gehört zu einem anderen Ordner oder Rechner. Orca-Buddy schreibt sie deshalb nicht zurück.');
    this.backup(items.map((i) => i.file), `Stand vor dem Zurückholen von: ${note}`);
    items.forEach((it, i) => {
      if (it.there) {
        let data = fs.readFileSync(path.join(dir, String(i)));
        // Der alte Stand soll auch in der Orca-Cloud wieder gelten
        if (it.file.endsWith('.info')) data = Buffer.from(markInfo(data.toString('utf8'), 'update'));
        writeAtomic(it.file, data);
      } else if (it.file.endsWith('.info') && fs.existsSync(it.file) && /^setting_id[ \t]*=[ \t]*\S+/m.test(fs.readFileSync(it.file, 'utf8'))) {
        // Inzwischen in der Orca-Cloud: dort auch löschen lassen, sonst kommt das Profil zurück
        writeAtomic(it.file, markInfo(fs.readFileSync(it.file, 'utf8'), 'delete', true));
      } else fs.rmSync(it.file, { force: true });
    });
    this.load();
  }

  serialize(json, raw) {
    const sorted = Object.fromEntries(Object.keys(json).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, json[k]]));
    const eol = raw === undefined ? (process.platform === 'win32' ? '\r\n' : '\n') : raw.includes('\r\n') ? '\r\n' : '\n';
    return (JSON.stringify(sorted, null, '\t') + '\n').replace(/\n/g, eol);
  }

  // changes: [{ kind, name, values: { key: neuer Wert | null = zurück zur Vorlage } }]
  apply(changes, note) {
    const jobs = changes.map(({ kind, name, values }) => {
      const p = this.own[kind]?.get(name);
      if (!p) throw new Error(`„${name}“ ist eine Orca-Vorlage und lässt sich nicht ändern. Lege zuerst ein eigenes Profil davon an.`);
      if (fs.readFileSync(p.file, 'utf8') !== p.raw) throw new Error(`„${name}“ wurde inzwischen außerhalb von Orca-Buddy geändert. Bitte neu laden und noch einmal prüfen.`);
      const json = { ...p.json }; const { inherited } = this.resolve(kind, name);
      for (const [k, v] of Object.entries(this.check(kind, values))) {
        if (v === null || (inherited[k] && same(v, inherited[k].value))) {
          if (v === null && !p.json.inherits) throw new Error(`„${name}“ hat keine Vorlage, auf die „${k}“ zurückfallen könnte`);
          delete json[k];
        } else json[k] = v;
      }
      return { file: p.file, info: p.file.replace(/\.json$/, '.info'), text: this.serialize(json, p.raw) };
    });
    const id = this.backup(jobs.flatMap((j) => [j.file, j.info]), note || `Geändert: ${changes.map((c) => c.name).join(', ')}`);
    for (const j of jobs) {
      writeAtomic(j.file, j.text);
      if (fs.existsSync(j.info)) writeAtomic(j.info, markInfo(fs.readFileSync(j.info, 'utf8'), 'update'));
    }
    this.load();
    return id;
  }

  // Neues eigenes Profil aus einer Vorlage oder als Kopie eines eigenen Profils
  create(kind, name, from) {
    name = String(name).trim();
    if (!name) throw new Error('Bitte einen Namen eingeben');
    if (BAD_CHARS.test(name) || /[. ]$/.test(name)) throw new Error('Der Name darf diese Zeichen nicht enthalten: < > [ ] : / \\ | ? * " und nicht mit einem Punkt enden');
    if (this.exists(kind, name)) throw new Error(`Den Namen „${name}“ gibt es schon`);
    const src = this.own[kind].get(from);
    let json;
    if (src) json = { ...src.json };
    else {
      const hit = this.findSystem(kind, from);
      if (!hit) throw new Error(`Vorlage „${from}“ nicht gefunden`);
      json = { from: 'User', inherits: hit.entry.name, version: hit.vendor.version };
    }
    json.name = name;
    json[ID_KEY[kind]] = kind === 'filament' ? [name] : name;
    const dir = src ? path.dirname(src.file) : path.join(this.userDir, kind);
    const file = path.join(dir, `${name}.json`);
    if (fs.existsSync(file)) throw new Error(`Die Datei „${name}.json“ gibt es schon`);
    this.backup([file, file.replace(/\.json$/, '.info')], `Neu angelegt: ${name}`);
    fs.mkdirSync(dir, { recursive: true });
    writeAtomic(file, this.serialize(json)); // ohne .info: Orca legt sie beim Start selbst an und meldet das Profil in der Cloud an
    this.load();
  }

  // So löscht auch Orca selbst: Profil weg, .info bleibt mit „delete“ für den Cloud-Abgleich stehen.
  remove(kind, name) {
    const p = this.own[kind]?.get(name);
    if (!p) throw new Error('Nur eigene Profile lassen sich löschen');
    const info = p.file.replace(/\.json$/, '.info');
    this.backup([p.file, info], `Gelöscht: ${name}`);
    fs.rmSync(p.file);
    if (fs.existsSync(info)) {
      const t = fs.readFileSync(info, 'utf8');
      if (/^setting_id\s*=\s*\S+/m.test(t)) writeAtomic(info, markInfo(t, 'delete', true)); else fs.rmSync(info);
    }
    this.load();
  }
}

// Setzt die Merkung für den Cloud-Abgleich, ohne eine bereits offene zu überschreiben.
function markInfo(text, state, force = false) {
  if (!/^setting_id[ \t]*=[ \t]*\S+/m.test(text)) return text;
  return text.replace(/^(sync_info[ \t]*=)[ \t]*([^\r\n]*)/m, (all, k, cur) => (cur.trim() && !force ? all : `${k} ${state}`));
}

module.exports = { innerhalb, OrcaStore, markInfo, writeAtomic, META, KINDS };
