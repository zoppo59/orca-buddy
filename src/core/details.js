'use strict';
// Macht aus den Rohdaten des Druckers eine lesbare Übersicht. Fehlt etwas bei einem Druckermodell, entfällt die Zeile.
const n = (v) => { const x = v === null || v === '' || v === undefined || typeof v === 'boolean' || typeof v === 'object' ? NaN : Number(v); return Number.isFinite(x) ? x : null; };
const de = (v, st = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: st });
const zeit = (s) => { const m = Math.round(s / 60); const h = Math.floor(m / 60); return h >= 48 ? `${Math.floor(h / 24)} Tage ${h % 24} h` : h ? `${h} h ${m % 60} min` : `${m} min`; };
const datum = (s) => new Date(s * 1000).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const mb = (b) => (b >= 1e9 ? `${de(b / 1e9, 1)} GB` : `${de(b / 1e6)} MB`);
const ja = (v, a = 'ja', b = 'nein') => (typeof v === 'boolean' || v === 0 || v === 1 ? (v ? a : b) : null);
const mit = (v, einheit, st) => (n(v) === null ? null : `${de(n(v), st)}${einheit}`);
const prozent = (v) => (n(v) === null ? null : `${de((n(v) > 1 ? n(v) / 255 : n(v)) * 100)} %`);
const ZUSTAND = { ready: 'bereit', startup: 'startet', shutdown: 'abgeschaltet', error: 'Fehler' };
// Wartungszähler, die Creality-Drucker selbst führen: Name und Einheit (s = Betriebszeit in Sekunden, g = Gramm Filament)
const WARTUNG = { cut_calibration: ['Schneider kalibrieren', ''], shaper_calibrate: ['Schwingungen neu vermessen (Input Shaping)', 's'], belt_tensioning: ['Riemen spannen', 's'], motion_mechanism_lubrication: ['Führungen und Spindeln schmieren', 's'], camera_maintenance: ['Kamera reinigen', 's'], fan_inspection: ['Lüfter prüfen', 's'],
  nozzle: ['Düse wechseln', 'g'], cut: ['Filamentmesser wechseln', 'Schnitte'], machine_teflon_tube: ['Teflonschlauch am Drucker wechseln', 's'], wipe_mouth_strip: ['Düsenreiniger wechseln', 's'], air_filter: ['Luftfilter wechseln', 's'], cfs_teflon_tube: ['Teflonschlauch am CFS wechseln', 's'], cfs_desiccant: ['Trockenmittel im CFS wechseln', 's'] };

function wartungszaehler(o) {
  const out = [];
  for (const gruppe of Object.values(o || {})) if (gruppe && typeof gruppe === 'object') for (const [k, w] of Object.entries(gruppe)) {
    const ist = n(w?.cur_value); const soll = n(w?.threshold); if (ist === null || !soll) continue;
    const [name, e] = WARTUNG[k] || [k.replace(/_/g, ' '), '']; const f = (x) => (e === 's' ? `${de(x / 3600)} h` : e === 'g' ? `${de(x / 1000, 1)} kg` : `${de(x)} ${e}`.trim());
    out.push({ name, ist: e === 'Schnitte' ? de(ist) : f(ist), soll: f(soll), anteil: ist / soll, faellig: ist >= soll || w.timeout === true });
  }
  return out.sort((a, b) => b.anteil - a.anteil);
}
function hoehenkarte(m) {
  const z = m?.probed_matrix; if (!Array.isArray(z) || !z.length || !Array.isArray(z[0]) || !z[0].length) return null;
  const alle = z.flat().map(Number); if (!alle.every(Number.isFinite)) return null;
  return { profil: m.profile_name || '', matrix: z, min: Math.min(...alle), max: Math.max(...alle), von: m.mesh_min, bis: m.mesh_max };
}
// Alle Einzelwerte flach auflisten: Bereich, Feld, Wert
function roh(s) {
  const out = [];
  const geh = (o, pfad, v, tiefe) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && tiefe < 6) { for (const [k, x] of Object.entries(v)) geh(o, pfad ? `${pfad}.${k}` : k, x, tiefe + 1); return; }
    const t = typeof v === 'string' ? v : JSON.stringify(v) ?? ''; out.push([o, pfad, t.length > 400 ? `${t.slice(0, 400)} …` : t]);
  };
  for (const [o, v] of Object.entries(s)) geh(o, '', v, 0);
  return out;
}

// s: Zustand aller Moonraker-Objekte, x: { info, system, prozess, summen, platte, shaper }
function details(s, x = {}) {
  const teile = []; const teil = (titel, zeilen) => { const l = zeilen.filter((z) => z && z[1] !== null && z[1] !== undefined && z[1] !== ''); if (l.length) teile.push({ titel, zeilen: l }); };
  const sd = s.virtual_sdcard || {}; const pd = sd.cur_print_data || {}; const me = pd.metadata || {}; const ps = s.print_stats || {}; const gm = s.gcode_move || {}; const th = s.toolhead || {}; const mr = s.motion_report || {}; const ex = s.extruder || {}; const box = s.box; const rack = s.filament_rack;
  const druckt = ps.state === 'printing' || ps.state === 'paused';
  teil(druckt ? 'Laufender Druck' : 'Letzter Druck', [['Datei', ps.filename || pd.filename], ['Begonnen', n(pd.start_time) ? datum(pd.start_time) : null], ['Beendet', !druckt && n(pd.end_time) ? datum(pd.end_time) : null], ['Reine Druckzeit', n(ps.print_duration) ? zeit(ps.print_duration) : null], ['Mit Aufheizen und Pausen', n(ps.total_duration) ? zeit(ps.total_duration) : null], ['Von Orca geschätzt', n(me.estimated_time) ? zeit(me.estimated_time) : null],
    ['Gefördertes Filament', n(ps.filament_used) ? `${de(ps.filament_used / 1000, 2)} m` : null], ['Von Orca berechnet', mit(me.filament_weight_total, ' g', 2)], ['Höhe des Teils', mit(me.object_height, ' mm', 2)], ['Schichten', mit(me.layer_count, '')], ['Schichthöhe', mit(me.layer_height, ' mm', 2)], ['Erste Schicht: Düse / Bett', n(me.first_layer_extr_temp) ? `${de(me.first_layer_extr_temp)} / ${de(n(me.first_layer_bed_temp) || 0)} °C` : null], ['Dateigröße', n(sd.file_size) ? mb(sd.file_size) : null], ['Ausgelassene Objekte', s.exclude_object?.excluded_objects?.length ? String(s.exclude_object.excluded_objects.length) : null], ['Meldung', ps.message || s.display_status?.message]]);
  const heiz = [];
  for (const [o, v] of Object.entries(s)) {
    if (!v || typeof v !== 'object' || n(v.temperature) === null || /^box$/.test(o)) continue;
    const name = { extruder: 'Düse', heater_bed: 'Bett', 'temperature_sensor chamber_temp': 'Kammer', 'temperature_fan chamber_fan': 'Kammerlüfter-Fühler', 'temperature_sensor mcu_temp': 'Steuerplatine' }[o] || o.replace(/^\S+ /, '').replace(/_/g, ' ');
    heiz.push([name, `${de(v.temperature, 1)} °C`, [n(v.target) ? `Ziel ${de(v.target)} °C` : '', n(v.power) ? `Heizleistung ${prozent(v.power)}` : '', n(v.measured_min_temp) !== null ? `seit dem Einschalten ${de(v.measured_min_temp, 1)} bis ${de(v.measured_max_temp, 1)} °C` : ''].filter(Boolean).join(' · ')]);
  }
  if (n(x.prozess?.cpu_temp) !== null) heiz.push(['Prozessor', `${de(x.prozess.cpu_temp, 1)} °C`]); teil('Temperaturen', heiz);
  const pin = (k) => s[`output_pin ${k}`]?.value;
  teil('Lüfter', [['Bauteillüfter', prozent(pin('fan0') ?? s.fan?.speed)], ['Hilfslüfter', prozent(pin('fan2'))], ['Lüfter „fan1“', prozent(pin('fan1'))], ['Düsenkühlung', prozent(s['heater_fan hotend_fan']?.speed)], ['Kammerlüfter', prozent(s['temperature_fan chamber_fan']?.speed), n(s['temperature_fan chamber_fan']?.target) ? `springt ab ${de(s['temperature_fan chamber_fan'].target)} °C an` : ''], ['Platinenlüfter', prozent(pin('board_dissipation_fan'))],
    s.fan_feedback && typeof s.fan_feedback === 'object' ? ['Rückmeldung der Lüfter', Object.values(s.fan_feedback).join(' / '), 'so wie der Drucker sie meldet, Lüfter 0 bis 4'] : null, ['Licht', n(pin('LED')) === null ? null : pin('LED') > 0 ? 'an' : 'aus']]);
  const mat = (r) => (r && r !== '-1' && r !== 'None' ? r : null);
  teil('Filament', [['Filamentwechsler', box ? (box.state === 'connect' ? 'verbunden' : 'nicht verbunden') : null], ['CFS für Drucke eingeschaltet', ja(box?.enable)], ['Automatisch nachfüllen', ja(box?.auto_refill, 'an', 'aus'), 'wechselt bei leerer Spule auf ein Fach mit gleichem Material und gleicher Farbe'], ['Filament geladen (laut CFS)', ja(box?.filament)], ['Filament leergelaufen', ja(box?.filament_useup)],
    ['Umgeleitete Fächer', box?.map ? Object.entries(box.map).filter(([a, b]) => a !== b).map(([a, b]) => `${a} nutzt ${b}`).join(', ') || 'keine' : null], ['Spule außen am Drucker', rack ? (mat(rack.material_type) ? 'eingetragen' : 'keine') : null], ...Object.entries(s).filter(([o, v]) => /^filament_(switch|motion)_sensor /.test(o) && v).map(([o, v]) => [`Filamentsensor „${o.replace(/^\S+ /, '')}“`, v.enabled === false ? 'ausgeschaltet' : v.filament_detected ? 'Filament erkannt' : 'kein Filament'])]);
  const pos = Array.isArray(mr.live_position) ? mr.live_position : Array.isArray(th.position) ? th.position : gm.position; const shaper = x.shaper;
  teil('Bewegung', [['Position X / Y / Z', Array.isArray(pos) && pos.length > 2 ? `${pos.slice(0, 3).map((p) => de(Number(p), 2)).join(' / ')} mm` : null], ['Referenzfahrt gemacht', typeof th.homed_axes === 'string' ? th.homed_axes.toUpperCase().split('').join(', ') || 'nein' : null], ['Geschwindigkeit gerade', mit(mr.live_velocity, ' mm/s')], ['Filamentvorschub gerade', mit(mr.live_extruder_velocity, ' mm/s', 2)], ['Tempo am Drucker', n(gm.speed_factor) === null ? null : `${de(gm.speed_factor * 100)} %`], ['Fluss am Drucker', n(gm.extrude_factor) === null ? null : `${de(gm.extrude_factor * 100)} %`],
    ['Z-Versatz', Array.isArray(gm.homing_origin) ? mit(gm.homing_origin[2], ' mm', 3) : null], ['Pressure Advance', mit(ex.pressure_advance, '', 4)], ['Höchsttempo', mit(th.max_velocity, ' mm/s')], ['Höchste Beschleunigung', mit(th.max_accel, ' mm/s²')], shaper ? ['Schwingungsausgleich X / Y', [['x', shaper.shaper_type_x, shaper.shaper_freq_x], ['y', shaper.shaper_type_y, shaper.shaper_freq_y]].map(([, t, f]) => `${String(t || shaper.shaper_type || '–').toUpperCase()} ${n(f) === null ? '–' : `${de(f, 1)} Hz`}`).join(' / ')] : null, ['Motoren bereit', ja(s.motor_control?.motor_ready)]]);
  const t = x.summen || {}; teil('Seit Beginn der Aufzeichnung', [['Drucke', mit(t.total_jobs, '')], ['Reine Druckzeit', n(t.total_print_time) ? zeit(t.total_print_time) : null], ['Eingeschaltet im Druck', n(t.total_time) ? zeit(t.total_time) : null], ['Filament', n(t.total_filament_used) ? `${de(t.total_filament_used / 1e6, 2)} km` : null], ['Längster Druck', n(t.longest_print) ? zeit(t.longest_print) : null]]);
  const i = x.info || {}; const sy = x.system?.system_info || {}; const sp = x.prozess?.system_memory || {}; const wlan = x.prozess?.network?.wlan0;
  teil('Elektronik und Speicher', [['Steuerung', ZUSTAND[i.state] || i.state, i.state && i.state !== 'ready' ? i.state_message : ''], ['Name im Netzwerk', i.hostname], ['Eingeschaltet seit', n(x.prozess?.system_uptime) ? zeit(x.prozess.system_uptime) : null], ['Prozessorlast', mit(x.prozess?.system_cpu_usage?.cpu, ' %')], ['Arbeitsspeicher', n(sp.total) ? `${de(sp.used / 1024)} von ${de(sp.total / 1024)} MB belegt` : null], ['Speicherplatz', n(x.platte?.total) ? `${mb(x.platte.free)} frei von ${mb(x.platte.total)}` : null], ['WLAN-Verkehr gerade', n(wlan?.bandwidth) === null ? null : `${de(wlan.bandwidth / 1024, 1)} kB/s`], ['Betriebssystem', sy.distribution?.name], ['Klipper-Version', i.software_version],
    ...Object.entries(s).filter(([o, v]) => /^mcu( |$)/.test(o) && v?.mcu_version).map(([o, v]) => [{ mcu: 'Firmware Hauptplatine', 'mcu nozzle_mcu': 'Firmware Druckkopf', 'mcu rpi': 'Firmware Prozessor' }[o] || `Firmware ${o.slice(4)}`, v.mcu_version])]);
  return { teile, wartung: wartungszaehler(s['gcode_macro MAINTENANCE_ITEM']), karte: hoehenkarte(s.bed_mesh), roh: roh(s) };
}
module.exports = { details, wartungszaehler, hoehenkarte };
