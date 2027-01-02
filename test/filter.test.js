'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const { LEER, filtern, sortKlick, abstand } = require('../src/ui/filter');
const r = (name, typ, hersteller, farbe, bestand, t, sterne = 0, mehr = {}) => ({ name, key: name, typ, sorte: typ, hersteller, farbe, bestand, sterne, w: { t: { v: t }, flow: { v: '' }, pa: { v: '' }, vol: { v: '' } }, ...mehr });
const ROWS = [r('Rot', 'PLA', 'Alpha', '#C62828', 'g', '210', 2), r('Dunkelrot', 'PETG', 'Beta', '#8E1B1B', 'y', '240'), r('Blau', 'PLA', 'Beta', '#1F4FC0', 'r', '', 4), r('Schwarz', 'PETG', 'Alpha', '#1D1D1F', '', '235'), r('Unbekannt', 'PLA', 'Alpha', '', 'g', '205')];
const namen = (f, q) => filtern(ROWS, { ...LEER(), ...f }, q).rows.map((x) => x.name);

test('Filter lassen sich verbinden', () => {
  assert.equal(namen({}).length, 5); assert.deepEqual(namen({ typ: 'PLA', vendor: 'Alpha' }), ['Rot', 'Unbekannt']); assert.deepEqual(namen({ stock: '' }), ['Schwarz']); assert.deepEqual(namen({ vendor: 'Beta' }, ' rot '), ['Dunkelrot']);
});
test('Bestand aus den Spulen geht vor', () => { const rows = [r('A', 'PLA', 'x', '', 'g', '200', 0, { spulen: { ampel: 'r' } })]; assert.equal(filtern(rows, { ...LEER(), stock: 'r' }).rows.length, 1); assert.equal(filtern(rows, { ...LEER(), stock: 'g' }).rows.length, 0); });
test('Farbfilter findet ähnliche Farben, die ähnlichste zuerst', () => {
  const x = filtern(ROWS, { ...LEER(), farbe: '#d02020' }); assert.deepEqual(x.rows.map((y) => y.name), ['Rot', 'Dunkelrot']); assert.equal(x.ohneFarbe, 1); assert.deepEqual(namen({ farbe: '#000000' }), ['Schwarz']); assert.deepEqual(namen({ farbe: '#00ff00', naehe: 'eng' }), []);
  assert.equal(abstand('#123456', '#123456'), 0); assert.equal(abstand('', '#123456'), Infinity); assert.ok(abstand('#6b7a3a', '#808080') > 0.11, 'Oliv ist kein Grau');
});
test('Sortieren: zweiter Klick dreht um, fehlende Werte bleiben hinten', () => {
  let f = sortKlick(LEER(), 't'); assert.deepEqual(namen(f), ['Unbekannt', 'Rot', 'Schwarz', 'Dunkelrot', 'Blau']); f = sortKlick(f, 't'); assert.deepEqual(namen(f), ['Dunkelrot', 'Schwarz', 'Rot', 'Unbekannt', 'Blau']);
  assert.equal(namen(sortKlick(LEER(), 's'))[0], 'Blau'); assert.deepEqual(namen(sortKlick(LEER(), 'amp')).slice(-2), ['Blau', 'Schwarz']);
});
