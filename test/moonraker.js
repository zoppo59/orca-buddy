'use strict';
// Erfundener Drucker für die Tests: antwortet wie Moonraker. Alles außer Lesen würde auffallen (anfragen).
const http = require('node:http');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const gcode = ({ namen = ['Mein PLA', 'Mein PETG'], g = [12.5, 0], mm = [4190, 0] } = {}) => `; HEADER_BLOCK_START\n; thumbnail begin 1x1 ${PNG.length}\n; ${PNG}\n; thumbnail end\n${'G1 X1 Y1\n'.repeat(30000)}; filament used [mm] = ${mm.join(', ')}\n; filament used [g] = ${g.join(', ')}\n; filament cost = ${g.map((x) => (x * 0.02).toFixed(2)).join(', ')}\n; CONFIG_BLOCK_START\n; filament_colour = #FF0000;#00FF00\n; filament_flow_ratio = 0.98,0.95\n; filament_settings_id = ${namen.map((n) => `"${n}"`).join(';')}\n; filament_type = PLA;PETG\n; layer_height = 0.2\n; nozzle_temperature = 215,240\n; print_settings_id = Mein Prozess\n; printer_settings_id = Drucker 0.4\n; CONFIG_BLOCK_END\n`;
// Zusätzliche Angaben, Aufbau wie bei einem Creality K2, Werte erfunden
const MEHR = {
  toolhead: { position: [10, 20, 30, 0], homed_axes: 'xyz', max_velocity: 800, max_accel: 20000 }, motion_report: { live_position: [10.5, 20.25, 3, 7], live_velocity: 120, live_extruder_velocity: 3.21 }, gcode_move: { speed_factor: 1, extrude_factor: 0.95, homing_origin: [0, 0, -0.02, 0] },
  'output_pin fan0': { value: 0.5 }, 'output_pin fan2': { value: 255 }, 'output_pin LED': { value: 1 }, fan_feedback: { fan0_speed: 4000, fan1_speed: 0 }, 'filament_switch_sensor filament_sensor': { filament_detected: true, enabled: true }, mcu: { mcu_version: 'T_1.0', last_stats: { freq: 1 } }, 'temperature_sensor mcu_temp': { temperature: 41.24, measured_min_temp: 20, measured_max_temp: 50 }, tmc: {},
  bed_mesh: { profile_name: 'default', mesh_min: [5, 5], mesh_max: [255, 255], probed_matrix: [[0.05, 0.01, -0.02], [0.1, 0, -0.05], [0.03, 0.02, 0.01]] },
  'gcode_macro MAINTENANCE_ITEM': { calibrate: { belt_tensioning: { cur_value: 360000, threshold: 3600000, timeout: false } }, machine_wear_parts_replacement: { nozzle: { cur_value: 21000, threshold: 20000, timeout: false }, cut: { cur_value: 600, threshold: 100000, timeout: false }, neues_teil: { cur_value: 1, threshold: 4 } } },
};
async function moonraker({ jobs = [], dateien = {}, druckt = false, stunden = 100 } = {}) {
  const w = { jobs, dateien, druckt, stunden, anfragen: [] };
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); w.anfragen.push(`${q.method} ${u.pathname}`); const ok = (result) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ result })); };
    if (u.pathname === '/server/info') return ok({ klippy_state: 'ready' });
    if (u.pathname === '/printer/objects/list') return ok({ objects: ['extruder', 'heater_bed', 'temperature_sensor chamber_temp', 'print_stats', 'virtual_sdcard', 'box', 'filament_rack', 'gcode_macro START', 'configfile', ...Object.keys(MEHR)] });
    if (u.search === '?configfile=settings') return ok({ status: { configfile: { settings: { input_shaper: { shaper_type_x: 'ei', shaper_freq_x: 55.2, shaper_type_y: 'mzv', shaper_freq_y: 40 } } } } });
    if (u.pathname === '/printer/info') return ok({ state: 'ready', hostname: 'Testdrucker', software_version: 'v1' });
    if (u.pathname === '/machine/proc_stats') return ok({ cpu_temp: 38.1, system_uptime: 700000, system_cpu_usage: { cpu: 20 }, system_memory: { total: 499948, used: 227444 } });
    if (u.pathname === '/server/files/directory') return ok({ disk_usage: { total: 6.5e9, free: 3.7e9 } });
    if (u.pathname === '/printer/objects/query') return ok({ status: { ...MEHR, extruder: { temperature: 215.2, target: 215 }, heater_bed: { temperature: 60, target: 60 }, 'temperature_sensor chamber_temp': { temperature: 31.5 },
      print_stats: { state: w.druckt ? 'printing' : 'standby', filename: Object.keys(dateien)[0] || '', print_duration: 600, info: { total_layer: null, current_layer: null } }, virtual_sdcard: { progress: 0.25, layer: 30, layer_count: 120, cur_print_data: { metadata: { estimated_time: 2400 } } },
      box: { state: 'connect', enable: 1, auto_refill: 1, filament: 0, map: { T1A: 'T1A', T1B: 'T1C' }, T1: { version: '1.5.3', state: 'connect', temperature: '23', dry_and_humidity: '22', color_value: ['0ff0000', '000ff00', '-1', '0112233'] }, T2: { state: 'None', color_value: ['-1', '-1', '-1', '-1'] }, same_material: [['001001', '0ff0000', ['T1A'], 'PLA'], ['000003', '000ff00', ['T1B'], 'PETG']] }, filament_rack: { color_value: '-1' } } });
    if (u.pathname === '/server/history/list') { const s = +u.searchParams.get('start'); return ok({ count: w.jobs.length, jobs: [...w.jobs].sort((a, b) => b.start_time - a.start_time).slice(s, s + +u.searchParams.get('limit')) }); }
    if (u.pathname === '/server/history/totals') return ok({ job_totals: { total_print_time: w.stunden * 3600 } });
    if (u.pathname === '/server/files/list') return ok(Object.entries(dateien).map(([path, d]) => ({ path, modified: d.modified })));
    const f = dateien[decodeURIComponent(u.pathname.replace('/server/files/gcodes/', ''))];
    if (!f) { r.writeHead(404); return r.end(); }
    const b = Buffer.from(f.text); const m = q.headers.range?.match(/^bytes=(\d*)-(\d*)$/); const teil = m[1] ? b.subarray(+m[1], +m[2] + 1) : b.subarray(Math.max(0, b.length - m[2]));
    r.writeHead(206, { 'content-length': teil.length }); r.end(teil);
  });
  await new Promise((r) => server.listen(Number(process.env.MOONRAKER_PORT) || 0, '127.0.0.1', r));
  return Object.assign(w, { url: `http://127.0.0.1:${server.address().port}`, end: () => { server.closeAllConnections(); server.close(); } });
}
const job = (nr, o = {}) => ({ job_id: nr.toString(16).toUpperCase().padStart(6, '0'), filename: 'Haken.gcode', status: 'completed', start_time: 1000 + nr * 1000, end_time: 1600 + nr * 1000, print_duration: 500, filament_used: 4190, ...o });
module.exports = { moonraker, gcode, job };
