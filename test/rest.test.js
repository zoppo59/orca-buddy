'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { welt, dreimf, schema } = require('./helfer'); const { OrcaStore } = require('../src/core/orca'); const { FilamentDb, HTML_NEU: HTML, STOCK } = require('../src/core/filamentdb');
const { Project } = require('../src/core/project'); const { runTool, TOOLS } = require('../src/core/tools'); const { ApiChat } = require('../src/core/claude'); const { startMcp } = require('../src/core/mcp');
const { ableiten } = require('../src/core/ableiten');
const DATA = path.join(__dirname, '..', 'data');

test('Filamentdatenbank: speichern, wieder aus HTML lesen, Klicks übernehmen', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); const db = new FilamentDb(w.db, s, DATA).load();
  db.update('Mein PLA', { name: 'Rot <b>', farbe: '#cc0000', bestand: 'y', sterne: 3, notiz: 'gut & günstig' }); db.save();
  const html = fs.readFileSync(path.join(w.db, HTML), 'utf8'); assert.ok(!html.includes('Rot <b>')); assert.match(html, /215/);
  fs.rmSync(path.join(w.db, 'orca-buddy-filamente.json'));
  const r = new FilamentDb(w.db, s, DATA).load().list()[0];
  assert.deepEqual([r.name, r.farbe, r.bestand, r.sterne, r.notiz], ['Rot <b>', '#cc0000', 'y', 3, 'gut & günstig']);
  assert.throws(() => db.update('Mein PLA', { farbe: 'rot' }), /RRGGBB/); assert.throws(() => db.forget('Mein PLA'), /noch in Orca/);
  db.save(); fs.writeFileSync(path.join(w.db, STOCK), JSON.stringify({ profiles: { 'Mein PLA': { a: 'r', s: 1 } } })); const spaeter = new Date(Date.now() + 5000); fs.utimesSync(path.join(w.db, STOCK), spaeter, spaeter);
  assert.equal(new FilamentDb(w.db, s, DATA).load().list()[0].bestand, 'r');
});
test('Projekt: Werte je Objekt, Original bleibt unberührt', (t) => {
  const w = welt(); t.after(w.end); const f = path.join(w.root, 'Teil.3mf'); dreimf(f); const vor = fs.readFileSync(f);
  const p = new Project(f, schema); assert.deepEqual(p.view().objects.map((o) => [o.id, o.name, o.values.wall_loops]), [['2', 'Haken & Öse', '4'], ['4', 'Deckel', undefined]]);
  p.apply([{ object: '4', values: { sparse_infill_density: '40', wall_loops: '5' } }, { object: '2', values: { wall_loops: null } }, { object: null, values: { layer_height: '0,28' } }]);
  assert.throws(() => p.apply([{ object: '9', values: { wall_loops: '1' } }]), /gibt es im Projekt nicht/);
  const neu = p.save(); assert.equal(path.basename(neu), 'Teil (Orca-Buddy).3mf'); assert.deepEqual(fs.readFileSync(f), vor);
  const q = new Project(neu, schema); const v = q.view();
  assert.deepEqual(v.objects.map((o) => o.values), [{}, { sparse_infill_density: '40%', wall_loops: '5' }]); assert.equal(v.process.layer_height, '0.28'); assert.deepEqual(v.changed, ['wall_loops', 'layer_height']);
  assert.equal((q.xml.match(/value="9"/g) || []).length, 2, 'Werte der Einzelteile bleiben'); assert.equal(q.entries[0].data.toString(), '<model/>');
});
function ctx(t) {
  const w = welt(); t.after(w.end); const store = new OrcaStore(w).load(); const props = []; const f = path.join(w.root, 'T.3mf'); dreimf(f);
  return { w, props, c: { store, db: null, project: new Project(f, schema), schema, printer: 'Drucker 0.4', propose: (p) => props.push(p) } };
}
test('Claude-Werkzeuge schlagen nur vor und geben keine Zugangsdaten heraus', (t) => {
  const { w, c, props } = ctx(t); const vor = fs.readFileSync(path.join(w.user, 'process', 'Mein Prozess.json'), 'utf8');
  runTool(c, 'aenderung_vorschlagen', { kind: 'process', name: 'Mein Prozess', changes: [{ key: 'wall_loops', value: '4', reason: 'stabiler' }, { key: 'layer_height', value: '0.2', reason: 'gilt schon' }] });
  assert.deepEqual(props[0].changes.map((x) => [x.key, x.value]), [['wall_loops', '4']]); assert.equal(fs.readFileSync(path.join(w.user, 'process', 'Mein Prozess.json'), 'utf8'), vor);
  assert.throws(() => runTool(c, 'aenderung_vorschlagen', { kind: 'process', name: 'Standard', changes: [] }), /kein eigenes/);
  runTool(c, 'objekt_aenderung_vorschlagen', { object: '4', changes: [{ key: 'wall_loops', value: '6', reason: '' }] }); assert.equal(props[1].name, 'Deckel');
  assert.ok(runTool(c, 'einstellung_suchen', { kind: 'process', suche: 'Naht' }).treffer.length);
  c.store.create('machine', 'Meiner', 'Drucker 0.4'); c.store.apply([{ kind: 'machine', name: 'Meiner', values: { printhost_apikey: 'STRENGGEHEIM' } }]);
  assert.ok(!JSON.stringify(runTool(c, 'profil_lesen', { kind: 'machine', name: 'Meiner', keys: ['printhost_apikey'] })).includes('STRENGGEHEIM'));
});
test('Werkzeugdienst verlangt den Schlüssel', async (t) => {
  const { c } = ctx(t); const m = await startMcp((n, i) => runTool(c, n, i), () => {}); t.after(() => m.server.close());
  const rpc = (body, token = m.token) => fetch(`http://127.0.0.1:${m.port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}`, connection: 'close' }, body: JSON.stringify(body) });
  assert.equal((await rpc({ id: 1, method: 'tools/list' }, 'falsch')).status, 401);
  assert.equal((await (await rpc({ id: 1, method: 'tools/list' })).json()).result.tools.length, TOOLS.length);
  const r = await (await rpc({ id: 2, method: 'tools/call', params: { name: 'profil_lesen', arguments: { kind: 'process', name: 'gibts nicht', keys: [] } } })).json(); assert.equal(r.result.isError, true);
});
test('API-Gespräch: Werkzeugrunde und Rücksetzen nach Fehler', async () => {
  const antworten = [{ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a', name: 'x', input: {} }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'fertig' }] }, { stop_reason: 'refusal', content: [] }]; const gesehen = [];
  const client = { beta: { messages: { stream: (p) => { gesehen.push(structuredClone(p.messages)); return { on() {}, finalMessage: async () => antworten.shift() }; } } } };
  const chat = new ApiChat({ apiKey: 'x', model: 'm', client, run: () => ({ ok: 1 }) });
  await chat.send('hallo', () => {}); assert.equal(chat.messages.length, 4); assert.equal(gesehen[1][2].content[0].tool_use_id, 'a');
  await assert.rejects(chat.send('nochmal', () => {}), /abgelehnt/); assert.equal(chat.messages.length, 4);
});
test('leitet Hersteller, Sorte und Farbe aus Profilnamen ab', () => {
  const a = (n, o) => { const r = ableiten(n, o); return [r.name, r.hersteller, r.sorte, r.farbe]; };
  assert.deepEqual(a('SUNLU PLA+ 2.0 @K2 - schwarz'), ['Sunlu PLA+ 2.0 Schwarz', 'Sunlu', 'PLA+ 2.0', '#1D1D1F']);
  assert.deepEqual(a('Hyper PLA @K2 rot', { hersteller: 'Creality' }), ['Creality Hyper PLA Rot', 'Creality', 'Hyper PLA', '#C62828']);
  assert.deepEqual(a('eSUN PLA+ @BBL X1C 0.4 nozzle - mustard green'), ['eSun PLA+ Mustard Green', 'eSun', 'PLA+', '#A8962B']);
  assert.deepEqual(a('Bambu PETG Basic light blue'), ['Bambu Lab PETG Basic Light Blue', 'Bambu Lab', 'PETG Basic', '#1E5FBF']);
  assert.deepEqual(a('PLA', { hersteller: 'Generic' }), ['PLA', '', 'PLA', '']); assert.equal(a('X @Y', { farbe: '#aabbcc' })[3], '#AABBCC');
});
test('baut die Datenbank aus Profilen auf und lässt vorhandene Einträge in Ruhe', (t) => {
  const w = welt(); t.after(w.end); const s = new OrcaStore(w).load(); const db = new FilamentDb(w.db, s, DATA).load();
  assert.deepEqual(db.missing(), ['Mein PLA']);
  db.adopt([{ key: 'Mein PLA', name: 'Rot', hersteller: 'A', sorte: 'PLA', farbe: '#CC0000', bestand: 'g' }, { key: 'gibts nicht', name: 'x' }]); assert.deepEqual(db.missing(), []);
  db.adopt([{ key: 'Mein PLA', name: 'Anders' }]); db.save();
  const r = new FilamentDb(w.db, s, DATA).load(); assert.deepEqual(r.list().map((x) => [x.name, x.bestand]), [['Rot', 'g']]);
  assert.match(fs.readFileSync(path.join(w.db, HTML), 'utf8'), /<h1>Filamentprofile<\/h1>[\s\S]*data-typ="PLA"/);
});
