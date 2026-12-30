'use strict';
// Fremde Profile aus einer 3MF-Datei entfernen, zum Beispiel nach dem Herunterladen von einer Modellplattform.
// Fehlt project_settings.config, übernimmt Orca nur die Modelle und behält die gerade gewählten eigenen Profile
// (Plater.cpp, skip_project_config). Das Original bleibt unberührt.
const fs = require('node:fs'); const path = require('node:path');
const zip = require('./zip'); const { MODEL, PROJECT, META, eachObject, unesc } = require('./project'); const { writeAtomic } = require('./orca');

const WEG = /^Metadata\/(project_settings\.config|print_profile\.config|(print_setting|process_settings|filament_settings|machine_settings)_[^/]*|slice_info\.config|filament_sequence\.json|custom_gcode_per_layer\.xml|_rels\/model_settings\.config\.rels|[^/]*\.gcode(\.md5)?|plate_\d+\.json)$/i;
const SCHICHTEN = /^Metadata\/(layer_config_ranges\.xml|layer_heights_profile\.txt)$/i;
// „Veröffentlichte“ 3MF-Dateien tragen Einstellungen im Kopf der Modelldatei
const VEROEFFENTLICHT = /[ \t]*<metadata\b[^>]*\bname="orca_published[^"]*"[^>]*?(?:\/>|>[\s\S]*?<\/metadata>)[ \t]*\r?\n?/g;
const KOPF = '3D/3dmodel.model';
const eintragName = (e) => e.name.replace(/\\/g, '/').replace(/^\//, '');

// Werte an Objekten und normalen Teilen entfernen. Modifikatoren und Stützblocker bestehen aus ihren Werten, sie bleiben.
function objektwerte(xml, schema) {
  let n = 0; const ohne = (t) => t.replace(META, (a, k) => { if (!schema[k] || k === 'extruder') return a; n++; return ''; });
  let modifikatoren = 0; let objekte = 0;
  const out = eachObject(xml, (id, head) => { objekte++; return ohne(head); }).replace(/<part\b[^>]*>[\s\S]*?<\/part>/g, (t) => { const art = t.match(/\bsubtype="([^"]*)"/)?.[1]; if (art && art !== 'normal_part') { modifikatoren++; return t; } return ohne(t); });
  return { xml: out, n, modifikatoren, objekte };
}
function kopfTeilen(buf) { const i = buf.indexOf('<resources'); return i < 0 ? [buf.toString('utf8'), Buffer.alloc(0)] : [buf.subarray(0, i).toString('utf8'), buf.subarray(i)]; }

function laden(file) { return zip.openZip(fs.readFileSync(file)); }
function untersuchen(file, schema) {
  const entries = laden(file); if (!zip.read(entries, KOPF)) throw new Error('In dieser Datei steckt kein 3MF-Modell');
  let s = {}; try { s = JSON.parse(zip.read(entries, PROJECT)?.toString('utf8') || '{}'); } catch { /* unlesbar, wird trotzdem entfernt */ }
  const xml = zip.read(entries, MODEL)?.toString('utf8') || ''; const o = objektwerte(xml, schema.kinds.process); const [kopf] = kopfTeilen(zip.read(entries, KOPF));
  const liste = (v) => [...new Set([].concat(v || []).map(String).filter(Boolean))]; const app = kopf.match(/<metadata\b[^>]*\bname="Application"[^>]*>([^<]*)</)?.[1]; const weg = entries.filter((e) => WEG.test(eintragName(e)));
  return { datei: file, name: path.basename(file), programm: app ? unesc(app).slice(0, 60) : '', profile: weg.length > 0 || /\bname="orca_published/.test(kopf),
    drucker: String(s.printer_settings_id || ''), prozess: String(s.print_settings_id || ''), filamente: liste(s.filament_settings_id), farben: liste(s.filament_colour).length,
    objekte: o.objekte, werte: o.n, modifikatoren: o.modifikatoren, schichten: entries.some((e) => SCHICHTEN.test(eintragName(e)) && e.size > 0), platten: (xml.match(/<plate>/g) || []).length, gcode: weg.some((e) => /\.gcode$/i.test(e.name)) };
}
// → Pfad der neuen Datei
function bereinigen(file, schema, { werte = true } = {}) {
  let entries = laden(file); const vorher = entries.length;
  entries = entries.filter((e) => { const n = eintragName(e); return !WEG.test(n) && !(werte && SCHICHTEN.test(n)); }); let geaendert = entries.length !== vorher;
  const m = zip.read(entries, MODEL);
  if (m) { const alt = m.toString('utf8'); let neu = werte ? objektwerte(alt, schema.kinds.process).xml : alt; neu = neu.replace(/(<metadata\b[^>]*\bkey="(?:gcode_file|pattern_bbox_file)"[^>]*\bvalue=")[^"]*"/g, '$1"'); if (neu !== alt) { zip.replace(entries, MODEL, Buffer.from(neu, 'utf8')); geaendert = true; } }
  const k = zip.read(entries, KOPF); if (!k) throw new Error('In dieser Datei steckt kein 3MF-Modell'); const [kopf, rest] = kopfTeilen(k); const ohne = kopf.replace(VEROEFFENTLICHT, '');
  if (ohne !== kopf) { zip.replace(entries, KOPF, Buffer.concat([Buffer.from(ohne, 'utf8'), rest])); geaendert = true; }
  if (!geaendert) throw new Error('In dieser Datei stecken keine Profile oder Werte, die Orca übernehmen würde. Du kannst sie direkt öffnen.');
  const { dir, name } = path.parse(file); let ziel = path.join(dir, `${name} (ohne Profile).3mf`); for (let i = 2; fs.existsSync(ziel); i++) ziel = path.join(dir, `${name} (ohne Profile ${i}).3mf`);
  writeAtomic(ziel, zip.writeZip(entries)); return ziel;
}
module.exports = { untersuchen, bereinigen };
