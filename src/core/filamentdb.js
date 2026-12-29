'use strict';
// Ulrichs Filamentdatenbank: Farbe, Name, Hersteller, Sorte, Stand, Bestand (Ampel), Sterne, Notiz.
// Messwerte (Düse, Fluss, PA …) kommen immer aus Orca. Orca ist maßgeblich.
const fs = require('node:fs');
const path = require('node:path');
const { writeAtomic } = require('./orca');
const { ableiten } = require('./ableiten');

const HTML_K2 = 'Filamentprofile K2.html'; const HTML_NEU = 'Filamentprofile.html'; const STOCK = 'filamentbestand.json'; const DATA = 'orca-buddy-filamente.json';
const FIELDS = ['farbe', 'name', 'hersteller', 'sorte', 'stand', 'bestand', 'sterne', 'notiz'];
const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

function readHtml(html) {
  const out = {};
  for (const [, attrs, body] of html.matchAll(/<article class="card[^"]*"([^>]*)>([\s\S]*?)<\/article>/g)) {
    const a = (n) => un(attrs.match(new RegExp(`data-${n}="([^"]*)"`))?.[1] ?? '');
    const key = a('key'); if (!key) continue;
    out[key] = { farbe: body.match(/class="sw" style="--c:(#[0-9a-fA-F]{6})"/)?.[1] || '', name: a('label'), hersteller: a('vendor'), sorte: a('sorte'),
      stand: un(body.match(/<span class="badge[^"]*">([^<]*)</)?.[1] ?? ''), bestand: '', sterne: 0, notiz: un(body.match(/<p class="notiz">([^<]*)</)?.[1] ?? '') };
  }
  const i = html.indexOf('var DEFAULTS=');
  if (i >= 0) {
    const end = html.indexOf('};', i);
    try { stock(out, JSON.parse(html.slice(i + 13, end + 1).replace(/<\\\//g, '</'))); } catch { /* ohne Bestand weiter */ }
  }
  return out;
}
function stock(target, p) {
  for (const [k, v] of Object.entries(p || {})) if (v && typeof v === 'object') {
    target[k] ??= {};
    target[k].bestand = ['g', 'y', 'r'].includes(v.a) ? v.a : ''; target[k].sterne = Math.min(4, Math.max(0, Number(v.s) || 0));
  }
}
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

class FilamentDb {
  constructor(dir, store, dataDir) { this.dir = dir; this.store = store; this.assets = dataDir; this.html = fs.existsSync(path.join(dir, HTML_K2)) ? HTML_K2 : HTML_NEU; }
  p(f) { return path.join(this.dir, f); }

  load() {
    this.items = {}; this.source = 'leer';
    const data = this.p(DATA);
    if (fs.existsSync(data)) { this.items = JSON.parse(fs.readFileSync(data, 'utf8')).filamente || {}; this.source = DATA; }
    else if (fs.existsSync(this.p(this.html))) { this.items = readHtml(fs.readFileSync(this.p(this.html), 'utf8')); this.source = this.html; }
    // Klicks aus der HTML-Seite („Sichern“) übernehmen, wenn sie neuer sind
    if (mtime(this.p(STOCK)) > mtime(data) + 1000) {
      try { stock(this.items, JSON.parse(fs.readFileSync(this.p(STOCK), 'utf8')).profiles); } catch { this.store.warnings.push(`${STOCK} ist nicht lesbar`); }
    }
    this.seen = [this.html, STOCK, DATA].map((f) => mtime(this.p(f)));
    return this;
  }

  note(name) {
    const d = { stand: '–', bestand: '', sterne: 0, notiz: '', ...this.guess(name) };
    if (this.items[name]) d.farbe = ''; // geprüfter Eintrag ohne Farbe bleibt ohne Farbe
    const n = this.items[name] || {};
    for (const f of FIELDS) if (n[f] !== undefined && n[f] !== '') d[f] = n[f];
    return d;
  }

  // Vorschlag aus dem Orca-Profil für alles, was noch niemand eingetragen hat
  guess(name) {
    const v = this.store.own.filament.has(name) ? this.store.resolve('filament', name).values : {}; const one = (k) => String([].concat(v[k]?.value ?? '')[0] ?? '');
    return ableiten(name, { hersteller: one('filament_vendor'), farbe: one('default_filament_colour'), typ: one('filament_type') });
  }
  missing() { return [...this.store.own.filament.keys()].filter((n) => !this.items[n]); }

  row(name) {
    const r = this.store.resolve('filament', name);
    const g = (k) => ({ v: [].concat(r.values[k]?.value ?? '')[0] ?? '', own: k in r.own });
    return { key: name, ...this.note(name), typ: g('filament_type').v || '?', inOrca: true, w: {
      t: g('nozzle_temperature'), t1: g('nozzle_temperature_initial_layer'), tlo: g('nozzle_temperature_range_low'), thi: g('nozzle_temperature_range_high'),
      b: g('textured_plate_temp'), b1: g('textured_plate_temp_initial_layer'), flow: g('filament_flow_ratio'), pa: g('pressure_advance'), vol: g('filament_max_volumetric_speed'),
      ret: g('filament_retraction_length'), rsp: g('filament_retraction_speed'), zhop: g('filament_z_hop'), ztype: g('filament_z_hop_types'), zwhere: g('filament_retract_lift_enforce'),
      fmin: g('fan_min_speed'), fmax: g('fan_max_speed'), layer: g('slow_down_layer_time'), aux: g('additional_cooling_fan_speed'), soft: g('temperature_vitrification'), cost: g('filament_cost') } };
  }

  list() {
    const own = [...this.store.own.filament.keys()];
    const order = Object.keys(this.items); const pos = (n) => { const i = order.indexOf(n); return i < 0 ? 1e6 : i; };
    const rows = own.sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'de')).map((n) => this.row(n));
    for (const n of order) if (!this.store.own.filament.has(n)) rows.push({ key: n, ...this.note(n), inOrca: false, typ: '', w: {} });
    return rows;
  }

  update(name, patch) {
    const cur = this.note(name);
    for (const [k, v] of Object.entries(patch)) {
      if (!FIELDS.includes(k)) throw new Error(`Das Feld „${k}“ gibt es in der Filamentdatenbank nicht`);
      if (k === 'farbe' && v && !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('Farbe bitte als #RRGGBB angeben');
      if (k === 'bestand' && !['', 'g', 'y', 'r'].includes(v)) throw new Error('Bestand ist g (vorhanden), y (geht zur Neige), r (leer) oder leer');
      cur[k] = k === 'sterne' ? Math.min(4, Math.max(0, Math.round(Number(v) || 0))) : String(v ?? '');
    }
    this.items[name] = { ...cur };
  }
  // Startassistent: geprüfte Vorschläge übernehmen, vorhandene Einträge bleiben unberührt
  adopt(rows) { for (const { key, ...patch } of rows) if (this.store.own.filament.has(key) && !this.items[key]) this.update(key, patch); }
  forget(name) { if (this.store.own.filament.has(name)) throw new Error('Das Profil gibt es noch in Orca'); delete this.items[name]; }
  rename(from, to) { if (this.items[from]) this.items[to] = { ...this.items[from], stand: 'in Arbeit' }; }

  // backup: Sicherung anlegen (abschaltbar für schnelle Klicks auf Ampel und Sterne)
  save(note = 'Filamentdatenbank geändert') {
    const files = [this.html, STOCK, DATA].map((f) => this.p(f));
    if (this.seen && files.some((f, i) => mtime(f) !== this.seen[i])) {
      const mine = this.items; this.load();
      for (const [k, v] of Object.entries(mine)) this.items[k] = v;
    }
    this.store.backup(files, note);
    const profiles = Object.fromEntries(Object.entries(this.items).filter(([, v]) => v.bestand || v.sterne).map(([k, v]) => [k, { a: v.bestand || '', s: v.sterne || 0 }]));
    writeAtomic(files[0], this.render());
    writeAtomic(files[1], JSON.stringify({ version: 1, saved: new Date().toISOString(), profiles }, null, 2));
    writeAtomic(files[2], JSON.stringify({ version: 1, filamente: this.items }, null, 2));
    this.seen = files.map(mtime);
  }

  printerDefaults() {
    const m = this.store.conf.machine; const v = (k) => (m ? [].concat(this.store.value('machine', m, k) ?? '')[0] : '') ?? '';
    return { ret: v('retraction_length'), rsp: v('retraction_speed'), zhop: v('z_hop') };
  }

  // Gleiches Aussehen wie bisher (früher: filamentprofile-html.py)
  render() {
    const rows = this.list().filter((r) => r.inOrca && !r.key.endsWith('- Kopieren')); const drv = this.printerDefaults();
    const num = (x) => { const n = parseFloat(x); return x === '' || x === undefined || x === 'nil' || Number.isNaN(n) ? null : n; };
    const de = (n, dec) => (n === null ? '–' : (dec === undefined ? String(+n.toFixed(3)) : n.toFixed(dec)).replace('.', ','));
    const val = (p, unit = '', dec, fb) => {
      const n = num(p.v);
      if (n === null && num(fb) !== null) return `<span class="v drv" title="Druckervorgabe">${de(num(fb), dec)}${unit}</span>`;
      return `<span class="v ${p.own ? 'own' : 'tpl'}" title="${p.own ? 'eigener Wert im Profil' : 'aus der Vorlage geerbt'}">${de(n, dec)}${unit}</span>`;
    };
    const ZT = { 'Slope Lift': 'Steigung', 'Normal Lift': 'normal', 'Spiral Lift': 'Spirale', 'Auto Lift': 'automatisch' };
    const ZW = { 'All Surfaces': 'alle Oberflächen', 'Top Only': 'nur oben', 'Bottom Only': 'nur unten', 'Top and Bottom': 'oben und unten' };
    const d = (x) => { const n = num(x.v); return n === null ? '' : n; };
    const card = (r, i) => {
      const w = r.w; const cls = r.stand === 'in Arbeit' ? 'work' : r.stand === 'übernommen' ? 'copy' : 'ok';
      const t1 = num(w.t1.v); const fan = num(w.fmin.v) !== num(w.fmax.v) ? `${de(num(w.fmin.v), 0)}–${de(num(w.fmax.v), 0)} %` : `${de(num(w.fmax.v), 0)} %`;
      const z = [w.ztype.v, w.zwhere.v].filter((x) => x && x !== 'nil').map((x) => ZT[x] || ZW[x] || x).join(', ') || 'Art wie Drucker';
      const stars = [1, 2, 3, 4].map((n) => `<button type="button" class="star" data-n="${n}" aria-label="${n} Sterne">★</button>`).join('');
      return `
<article class="card ${cls} ${r.typ === 'PETG' ? 'petg' : 'pla'}" data-key="${h(r.key)}" data-order="${i}" data-type="${h(r.typ)}" data-sorte="${h(r.sorte)}" data-vendor="${h(r.hersteller)}" data-label="${h(r.name)}" data-t="${d(w.t)}" data-flow="${d(w.flow)}" data-pa="${d(w.pa)}" data-vol="${d(w.vol)}">
  <header>${r.farbe ? `<span class="sw" style="--c:${h(r.farbe)}"></span>` : '<span class="sw unk" title="Farbe nicht notiert">?</span>'}<div><h3>${h(r.name)}</h3><code>${h(r.key)}</code>
    <div class="stars" role="group" aria-label="Bewertung">${stars}</div></div>
    <span class="badge ${cls}">${h(r.stand)}</span></header>
  <div class="core">
    <div><b>Düse</b>${val(w.t, ' °C', 0)}${t1 !== null && t1 !== num(w.t.v) ? `<small>erste Schicht ${val(w.t1, ' °C', 0)}</small>` : ''}</div>
    <div><b>Fluss</b>${val(w.flow)}</div>
    <div><b>PA</b>${val(w.pa)}</div>
    <div><b>Volumen</b>${val(w.vol, ' mm³/s')}<i class="bar"><i style="width:${(Math.min((num(w.vol.v) || 0) / 30, 1) * 100).toFixed(0)}%"></i></i></div>
  </div>
  <dl>
    <dt>Bett 1. / weitere</dt><dd>${val(w.b1, ' °C', 0)} / ${val(w.b, ' °C', 0)}</dd>
    <dt>Bauteillüfter</dt><dd><span class="v ${w.fmin.own || w.fmax.own ? 'own' : 'tpl'}">${fan}</span>${num(w.aux.v) ? ` · Hilfslüfter ${val(w.aux, ' %', 0)}` : ''}</dd>
    <dt>Schichtdauer-Schwelle</dt><dd>${val(w.layer, ' s', 0)}</dd>
    <dt>Rückzug</dt><dd>${val(w.ret, ' mm', undefined, drv.ret)} bei ${val(w.rsp, ' mm/s', 0, drv.rsp)}</dd>
    <dt>Z-Hub</dt><dd>${val(w.zhop, ' mm', undefined, drv.zhop)} · ${h(z)}</dd>
    <dt>Düsenbereich</dt><dd>${val(w.tlo, '', 0)}–${val(w.thi, ' °C', 0)}</dd>
    <dt>Erweichung</dt><dd>${val(w.soft, ' °C', 0)}</dd>
  </dl>${r.notiz ? `\n  <p class="notiz">${h(r.notiz)}</p>` : ''}
  <div class="cfoot"><span class="amptxt"></span><button type="button" class="amp" aria-label="Bestand"></button></div>
</article>`;
    };
    const cards = rows.map((r, i) => [r, card(r, i)]);
    const rank = (t) => ({ PLA: 0, PETG: 1 }[t] ?? 2); const types = [...new Set(rows.map((r) => r.typ))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const k2 = this.html === HTML_K2; const active = this.store.printers().find((p) => p.name === this.store.conf.machine);
    const title = k2 ? 'Filamentprofile K2' : 'Filamentprofile'; const sub = k2 ? 'Creality K2 · Düse 0,4 mm · texturierte PEI-Platte · ' : active ? `${h(active.model)} · Düse ${active.nozzle.replace('.', ',')} mm · ` : '';
    const btn = (attr, v, t) => `<button type="button" class="btn" data-${attr}="${h(v)}">${t}</button>`;
    const vendors = [...new Set(rows.map((r) => r.hersteller).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')).map((v) => btn('vendor-filter', v, h(v))).join('');
    const sort = [['sorte', 'Sorte'], ['vendor', 'Hersteller'], ['t', 'Düse'], ['flow', 'Fluss'], ['pa', 'PA'], ['vol', 'Volumen'], ['s', '★ Sterne'], ['amp', '● Ampel']]
      .map(([k, t]) => `<button type="button" class="btn" data-sort="${k}" title="Klick: sortieren · noch einmal: Richtung umdrehen · Rechtsklick: Sortierung aus">${t}<span class="dir"></span></button>`).join('');
    const table = rows.map((r) => `<tr><td>${r.farbe ? `<span class="sw s" style="--c:${h(r.farbe)}"></span>` : '<span class="sw s unk">?</span>'}${h(r.name)}</td><td>${h(r.typ)}</td><td>${val(r.w.t, ' °C', 0)}</td><td>${val(r.w.flow)}</td><td>${val(r.w.pa)}</td><td>${val(r.w.b1, '', 0)} / ${val(r.w.b, ' °C', 0)}</td><td>${val(r.w.vol, ' mm³/s')}</td></tr>`).join('\n');
    const defaults = JSON.stringify(Object.fromEntries(rows.map((r) => [r.key, { a: r.bestand, s: r.sterne }]))).replace(/<\//g, '<\\/');
    const css = fs.readFileSync(path.join(this.assets, 'filamentseite.css'), 'utf8'); const js = fs.readFileSync(path.join(this.assets, 'filamentseite.js'), 'utf8');
    const now = new Date().toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}.notiz{margin:4px 0;font-size:13px;color:var(--mute);white-space:pre-line}</style></head>
<body><div class="wrap">
<h1>${title}</h1>
<p class="sub">${sub}${rows.length} Profile, direkt aus OrcaSlicer gelesen · erzeugt am ${now}</p>
<div class="legend"><span><span class="v own">fett</span> = eigener Wert im Profil</span><span><span class="v tpl">grau</span> = aus der Vorlage geerbt</span><span><span class="v drv">kursiv</span> = Druckervorgabe</span>
<span><i style="background:var(--g)"></i>vorhanden <i style="background:var(--y);margin-left:6px"></i>geht zur Neige <i style="background:var(--r);margin-left:6px"></i>leer – Klick auf den Punkt schaltet weiter</span>
<span>Sterne und Ampel merkt sich der Browser; „Sichern“ fragt, wohin (Ziel: _assets/filamentbestand.json), danach wird jede Änderung dorthin mitgesichert und von Orca-Buddy übernommen</span></div>
<div class="bar-tools">
 <div class="row"><span>Sortieren</span>${sort}<button type="button" class="btn" id="reset">Zurücksetzen</button></div>
 <div class="row"><span>Sorte</span><button type="button" class="btn on" data-type-filter="all">Alle</button>${types.map((t) => btn('type-filter', t, `<i style="background:var(--${t === 'PETG' ? 'petg' : 'pla'})"></i>${h(t)}`)).join('')}</div>
 <div class="row"><span>Hersteller</span><button type="button" class="btn on" data-vendor-filter="all">Alle</button>${vendors}</div>
 <div class="row"><span>Bestand</span><button type="button" class="btn on" data-filter="all">Alle</button><button type="button" class="btn" data-filter="g"><i style="background:var(--g)"></i>vorhanden</button><button type="button" class="btn" data-filter="y"><i style="background:var(--y)"></i>geht zur Neige</button><button type="button" class="btn" data-filter="r"><i style="background:var(--r)"></i>leer</button>
  <span class="savest" id="savest"></span><button type="button" class="btn save" id="save" title="Sterne und Ampel in filamentbestand.json im Ordner _assets sichern">Sichern</button><button type="button" class="btn" id="load" title="filamentbestand.json einlesen">Laden</button><input type="file" id="loadfile" accept=".json,application/json" hidden></div>
</div>
${types.map((t) => { const l = cards.filter(([r]) => r.typ === t); return `<section data-typ="${h(t)}"${t === 'PETG' ? ' class="petg"' : ''}><h2><span class="dot"></span>${h(t)} (${l.length})</h2><div class="grid">${l.map((c) => c[1]).join('')}</div></section>`; }).join('\n')}
<section id="sorted" class="hidden"><h2 id="stitle">Sortiert</h2><div class="grid"></div></section>
<section id="vergleich"><h2><span class="dot"></span>Vergleich</h2><div class="tbl"><table>
<thead><tr><th>Filament</th><th>Typ</th><th>Düse</th><th>Fluss</th><th>PA</th><th>Bett 1. / weitere</th><th>Volumen</th></tr></thead>
<tbody>${table}</tbody></table></div></section>
<footer>Orca ist maßgeblich. Diese Seite wird von <b>Orca-Buddy</b> gepflegt und bei jeder Änderung neu erzeugt.${k2 ? ' Herleitung der Werte: „Übersicht – Druckparameter aller Filamente K2 (OrcaSlicer)“ im Vault.' : ''}</footer>
</div><div class="toast" id="toast" role="status"></div>
<script>var DEFAULTS=${defaults};${js}</script></body></html>`;
  }
}
module.exports = { FilamentDb, readHtml, HTML_K2, HTML_NEU, STOCK, DATA };
