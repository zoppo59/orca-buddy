'use strict';
// Erfundene Orca-Daten, Filamentdatenbank und ein nachgebauter Drucker, zum Ausprobieren und für Screenshots.
// Aufruf: node tools/beispieldaten.js <leerer Ordner> [Vorschaubild.png]
// Danach: ORCABUDDY_HOME=<Ordner>/app npm start. Der Drucker antwortet, solange dieses Programm läuft.
const fs = require('node:fs'); const path = require('node:path');
const { welt, dreimf, schema } = require('../test/helfer'); const { moonraker, gcode, job } = require('../test/moonraker');
const { OrcaStore } = require('../src/core/orca'); const { FilamentDb } = require('../src/core/filamentdb'); const { Werkstatt } = require('../src/core/werkstatt');

const ziel = path.resolve(process.argv[2] || ''); if (!process.argv[2] || (fs.existsSync(ziel) && fs.readdirSync(ziel).length)) { console.error('Bitte einen leeren oder neuen Ordner angeben'); process.exit(1); }
const F = [ // Profil, Farbe, Typ, Düse, Bett, Fluss, PA, Volumen, Bestand, Sterne, Notiz
  ['Nordfil PLA Signalrot', '#C62828', 'PLA', 215, 60, 0.98, 0.034, 18, 'g', 4, 'Sehr saubere Oberseiten'], ['Nordfil PLA Ozeanblau', '#1565C0', 'PLA', 215, 60, 0.975, 0.036, 18, 'g', 3, ''],
  ['Nordfil PLA Schneeweiß', '#F4F4F0', 'PLA', 210, 60, 0.99, 0.032, 16, 'y', 3, 'Neigt leicht zum Fädenziehen'], ['Nordfil PLA Matt Salbei', '#8AA68A', 'PLA', 220, 60, 1.01, 0.04, 14, 'g', 4, 'Schöne matte Fläche'],
  ['Beispiel PETG Anthrazit', '#37474F', 'PETG', 245, 75, 0.95, 0.052, 12, 'g', 4, 'Für Teile draußen'], ['Beispiel PETG Orange', '#EF6C00', 'PETG', 240, 75, 0.96, 0.05, 12, 'r', 2, 'Vor dem Druck trocknen'],
  ['Beispiel PETG Transparent', '#B8DDE6', 'PETG', 250, 80, 0.94, 0.055, 10, 'g', 3, ''], ['Beispiel TPU Schwarz', '#212121', 'TPU', 228, 45, 1.03, 0.08, 4, 'g', 3, 'Langsam drucken, weich'],
];
(async () => {
  fs.mkdirSync(ziel, { recursive: true }); const w = welt(); const orca = path.join(ziel, 'OrcaSlicer'); const db = path.join(ziel, 'Filamentdatenbank'); const app = path.join(ziel, 'app');
  fs.cpSync(w.dir, orca, { recursive: true }); w.end(); const u = path.join(orca, 'user', 'default'); for (const k of ['process', 'filament']) for (const f of fs.readdirSync(path.join(u, k))) fs.rmSync(path.join(u, k, f));
  const put = (k, name, id, o) => fs.writeFileSync(path.join(u, k, `${name}.json`), `${JSON.stringify({ from: 'User', name, [id]: k === 'filament' ? [name] : name, version: '1.0.0', ...o }, null, '\t')}\n`);
  for (const [n, farbe, typ, t, b, fl, pa, vol] of F) put('filament', n, 'filament_settings_id', { inherits: 'PLA', filament_type: [typ], default_filament_colour: [farbe], nozzle_temperature: [`${t}`], nozzle_temperature_initial_layer: [`${t + 5}`], textured_plate_temp: [`${b}`], textured_plate_temp_initial_layer: [`${b}`], filament_flow_ratio: [`${fl}`], enable_pressure_advance: ['1'], pressure_advance: [`${pa}`], filament_max_volumetric_speed: [`${vol}`] });
  put('process', '0,20 mm Alltag', 'print_settings_id', { inherits: 'Standard', wall_loops: '3', sparse_infill_density: '15%', sparse_infill_pattern: 'gyroid', outer_wall_speed: '120', seam_position: 'aligned' });
  put('process', '0,12 mm Fein', 'print_settings_id', { inherits: 'Standard', layer_height: '0.12', wall_loops: '3', top_shell_layers: '7', outer_wall_speed: '80', ironing_type: 'top' });
  put('process', '0,24 mm Stabil', 'print_settings_id', { inherits: 'Standard', layer_height: '0.24', wall_loops: '5', sparse_infill_density: '35%', outer_wall_speed: '100' });
  put('machine', 'Mein Beispieldrucker 0.4', 'printer_settings_id', { inherits: 'Drucker 0.4' });
  const conf = path.join(orca, 'OrcaSlicer.conf'); fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace('"machine":"Drucker 0.4"', '"machine":"Mein Beispieldrucker 0.4"'));
  dreimf(path.join(ziel, 'Garderobe.3mf'));

  fs.mkdirSync(db); const s = new OrcaStore({ dir: orca, backupDir: path.join(app, 'Sicherungen'), schema }).load(); const d = new FilamentDb(db, s, path.join(__dirname, '..', 'data')).load();
  d.adopt(F.map(([key, farbe, typ, , , , , , bestand, sterne, notiz]) => ({ key, name: key, hersteller: key.split(' ')[0], sorte: typ, farbe, bestand, sterne, notiz, stand: 'kalibriert' }))); d.save();
  const ws = new Werkstatt(db); const alt = new Date(Date.now() - 60 * 864e5).toISOString(); const REST = [820, 640, 260, 910, 700, 60, 480, 390];
  F.forEach(([n], i) => ws.spuleAnlegen(n, { voll: 1000, rest: REST[i], preis: 18 + i, ort: i < 4 ? 'Regal oben' : 'Trockenbox', warnung: 150 })); ws.aendern((x) => { for (const sp of x.spulen) sp.angelegt = alt; });

  const T = ['Garderobenhaken', 'Pflanzenschild', 'Kabelhalter', 'Schubladengriff', 'Lampenschirm', 'Blumentopf', 'Wandhalter', 'Dichtring', 'Stifthalter', 'Vogelhaus']; const jetzt = Date.now() / 1000; const jobs = []; const dateien = {};
  const png = process.argv[3] && fs.readFileSync(process.argv[3]).toString('base64'); const bild = (t) => (png ? t.replace(/; thumbnail begin[\s\S]*?; thumbnail end/, `; thumbnail begin 300x300 ${png.length}\n${png.match(/.{1,78}/g).map((z) => `; ${z}`).join('\n')}\n; thumbnail end`) : t);
  for (let i = 0; i < 24; i++) {
    const n = `${T[i % 10]}${i > 9 ? ` ${Math.floor(i / 10) + 1}` : ''}.gcode`; const k = i % 8; const start = jetzt - (i ? i * 31000 + 9000 : 2200); const g = [4 + (i * 7) % 23, 0];
    dateien[n] = { modified: start - 60, text: bild(gcode({ namen: [F[k][0], F[(k + 1) % 8][0]], g, mm: g.map((x) => x * 330) }).replace('#FF0000;#00FF00', `${F[k][1]};${F[(k + 1) % 8][1]}`).replace('PLA;PETG', `${F[k][2]};${F[(k + 1) % 8][2]}`).replace('Mein Prozess', '0,20 mm Alltag').replace('Drucker 0.4', 'Mein Beispieldrucker 0.4')) };
    if (i) jobs.push(job(100 - i, { filename: n, start_time: start, end_time: start + 3000 + i * 260, print_duration: 2900 + i * 260, filament_used: g[0] * 330, status: i === 5 ? 'cancelled' : 'completed' }));
  }
  const m = await moonraker({ jobs, dateien, druckt: true, stunden: 214 });
  fs.mkdirSync(app, { recursive: true }); fs.writeFileSync(path.join(app, 'einstellungen.json'), JSON.stringify({ orcaDir: orca, dbDir: db, adressen: { Drucker: m.url }, printer: 'Mein Beispieldrucker 0.4', mode: 'code' }));
  console.log(`Fertig. Start mit: ORCABUDDY_HOME="${app}" npm start\nDrucker: ${m.url} (Strg+C beendet ihn)`);
})();
