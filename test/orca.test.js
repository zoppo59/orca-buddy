'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { welt } = require('./helfer'); const { OrcaStore } = require('../src/core/orca');
const auf = (t) => { const w = welt(); t.after(w.end); return { w, s: new OrcaStore(w).load() }; };
const file = (w, kind, n) => path.join(w.user, kind, n); const read = (...a) => fs.readFileSync(file(...a), 'utf8');

test('liest Vorlagen, Erbkette und Drucker', (t) => {
  const { s } = auf(t); const p = s.get('process', 'Mein Prozess');
  assert.deepEqual(s.warnings, []);
  assert.deepEqual(p.chain.map((c) => c.name), ['Mein Prozess', 'Standard', 'Basis']);
  assert.equal(p.values.wall_loops.value, '3'); assert.equal(p.inherited.wall_loops.value, '2'); assert.equal(p.values.layer_height.value, '0.2');
  assert.deepEqual(s.printers().map((x) => x.nozzle), ['0.4', '0.6']);
  assert.equal(s.list('process', 'Drucker 0.6').find((x) => x.user).compatible, false);
  assert.ok(!JSON.stringify(s.conf).includes('GEHEIM'));
});
test('schreibt nur Abweichungen und merkt den Cloud-Abgleich vor', (t) => {
  const { w, s } = auf(t);
  s.apply([{ kind: 'process', name: 'Mein Prozess', values: { layer_height: '0,16', wall_loops: null } }]);
  const j = JSON.parse(read(w, 'process', 'Mein Prozess.json'));
  assert.equal(j.layer_height, '0.16'); assert.ok(!('wall_loops' in j));
  assert.match(read(w, 'process', 'Mein Prozess.info'), /^sync_info = update$/m); assert.match(read(w, 'process', 'Mein Prozess.info'), /^updated_time = 123$/m);
  s.apply([{ kind: 'process', name: 'Mein Prozess', values: { layer_height: '0.20' } }]);
  assert.ok(!('layer_height' in JSON.parse(read(w, 'process', 'Mein Prozess.json'))), 'gleich der Vorlage: kein eigener Wert');
});
test('prüft Werte und fasst Vorlagen nicht an', (t) => {
  const { w, s } = auf(t); const vor = read(w, 'process', 'Mein Prozess.json'); const go = (values, name = 'Mein Prozess') => () => s.apply([{ kind: 'process', name, values }]);
  assert.throws(go({ wall_loops: '2.5' }), /ganze Zahl/); assert.throws(go({ wall_loops: '-1' }), /kleiner/); assert.throws(go({ gibtsnicht: '1' }), /gibt es hier nicht/); assert.throws(go({ inherits: 'x' }), /gibt es hier nicht/);
  assert.throws(go({ wall_loops: '4' }, 'Standard'), /Vorlage/);
  assert.equal(read(w, 'process', 'Mein Prozess.json'), vor);
});
test('überschreibt keine fremden Änderungen', (t) => {
  const { w, s } = auf(t); fs.appendFileSync(file(w, 'process', 'Mein Prozess.json'), '\n');
  assert.throws(() => s.apply([{ kind: 'process', name: 'Mein Prozess', values: { wall_loops: '4' } }]), /außerhalb/);
});
test('ist eine Datei fehlerhaft, wird keine geschrieben', (t) => {
  const { w, s } = auf(t); const vor = read(w, 'filament', 'Mein PLA.json');
  assert.throws(() => s.apply([{ kind: 'filament', name: 'Mein PLA', values: { nozzle_temperature: '210' } }, { kind: 'process', name: 'Mein Prozess', values: { wall_loops: 'x' } }]));
  assert.equal(read(w, 'filament', 'Mein PLA.json'), vor);
});
test('legt an, löscht und holt zurück', (t) => {
  const { w, s } = auf(t);
  s.create('filament', 'Neues PLA', 'PLA');
  assert.deepEqual(JSON.parse(read(w, 'filament', 'Neues PLA.json')), { filament_settings_id: ['Neues PLA'], from: 'User', inherits: 'PLA', name: 'Neues PLA', version: '1.0.0' });
  assert.ok(!fs.existsSync(file(w, 'filament', 'Neues PLA.info')));
  assert.throws(() => s.create('filament', 'Neues PLA', 'PLA'), /gibt es schon/); assert.throws(() => s.create('filament', '../böse', 'PLA'), /Zeichen/);
  s.create('process', 'Kopie', 'Mein Prozess'); assert.equal(s.get('process', 'Kopie').own.wall_loops, '3');
  const vor = read(w, 'filament', 'Mein PLA.json');
  s.remove('filament', 'Mein PLA');
  assert.ok(!s.own.filament.has('Mein PLA')); assert.match(read(w, 'filament', 'Mein PLA.info'), /^sync_info = delete$/m);
  s.restore(s.backups().find((b) => b.note.startsWith('Gelöscht')).id);
  assert.equal(read(w, 'filament', 'Mein PLA.json'), vor); assert.match(read(w, 'filament', 'Mein PLA.info'), /^sync_info = update$/m);
  assert.throws(() => s.restore('../x'), /Ungültig/);
});

test('In Orca eingerichtete Drucker erscheinen auch ohne eigenes Profil, nur mit ihren Düsen', (t) => {
  const w = welt(); t.after(w.end); const f = path.join(w.dir, 'OrcaSlicer.conf'); const lade = (models) => { fs.writeFileSync(f, JSON.stringify({ app: { version: '2.5.5' }, presets: { machine: '' }, models })); return new OrcaStore(w).load().printers().map((p) => p.name); };
  assert.deepEqual(lade([]), []); assert.deepEqual(lade([{ vendor: 'Test', model: 'Drucker', nozzle_diameter: '0.6' }]), ['Drucker 0.6']); assert.deepEqual(lade([{ vendor: 'Test', model: 'Drucker', nozzle_diameter: '"0.4";"0.6"' }]).length, 2);
});
