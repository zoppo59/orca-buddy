'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { welt } = require('./helfer'); const { moonraker, gcode, job } = require('./moonraker'); const { OrcaStore } = require('../src/core/orca');
const { Drucker, adressen, parseGcode } = require('../src/core/drucker'); const { details } = require('../src/core/details'); const { Waechter } = require('../src/core/waechter'); const { Werkstatt } = require('../src/core/werkstatt'); const { etiketten } = require('../src/core/etiketten'); const { runTool, alsInhalt } = require('../src/core/tools');

test('Drucker: Status, Filamentfächer und Verlauf, nur Leseanfragen', async (t) => {
  const jobs = Array.from({ length: 230 }, (_, i) => job(i + 1)); jobs.push(job(999, { status: 'in_progress' }));
  const m = await moonraker({ jobs, dateien: { 'Haken.gcode': { modified: 1, text: gcode() } }, druckt: true }); t.after(m.end);
  const d = new Drucker({ kandidaten: ['http://127.0.0.1:1', m.url] }); const s = await d.status();
  assert.deepEqual([s.druckt, s.rest, s.schicht, s.schichten], [true, 1800, 30, 120]); assert.deepEqual(s.temps.map((x) => x.name), ['Düse', 'Bett', 'Kammer', 'Steuerplatine']);
  assert.equal(s.cfs.einheiten.length, 1); assert.deepEqual(s.cfs.einheiten[0].faecher.map((f) => [f.farbe, f.typ, f.leer]), [['#FF0000', 'PLA', false], ['#00FF00', 'PETG', false], ['', '', true], ['#112233', '', false]]);
  assert.equal((await d.drucke()).length, 230); assert.equal((await d.drucke((j) => j.start_time <= 226000)).length, 5); assert.equal(await d.stunden(), 100);
  const i = await d.druckdatei('Haken.gcode'); assert.deepEqual(i.filamente.map((f) => [f.profil, f.g]), [['Mein PLA', 12.5], ['Mein PETG', 0]]); assert.deepEqual([i.werte.nozzle_temperature, i.werte.layer_height, i.prozess], ['215', '0.2', 'Mein Prozess']);
  assert.match(await d.bild('Haken.gcode'), /^data:image\/png/); assert.ok(m.anfragen.every((x) => x.startsWith('GET ')));
  await assert.rejects(new Drucker({ kandidaten: ['http://127.0.0.1:1'] }).status(), /antwortet nicht/);
  assert.deepEqual(adressen('192.0.2.1', 'http://192.0.2.1:4408', 'file:///x'), ['http://192.0.2.1', 'http://192.0.2.1:7125', 'http://192.0.2.1:4408', 'http://192.0.2.1:4409']);
  assert.equal(parseGcode('G1 X1'), null);
});
test('Drucker: alle Einzelheiten lesbar, Fehlendes entfällt', async (t) => {
  const m = await moonraker({ druckt: true, dateien: { 'Haken.gcode': { modified: 1, text: gcode() } } }); t.after(m.end); const d = await new Drucker({ kandidaten: [m.url] }).details();
  const w = Object.fromEntries(d.teile.flatMap((x) => x.zeilen.map(([k, v]) => [k, v])));
  assert.deepEqual([w['Position X / Y / Z'], w['Fluss am Drucker'], w['Bauteillüfter'], w['Hilfslüfter'], w.Licht, w['Automatisch nachfüllen'], w['Umgeleitete Fächer'], w['Schwingungsausgleich X / Y'], w['Steuerplatine'], w['Eingeschaltet seit'], w['Filament geladen (laut CFS)']], ['10,5 / 20,25 / 3 mm', '95 %', '50 %', '100 %', 'an', 'an', 'T1B nutzt T1C', 'EI 55,2 Hz / MZV 40 Hz', '41,2 °C', '8 Tage 2 h', 'nein']);
  assert.deepEqual(d.wartung.map((x) => [x.name, x.ist, x.soll, x.faellig]), [['Düse wechseln', '21 kg', '20 kg', true], ['neues teil', '1', '4', false], ['Riemen spannen', '100 h', '1.000 h', false], ['Filamentmesser wechseln', '600', '100.000 Schnitte', false]]);
  assert.deepEqual([d.karte.min, d.karte.max], [-0.05, 0.1]); assert.ok(d.roh.some((r) => r.join('|') === 'box|T1.version|1.5.3')); assert.ok(m.anfragen.every((x) => x.startsWith('GET ')));
  const leer = details({ print_stats: { state: 'standby' } }); assert.deepEqual([leer.teile, leer.wartung, leer.karte], [[], [], null]);
});
const info = (g, mm = 4190) => ({ filamente: [{ profil: 'Mein PLA', typ: 'PLA', farbe: '#FF0000', g, mm, kosten: 0.5 }], werte: { layer_height: '0.2' }, prozess: 'P', maschine: 'M' });
test('Spulen: jeder Druck zählt genau einmal, Überlauf auf die nächste, Korrektur bucht zurück', (t) => {
  const w = welt(); t.after(w.end); const k = new Werkstatt(w.db); const jetzt = Date.now() / 1000; const j = (n, o) => job(n, { start_time: jetzt + n * 10, end_time: jetzt + n * 10 + 5, ...o });
  const a = k.spuleAnlegen('Mein PLA', { voll: '1000', rest: '30', preis: '20,00' }); const b = k.spuleAnlegen('Mein PLA', { voll: 1000, preis: 10 }); assert.deepEqual([a, b, k.spule(b).aktiv], ['S001', 'S002', false]);
  k.eintragen([{ job: job(1), info: info(100) }], 'D'); assert.equal(k.spule(a).rest, 30, 'Drucke vor dem Anlegen zählen nicht');
  k.eintragen([{ job: j(2), info: info(20) }], 'D'); k.eintragen([{ job: j(2), info: info(20) }], 'D'); assert.equal(k.spule(a).rest, 10); assert.equal(k.druck(Werkstatt.key(j(2))).filamente[0].kosten, 0.4);
  k.eintragen([{ job: j(3), info: info(50) }], 'D'); assert.deepEqual([k.spule(a).rest, k.spule(b).rest, k.spule(b).aktiv], [0, 960, true]);
  k.eintragen([{ job: j(4, { status: 'cancelled', filament_used: 419 }), info: info(100) }], 'D'); assert.equal(k.spule(b).rest, 950, 'Abbruch anteilig');
  k.eintragen([{ job: j(6, { filament_used: 4609 }), info: { ...info(100), filamente: [{ ...info(100).filamente[0], profil: 'X' }] } }], 'D'); assert.equal(k.druck(Werkstatt.key(j(6))).filamente[0].g, 110, 'Spülen zählt mit');
  k.zuordnen(Werkstatt.key(j(3)), 0, 'Anderes'); assert.deepEqual([k.spule(a).rest, k.spule(b).rest], [10, 990]);
  k.eintragen([{ job: j(5, { filament_used: 1000 }), info: null }], 'D'); const x = k.druck(Werkstatt.key(j(5))); assert.ok(Math.abs(x.filamente[0].g - 2.98) < 0.02); assert.equal(x.filamente[0].buchungen.length, 0);
  assert.equal(new Werkstatt(w.db).bestand()['Mein PLA'].ampel, 'g'); k.spuleWiegen(b, 300, 200); k.spuleAendern(a, { rest: 0 }); assert.equal(k.bestand()['Mein PLA'].ampel, 'y');
  assert.throws(() => k.spuleAendern(b, { rest: 'viel' }), /Zahl/); assert.equal(k.spule(b).rest, 100);
  const zweiter = new Werkstatt(w.db); zweiter.spuleAendern(b, { ort: 'Regal' }); fs.utimesSync(k.file, new Date(), new Date(Date.now() + 5000)); k.spuleAendern(b, { notiz: 'neu' }); assert.equal(k.spule(b).ort, 'Regal', 'Änderung eines anderen Rechners bleibt');
});
test('Bewertung, Foto und Claude-Werkzeuge', (t) => {
  const w = welt(); t.after(w.end); const k = new Werkstatt(w.db); k.eintragen([{ job: job(1), info: info(5) }, { job: job(2), info: info(6) }], 'D'); const key = Werkstatt.key(job(1));
  k.druckAendern(key, { ergebnis: 'schlecht', notiz: 'Fäden' }); assert.throws(() => k.druckAendern(key, { ergebnis: 'na ja' })); assert.throws(() => k.druck('__proto__'));
  k.fotoSpeichern(key, Buffer.from('eins')); const f1 = k.fotoPfad(key); k.fotoSpeichern(key, Buffer.from('zwei')); assert.equal(fs.existsSync(f1), false); assert.equal(fs.readFileSync(k.fotoPfad(key), 'utf8'), 'zwei');
  const c = { werkstatt: k, schema: {}, foto: (x) => (x === key ? 'QUJD' : null) }; const r = runTool(c, 'druckverlauf_lesen', { suche: '', nur_bewertete: true }); assert.deepEqual(r.drucke.map((d) => [d.bewertung, d.notiz, d.gedruckte_werte.layer_height]), [['schlecht', 'Fäden', '0.2']]);
  assert.equal(alsInhalt(runTool(c, 'druckfoto_ansehen', { druck: key }))[0].source.data, 'QUJD'); assert.throws(() => runTool(c, 'drucker_status_lesen', {}), /nicht erreichbar/);
});
test('Wartung nach Druckstunden, auch nach zurückgesetztem Zähler', (t) => {
  const w = welt(); t.after(w.end); const k = new Werkstatt(w.db); k.setStunden('D', 300); k.wartungSpeichern('D', { name: 'Ölen', stunden: '50', tage: '' }); assert.equal(k.wartung('D')[0].faellig, false);
  k.setStunden('D', 351); assert.equal(k.wartung('D')[0].faellig, true); k.wartungErledigt(k.wartung('D')[0].id); assert.equal(k.wartung('D')[0].seitH, 0); k.setStunden('D', 5); assert.equal(k.wartung('D')[0].seitH, 5);
  k.wartungSpeichern('D', { name: 'Filter', tage: 30 }); assert.equal(k.wartung('D', Date.now() + 31 * 864e5).find((x) => x.name === 'Filter').faellig, true); assert.throws(() => k.wartungSpeichern('D', { name: 'x' }), /Stunden|stunden/); assert.equal(k.wartung('E').length, 0);
});
test('Profilwächter meldet Fehlendes und Geändertes und holt es zurück', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); const c = new Waechter(path.join(w.root, 'w'), s); assert.deepEqual(c.pruefen(), []); assert.equal(c.tage().length, 1);
  const pla = path.join(w.user, 'filament', 'Mein PLA.json'); const proz = path.join(w.user, 'process', 'Mein Prozess.json'); const alt = fs.readFileSync(proz, 'utf8');
  fs.rmSync(pla); fs.writeFileSync(proz, alt.replace('"3"', '"5"').replace('1.0.0', '1.0.1')); const b = c.pruefen();
  assert.deepEqual(b.map((x) => [x.name, x.art, x.keys.map((k) => [k.key, k.alt, k.neu])]).sort(), [['Mein PLA', 'fehlt', []], ['Mein Prozess', 'geändert', [['wall_loops', '3', '5']]]]); assert.equal(c.pruefen().length, 2, 'bleibt bis zur Antwort');
  s.load(); c.zurueckholen('filament/Mein PLA.json'); assert.ok(s.own.filament.has('Mein PLA')); assert.equal(fs.existsSync(pla.replace('.json', '.info')), false); c.annehmen(['process/Mein Prozess.json']); assert.deepEqual(c.pruefen(), []);
  c.zurueckholen('process/Mein Prozess.json', c.tage()[0]); assert.equal(fs.readFileSync(proz, 'utf8'), alt); assert.match(fs.readFileSync(proz.replace('.json', '.info'), 'utf8'), /sync_info = update/);
  assert.throws(() => c.zurueckholen('../../OrcaSlicer.conf'), /keinen gesicherten/); assert.throws(() => c.tagVergleich('../x'), /Ungültig/);
  fs.writeFileSync(path.join(w.user, 'filament', 'Neu.json'), JSON.stringify({ name: 'Neu', inherits: 'PLA' })); assert.deepEqual(c.pruefen(), []);
});
test('Rezept in Orca vorwählen: nur die Auswahl ändert sich', (t) => {
  const w = welt(); t.after(w.end); const f = path.join(w.dir, 'OrcaSlicer.conf'); const s = new OrcaStore(w).load(); const r = { maschine: 'Drucker 0.4', prozess: 'Mein Prozess', filamente: ['Mein PLA'] };
  assert.throws(() => s.vorwaehlen(r), /anders aufgebaut/);
  const j = { access_code: { x: 'GEHEIM' }, app: { version: '2.5.5' }, orca_presets: [{ filament: 'PLA', filament_01: 'PLA', filament_colors: '#111111,#222222', filament_multi_colors: '#111111,#222222', flush_volumes_matrix: '0|1|1|0', machine: 'Drucker 0.4', process: 'Standard' }, { machine: 'Anderer', process: 'X' }], presets: { filaments: null, machine: 'Drucker 0.6' } };
  const pack = (o) => { const x = JSON.stringify(o, null, '\t'); return `${x}\n# MD5 checksum ${crypto.createHash('md5').update(x).digest('hex').toUpperCase()}\n`.replace(/\n/g, '\r\n'); }; fs.writeFileSync(f, pack(j));
  assert.deepEqual(s.vorwaehlen(r, ['#FF0000']), { andereFarbe: true }); j.presets.machine = 'Drucker 0.4'; Object.assign(j.orca_presets[0], { filament: 'Mein PLA', process: 'Mein Prozess', filament_colors: '#FF0000,#222222', filament_multi_colors: '#FF0000,#222222' }); assert.equal(fs.readFileSync(f, 'utf8'), pack(j));
  assert.deepEqual(s.auswahl().filamente, ['Mein PLA', 'PLA']); assert.ok(!JSON.stringify(s.auswahl()).includes('GEHEIM')); assert.throws(() => s.vorwaehlen({ ...r, prozess: 'Standard', maschine: 'Drucker 0.6' }), /passt laut Orca nicht/); assert.throws(() => s.vorwaehlen({ ...r, filamente: ['weg'] }), /gibt es nicht mehr/);
});
test('Etiketten: Bogen mit freien Plätzen, Namen sind kein Code', () => {
  const s = (i) => ({ id: `S${i}`, name: '<b>Grün</b>', profil: 'P', hersteller: 'H', sorte: 'PLA', farbe: '#00FF00', duese: '215', bett: '60', fluss: '0.98', pa: '0.03' });
  const h = etiketten(Array.from({ length: 24 }, (_, i) => s(i)), 'a4', 2); assert.equal((h.match(/<section>/g) || []).length, 2); assert.equal((h.match(/<svg/g) || []).length, 24); assert.ok(!h.includes('<b>Grün')); assert.match(h, /Fluss 0,98/); assert.throws(() => etiketten([], 'x'), /format/);
});
