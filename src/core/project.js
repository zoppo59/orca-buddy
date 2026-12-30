'use strict';
// Orca-Projekte (.3mf): Einstellungen fürs ganze Projekt und je Objekt.
const fs = require('node:fs');
const path = require('node:path');
const zip = require('./zip');
const { normalize, same } = require('./values');
const { writeAtomic } = require('./orca');

const MODEL = 'Metadata/model_settings.config';
const PROJECT = 'Metadata/project_settings.config';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '&#10;');
const NAMED = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" };
const unesc = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (a, d, h, n) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : NAMED[n] ?? a));

// Nur der Kopf eines Objekts: alles vor dem ersten <part>
function eachObject(xml, fn) {
  return xml.replace(/(<object\b[^>]*\bid="(\d+)"[^>]*>)([\s\S]*?)(<\/object>)/g, (all, open, id, body, close) => {
    const i = body.search(/<part\b/); const head = i < 0 ? body : body.slice(0, i); const rest = i < 0 ? '' : body.slice(i);
    return open + fn(id, head, rest) + rest + close;
  });
}
const META = /[ \t]*<metadata\b[^>]*\bkey="([^"]*)"[^>]*\bvalue="([^"]*)"[^>]*\/>[ \t]*\r?\n?/g;

class Project {
  constructor(file, schema) {
    this.file = file; this.schema = schema.kinds.process;
    this.entries = zip.openZip(fs.readFileSync(file));
    const m = zip.read(this.entries, MODEL); const p = zip.read(this.entries, PROJECT);
    if (!m || !p) throw new Error('In dieser 3MF-Datei stecken keine Orca-Einstellungen. Speichere sie einmal in Orca als Projekt.');
    this.xml = m.toString('utf8'); this.settings = JSON.parse(p.toString('utf8'));
  }

  view() {
    const objects = [];
    eachObject(this.xml, (id, head, rest) => {
      const o = { id, name: `Objekt ${id}`, extruder: '', values: {}, parts: (rest.match(/<part\b/g) || []).length };
      for (const [, k, v] of head.matchAll(META)) {
        if (k === 'name') o.name = unesc(v); else if (k === 'extruder') o.extruder = v;
        else if (this.schema[k]) o.values[k] = unesc(v);
      }
      objects.push(o); return head;
    });
    const s = this.settings; const process = {};
    for (const k of Object.keys(this.schema)) if (s[k] !== undefined) process[k] = s[k];
    return { file: this.file, name: path.basename(this.file), objects, process, changed: this.changedKeys(),
      presets: { process: s.print_settings_id || '', machine: s.printer_settings_id || '', filament: [].concat(s.filament_settings_id || []) } };
  }

  changedKeys() { return String(this.settings.different_settings_to_system?.[0] || '').split(';').filter(Boolean); }

  // changes: [{ object: id | null, values: { key: Wert | null } }]; null als Wert heißt: Objekt-Einstellung entfernen
  apply(changes) {
    let xml = this.xml; const settings = structuredClone(this.settings);
    for (const { object, values } of changes) {
      const clean = {};
      for (const [k, v] of Object.entries(values)) {
        const def = this.schema[k];
        if (!def || (object && !def.object)) throw new Error(`„${def?.label || k}“ lässt sich ${object ? 'nicht je Objekt' : 'hier nicht'} einstellen`);
        clean[k] = v === null ? null : normalize(def, v);
      }
      if (!object) {
        const diff = new Set(String(settings.different_settings_to_system?.[0] || '').split(';').filter(Boolean));
        for (const [k, v] of Object.entries(clean)) {
          if (v === null) throw new Error('Projektwerte brauchen immer einen Wert');
          if (settings[k] !== undefined && same(settings[k], v)) continue;
          settings[k] = v; diff.add(k);
        }
        const d = [...(settings.different_settings_to_system || [])];
        d[0] = [...diff].join(';'); settings.different_settings_to_system = d;
        continue;
      }
      let found = false;
      xml = eachObject(xml, (id, head) => {
        if (id !== String(object)) return head;
        found = true;
        let h = head.replace(META, (all, k) => (k in clean ? '' : all));
        const add = Object.entries(clean).filter(([, v]) => v !== null).map(([k, v]) => `    <metadata key="${k}" value="${esc(Array.isArray(v) ? v.join(',') : v)}"/>\n`).join('');
        const nl = h.lastIndexOf('\n') + 1; // vor der Einrückung des nächsten Tags einfügen
        return h.slice(0, nl) + add + h.slice(nl);
      });
      if (!found) throw new Error(`Objekt ${object} gibt es im Projekt nicht`);
    }
    this.xml = xml; this.settings = settings;
  }

  // Das Original bleibt unberührt: gespeichert wird daneben als „… (Orca-Buddy).3mf“.
  save() {
    zip.replace(this.entries, MODEL, Buffer.from(this.xml, 'utf8'));
    zip.replace(this.entries, PROJECT, Buffer.from(JSON.stringify(this.settings, null, 4), 'utf8'));
    const { dir, name } = path.parse(this.file);
    let target = this.file;
    if (!/ \(Orca-Buddy( \d+)?\)$/.test(name)) {
      target = path.join(dir, `${name} (Orca-Buddy).3mf`);
      for (let i = 2; fs.existsSync(target); i++) target = path.join(dir, `${name} (Orca-Buddy ${i}).3mf`);
    }
    writeAtomic(target, zip.writeZip(this.entries));
    this.file = target;
    return target;
  }
}
module.exports = { Project, MODEL, PROJECT, META, eachObject, unesc };
