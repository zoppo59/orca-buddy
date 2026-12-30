'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const zlib = require('node:zlib');
const { untersuchen, bereinigen } = require('../src/core/bereinigen'); const zip = require('../src/core/zip'); const { schema } = require('./helfer');
const e = (name, text) => { const d = Buffer.from(text); return { flags: 0, method: 0, time: 0, crc: zlib.crc32(d), csize: d.length, size: d.length, attr: 0, nameBuf: Buffer.from(name), data: d }; };
const XML = `<config>
  <object id="2">
    <metadata key="name" value="Haken"/>
    <metadata key="extruder" value="2"/>
    <metadata key="wall_loops" value="6"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="Teil"/>
      <metadata key="matrix" value="1 0 0 0"/>
      <metadata key="sparse_infill_density" value="50%"/>
    </part>
    <part id="2" subtype="modifier_part">
      <metadata key="sparse_infill_density" value="90%"/>
    </part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>
  </plate>
  <plate>
    <metadata key="plater_id" value="2"/>
  </plate>
</config>`;
function datei(t, extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-3mf-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const f = path.join(dir, 'Modell.3mf');
  fs.writeFileSync(f, zip.writeZip([e('[Content_Types].xml', '<Types/>'), e('_rels/.rels', '<r/>'), e('3D/3dmodel.model', '<model>\n <metadata name="Application">BambuStudio-02.03.00</metadata>\n <metadata name="orca_published_config">layer_height = 0.1</metadata>\n <resources><mesh/></resources></model>'), ...extra])); return f;
}
const FREMD = [e('Metadata/model_settings.config', XML), e('Metadata/project_settings.config', JSON.stringify({ printer_settings_id: 'Fremder Drucker', print_settings_id: 'Fremdes Profil', filament_settings_id: ['A', 'A', 'B'], filament_colour: ['#111111', '#222222', '#333333'] })),
  e('Metadata/process_settings_1.config', '{}'), e('Metadata/machine_settings_1.config', '{}'), e('Metadata/plate_1.gcode', 'G1'), e('Metadata/plate_1.gcode.md5', 'x'), e('Metadata/plate_1.png', 'BILD'), e('Metadata/slice_info.config', '<config/>'), e('Metadata/layer_heights_profile.txt', 'object_id=1|0;0.2'), e('Metadata/cut_information.xml', '<c/>')];
const namen = (f) => zip.openZip(fs.readFileSync(f)).map((x) => x.name); const lies = (f, n) => zip.read(zip.openZip(fs.readFileSync(f)), n)?.toString();

test('zeigt, was in einer fremden Datei steckt', (t) => {
  const i = untersuchen(datei(t, FREMD), schema); assert.equal(i.drucker, 'Fremder Drucker'); assert.deepEqual(i.filamente, ['A', 'B']); assert.equal(i.werte, 2); assert.equal(i.modifikatoren, 1); assert.equal(i.platten, 2); assert.equal(i.programm, 'BambuStudio-02.03.00'); assert.equal(i.gcode, true); assert.equal(i.schichten, true);
});
test('entfernt Profile, Druckcode und Objektwerte, behält Modell, Namen, Filamentnummer und Modifikatoren', (t) => {
  const f = datei(t, FREMD); const vorher = fs.readFileSync(f); const n = bereinigen(f, schema); assert.equal(path.basename(n), 'Modell (ohne Profile).3mf'); assert.deepEqual(fs.readFileSync(f), vorher);
  assert.deepEqual(namen(n), ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', 'Metadata/model_settings.config', 'Metadata/plate_1.png', 'Metadata/cut_information.xml']);
  const x = lies(n, 'Metadata/model_settings.config'); assert.doesNotMatch(x, /wall_loops|50%|plate_1\.gcode/); assert.match(x, /90%/); assert.match(x, /key="extruder" value="2"/); assert.match(x, /key="matrix"/); assert.match(x, /value="Teil"/);
  const m = lies(n, '3D/3dmodel.model'); assert.doesNotMatch(m, /orca_published/); assert.match(m, /<resources><mesh\/><\/resources><\/model>$/); assert.match(m, /BambuStudio/); assert.throws(() => bereinigen(n, schema), /keine Profile/); assert.match(bereinigen(f, schema), /ohne Profile 2/);
});
test('Objektwerte bleiben auf Wunsch', (t) => { const n = bereinigen(datei(t, FREMD), schema, { werte: false }); assert.match(lies(n, 'Metadata/model_settings.config'), /wall_loops/); assert.ok(namen(n).includes('Metadata/layer_heights_profile.txt')); assert.ok(!namen(n).includes('Metadata/project_settings.config')); });
test('Datei ohne Modell wird abgelehnt', (t) => { const f = datei(t); fs.writeFileSync(f, zip.writeZip([e('a.txt', 'x')])); assert.throws(() => untersuchen(f, schema), /kein 3MF-Modell/); });
