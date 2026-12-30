'use strict';
// Liest einen Drucker mit Moonraker (steckt hinter Fluidd und Mainsail). Es gibt hier absichtlich nur Leseanfragen (GET):
// Orca-Buddy steuert den Drucker nicht.
const { details } = require('./details');
const TIMEOUT = 5000; const ENDE = 160000; const ANFANG = 120000; const MAX = 3e6;
const first = (v) => (Array.isArray(v) ? v[0] : v);
const num = (v) => { const n = Number(first(v)); return Number.isFinite(n) && first(v) !== null && first(v) !== '' ? n : null; };

// Aus der Adresse im Druckerprofil werden die Stellen, an denen Moonraker üblicherweise antwortet
function adressen(...roh) {
  const out = [];
  for (const r of roh) {
    const t = String(r ?? '').trim(); if (!t) continue;
    let u; try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `http://${t}`); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const add = (x) => { if (!out.includes(x)) out.push(x); };
    add(u.origin); if (!u.port) for (const p of [7125, 4408, 4409]) add(`http://${u.hostname}:${p}`);
  }
  return out;
}

// Orca schreibt Profile, Werte und Verbrauch als Kommentare in die Druckdatei
const WERTE = ['layer_height', 'initial_layer_print_height', 'wall_loops', 'sparse_infill_density', 'sparse_infill_pattern', 'seam_position', 'brim_type', 'enable_support', 'outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'initial_layer_speed', 'curr_bed_type',
  'nozzle_temperature', 'nozzle_temperature_initial_layer', 'textured_plate_temp', 'textured_plate_temp_initial_layer', 'hot_plate_temp', 'filament_flow_ratio', 'pressure_advance', 'filament_max_volumetric_speed', 'fan_min_speed', 'fan_max_speed', 'filament_retraction_length', 'chamber_temperature'];
const JE_FILAMENT = new Set(WERTE.slice(WERTE.indexOf('nozzle_temperature')));
// Listen: Texte mit ; getrennt und bei Bedarf in Anführungszeichen, Zahlen mit Komma
function liste(t) {
  if (t === undefined) return [];
  if (!/[";]/.test(t)) return t.split(',').map((x) => x.trim());
  const out = []; let s = ''; let q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q && c === '\\') s += t[++i] ?? ''; else if (c === '"') q = !q; else if (c === ';' && !q) { out.push(s.trim()); s = ''; } else s += c; }
  return [...out, s.trim()];
}
function parseGcode(text) {
  const v = {}; for (const m of text.matchAll(/^; ([a-z0-9_ [\]()]+?) = ([^\r\n]*)/gmi)) v[m[1]] ??= m[2];
  const zahlen = (k) => (v[k] === undefined ? [] : v[k].split(',').map((x) => Number(x) || 0));
  const namen = liste(v.filament_settings_id); const g = zahlen('filament used [g]');
  if (!g.length) return null;
  const mm = zahlen('filament used [mm]'); const typ = liste(v.filament_type); const farbe = liste(v.filament_colour); const kosten = zahlen('filament cost');
  const filamente = g.map((x, i) => ({ nr: i + 1, profil: namen[i] || '', typ: typ[i] || '', farbe: farbe[i] || '', g: x, mm: mm[i] || 0, kosten: kosten[i] || 0 }));
  const benutzt = filamente.filter((f) => f.g > 0);
  const werte = {};
  for (const k of WERTE) if (v[k] !== undefined) werte[k] = JE_FILAMENT.has(k) ? benutzt.map((f) => { const l = liste(v[k]); return l[f.nr - 1] ?? l[0]; }).join('; ') : v[k];
  return { filamente, werte, prozess: v.print_settings_id || '', maschine: v.printer_settings_id || '' };
}
function vorschaubild(text) {
  let best = null;
  for (const m of text.matchAll(/; thumbnail begin (\d+)x(\d+) \d+\r?\n([\s\S]*?); thumbnail end/g)) if (!best || +m[1] > best.w) best = { w: +m[1], data: m[3].replace(/[;\s]/g, '') };
  return best && /^iVBOR[A-Za-z0-9+/=]*$/.test(best.data) ? `data:image/png;base64,${best.data}` : '';
}

class Drucker {
  constructor({ kandidaten, apikey, fetch: f }) { this.kandidaten = kandidaten; this.apikey = apikey; this.fetch = f || fetch; this.base = ''; this.cache = new Map(); }

  async roh(pfad, { range, base = this.base, limit = MAX } = {}) {
    const headers = {}; if (range) headers.range = range; if (this.apikey) headers['x-api-key'] = this.apikey;
    const c = new AbortController(); const t = setTimeout(() => c.abort(), range ? 20000 : TIMEOUT);
    try {
      const r = await this.fetch(base + pfad, { headers, signal: c.signal, redirect: 'error' });
      if (r.status === 401 || r.status === 403) throw new Error('Der Drucker verlangt eine Anmeldung. Trage den API-Schlüssel im Druckerprofil in Orca ein.');
      if (!r.ok) throw Object.assign(new Error(`Der Drucker meldet Fehler ${r.status}`), { status: r.status });
      if (range && r.status !== 206 && Number(r.headers.get('content-length')) > limit) throw new Error('Der Drucker liefert keine Dateiausschnitte');
      const teile = []; let n = 0;
      for await (const x of r.body) { n += x.length; if (n > limit) throw new Error('Antwort des Druckers ist zu groß'); teile.push(Buffer.from(x)); }
      return Buffer.concat(teile).toString('utf8');
    } finally { clearTimeout(t); c.abort(); }
  }
  async get(pfad, opt) { const j = JSON.parse(await this.roh(pfad, { limit: 3e7, ...opt })); return j.result ?? j; }

  async verbinden() {
    if (this.base) return this.base;
    if (!this.kandidaten.length) throw new Error('Für diesen Drucker ist keine Adresse bekannt.');
    let grund = null;
    const ok = await Promise.all(this.kandidaten.map(async (b) => { try { const i = await this.get('/server/info', { base: b }); return i && 'klippy_state' in i ? b : null; } catch (e) { if (/Anmeldung/.test(e.message)) grund = e; return null; } }));
    this.base = ok.find(Boolean) || '';
    if (!this.base) throw grund || new Error('Der Drucker antwortet nicht. Ist er eingeschaltet und im selben Netzwerk?');
    return this.base;
  }

  async status() {
    try { return await this.status1(); } catch (e) { this.base = ''; throw e.name === 'AbortError' || e instanceof TypeError ? new Error('Der Drucker antwortet nicht. Ist er eingeschaltet und im selben Netzwerk?') : e; }
  }
  async status1() {
    await this.verbinden();
    this.objekte ??= (await this.get('/printer/objects/list')).objects || [];
    const fuehler = this.objekte.filter((o) => /^(extruder\d*|heater_bed|heater_generic .+|temperature_sensor .+|temperature_fan .+)$/.test(o));
    const will = [...fuehler, ...['print_stats', 'virtual_sdcard', 'display_status', 'box', 'filament_rack'].filter((o) => this.objekte.includes(o))];
    const s = (await this.get(`/printer/objects/query?${will.map(encodeURIComponent).join('&')}`)).status || {};
    const p = s.print_stats || {}; const v = s.virtual_sdcard || {}; const meta = v.cur_print_data?.metadata || {};
    const NAME = { extruder: 'Düse', heater_bed: 'Bett' };
    const temps = fuehler.filter((o) => num(s[o]?.temperature) !== null).map((o) => ({ name: NAME[o] || (/chamber/i.test(o) ? 'Kammer' : /mcu_temp/.test(o) ? 'Steuerplatine' : o.replace(/^\S+ /, '').replace(/_/g, ' ')), ist: num(s[o].temperature), soll: num(s[o].target) || 0 })).filter((t, i, a) => a.findIndex((x) => x.name === t.name) === i);
    const fort = num(v.progress) ?? num(s.display_status?.progress) ?? 0; const lief = num(p.print_duration) || 0; const plan = num(meta.estimated_time);
    const druckt = p.state === 'printing' || p.state === 'paused';
    return { zustand: p.state || 'unbekannt', druckt, datei: p.filename || '', fortschritt: druckt || p.state === 'complete' ? fort : 0, gelaufen: lief,
      rest: !druckt ? null : plan && plan > lief ? plan - lief : fort > 0.02 ? Math.max(0, lief / fort - lief) : null,
      schicht: num(p.info?.current_layer) ?? num(v.layer), schichten: num(p.info?.total_layer) ?? num(v.layer_count) ?? num(meta.layer_count), temps, cfs: cfs(s.box, s.filament_rack), meldung: p.message || '' };
  }

  // Alles, was der Drucker preisgibt. In Portionen, damit die Adresszeile nicht zu lang wird.
  async details() {
    await this.verbinden(); this.objekte ??= (await this.get('/printer/objects/list')).objects || [];
    const will = this.objekte.filter((o) => o !== 'configfile'); const s = {};
    for (let i = 0; i < will.length; i += 40) Object.assign(s, (await this.get(`/printer/objects/query?${will.slice(i, i + 40).map(encodeURIComponent).join('&')}`)).status);
    for (const [k, v] of Object.entries(s)) if (!v || (typeof v === 'object' && !Object.keys(v).length)) delete s[k];
    const still = (p) => this.get(p).catch(() => null);
    this.shaper ??= this.objekte.includes('configfile') ? (await still('/printer/objects/query?configfile=settings'))?.status?.configfile?.settings?.input_shaper || false : false;
    const [info, system, prozess, summen, ordner] = await Promise.all([still('/printer/info'), still('/machine/system_info'), still('/machine/proc_stats'), still('/server/history/totals'), still('/server/files/directory?path=gcodes')]);
    return details(s, { info, system, prozess, summen: summen?.job_totals, platte: ordner?.disk_usage, shaper: this.shaper || null });
  }

  // Alle beendeten Drucke, neueste zuerst; seitenweise, bis alles Bekannte erreicht ist
  async drucke(kennt = () => false) {
    await this.verbinden(); const out = [];
    for (let start = 0; start < 5000; start += 100) {
      const { jobs = [] } = await this.get(`/server/history/list?limit=100&start=${start}&order=desc`);
      out.push(...jobs.filter((j) => j.status !== 'in_progress' && !kennt(j)));
      if (jobs.length < 100 || (jobs.length && kennt(jobs[jobs.length - 1]))) break;
    }
    return out;
  }
  async stunden() { await this.verbinden(); const t = (await this.get('/server/history/totals')).job_totals || {}; return (num(t.total_print_time) || 0) / 3600; }
  async dateien() { await this.verbinden(); return new Map((await this.get('/server/files/list?root=gcodes')).map((f) => [f.path, f.modified])); }
  pfad(datei) { return `/server/files/gcodes/${datei.split('/').map(encodeURIComponent).join('/')}`; }
  async druckdatei(datei) { await this.verbinden(); return parseGcode(await this.roh(this.pfad(datei), { range: `bytes=-${ENDE}` })); }
  async bild(datei) {
    if (!this.cache.has(datei)) { await this.verbinden(); if (this.cache.size > 40) this.cache.clear(); this.cache.set(datei, vorschaubild(await this.roh(this.pfad(datei), { range: `bytes=0-${ANFANG}` }).catch(() => ''))); }
    return this.cache.get(datei);
  }
}

// Creality-Filamentwechsler (CFS): vier Fächer je Einheit
function cfs(box, rack) {
  const farbe = (x) => { const m = String(x ?? '').match(/^#?0?([0-9a-f]{6})$/i); return m ? `#${m[1].toUpperCase()}` : ''; };
  const typ = {}; for (const r of box?.same_material || []) if (Array.isArray(r)) for (const f of [].concat(r[2] ?? [])) typ[f] = r[3] || '';
  const einheiten = Object.entries(box || {}).filter(([k, v]) => /^T\d+$/.test(k) && v && v.state && !/^none$/i.test(v.state) && Array.isArray(v.color_value)).map(([k, v]) => ({
    name: k.replace('T', 'CFS '), temperatur: num(v.temperature), feuchte: num(v.dry_and_humidity), version: v.version && v.version !== '-1' ? String(v.version) : '',
    faecher: v.color_value.map((c, i) => { const f = 'ABCDEFGH'[i]; return { fach: f, farbe: farbe(c), typ: typ[k + f] || '', leer: !farbe(c), hersteller: /^(unknown|none|-1)?$/i.test(String(v.vender?.[i] ?? '')) ? '' : String(v.vender[i]), restlaenge: num(v.remain_len?.[i]) > 0 ? num(v.remain_len[i]) : null }; }) }));
  const aussen = farbe(first(rack?.color_value));
  return { einheiten, aussen: aussen ? { fach: 'außen', farbe: aussen, typ: '' } : null };
}

module.exports = { Drucker, adressen, parseGcode, vorschaubild, cfs };
