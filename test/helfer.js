'use strict';
// Erfundene Orca-Daten für die Tests. Echte Profile gehören nicht ins Repository.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const zlib = require('node:zlib');
const schema = require('../data/settings.json');
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const f64 = (n) => { const b = Buffer.alloc(8); b.writeDoubleLE(n); return b; };
const str = (s) => { const t = Buffer.from(s); return Buffer.concat([u64(t.length), t]); };
const list = (a, f) => Buffer.concat([u64(a.length), ...a.map(f)]);
const KEYS = { layer_height: [1, f64], wall_loops: [2, u32], printer_model: [3, str], nozzle_diameter: [0x4001, (v) => list(v, f64)], nozzle_temperature: [0x4002, (v) => list(v, u32)],
  compatible_printers: [0x4003, (v) => list(v, str)], filament_type: [0x4003, (v) => list(v, str)], sparse_infill_density: [4, f64] };
function opc({ process = [], filament = [], machine = [] }) {
  const names = Object.keys(KEYS); const none = list([], str);
  const part = (es) => Buffer.concat([u32(es.length), ...es.map((e) => Buffer.concat([str(e.name), str(''), u32(Object.keys(e.values).length),
    ...Object.entries(e.values).flatMap(([k, v]) => [u16(names.indexOf(k)), KEYS[k][1](v)]), str(e.inherits || ''), none, str(''), str(e.hidden ? 'false' : 'true'), str(''), str(''), none]))]);
  const body = Buffer.concat([u32(2), str('Test'), str('1.0.0'), list(names, str), list(names, (k) => u16(KEYS[k][0])), list([''], str), u64(0), part(process), part(filament), part(machine)]);
  return Buffer.concat([u32(0x4f52435a), u32(2), u64(body.length), u32(zlib.crc32(body)), body]);
}
function welt() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-buddy-')); const dir = path.join(root, 'orca'); const u = path.join(dir, 'user', 'default');
  for (const d of ['process', 'filament', 'machine']) fs.mkdirSync(path.join(u, d), { recursive: true });
  fs.mkdirSync(path.join(dir, 'system')); fs.mkdirSync(path.join(root, 'db'));
  fs.writeFileSync(path.join(dir, 'OrcaSlicer.conf'), `${JSON.stringify({ app: { version: '2.5.5', preset_folder: '' }, presets: { machine: 'Drucker 0.4' }, access_code: { x: 'GEHEIM' } })}\n# MD5 checksum abc\n`);
  fs.writeFileSync(path.join(dir, 'system', 'Test.opc'), opc({
    process: [{ name: 'Basis', hidden: true, values: { layer_height: 0.2, wall_loops: 2, sparse_infill_density: 15 } }, { name: 'Standard', inherits: 'Basis', values: { compatible_printers: ['Drucker 0.4'] } }],
    filament: [{ name: 'PLA', values: { nozzle_temperature: [220], filament_type: ['PLA'] } }],
    machine: [{ name: 'Drucker 0.4', values: { printer_model: 'Drucker', nozzle_diameter: [0.4] } }, { name: 'Drucker 0.6', values: { printer_model: 'Drucker', nozzle_diameter: [0.6] } }],
  }));
  const put = (kind, json, info) => {
    fs.writeFileSync(path.join(u, kind, `${json.name}.json`), `${JSON.stringify(json, null, '\t')}\n`);
    if (info) fs.writeFileSync(path.join(u, kind, `${json.name}.info`), 'sync_info = \nuser_id = 1\nsetting_id = PFUS1\nbase_id = \nupdated_time = 123\n');
  };
  put('process', { from: 'User', inherits: 'Standard', name: 'Mein Prozess', print_settings_id: 'Mein Prozess', version: '1.0.0', wall_loops: '3' }, true);
  put('filament', { filament_settings_id: ['Mein PLA'], from: 'User', inherits: 'PLA', name: 'Mein PLA', nozzle_temperature: ['215'], version: '1.0.0' }, true);
  return { root, dir, user: u, db: path.join(root, 'db'), backupDir: path.join(root, 'sicherung'), schema, end: () => fs.rmSync(root, { recursive: true, force: true }) };
}
// Kleine 3MF-Datei
function dreimf(file) {
  const { writeZip } = require('../src/core/zip');
  const e = (name, text) => { const d = Buffer.from(text); return { flags: 0, method: 0, time: 0, crc: zlib.crc32(d), csize: d.length, size: d.length, attr: 0, nameBuf: Buffer.from(name), data: d }; };
  const obj = (id, name, extra = '') => `  <object id="${id}">\n    <metadata key="name" value="${name}"/>\n    <metadata key="extruder" value="1"/>\n${extra}    <part id="1" subtype="normal_part">\n      <metadata key="wall_loops" value="9"/>\n    </part>\n  </object>\n`;
  fs.writeFileSync(file, writeZip([e('3D/3dmodel.model', '<model/>'), e('Metadata/model_settings.config', `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${obj(2, 'Haken &amp; Öse', '    <metadata key="wall_loops" value="4"/>\n')}${obj(4, 'Deckel')}</config>\n`),
    e('Metadata/project_settings.config', JSON.stringify({ print_settings_id: 'Mein Prozess', printer_settings_id: 'Drucker 0.4', filament_settings_id: ['Mein PLA'], layer_height: '0.2', wall_loops: '2', enable_support: '0', different_settings_to_system: ['wall_loops', '', ''] }))]));
}
module.exports = { welt, dreimf, schema };
