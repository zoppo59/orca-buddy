'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { ablage, nachtragen } = require('../src/core/ablage'); const { OrcaStore } = require('../src/core/orca'); const { Waechter } = require('../src/core/waechter'); const { welt } = require('./helfer');

test('Sicherungsordner: wählbar, je Rechner getrennt, Ausweichen bei fehlendem Laufwerk', (t) => {
  const w = welt(); t.after(w.end); const app = path.join(w.root, 'app'); const ziel = path.join(w.root, 'laufwerk'); fs.mkdirSync(ziel);
  assert.equal(ablage(app, '').sicherungen, path.join(app, 'Sicherungen')); assert.equal(ablage(app, path.join(w.root, 'weg')).fehlt, true);
  const a = ablage(app, ziel, 'PC/1'); assert.equal(a.pfad, path.join(ziel, 'Orca-Buddy-Sicherungen', 'PC_1')); assert.notEqual(a.pfad, ablage(app, ziel, 'PC2').pfad);
});
test('Umzug kopiert Sicherungen, aber nie die Orca-Konfiguration mit Zugangscodes', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); s.apply([{ kind: 'process', name: 'Mein Prozess', values: { wall_loops: '4' } }]);
  fs.writeFileSync(path.join(w.backupDir, 'OrcaSlicer.conf.vorher'), 'GEHEIM'); const neu = path.join(w.root, 'neu');
  assert.equal(nachtragen(w.backupDir, neu), 1); assert.equal(nachtragen(w.backupDir, neu), 0); assert.equal(fs.existsSync(path.join(neu, 'OrcaSlicer.conf.vorher')), false); assert.equal(s.backups().length, 1);
  const s2 = new OrcaStore({ ...w, backupDir: neu }).load(); assert.equal(s2.backups().length, 1); s2.restore(s2.backups()[0].id, [w.dir]); assert.equal(s2.load().get('process', 'Mein Prozess').own.wall_loops, '3');
});
test('Zurückholen schreibt nur in die eigenen Ordner', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); const fremd = path.join(w.root, 'fremd.txt'); fs.writeFileSync(fremd, 'a'); const id = s.backup([fremd], 'x'); fs.writeFileSync(fremd, 'b');
  assert.throws(() => s.restore(id, [w.dir]), /anderen Ordner/); assert.equal(fs.readFileSync(fremd, 'utf8'), 'b');
});
test('Tagessicherungen im gewählten Ordner, der bekannte Stand bleibt bei der App', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); const tage = path.join(w.root, 'tage'); const c = new Waechter(path.join(w.root, 'w'), s, tage); c.pruefen();
  assert.equal(c.tage().length, 1); assert.equal(fs.readdirSync(tage).length, 1); assert.equal(fs.existsSync(c.standDatei), true); assert.equal(fs.existsSync(path.join(c.dir, 'Tage')), false);
});
