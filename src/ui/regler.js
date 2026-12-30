'use strict';
// Schieberegler: In der Mitte steht immer der Standard (Vorlage oder Projekt), links ist weniger, rechts mehr.
// Beide Hälften haben einen eigenen Maßstab. Nur Einstellungen mit sinnvollem Bereich bekommen einen Regler,
// das Zahlenfeld daneben nimmt weiterhin jeden Wert, den Orca erlaubt.
const REGLER = [ // [Schlüssel, (Standard, Düse) => [von, bis, Schritt] oder null]
  [/^(layer_height|initial_layer_print_height)$/, (s, d) => [0.2 * d, 0.8 * d, 0.01]],
  [/^(min|max)_layer_height$/, (s, d) => [0.1 * d, 0.8 * d, 0.01]],
  [/_line_width$|^line_width$/, (s, d) => (s ? [0.8 * d, 1.6 * d, 0.01] : null)],
  [/^wall_loops$|_shell_layers$/, (s) => [s ? 1 : 0, Math.max(8, 2 * s), 1]],
  [/_shell_thickness$/, (s) => [0, Math.max(2, 2 * s), 0.1]],
  [/^(skirt_loops|slow_down_layers|raft_layers|close_fan_the_first_x_layers|full_fan_speed_layer)$/, (s) => [0, Math.max(10, 2 * s), 1]],
  [/^(brim_width|skirt_distance)$/, (s) => [0, Math.max(15, 2 * s), 0.5]],
  [/^(xy_hole_compensation|xy_contour_compensation|z_offset)$/, (s) => [s - 0.3, s + 0.3, 0.01]],
  [/^(elefant_foot_compensation|support_(top|bottom)_z_distance|brim_object_gap|raft_contact_distance)$/, (s) => [0, Math.max(0.5, 2 * s), 0.01]],
  [/^support_object_xy_distance$/, (s) => [0, Math.max(1.5, 2 * s), 0.05]],
  [/^support_(base_pattern|interface|bottom_interface)_spacing$/, (s) => [0, Math.max(3, 2 * s), 0.1]],
  [/^support_threshold_angle$/, () => [0, 80, 1]],
  [/^tree_support_(branch_angle|angle_slow|branch_angle_organic)$/, () => [10, 60, 1]],
  [/^(infill_wall_overlap|top_bottom_infill_wall_overlap)$/, (s) => [0, Math.max(50, s), 1]],
  [/^(filament_|support_)?ironing_spacing$/, () => [0.05, 0.4, 0.01]], [/^(filament_|support_)?ironing_flow$/, () => [0, 40, 1]],
  [/^(nozzle_temperature|nozzle_temperature_initial_layer)$/, (s) => (s ? [s - 30, s + 30, 1] : null)],
  [/plate_temp(_initial_layer)?$/, (s) => (s ? [Math.max(0, s - 30), Math.min(120, s + 30), 1] : null)], [/^chamber_temperature$/, () => [0, 65, 1]],
  [/flow_ratio$/, (s) => (s ? [s - 0.15, s + 0.15, 0.005] : null)], [/^(internal_)?bridge_flow$/, (s) => [s - 0.4, s + 0.4, 0.01]],
  [/^pressure_advance$/, (s) => [0, Math.max(0.08, 2 * s), 0.001]], [/^filament_max_volumetric_speed$/, (s) => (s ? [0.25 * s, 2 * s, 0.5] : null)],
  [/^(filament_)?retraction_length$/, (s) => [0, Math.max(2, 2 * s), 0.05]], [/^(filament_)?z_hop$/, (s) => [0, Math.max(1, 2 * s), 0.05]], [/^(filament_)?wipe_distance$/, (s) => [0, Math.max(4, 2 * s), 0.1]],
  [/^slow_down_layer_time$/, (s) => [0, Math.max(30, 2 * s), 1]], [/^fan_cooling_layer_time$/, (s) => [0, Math.max(100, 2 * s), 1]],
  [/^(filament_shrink|filament_shrinkage_compensation_z)$/, (s) => [s - 3, s + 3, 0.05]],
];
const NIE = /^(machine_max|filament_(loading|unloading|cooling|stamping|toolchange)|wipe_tower|(min|max)_resonance|preheat|time_)/;
const zahl = (v) => { const t = String(Array.isArray(v) ? (v.length === 1 ? v[0] : '') : v ?? '').trim(); return /^-?(\d+\.?\d*|\.\d+)%?$/.test(t) ? { n: parseFloat(t), p: t.endsWith('%') } : null; };
const runde = (n, schritt) => Number(n.toFixed((String(schritt).split('.')[1] || '').length));

// → { von, bis, schritt, std, ist, prozent } oder null
function reglerBereich(key, def, std, ist, duese = 0.4) {
  if (def.enum || /^co(Bool|String|Point)/.test(def.type) || NIE.test(key)) return null;
  const s = zahl(std); const i = zahl(ist); if (!s || !i || (s.p !== i.p && !/^coPercents?$/.test(def.type))) return null; const n = s.n; let r;
  const regel = REGLER.find(([re]) => re.test(key));
  // Breiten, Tempo und Ähnliches dürfen auch Prozent sein. Dafür gelten die Millimeter-Regeln nicht.
  if (s.p && !/^coPercents?$/.test(def.type)) r = n ? [0, Math.max(100, 2 * n), 1] : null;
  else if (regel) r = regel[1](n, duese);
  else if (/speed/.test(key) && /^mm\/s/.test(def.unit)) r = n > 0 ? [0.2 * n, 2 * n, n < 40 ? 1 : 5] : null;
  else if (/acceleration/.test(key)) r = n > 0 ? [0.1 * n, 2 * n, n < 2000 ? 50 : 100] : null;
  else if (/_jerk$/.test(key)) r = n > 0 ? [1, 2 * n, 1] : null;
  else if (def.unit === '%' && def.min >= 0 && def.max <= 100) r = [def.min, def.max, 1];
  if (!r) return null; let [von, bis, schritt] = r;
  von = runde(Math.max(von, def.min ?? -Infinity), schritt); bis = runde(Math.min(bis, def.max ?? Infinity), schritt);
  von = Math.min(von, n, i.n); bis = Math.max(bis, n, i.n); return von < bis ? { von, bis, schritt, std: n, ist: i.n, prozent: s.p || i.p } : null;
}
// Stellung -1 … 0 … 1 und zurück
const zuStellung = (b, w) => { const h = w < b.std ? b.std - b.von : b.bis - b.std; return h ? Math.max(-1, Math.min(1, (w - b.std) / h)) : 0; };
function zuWert(b, p) {
  if (Math.abs(p) < 0.03) return b.std; const roh = b.std + p * (p < 0 ? b.std - b.von : b.bis - b.std);
  return Math.max(b.von, Math.min(b.bis, runde(Math.round(roh / b.schritt) * b.schritt, b.schritt)));
}
// Pfeiltasten: nächster Wert im Raster, am Standard wird angehalten
function naechster(b, w, richtung) {
  const g = w / b.schritt; const k = richtung > 0 ? Math.floor(g + 1e-6) + 1 : Math.ceil(g - 1e-6) - 1; let n = runde(k * b.schritt, b.schritt);
  if ((w < b.std && n > b.std) || (w > b.std && n < b.std)) n = b.std; return Math.max(b.von, Math.min(b.bis, n));
}

// o: { b, name, einheit, bezug: 'Vorlage'|'Projekt', zeigen(Wert), setzen(Wert) }
function regler(o) {
  const { b } = o; const de = (n) => String(n).replace('.', ',') + (b.prozent ? ' %' : o.einheit ? ` ${o.einheit}` : ''); let wert = b.ist; let uhr = null;
  const balken = el('i', { class: 'abw' }); const inp = el('input', { type: 'range', min: -1000, max: 1000, step: 1, 'aria-label': `${o.name}: Regler`, title: `${de(b.von)} bis ${de(b.bis)}. Orange = ${o.bezug} (${de(b.std)}). Andere Werte ins Feld eintragen.` });
  const node = el('div', { class: 'regler' }, el('span', { class: 'flaeche' }, el('i', { class: 'bahn' }), balken, el('i', { class: 'std' })), inp);
  const male = (stellen) => {
    const p = zuStellung(b, wert); if (stellen) inp.value = Math.round(p * 1000); const x = stellen ? p : inp.value / 1000;
    balken.style.left = `${50 + Math.min(0, x) * 50}%`; balken.style.width = `${Math.abs(x) * 50}%`; node.classList.toggle('null', wert === b.std);
    inp.setAttribute('aria-valuetext', `${de(wert)}, ${o.bezug} ${de(b.std)}`);
  };
  const fertig = () => { if (uhr) { clearTimeout(uhr); uhr = null; } if (wert !== b.ist) o.setzen(wert); };
  inp.addEventListener('input', () => { wert = zuWert(b, inp.value / 1000); if (wert === b.std) inp.value = 0; male(false); o.zeigen(wert); });
  inp.addEventListener('change', () => { male(true); fertig(); });
  inp.addEventListener('keydown', (e) => {
    const mal = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key]; if (!mal && e.key !== 'Home' && e.key !== 'End') return; e.preventDefault();
    if (mal) for (let i = 0; i < Math.abs(mal); i++) wert = naechster(b, wert, mal); else wert = e.key === 'Home' ? b.von : b.bis;
    male(true); o.zeigen(wert); clearTimeout(uhr); uhr = setTimeout(fertig, 400);
  });
  inp.addEventListener('blur', () => { if (uhr) fertig(); });
  male(true); return node;
}
if (typeof module !== 'undefined') module.exports = { reglerBereich, zuStellung, zuWert, naechster };
