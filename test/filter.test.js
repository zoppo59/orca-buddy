'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const { LEER, filtern, sortKlick } = require('../src/ui/filter');
const r = (name, typ, hersteller, farbe, bestand, t, sterne = 0, mehr = {}) => ({ name, key: name, typ, sorte: typ, hersteller, farbe, bestand, sterne, w: { t: { v: t }, flow: { v: '' }, pa: { v: '' }, vol: { v: '' } }, ...mehr });
const ROWS = [r('Rot', 'PLA', 'Alpha', '#C62828', 'g', '210', 2), r('Dunkelrot', 'PETG', 'Beta', '#8E1B1B', 'y', '240'), r('Blau', 'PLA', 'Beta', '#1F4FC0', 'r', '', 4), r('Schwarz', 'PETG', 'Alpha', '#1D1D1F', '', '235'), r('Unbekannt', 'PLA', 'Alpha', '', 'g', '205')];
const namen = (f, q) => filtern(ROWS, { ...LEER(), ...f }, q).map((x) => x.name);

test('Filter lassen sich verbinden', () => {
  assert.equal(namen({}).length, 5); assert.deepEqual(namen({ typ: 'PLA', vendor: 'Alpha' }), ['Rot', 'Unbekannt']); assert.deepEqual(namen({ stock: '' }), ['Schwarz']); assert.deepEqual(namen({ vendor: 'Beta' }, ' rot '), ['Dunkelrot']);
});
test('Bestand aus den Spulen geht vor', () => { const rows = [r('A', 'PLA', 'x', '', 'g', '200', 0, { spulen: { ampel: 'r' } })]; assert.equal(filtern(rows, { ...LEER(), stock: 'r' }).length, 1); assert.equal(filtern(rows, { ...LEER(), stock: 'g' }).length, 0); });
test('Sortieren: zweiter Klick dreht um, fehlende Werte bleiben hinten', () => {
  let f = sortKlick(LEER(), 't'); assert.deepEqual(namen(f), ['Unbekannt', 'Rot', 'Schwarz', 'Dunkelrot', 'Blau']); f = sortKlick(f, 't'); assert.deepEqual(namen(f), ['Dunkelrot', 'Schwarz', 'Rot', 'Unbekannt', 'Blau']);
  assert.equal(namen(sortKlick(LEER(), 's'))[0], 'Blau'); assert.deepEqual(namen(sortKlick(LEER(), 'amp')).slice(-2), ['Blau', 'Schwarz']);
});
