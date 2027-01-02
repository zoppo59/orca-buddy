'use strict';
const $ = (s) => document.querySelector(s);
const call = (...a) => window.ob.call(...a);
// Baut Elemente ohne innerHTML: Profilnamen und Notizen können so nie als Code wirken.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'style') Object.assign(n.style, v);
    else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return n;
}
let toastTimer;
function toast(t) { const b = $('#toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('on'), 4500); }

const VIEWS = { start: 'Übersicht', filament: 'Filamente', process: 'Druckprofile', machine: 'Drucker & Düsen', project: 'Projekt & Objekte', rezepte: 'Rezepte', status: 'Drucker & CFS live', verlauf: 'Druckverlauf', spulen: 'Spulen', wartung: 'Wartung', ki: 'KI-Assistent', backups: 'Sicherungen', settings: 'Einstellungen' };
const KIND = { machine: 'Drucker/Düse', process: 'Druckprofil', filament: 'Filament' };
const AMP = { g: 'vorhanden', y: 'geht zur Neige', r: 'leer', '': 'Bestand?' }; const AMP_NEXT = { '': 'g', g: 'y', y: 'r', r: '' };
const QUICK = {
  process: ['layer_height', 'initial_layer_print_height', 'wall_loops', 'top_shell_layers', 'bottom_shell_layers', 'sparse_infill_density', 'sparse_infill_pattern', 'top_surface_pattern', 'seam_position', 'ironing_type', 'enable_support', 'support_type', 'support_threshold_angle', 'support_top_z_distance', 'brim_type', 'brim_width', 'skirt_loops', 'outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'top_surface_speed', 'travel_speed', 'default_acceleration', 'wall_generator', 'enable_prime_tower', 'xy_hole_compensation', 'xy_contour_compensation'],
  filament: ['nozzle_temperature', 'nozzle_temperature_initial_layer', 'textured_plate_temp', 'textured_plate_temp_initial_layer', 'filament_flow_ratio', 'enable_pressure_advance', 'pressure_advance', 'filament_max_volumetric_speed', 'fan_min_speed', 'fan_max_speed', 'additional_cooling_fan_speed', 'slow_down_layer_time', 'filament_retraction_length', 'filament_retraction_speed', 'filament_z_hop', 'filament_z_hop_types', 'filament_retract_lift_enforce', 'filament_cost', 'filament_density', 'chamber_temperature'],
  machine: ['nozzle_diameter', 'nozzle_type', 'min_layer_height', 'max_layer_height', 'z_offset', 'retraction_length', 'retraction_speed', 'deretraction_speed', 'z_hop', 'z_hop_types', 'print_host', 'printable_height', 'machine_max_acceleration_x', 'machine_max_acceleration_y', 'machine_max_speed_x', 'machine_max_speed_y'],
};
const S = { view: 'start', state: null, schema: null, sel: {}, pending: new Map(), tab: {}, mode: 'advanced', ownOnly: false, find: '', listFind: '', object: null, fil: Filter.LEER() };

const isStr = (d) => /^coStrings?$/.test(d.type);
const text = (d, v) => (v === undefined || v === null ? '' : Array.isArray(v) ? v.join(isStr(d) ? '\n' : '; ') : String(v));
const nice = (d, v) => {
  const t = text(d, v);
  if (/^coBool/.test(d.type)) return t.split('; ').map((x) => (x === '1' ? 'Ja' : x === '0' ? 'Nein' : 'wie Drucker')).join('; ');
  if (d.enum) return t.split('; ').map((x) => d.enum.find((e) => e[0] === x)?.[1] ?? (x === 'nil' ? 'wie Drucker' : x)).join('; ');
  if (t === 'nil') return 'wie Drucker';
  if (t === '') return '(leer)';
  const short = t.length > 160 ? `${t.slice(0, 160)} …` : t;
  return isStr(d) ? short : short.replace(/\./g, ',') + (d.unit && !t.endsWith('%') ? ` ${d.unit}` : '');
};
const pkey = (kind, name) => `${kind}|${name}`;

// „Min“, „Typ“ und doppelte Namen sind ohne ihren Abschnitt nicht zu verstehen
function nameLabels() {
  for (const defs of Object.values(S.schema.kinds)) {
    const n = {}; for (const d of Object.values(defs)) n[d.label] = (n[d.label] || 0) + 1;
    for (const d of Object.values(defs)) d.full = d.group && d.group !== d.label && (n[d.label] > 1 || d.label.length < 9) ? `${d.group}: ${d.label}` : d.label;
  }
}
// ---------- Rahmen
async function refresh() { S.state = await call('state'); drawNav(); await draw(); drawBar(); }
function drawNav() {
  const s = S.state; const c = { ...s.counts, spulen: s.werk?.spulen }; const rot = { wartung: s.werk?.faellig.length, start: s.befund?.length };
  const punkt = (k) => el('button', { class: S.view === k ? 'on' : '', title: VIEWS[k], 'aria-current': S.view === k ? 'page' : null, onclick: () => go(k) }, zeichen(k), el('span', { class: 'grow' }, VIEWS[k]), rot[k] ? el('span', { class: 'n rot', title: 'Hier gibt es etwas zu tun' }, String(rot[k])) : c[k] ? el('span', { class: 'n' }, String(c[k])) : null);
  const liste = el('div', { class: 'liste' }, el('div', { class: 'f-start' }, punkt('start')), BEREICHE.map(([b, t, v]) => el('div', { class: `f-${b}`, role: 'group', 'aria-label': t }, el('h2', {}, t), v.map(punkt)))); const oben = $('#nav .liste')?.scrollTop || 0;
  $('#nav').replaceChildren(el('h1', {}, 'Orca-Buddy ', el('span', { class: 'beta', title: 'Noch nicht ausgereift' }, 'Beta')), liste,
    el('div', { class: 'fuss' }, s.printers ? el('label', {}, 'Drucker und Düse', el('select', { onchange: async (e) => { await call('setPrinter', e.target.value); await refresh(); } },
      s.printers.map((p) => el('option', { value: p.name, selected: p.name === s.printer }, `${p.nozzle} mm · ${p.user ? 'eigenes: ' : ''}${p.name}`)))) : null,
    el('div', { class: 'st' }, el('span', { class: 'dot', style: { background: s.running ? 'var(--y)' : 'var(--g)' } }), s.running ? 'Orca ist offen' : 'Orca ist geschlossen'),
    el('button', { 'aria-pressed': String(!document.body.classList.contains('nochat')), onclick: () => { document.body.classList.toggle('nochat'); drawNav(); } }, document.body.classList.contains('nochat') ? 'KI einblenden' : 'KI ausblenden')));
  liste.scrollTop = oben;
}
async function go(v) { S.view = v; S.find = ''; S.listFind = ''; drawNav(); await draw(); $('#main').scrollTop = 0; }
let drawNo = 0;
async function draw() {
  const no = ++drawNo; const m = $('#main'); const top = m.scrollTop;
  let out;
  try {
    if (S.state.error && S.view !== 'settings') out = [head('Orca-Daten fehlen', S.state.error), el('button', { class: 'pri', onclick: act(async () => { if (await call('pickOrcaDir')) await refresh(); }) }, 'Orca-Datenordner wählen')];
    else out = await RENDER[S.view]();
  } catch (e) { out = [head('Das hat nicht geklappt', e.message)]; }
  if (no !== drawNo) return;
  m.className = `f-${bereichVon(S.view)}`; m.replaceChildren(...[out].flat(9).filter(Boolean)); m.scrollTop = top;
  m.querySelector(':scope > .row.top')?.prepend(el('span', { class: 'chip gross-chip' }, zeichen(S.view === 'aufbau' ? 'filament' : S.view)));
}
const head = (t, sub, ...right) => el('div', { class: 'row top' }, el('div', { class: 'grow' }, el('h2', {}, t), sub ? el('p', { class: 'sub' }, sub) : null), right.length ? el('div', { class: 'row' }, right) : null);
const act = (fn) => async (e) => {
  const b = e?.currentTarget; if (b && 'disabled' in b) b.disabled = true;
  try { await fn(e); } catch (x) { if (x.message === 'ORCA_OFFEN') askClose(() => act(fn)()); else toast(x.message); } finally { if (b && 'disabled' in b) b.disabled = false; }
};
function modal(title, body, buttons) {
  const d = $('#dlg');
  d.replaceChildren(el('h3', {}, title), ...[body].flat(9), el('div', { class: 'row' }, buttons.map(([t, fn, pri]) => el('button', { class: pri ? 'pri' : '', onclick: act(async () => { if ((await fn?.()) !== false) d.close(); }) }, t))));
  if (!d.open) d.showModal();
}
function askClose(then) {
  modal('Orca ist noch offen', el('p', {}, 'Orca liest Profile nur beim Start. Damit nichts durcheinanderkommt, schreibt Orca-Buddy erst, wenn Orca geschlossen ist. Hast du dort etwas nicht gespeichert, fragt Orca selbst nach.'),
    [['Abbrechen'], ['Orca schließen und schreiben', async () => { toast('Orca wird geschlossen …'); if (!(await call('orcaClose'))) throw new Error('Orca ist noch offen. Schau nach, ob es dort eine Rückfrage gibt.'); setTimeout(then, 50); }, true]]);
}

// ---------- offene Änderungen
function setPending(kind, name, key, value, cur) {
  const k = pkey(kind, name); const p = S.pending.get(k) || {};
  if (cur !== undefined && JSON.stringify(value) === JSON.stringify(cur)) delete p[key]; else p[key] = value;
  if (Object.keys(p).length) S.pending.set(k, p); else S.pending.delete(k);
  drawBar();
}
function drawBar() {
  const n = [...S.pending.values()].reduce((a, p) => a + Object.keys(p).length, 0); const b = $('#bar'); const dirty = S.state?.project?.dirty;
  b.hidden = !n && !dirty;
  b.replaceChildren(...(n ? [el('b', {}, n === 1 ? '1 Änderung' : `${n} Änderungen`), el('span', { class: 'mute grow' }, 'noch nicht in Orca'), el('button', { onclick: () => { S.pending.clear(); drawBar(); draw(); } }, 'Verwerfen'), el('button', { class: 'pri', onclick: act(review) }, 'Prüfen und in Orca schreiben')]
    : [el('b', {}, 'Projekt geändert'), el('span', { class: 'mute grow' }, 'noch nicht gespeichert')]), ...(dirty ? [el('button', { class: n ? '' : 'pri', onclick: act(saveProject) }, 'Projekt speichern')] : []));
}
async function review() {
  const rows = [];
  for (const [k, p] of S.pending) {
    const i = k.indexOf('|'); const kind = k.slice(0, i); const name = k.slice(i + 1); const cur = await call('get', kind, name);
    rows.push(el('tr', {}, el('th', { colSpan: 3 }, `${KIND[kind]}: ${name}`)));
    for (const [key, v] of Object.entries(p)) { const d = S.schema.kinds[kind][key]; rows.push(el('tr', {}, el('td', {}, d.full), el('td', { class: 'mute' }, nice(d, cur.values[key]?.value ?? d.default)), el('td', {}, v === null ? `${nice(d, cur.inherited[key]?.value ?? d.default)} (Vorlage)` : nice(d, v)))); }
  }
  modal('In Orca schreiben', [el('table', {}, el('tr', {}, el('th', {}, 'Einstellung'), el('th', {}, 'bisher'), el('th', {}, 'neu')), rows), el('p', { class: 'mute' }, 'Vorher legt Orca-Buddy eine Sicherung an.')], [['Zurück'], ['Schreiben', writePending, true]]);
}
async function writePending() {
  const list = [...S.pending].map(([k, values]) => { const i = k.indexOf('|'); return { kind: k.slice(0, i), name: k.slice(i + 1), values }; });
  await call('apply', list); S.pending.clear(); await refresh();
  modal('Geschrieben', el('p', {}, 'Die Werte stehen jetzt in deinen Orca-Profilen. Beim nächsten Start zeigt Orca sie an.'), [['Schließen'], ['Orca starten', () => call('orcaStart'), true]]);
}

// ---------- Werte-Editor. src: { kind, id, editable, values, own, inherited, pending, change(key, wert|null), objectOnly, resetText }
function editor(src) {
  const defs = S.schema.kinds[src.kind]; const box = el('div', {});
  const favs = S.state.favorites[src.kind] || QUICK[src.kind];
  const duese = parseFloat(src.kind === 'machine' ? [].concat(src.values.nozzle_diameter?.value ?? '')[0] : S.state.printers?.find((p) => p.name === S.state.printer)?.nozzle) || 0.4;
  const rank = { simple: 0, advanced: 1, expert: 2, develop: 3 };
  const keys = Object.keys(defs).filter((k) => defs[k].page && (!src.objectOnly || defs[k].object));
  const pages = [...new Set(keys.slice().sort((a, b) => defs[a].order - defs[b].order).map((k) => defs[k].page))];
  const paint = () => {
    const q = S.find.trim().toLowerCase(); let tab = S.tab[src.kind] || '★'; if (tab !== '★' && !pages.includes(tab)) tab = '★';
    let list;
    if (q) list = keys.filter((k) => `${k} ${defs[k].label} ${defs[k].en} ${defs[k].short || ''} ${defs[k].tip}`.toLowerCase().includes(q)).sort((a, b) => hit(b, q) - hit(a, q) || defs[a].order - defs[b].order).slice(0, 80);
    else if (S.ownOnly) list = keys.filter((k) => k in src.own || k in src.pending).sort((a, b) => defs[a].order - defs[b].order);
    else if (tab === '★') list = favs.filter((k) => defs[k] && (!src.objectOnly || defs[k].object));
    else list = keys.filter((k) => defs[k].page === tab && (rank[defs[k].mode] <= rank[S.mode] || k in src.own)).sort((a, b) => defs[a].order - defs[b].order);
    let grp = null; const rows = [];
    for (const k of list) {
      const g = q || S.ownOnly ? [defs[k].page, defs[k].group].filter(Boolean).join(' › ') : tab === '★' ? '' : defs[k].group;
      if (g !== grp && g) rows.push(el('div', { class: 'grp' }, g)); grp = g; rows.push(option(k));
    }
    tabs.replaceChildren(...['★', ...pages].map((p) => el('button', { class: !q && !S.ownOnly && p === tab ? 'on' : '', onclick: () => { S.tab[src.kind] = p; S.find = ''; S.ownOnly = false; find.value = ''; own.checked = false; paint(); } }, p === '★' ? '★ Schnellzugriff' : p)));
    body.replaceChildren(...(rows.length ? rows : [el('p', { class: 'mute' }, q ? 'Dazu gibt es hier keine Einstellung.' : 'Noch keine eigenen Werte.')]));
  };
  const hit = (k, q) => (defs[k].label.toLowerCase().includes(q) || defs[k].en.toLowerCase().includes(q) || k.includes(q) ? 1 : 0);
  const option = (k) => {
    const d = defs[k]; const has = k in src.pending; const pv = src.pending[k];
    const inh = src.inherited[k]?.value ?? d.default; const cur = src.values[k]?.value ?? d.default;
    const v = has ? (pv === null ? inh : pv) : cur; const own = has ? pv !== null : k in src.own;
    const set = async (raw, inp) => {
      try { const n = await call('check', src.kind, k, raw); await src.change(k, n, k in src.own ? src.own[k] : undefined); } catch (e) { toast(e.message); if (inp) inp.value = text(d, v); return; }
      redo();
    };
    const redo = () => { const amRegler = node.contains(document.activeElement) && document.activeElement.type === 'range'; const row = option(k); node.replaceWith(row); if (amRegler) row.querySelector('input[type=range]')?.focus(); };
    const zurueck = own && src.editable && (src.objectOnly || Object.keys(src.inherited).length); const vorlage = async () => { await src.change(k, null, k in src.own ? undefined : null); redo(); };
    const t = text(d, v); let inp; const off = !src.editable; const long = isStr(d) && (d.multiline || t.includes('\n') || t.length > 70); const single = !t.includes('; ');
    const label = { 'aria-label': d.label, disabled: off };
    if (/^coBool/.test(d.type) && single) inp = el('select', { ...label, onchange: (e) => set(e.target.value) }, d.nullable ? el('option', { value: 'nil', selected: t === 'nil' }, 'wie Drucker') : null, el('option', { value: '1', selected: t === '1' }, 'Ja'), el('option', { value: '0', selected: t !== '1' && t !== 'nil' }, 'Nein'));
    else if (d.enum && single) inp = el('select', { ...label, onchange: (e) => set(e.target.value) }, d.nullable ? el('option', { value: 'nil', selected: t === 'nil' }, 'wie Drucker') : null, d.enum.some((e) => e[0] === t) || t === 'nil' ? null : el('option', { value: t, selected: true }, t || '–'), d.enum.map((e) => el('option', { value: e[0], selected: e[0] === t }, e[1])));
    else if (long) inp = el('textarea', { ...label, value: t, spellcheck: false, onchange: (e) => set(e.target.value, e.target) });
    else inp = el('input', { ...label, value: isStr(d) ? t : t === 'nil' ? '' : t.replace(/\./g, ','), placeholder: t === 'nil' ? 'wie Drucker' : '', onchange: (e) => set(e.target.value, e.target) });
    const b = off || long || inp.tagName !== 'INPUT' ? null : reglerBereich(k, d, inh, v, duese); const bezug = src.objectOnly ? 'Projekt' : Object.keys(src.inherited).length ? 'Vorlage' : 'Standard';
    // In der Mitte gilt wieder die Vorlage, der eigene Wert fällt weg
    const zeigen = (w) => { inp.value = String(w).replace('.', ',') + (b.prozent ? '%' : ''); };
    const schieber = b ? regler({ b, name: d.label, einheit: d.unit === '%' ? '' : d.unit.replace(/ o\. %$/, ''), bezug, zeigen, setzen: act(async (w) => { if (w === b.std && zurueck) await vorlage(); else await set(inp.value, inp); }) }) : null;
    const abstand = b && b.ist !== b.std ? ` · ${b.ist > b.std ? '+' : '−'}${String(Number(Math.abs(b.ist - b.std).toFixed(4))).replace('.', ',')}` : '';
    const fav = favs.includes(k);
    const node = el('div', { class: `opt${own ? ' own' : ''}${has ? ' chg' : ''}${long ? ' long' : ''}` },
      el('button', { class: `fav${fav ? ' on' : ''}`, title: fav ? 'Aus dem Schnellzugriff nehmen' : 'In den Schnellzugriff legen', 'aria-label': `${d.label}: Schnellzugriff`, onclick: act(async () => { const n = fav ? favs.filter((x) => x !== k) : [...favs, k]; S.state.favorites[src.kind] = n; await call('setFavorites', src.kind, n); favs.splice(0, favs.length, ...n); redo(); }) }, fav ? '★' : '☆'),
      el('div', { class: 'lab', title: `${d.tip || 'Orca gibt hierzu keine Erklärung.'}\n\nEnglisch: ${d.en}\nSchlüssel: ${k}${src.values[k]?.from ? `\nWert aus: ${src.values[k].from}` : ''}` }, S.tab[src.kind] && S.tab[src.kind] !== '★' && !S.find && !S.ownOnly ? d.label : d.full, own && inh !== undefined ? el('small', {}, `${bezug}: ${nice(d, inh).slice(0, 60)}${abstand}`) : null),
      el('div', { class: `in${schieber ? ' mit' : ''}` }, schieber, inp, schieber || (d.unit && !long && !/%$/.test(t)) ? el('span', { class: 'u' }, /%$/.test(t) ? '' : d.unit) : null),
      zurueck ? el('button', { class: 'rst', title: 'Eigenen Wert entfernen', onclick: act(vorlage) }, src.resetText || 'Vorlage') : el('span', {}));
    return node;
  };
  const tabs = el('div', { class: 'tabs', role: 'group' }); const body = el('div', {});
  const find = el('input', { type: 'search', class: 'grow', placeholder: 'Einstellung suchen, deutsch oder englisch', 'aria-label': 'Einstellung suchen', value: S.find, oninput: (e) => { S.find = e.target.value; paint(); } });
  const own = el('input', { type: 'checkbox', checked: S.ownOnly, onchange: (e) => { S.ownOnly = e.target.checked; paint(); } });
  box.append(el('div', { class: 'row' }, find, el('label', {}, own, ' nur eigene Werte'), el('select', { 'aria-label': 'Umfang', onchange: (e) => { S.mode = e.target.value; paint(); } }, [['simple', 'Einfach'], ['advanced', 'Erweitert'], ['develop', 'Alles']].map(([v, t]) => el('option', { value: v, selected: S.mode === v }, t)))), tabs, body);
  paint(); return box;
}
// In Orca gehören zu jedem Drucker eigene Druckprofile. Der Name enthält oft die Düse, deshalb sucht man sie leicht hier.
const springe = (kind, n) => () => { S.listFind = ''; S.sel[kind] = n; go(kind); };
async function passende(drucker) {
  const l = await call('passendeProfile', drucker); return el('p', { class: 'sub' }, l.length ? 'Deine Druckprofile dafür: ' : 'Für diesen Drucker hast du noch kein eigenes Druckprofil.', l.flatMap((n, i) => [i ? ' · ' : '', el('button', { class: 'link', onclick: springe('process', n) }, n)]));
}
async function profileEditor(kind, name) {
  const p = await call('get', kind, name); const id = pkey(kind, name);
  const src = { kind, editable: p.user, values: p.values, own: p.own, inherited: p.inherited, get pending() { return S.pending.get(id) || {}; }, change: (k, v, cur) => setPending(kind, name, k, v, cur) };
  return [head(name, p.chain.length > 1 ? `Beruht auf: ${p.chain.slice(1).map((c) => c.name + (c.missing ? ' (fehlt!)' : '')).join(' › ')}` : p.user ? 'Eigenständiges Profil ohne Vorlage' : 'Orca-Vorlage',
    el('button', { class: p.user ? '' : 'pri', onclick: () => createDlg(kind, name, p.user) }, p.user ? 'Kopieren' : 'Eigenes Profil daraus anlegen'),
    p.user ? el('button', { onclick: act(async () => { if (await call('remove', kind, name)) { S.pending.delete(id); delete S.sel[kind]; toast(`„${name}“ ist gelöscht und gesichert.`); await refresh(); } }) }, 'Löschen') : null),
  p.user ? null : el('p', { class: 'note' }, 'Vorlagen von Orca sind schreibgeschützt. Lege ein eigenes Profil daraus an, um Werte zu ändern.'), kind === 'machine' ? await passende(name) : null, editor(src)].filter(Boolean);
}
function createDlg(kind, from, copy) {
  const i = el('input', { value: copy ? `${from} - Kopie` : from.replace(/@.*$/, '').trim() + (kind === 'filament' ? ' - ' : ' – eigenes'), 'aria-label': 'Name' });
  modal(copy ? 'Profil kopieren' : 'Eigenes Profil anlegen', [el('p', { class: 'mute' }, `Grundlage: ${from}`), el('label', {}, 'Name des neuen Profils', i)], [['Abbrechen'], ['Anlegen', async () => {
    const n = i.value.trim(); await call('create', kind, n, from); S.sel[kind] = n; await refresh(); toast(`„${n}“ ist angelegt. Orca kennt es nach dem nächsten Start.`);
  }, true]]);
}
async function profiles(kind, title, sub) {
  const all = await call('list', kind); const namen = await call('eigeneNamen'); let sel = S.sel[kind]; if (!all.some((p) => p.name === sel)) sel = S.sel[kind] = (kind === 'machine' && S.state.printer) || all[0]?.name;
  const right = el('div', {}, sel ? await profileEditor(kind, sel) : el('p', { class: 'mute' }, 'Keine Profile gefunden.')); const listBox = el('div', { class: 'plist' });
  const btn = (p) => el('button', { class: p.name === sel ? 'on' : '', onclick: () => { S.sel[kind] = p.name; draw(); } }, p.name, S.pending.has(pkey(kind, p.name)) ? ' •' : '', p.compatible === false ? el('div', { class: 'small mute' }, 'passt nicht zum gewählten Drucker') : null);
  const paint = () => {
    const q = S.listFind.toLowerCase(); const l = all.filter((p) => p.name.toLowerCase().includes(q)); let parts;
    if (kind === 'machine') parts = [...new Set(l.map((p) => `${p.model}|${p.nozzle}`))].flatMap((g) => { const [m, n] = g.split('|'); return [el('h4', {}, `${m} · Düse ${n.replace('.', ',')} mm`), ...l.filter((p) => p.model === m && p.nozzle === n).map(btn)]; });
    else { const own = l.filter((p) => p.user); const sys = l.filter((p) => !p.user); parts = [el('h4', {}, `Eigene (${own.length})`), ...own.map(btn), el('h4', {}, `Vorlagen (${sys.length})`), ...sys.slice(0, q ? 100 : 40).map(btn), sys.length > 40 && !q ? el('p', { class: 'small mute' }, 'Weitere über die Suche') : null].filter(Boolean); }
    const fremd = q ? Object.entries(namen).filter(([k]) => k !== kind).flatMap(([k, l2]) => l2.filter((n) => n.toLowerCase().includes(q)).map((n) => el('button', { onclick: springe(k, n) }, n, el('div', { class: 'small mute' }, VIEWS[k])))) : [];
    if (fremd.length) parts.push(el('h4', {}, 'In anderen Bereichen'), ...fremd.slice(0, 20));
    if (q && !l.length && !fremd.length) parts.push(el('p', { class: 'small mute' }, 'Kein Profil gefunden'));
    items.replaceChildren(...parts);
  };
  const items = el('div', { style: { display: 'contents' } });
  listBox.append(el('input', { type: 'search', placeholder: 'Profil suchen', 'aria-label': 'Profil suchen', value: S.listFind, oninput: (e) => { S.listFind = e.target.value; paint(); } }), items); paint();
  return [head(title, sub), el('div', { class: 'split' }, listBox, right)];
}

// ---------- Filamente
const stars = (r) => el('div', { class: 'stars', role: 'group', 'aria-label': 'Bewertung' }, [1, 2, 3, 4].map((n) => el('button', { class: n <= r.sterne ? 'on' : '', 'aria-label': `${n} Sterne`, onclick: act(async () => { await call('filamentUpdate', r.key, { sterne: r.sterne === n ? 0 : n }); await draw(); }) }, n <= r.sterne ? '★' : '☆')));
const amp = (r) => (r.spulen ? el('button', { class: 'amp', title: 'Aus deinen Spulen berechnet', onclick: () => { S.spulenFind = r.key; go('spulen'); } }, el('span', { class: `dot ${r.spulen.ampel}` }), `${gr(r.spulen.rest)} · ${r.spulen.spulen} ${r.spulen.spulen === 1 ? 'Spule' : 'Spulen'}`) : el('button', { class: 'amp', title: 'Klick schaltet weiter', onclick: act(async () => { await call('filamentUpdate', r.key, { bestand: AMP_NEXT[r.bestand] }); await draw(); }) }, el('span', { class: `dot ${r.bestand}` }), AMP[r.bestand]));
const gr = (n) => `${Math.round(n).toLocaleString('de-DE')} g`;
const swatch = (r) => el('span', { class: 'sw', style: r.farbe ? { background: r.farbe } : {}, title: r.farbe || 'Farbe nicht notiert' });
async function filamentDetail(name) {
  const back = el('button', { onclick: () => { S.sel.filament = null; S.vorlagen = false; S.find = ''; draw(); } }, '‹ Alle Filamente'); const parts = [el('div', { class: 'row', style: { marginBottom: '12px' } }, back)];
  if (S.state.db && S.state.counts && (await call('list', 'filament')).some((p) => p.user && p.name === name)) {
    const r = (await call('filaments')).find((x) => x.key === name); const save = (k) => act(async (e) => { await call('filamentUpdate', name, { [k]: e.target.value }); toast('In der Filamentdatenbank gespeichert'); });
    const f = (k, t) => [el('label', { htmlFor: `f-${k}` }, t), el('input', { id: `f-${k}`, value: r[k], onchange: save(k) })];
    parts.push(el('div', { class: 'form' }, f('name', 'Name'), f('hersteller', 'Hersteller'), f('sorte', 'Sorte'), f('stand', 'Stand'),
      el('label', { htmlFor: 'f-farbe' }, 'Farbe'), el('input', { id: 'f-farbe', type: 'color', value: r.farbe || '#888888', onchange: save('farbe') }), el('label', {}, 'Bestand'), el('div', { class: 'row' }, amp(r), stars(r)),
      el('label', { htmlFor: 'f-notiz' }, 'Notiz'), el('textarea', { id: 'f-notiz', value: r.notiz, rows: 2, onchange: save('notiz') })));
  }
  parts.push(await profileEditor('filament', name)); return parts;
}
// Knöpfe zum Sortieren und Filtern wie auf der HTML-Seite, dazu der Farbfilter mit Farbwähler
function filterLeiste(rows, paint) {
  const werte = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')); const typen = werte('typ').sort((a, b) => (b === 'PLA') - (a === 'PLA') || (b === 'PETG') - (a === 'PETG')); const marken = werte('hersteller');
  const f = S.fil; if (f.typ !== 'all' && !typen.includes(f.typ)) f.typ = 'all'; if (f.vendor !== 'all' && !marken.includes(f.vendor)) f.vendor = 'all';
  // Die Knöpfe werden neu gezeichnet: Tastaturfokus auf demselben Platz halten
  const setze = (x) => {
    const g = document.activeElement?.closest('.freihe'); const i = g ? [...g.querySelectorAll('button')].indexOf(document.activeElement) : -1; const t = g?.getAttribute('aria-label');
    S.fil = { ...S.fil, ...x }; male(); paint(); if (i >= 0) { const b = [...node.querySelectorAll('.freihe')].find((y) => y.getAttribute('aria-label') === t)?.querySelectorAll('button'); b?.[Math.min(i, b.length - 1)]?.focus(); }
  };
  const knopf = (an, text, fn, mehr = {}) => el('button', { class: `fk${an ? ' on' : ''}`, 'aria-pressed': String(!!an), onclick: fn, ...mehr }, text);
  const reihe = (titel, ...k) => el('div', { class: 'freihe', role: 'group', 'aria-label': titel }, el('span', { class: 'ft' }, titel), el('div', { class: 'fks' }, k));
  const wahl = (titel, k, liste) => (liste.length > 1 ? reihe(titel, knopf(S.fil[k] === 'all', 'Alle', () => setze({ [k]: 'all' })), liste.map(([v, t]) => knopf(S.fil[k] === v, t, () => setze({ [k]: v })))) : null);
  const punkt = (c, t) => [el('span', { class: 'dot', style: { background: c } }), t];
  // Das Farbfeld bleibt beim Neuzeichnen stehen, sonst schlösse sich der Farbwähler
  const farbe = el('input', { type: 'color', id: 'f-wahl', value: S.fil.farbe || '#c62828', oninput: (e) => { S.fil.farbe = e.target.value; male(); paint(); } });
  const label = el('label', { class: 'fk farbwahl', htmlFor: 'f-wahl' }, farbe, el('span', {}, 'Farbe wählen')); const alle = el('span', {}); const naehe = el('div', { class: 'fks' });
  const maleFarbe = () => {
    const c = S.fil.farbe; if (c) farbe.value = c; farbe.classList.toggle('leer', !c); label.classList.toggle('on', !!c); alle.replaceChildren(knopf(!c, 'Alle', () => setze({ farbe: '' })));
    naehe.replaceChildren(...(c ? Object.entries(Filter.NAEHE).map(([k, [t]]) => knopf(S.fil.naehe === k, t, () => setze({ naehe: k }))) : []));
  };
  const oben = el('div', { class: 'freihen' }); const farbReihe = reihe('Farbe', alle, label, naehe); const node = el('div', { class: 'filter' }, oben, farbReihe);
  const male = () => {
    maleFarbe(); const s = S.fil.sort; const ohne = () => setze({ sort: '', dir: 1 });
    oben.replaceChildren(...[reihe('Sortieren', knopf(!s, S.fil.farbe ? 'Farbähnlichkeit' : 'Meine Reihenfolge', ohne), Object.entries(Filter.SORT).map(([k, [t]]) => knopf(s === k, s === k ? `${t} ${S.fil.dir > 0 ? '↑' : '↓'}` : t, () => setze(Filter.sortKlick(S.fil, k)), { title: 'Noch einmal klicken dreht die Richtung um', oncontextmenu: (e) => { e.preventDefault(); if (s === k) ohne(); } }))),
      wahl('Sorte', 'typ', typen.map((t) => [t, punkt(t === 'PETG' ? 'var(--petg)' : t === 'PLA' ? 'var(--pla)' : 'var(--mute)', t)])), wahl('Hersteller', 'vendor', marken.map((m) => [m, m])),
      wahl('Bestand', 'stock', [['g', punkt('var(--g)', 'vorhanden')], ['y', punkt('var(--y)', 'geht zur Neige')], ['r', punkt('var(--r)', 'leer')], ...(rows.some((r) => !Filter.bestandVon(r)) ? [['', 'nicht notiert']] : [])])].filter(Boolean));
  };
  farbWahl = (c) => setze({ farbe: c }); male(); return { node, male };
}
let farbWahl = () => {};
const RENDER = {
  async filament() {
    if (S.sel.filament) return filamentDetail(S.sel.filament);
    if (!S.state.db || S.vorlagen) { const p = await profiles('filament', 'Filamente', 'Alle eigenen Filamentprofile und Vorlagen'); if (!S.state.db) p.splice(1, 0, dbKarte()); return p; }
    const rows = await call('filaments'); const n = (x) => { const v = parseFloat(x?.v); return Number.isNaN(v) ? null : v; }; const de = (x, u = '') => (n(x) === null ? '–' : String(n(x)).replace('.', ',') + u);
    const grid = el('div', { class: 'grid' });
    const card = (r) => el('div', { class: `card${r.inOrca ? '' : ' off'}` }, el('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, r.farbe ? el('button', { class: 'sw', style: { background: r.farbe }, title: 'Filamente in ähnlicher Farbe zeigen', 'aria-label': `Filamente in ähnlicher Farbe wie ${r.name} zeigen`, onclick: () => { farbWahl(r.farbe); $('#main').scrollTop = 0; } }) : swatch(r), el('div', { class: 'grow' }, el(r.inOrca ? 'button' : 'div', { class: 't', onclick: r.inOrca ? () => { S.sel.filament = r.key; draw(); $('#main').scrollTop = 0; } : null }, r.name), el('div', {}, el('code', {}, r.key))), el('span', { class: `typ ${r.typ}` }, r.typ)),
      r.inOrca ? el('div', { class: 'core' }, [['Düse', r.w.t, ' °C'], ['Fluss', r.w.flow, ''], ['PA', r.w.pa, ''], ['mm³/s', r.w.vol, '']].map(([t, w, u]) => el('div', {}, el('span', {}, t), el('b', { class: w.own ? '' : 'tpl', title: w.own ? 'eigener Wert' : 'aus der Vorlage' }, de(w, u)))))
        : el('div', { class: 'row' }, el('span', { class: 'mute grow' }, 'Kein Profil in Orca'), el('button', { onclick: () => modal('Eintrag entfernen?', el('p', {}, `„${r.name}“ verschwindet aus der Filamentdatenbank. Eine Sicherung wird angelegt.`), [['Abbrechen'], ['Entfernen', async () => { await call('filamentForget', r.key); await draw(); }, true]]) }, 'Entfernen')),
      r.notiz ? el('div', { class: 'small mute' }, r.notiz) : null, el('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: 'auto' } }, stars(r), el('span', { class: 'small mute' }, r.stand), amp(r)));
    const zahl = el('p', { class: 'small mute', role: 'status', style: { margin: '0 0 10px' } });
    const paint = () => {
      const { rows: l, ohneFarbe } = Filter.filtern(rows, S.fil, S.listFind);
      zahl.textContent = `${l.length === rows.length ? `${rows.length} Filamente` : `${l.length} von ${rows.length} Filamenten`}${ohneFarbe ? ` · ${ohneFarbe} ohne notierte Farbe ausgeblendet` : ''}`;
      grid.replaceChildren(...(l.length ? l.map(card) : [el('p', { class: 'mute' }, S.fil.farbe ? 'Kein Filament in dieser Farbe. Wähle „entfernt ähnlich“ oder einen anderen Filter.' : 'Kein Filament passt zu diesen Filtern.')]));
    };
    const leiste = filterLeiste(rows, paint); const suche = el('input', { type: 'search', class: 'grow', placeholder: 'Name, Sorte, PLA, PETG …', 'aria-label': 'Filament suchen', value: S.listFind, oninput: (e) => { S.listFind = e.target.value; paint(); } });
    paint();
    return [head('Filamente', 'Messwerte kommen aus Orca, der Rest aus deiner Filamentdatenbank. Fett = eigener Wert, grau = aus der Vorlage.', el('button', { onclick: act(() => call('openHtml')) }, 'HTML-Seite öffnen'), el('button', { class: 'pri', onclick: () => { S.vorlagen = true; draw(); } }, 'Neues Filament')),
      el('div', { class: 'row', style: { marginBottom: '10px' } }, suche, el('button', { onclick: () => { S.fil = Filter.LEER(); S.listFind = suche.value = ''; leiste.male(); paint(); } }, 'Zurücksetzen')), leiste.node, zahl, grid];
  },
  async aufbau() {
    const d = await call('dbDraft'); const rows = d.rows; const de = (x) => String(x?.v ?? '').replace('.', ',') || '–';
    if (!rows.length) return [head('Filamentdatenbank', 'Alle Filamentprofile haben schon einen Eintrag.'), el('button', { onclick: () => go('filament') }, 'Filamente ansehen')];
    const dir = el('code', {}, d.dir); const vendors = [...new Set(rows.map((r) => r.hersteller).filter(Boolean))];
    const inp = (r, k, w) => el('input', { value: r[k], 'aria-label': `${k} von ${r.key}`, list: k === 'hersteller' ? 'hersteller-liste' : null, style: { width: w }, onchange: (e) => { r[k] = e.target.value.trim(); } });
    const farbe = (r) => { const b = el('div', { class: 'row', style: { flexWrap: 'nowrap' } }); const paint = () => b.replaceChildren(el('input', { type: 'color', class: r.farbe ? '' : 'leer', value: r.farbe || '#888888', 'aria-label': `Farbe von ${r.key}`, onchange: (e) => { r.farbe = e.target.value; paint(); } }), r.farbe ? '' : el('span', { class: 'small mute' }, 'wählen')); paint(); return b; };
    const amp2 = (r) => { const b = el('button', { class: 'amp', onclick: () => { r.bestand = AMP_NEXT[r.bestand]; paint(); } }); const paint = () => b.replaceChildren(el('span', { class: `dot ${r.bestand}` }), AMP[r.bestand]); paint(); return b; };
    const ohne = rows.filter((r) => !r.farbe).length; const ohneH = rows.filter((r) => !r.hersteller).length;
    const fertig = act(async () => { const p = await call('dbCreate', rows.map(({ key, name, hersteller, sorte, farbe, bestand }) => ({ key, name, hersteller, sorte, farbe, bestand }))); S.state = await call('state'); await go('filament'); toast(d.neu ? `Datenbank angelegt: ${p}` : 'Einträge ergänzt'); });
    return [head(d.neu ? 'Filamentdatenbank aufbauen' : 'Filamente ergänzen', `Diese Vorschläge stammen aus deinen Profilnamen und Orca-Werten. Prüfe sie, vor allem die Farben: Sie sind aus Farbwörtern wie „rot“ oder „midnight“ geraten.${ohne ? ` Bei ${ohne} fehlt die Farbe.` : ''}${ohneH ? ` Bei ${ohneH} fehlt der Hersteller.` : ''} Alles lässt sich später ändern.`, el('button', { class: 'pri', onclick: fertig }, d.neu ? `${rows.length} Filamente anlegen` : 'Übernehmen')),
      d.neu ? el('div', { class: 'row', style: { marginBottom: '10px' } }, 'Ablage: ', dir, el('button', { onclick: act(async () => { const p = await call('pickNewDbDir'); if (p) dir.textContent = p; }) }, 'Ändern')) : null,
      el('datalist', { id: 'hersteller-liste' }, vendors.map((v) => el('option', { value: v }))),
      el('table', { class: 'aufbau' }, el('tr', {}, ['Farbe', 'Name', 'Hersteller', 'Sorte', 'Bestand', 'Düse · Fluss'].map((t) => el('th', {}, t))),
        rows.map((r) => el('tr', {}, el('td', {}, farbe(r)), el('td', {}, inp(r, 'name', '100%'), el('div', {}, el('code', {}, r.key))), el('td', {}, inp(r, 'hersteller', '110px')), el('td', {}, inp(r, 'sorte', '120px')), el('td', {}, amp2(r)), el('td', { class: 'small mute', style: { whiteSpace: 'nowrap' } }, `${de(r.w.t)} °C · ${de(r.w.flow)}`))))];
  },
  process: () => profiles('process', 'Druckprofile', 'Schichten, Wände, Füllung, Stützen und Geschwindigkeit. In Orca heißt das „Prozess“.'),
  machine: () => profiles('machine', 'Drucker & Düsen', 'In Orca ist jede Düsengröße ein eigenes Druckerprofil. Weitere Drucker richtest du in Orca ein, danach auf der Übersicht „Neu einlesen“.'),
  async project() {
    const fremd = (offen) => act(async () => { if (offen && S.state.project.dirty) throw new Error('Speichere zuerst deine Änderungen am Projekt'); const i = await call('fremdWaehlen', offen); if (i) fremdDlg(i); });
    const p = S.state.project; const open = el('button', { class: p ? '' : 'pri', onclick: act(async () => { if (p?.dirty) throw new Error('Speichere oder schließe erst das offene Projekt'); if (await call('projectOpen')) { S.object = null; await refresh(); } }) }, 'Projekt öffnen');
    if (!p) return [head('Projekt & Objekte', 'Öffne eine 3MF-Datei, die du in Orca als Projekt gespeichert hast. Dann kannst du jedem Objekt eigene Werte geben, zum Beispiel mehr Wände nur für einen Haken.'), open,
      el('div', { class: 'card', style: { marginTop: '24px' } }, el('h3', {}, 'Modell von einer Plattform geladen?'), el('div', {}, 'Heruntergeladene 3MF-Dateien bringen oft Drucker, Druckprofil und Filamente ihres Erstellers mit. Orca-Buddy legt eine Kopie ohne diese Profile an. Dann gelten in Orca deine eigenen.'), el('div', { class: 'row' }, el('button', { onclick: fremd(false) }, 'Fremde Profile entfernen')))];
    const o = p.objects.find((x) => x.id === S.object) || null; const wrap = (m, from) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { value: v, from }]));
    const base = wrap(p.process, 'Projekt'); const own = o ? o.values : Object.fromEntries(p.changed.filter((k) => k in p.process).map((k) => [k, p.process[k]]));
    const src = { kind: 'process', editable: true, objectOnly: !!o, resetText: 'Entfernen', values: o ? { ...base, ...wrap(o.values, o.name) } : base, own, inherited: o ? base : {}, pending: {},
      change: async (k, v) => { await call('projectApply', [{ object: o ? o.id : null, values: { [k]: v } }]); await refresh(); } };
    return [head(p.name, `Druckprofil: ${p.presets.process} · Drucker: ${p.presets.machine}`, open, el('button', { onclick: act(async () => { if (p.dirty) await saveProject(); await call('projectShow'); }) }, 'In Orca öffnen'), el('button', { onclick: () => { const c = async () => { await call('projectClose'); await refresh(); }; if (p.dirty) modal('Änderungen verwerfen?', el('p', {}, 'Im Projekt gibt es ungespeicherte Änderungen.'), [['Zurück'], ['Verwerfen', c, true]]); else act(c)(); } }, 'Schließen')),
      p.fremd.length ? el('p', { class: 'note' }, `Dieses Projekt nutzt Profile, die du nicht hast: ${p.fremd.join(', ')}. `, el('button', { class: 'link', onclick: fremd(true) }, 'Fremde Profile entfernen')) : null,
      el('div', { class: 'split' }, el('div', { class: 'plist' }, el('button', { class: o ? '' : 'on', onclick: () => { S.object = null; draw(); } }, 'Ganzes Projekt'), el('h4', {}, `Objekte (${p.objects.length})`),
        p.objects.map((x) => el('button', { class: x === o ? 'on' : '', onclick: () => { S.object = x.id; draw(); } }, x.name, el('div', { class: 'small mute' }, Object.keys(x.values).length ? `${Object.keys(x.values).length} eigene Werte` : 'wie Projekt')))),
      el('div', {}, el('h3', {}, o ? o.name : 'Ganzes Projekt'), el('p', { class: 'sub' }, o ? 'Eigene Werte dieses Objekts gehen vor. Alles andere gilt wie im Projekt.' : 'Gilt nur in dieser Datei, deine Druckprofile bleiben unverändert.'), editor(src)))];
  },
  async backups() {
    const b = await call('backups');
    return [head('Sicherungen', 'Vor jedem Schreiben sichert Orca-Buddy die betroffenen Dateien. Zurückholen legt selbst wieder eine Sicherung an.', el('button', { onclick: act(() => call('backupFolder')) }, 'Ordner öffnen'), el('button', { onclick: sicherWahl(true) }, 'Ordner ändern')), el('p', { class: 'sub' }, 'Ablage: ', el('code', {}, S.state.sicherung.pfad)),
      b.length ? el('table', {}, el('tr', {}, el('th', {}, 'Zeitpunkt'), el('th', {}, 'Was'), el('th', {})), b.slice(0, 200).map((x) => el('tr', {}, el('td', { style: { whiteSpace: 'nowrap' } }, new Date(x.date).toLocaleString('de-DE')), el('td', {}, x.note), el('td', {}, el('button', { onclick: () => modal('Diesen Stand zurückholen?', el('p', {}, x.note), [['Abbrechen'], ['Zurückholen', async () => { await call('restore', x.id); S.pending.clear(); await refresh(); toast('Der alte Stand ist zurück.'); }, true]]) }, 'Zurückholen'))))) : el('p', { class: 'mute' }, 'Noch keine Sicherungen. Die erste entsteht, sobald du etwas änderst.'), await tagesKarte()];
  },
};
function fremdDlg(i) {
  if (!i.profile && !i.werte && !i.schichten) return modal('Nichts zu entfernen', el('p', {}, `In „${i.name}“ stecken keine Profile oder Werte, die Orca übernehmen würde. Du kannst die Datei direkt öffnen.`), [['Schließen']]);
  const zeile = (t, w) => (w ? el('tr', {}, el('td', { class: 'mute' }, t), el('td', {}, w)) : null); const box = el('input', { type: 'checkbox', checked: true }); const hatWerte = i.werte || i.schichten;
  const verlust = [i.platten > 1 ? `Die Aufteilung auf ${i.platten} Druckplatten geht verloren. Ordne die Objekte in Orca neu an.` : '', i.farben ? 'Die Filamentfarben des Erstellers fallen weg. Welcher Teil welche Filamentnummer hat, bleibt erhalten.' : '', i.modifikatoren ? 'Modifikatoren und Stützblocker bleiben erhalten, denn sie gehören zum Modell.' : ''].filter(Boolean);
  modal('Fremde Profile entfernen', [el('p', {}, `In „${i.name}“ steckt:`),
    el('table', {}, zeile('Erstellt mit', i.programm), zeile('Drucker', i.drucker), zeile('Druckprofil', i.prozess), zeile('Filamente', i.filamente.join(', ')), zeile('Fertiger Druckcode', i.gcode ? 'ja' : ''), zeile('Eigene Werte an Objekten', i.werte ? String(i.werte) : ''), zeile('Eigene Schichthöhen', i.schichten ? 'ja' : '')),
    hatWerte ? el('label', { class: 'ankreuz' }, box, el('span', {}, 'Auch Werte an einzelnen Objekten entfernen. Abschalten, wenn der Ersteller sie empfiehlt, zum Beispiel mehr Wände an einem Haken.')) : null,
    verlust.map((v) => el('p', { class: 'small mute' }, v)), el('p', { class: 'small mute' }, 'Dein Original bleibt unverändert. Die Kopie liegt daneben.')],
  [['Abbrechen'], ['Kopie ohne Profile anlegen', async () => {
    const f = await call('fremdWeg', box.checked); setTimeout(() => modal('Fertig', [el('p', {}, el('code', {}, f)), el('p', {}, 'Wähle in Orca vor dem Slicen deinen Drucker, dein Druckprofil und dein Filament.')], [['Schließen'], ['Im Ordner zeigen', () => call('fremdZeigen')], ['In Orca öffnen', () => call('fremdOeffnen'), true]]), 0);
  }, true]]);
}
async function saveProject() { const f = await call('projectSave'); await refresh(); toast(`Gespeichert: ${f}`); }

// ---------- Gespräch mit der KI
let live = null; let busy = false;
const kiName = () => S.state?.ki.name || 'KI';
// nurKopf: Name und Modell auffrischen. Hat sich die KI geändert, beginnt ein neues Gespräch.
let chatKi = '';
function drawChat(nurKopf) {
  const k = S.state.ki; const jetzt = `${k.mode}|${k.modell}|${k.bereit}`; if (nurKopf && jetzt === chatKi) return; chatKi = jetzt;
  const input = el('textarea', { placeholder: `Frag ${k.name} etwas zu deinen Profilen …`, 'aria-label': `Nachricht an ${k.name}`, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } } });
  const submit = () => { const t = input.value.trim(); if (!t || busy) return; input.value = ''; sendChat(t); };
  const btn = el('button', { class: 'pri', id: 'send', type: 'button', onclick: () => (busy ? call('chatStop') : submit()) }, 'Senden');
  const ideas = ['Worin unterscheiden sich meine beiden Druckprofile?', 'Welches Filament passt für ein Teil, das draußen hängt?', 'Meine erste Schicht haftet schlecht. Woran kann das liegen?'];
  $('#chat').replaceChildren(el('header', {}, el('div', { class: 'grow' }, el('h3', {}, k.name), el('button', { class: 'link small', title: 'KI wechseln oder einrichten', onclick: () => go('ki') }, k.bereit ? k.modell || 'KI wechseln' : 'Einrichten')), el('button', { onclick: act(async () => { await call('chatReset'); drawChat(); }) }, 'Neues Gespräch')),
    el('div', { id: 'log' }, k.bereit ? el('div', { class: 'ideas' }, el('p', { class: 'mute' }, `${k.name} kann deine Profile lesen und Änderungen vorschlagen. Übernehmen musst du sie selbst.`), ideas.map((t) => el('button', { onclick: () => { if (!busy) sendChat(t); } }, t)))
      : el('div', { class: 'ideas' }, el('p', {}, 'Hier hilft dir eine KI deiner Wahl: mit Abo, mit API-Schlüssel oder ganz ohne Internet auf deinem Rechner.'), el('button', { class: 'pri', onclick: () => go('ki') }, 'KI auswählen'))),
    el('form', { onsubmit: (e) => e.preventDefault() }, input, el('div', { class: 'row', style: { justifyContent: 'flex-end' } }, btn)));
}
const addLog = (n) => { const l = $('#log'); const end = l.scrollHeight - l.scrollTop - l.clientHeight < 80; l.append(n); if (end) l.scrollTop = l.scrollHeight; return n; };
async function sendChat(t) {
  busy = true; $('#send').textContent = 'Anhalten'; document.querySelector('.ideas')?.remove();
  addLog(el('div', { class: 'msg me' }, t)); newLive(); $('#log').scrollTop = $('#log').scrollHeight;
  const where = S.view === 'project' ? `Projekt & Objekte${S.object ? `, Objekt ${S.object}` : ''}` : `${VIEWS[S.view] || 'Filamentdatenbank aufbauen'}${S.sel[S.view] ? `, Profil „${S.sel[S.view]}“` : ''}`;
  try { await call('chatSend', `[In der App offen: ${where}. Gewählter Drucker: ${S.state.printer}]\n\n${t}`); } catch (e) { addLog(el('div', { class: 'msg err' }, e.message)); }
  live.busy.remove(); if (!live.text) live.node.remove(); live = null; busy = false; $('#send').textContent = 'Senden';
}
function newLive() { const b = el('div', { class: 'busy' }, `${kiName()} denkt nach …`); const body = el('div', {}); live = { text: '', body, busy: b, node: addLog(el('div', { class: 'msg' }, body, b)) }; }
const TOOL_TEXT = { profile_auflisten: 'schaut die Profilliste an', profil_lesen: 'liest ein Profil', einstellung_suchen: 'sucht eine Einstellung', aenderung_vorschlagen: 'bereitet einen Vorschlag vor', filamentdatenbank_lesen: 'liest die Filamentdatenbank', projekt_lesen: 'liest das Projekt', objekt_aenderung_vorschlagen: 'bereitet einen Vorschlag vor', spulen_lesen: 'schaut deine Spulen an', druckverlauf_lesen: 'liest den Druckverlauf', druckfoto_ansehen: 'schaut das Foto an', drucker_status_lesen: 'liest den Druckerstatus' };
window.ob.on((m) => {
  if (m.type === 'chat' && live) {
    if (m.type === 'chat' && m.text) { live.text += m.text; const l = $('#log'); const end = l.scrollHeight - l.scrollTop - l.clientHeight < 80; live.body.replaceChildren(...markdown(live.text)); if (end) l.scrollTop = l.scrollHeight; }
    if (m.name) live.busy.textContent = `${kiName()} ${TOOL_TEXT[m.name] || 'arbeitet'} …`;
  }
  if (m.type === 'abgleich') { S.state.abgleich = { laeuft: true, text: m.text }; const n = $('#abgleich'); if (n) n.textContent = m.text; }
  if (m.type === 'werkstatt' || m.type === 'befund') nebenbei(m);
  if (m.type === 'project') { S.object = null; S.view = 'project'; refresh(); }
  if (m.type === 'proposal') { if (m.proposal.quelle) { document.querySelector('.ideas')?.remove(); document.body.classList.remove('nochat'); drawNav(); toast(`Neuer Vorschlag von ${m.proposal.quelle}`); } addLog(proposal(m.proposal)); }
  if (m.type === 'mcp' && S.state) S.state.ki.mcp.zuletzt = m.zuletzt;
});
function proposal(p) {
  const kind = p.target === 'project' ? 'process' : p.kind; const defs = S.schema.kinds[kind];
  const boxes = p.changes.map((c) => el('input', { type: 'checkbox', checked: true, 'aria-label': `${defs[c.key].label} übernehmen` }));
  const node = el('div', { class: 'prop' }, el('b', {}, `Vorschlag für ${p.name}`), p.quelle ? el('div', { class: 'small mute' }, `von ${p.quelle}`) : null, p.changes.map((c, i) => el('div', { class: 'c' }, el('label', {}, boxes[i], ' ', defs[c.key].full, ': ', el('b', {}, c.value === null ? 'eigenen Wert entfernen' : nice(defs[c.key], c.value))), el('div', { class: 'small mute' }, c.reason))),
    el('div', { class: 'row' }, el('button', { class: 'pri', onclick: act(async () => {
      const take = p.changes.filter((_, i) => boxes[i].checked); if (!take.length) throw new Error('Nichts ausgewählt');
      const values = Object.fromEntries(take.map((c) => [c.key, c.value]));
      if (p.target === 'project') { await call('projectApply', [{ object: p.object, values }]); S.object = p.object; S.view = 'project'; await refresh(); } else { for (const [k, v] of Object.entries(values)) setPending(p.kind, p.name, k, v); S.sel[p.kind] = p.name; await go(p.kind); }
      done(p.target === 'project' ? 'Übernommen. Noch das Projekt speichern.' : 'Übernommen. Unten „Prüfen und in Orca schreiben“ macht es fest.');
    }) }, 'Übernehmen'), el('button', { onclick: () => done('Abgelehnt') }, 'Ablehnen')));
  const done = (t) => { node.lastChild.replaceChildren(el('span', { class: 'mute' }, t)); boxes.forEach((b) => { b.disabled = true; }); };
  return node;
}
// Kleine Markdown-Anzeige: Absätze, Listen, Tabellen, fett, Code
function inline(t) { return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x) => (/^\*\*.+\*\*$/.test(x) ? el('b', {}, x.slice(2, -2)) : /^`.+`$/.test(x) ? el('code', {}, x.slice(1, -1)) : x)); }
function markdown(src) {
  const out = []; const lines = src.split('\n');
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^#{1,6} /.test(l)) { out.push(el('h4', {}, inline(l.replace(/^#+ /, '')))); i++; continue; }
    if (l.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()); const rows = [el('tr', {}, cells(l).map((c) => el('th', {}, inline(c))))]; i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(el('tr', {}, cells(lines[i++]).map((c) => el('td', {}, inline(c))))); out.push(el('table', {}, rows)); continue;
    }
    const li = /^\s*(?:[-*•]|(\d+)[.)]) +/; const m = l.match(li);
    if (m) { const items = []; while (i < lines.length && li.test(lines[i])) items.push(el('li', {}, inline(lines[i++].replace(li, '')))); out.push(el(m[1] ? 'ol' : 'ul', m[1] ? { start: +m[1] } : {}, items)); continue; }
    const p = []; while (i < lines.length && lines[i].trim() && !li.test(lines[i]) && !/^#{1,6} |^\s*\|/.test(lines[i])) p.push(lines[i++]);
    if (!p.length) p.push(lines[i++]); out.push(el('p', {}, inline(p.join('\n'))));
  }
  return out;
}

// Erst starten, wenn alle Ansichten geladen sind
window.addEventListener('DOMContentLoaded', async () => {
  try { S.schema = await call('schema'); nameLabels(); await refresh(); drawChat(); if (S.state.project) await go('project'); } catch (e) { $('#main').textContent = e.message; }
  setInterval(async () => { const r = await call('running').catch(() => null); if (r !== null && S.state && r !== S.state.running) { S.state.running = r; drawNav(); } }, 5000);
});
