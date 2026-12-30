'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const { reglerBereich, zuStellung, zuWert, naechster } = require('../src/ui/regler');
const defs = require('../data/settings.json').kinds; const { normalize } = require('../src/core/values');
const b = (kind, k, std, ist = std) => reglerBereich(k, defs[kind][k], std, ist);

test('Der Standard steht immer in der Mitte, auch bei ungleichen Hälften', () => {
  const x = b('process', 'sparse_infill_density', '15%', '25%'); assert.equal(x.prozent, true); assert.equal(zuStellung(x, 15), 0); assert.equal(zuWert(x, 0), 15); assert.equal(zuWert(x, -1), 0); assert.equal(zuWert(x, 1), 100); assert.ok(zuStellung(x, 25) > 0); assert.equal(zuWert(x, zuStellung(x, 25)), 25);
});
test('Regler nur bei einzelnen Zahlen mit sinnvollem Bereich', () => {
  assert.equal(b('machine', 'machine_max_acceleration_x', ['20000', '20000']), null); assert.equal(b('machine', 'nozzle_diameter', ['0.4']), null); assert.equal(b('process', 'seam_position', 'aligned'), null);
  assert.equal(b('filament', 'filament_retraction_length', ['nil']), null); assert.equal(b('process', 'outer_wall_filament_id', '1'), null); assert.ok(b('process', 'outer_wall_speed', ['200'], ['80']));
});
test('Liegt der eigene Wert außerhalb, wächst der Bereich mit', () => { const x = b('process', 'wall_loops', '2', '20'); assert.equal(x.bis, 20); assert.equal(zuStellung(x, 20), 1); });
test('Pfeiltasten gehen in Schritten und halten am Standard', () => {
  const x = b('process', 'outer_wall_speed', ['113'], ['80']); assert.equal(naechster(x, 80, 1), 85); assert.equal(naechster(x, 110, 1), 113); assert.equal(naechster(x, 113, 1), 115); assert.equal(naechster(x, x.bis, 1), x.bis); assert.equal(naechster(x, x.von, -1), x.von);
});
test('Jeder Wert, den ein Regler liefern kann, wird von der Prüfung angenommen', () => {
  let n = 0;
  for (const kind of Object.keys(defs)) for (const [k, d] of Object.entries(defs[kind])) {
    const x = reglerBereich(k, d, d.default, d.default); if (!x) continue; n++;
    for (let p = -1; p <= 1; p += 0.05) { const w = zuWert(x, p); assert.doesNotThrow(() => normalize(d, `${String(w).replace('.', ',')}${x.prozent ? '%' : ''}`), `${k} ${w}`); assert.ok(w >= x.von && w <= x.bis); }
    let w = x.std; for (let i = 0; i < 30; i++) { w = naechster(x, w, 1); normalize(d, `${w}${x.prozent ? '%' : ''}`); }
  }
  assert.ok(n > 100, String(n));
});
