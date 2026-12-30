'use strict';
// Profilwächter, Spulen, Druckerstatus, Druckverlauf, Rezepte und Wartung
const eur = (n) => (n === null || n === undefined ? '–' : n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }));
const dauer = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const wann = (s) => new Date(s * 1000).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const grad = (n) => `${Math.round(n)} °C`;
const kurz = (f) => f.replace(/^.*\//, '').replace(/\.gcode$/i, '');
const feld = (t, node) => el('label', {}, t, node);
const farbfleck = (farbe) => el('span', { class: 'sw s', style: farbe ? { background: farbe } : {}, title: farbe || 'Farbe unbekannt' });
const ohneDb = (t) => [head(t, 'Spulen und Druckverlauf werden neben deiner Filamentdatenbank gespeichert. Lege sie zuerst an.'), el('button', { class: 'pri', onclick: () => go('start') }, 'Zur Übersicht')];
const jaNein = (titel, frage, knopf, fn) => modal(titel, el('p', {}, frage), [['Abbrechen'], [knopf, fn, true]]);

// Meldungen aus dem Hintergrund: nur neu zeichnen, wenn gerade niemand etwas eintippt
async function nebenbei(m) {
  if (!S.state) return; S.state = await call('state'); drawNav();
  const tippt = $('#main').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (!tippt && !$('#dlg').open && (['verlauf', 'spulen', 'wartung'].includes(S.view) || (S.view === 'start' && (m.type === 'befund' || m.neu)))) draw();
}

// ---------- Profilwächter
const wertText = (kind, k, v) => (v === null ? '(Vorlage)' : S.schema.kinds[kind]?.[k.key] ? nice(S.schema.kinds[kind][k.key], v) : String(v));
function befundListe(liste, holen) {
  return el('table', {}, liste.map((b) => el('tr', {}, el('td', {}, el('b', {}, b.name), el('div', { class: 'small mute' }, KIND[b.kind])),
    el('td', {}, b.art === 'fehlt' ? 'Das Profil fehlt in Orca.' : b.keys.slice(0, 6).map((k) => el('div', { class: 'small' }, `${S.schema.kinds[b.kind]?.[k.key]?.full || k.key}: ${wertText(b.kind, k, k.alt)} → ${wertText(b.kind, k, k.neu)}`)), b.keys.length > 6 ? el('div', { class: 'small mute' }, `und ${b.keys.length - 6} weitere`) : null),
    el('td', {}, el('div', { class: 'row' }, holen(b))))));
}
function befundKarte(liste) {
  if (!liste.length) return null; const fehlt = liste.filter((b) => b.art === 'fehlt').length; const rest = liste.length - fehlt;
  const ok = (ids) => act(async () => { await call('waechterOk', ids); await refresh(); });
  return el('div', { class: 'card', style: { marginBottom: '14px' } }, el('h3', {}, 'Profilwächter'), el('div', {}, [fehlt ? `${fehlt} ${fehlt === 1 ? 'Profil fehlt' : 'Profile fehlen'}` : '', rest ? `${rest} ${rest === 1 ? 'Profil wurde' : 'Profile wurden'} außerhalb von Orca-Buddy geändert` : ''].filter(Boolean).join(', '), '. Warst du das in Orca selbst, ist alles in Ordnung.'),
    befundListe(liste, (b) => [el('button', { onclick: act(async () => { await call('waechterHolen', b.id); await refresh(); toast('Der letzte bekannte Stand ist zurück.'); }) }, 'Zurückholen'), el('button', { onclick: ok([b.id]) }, 'In Ordnung')]),
    liste.length > 1 ? el('div', {}, el('button', { onclick: ok(liste.map((b) => b.id)) }, 'Alles in Ordnung')) : null);
}
async function tagesKarte() {
  const tage = await call('waechterTage'); if (!tage.length) return null;
  const zeigen = (t) => act(async () => {
    const v = await call('waechterTag', t);
    modal(`Profile vom ${new Date(`${t}T12:00`).toLocaleDateString('de-DE')}`, v.length ? [el('p', { class: 'mute' }, 'Diese Profile fehlen heute oder hatten damals andere Werte (damals → heute).'), befundListe(v, (b) => el('button', { onclick: act(async () => { $('#dlg').close(); await holen(b.id, t); }) }, 'Zurückholen'))] : el('p', {}, 'Alle Profile von damals sind noch da und unverändert.'), [['Schließen']]);
  });
  const holen = async (id, t) => { try { await call('waechterHolen', id, t); await refresh(); toast('Das Profil ist zurück.'); } catch (e) { if (e.message === 'ORCA_OFFEN') askClose(() => holen(id, t).catch((x) => toast(x.message))); else throw e; } };
  return el('div', {}, el('div', { class: 'grp' }, 'Tagessicherungen aller Profile'), el('p', { class: 'sub' }, 'Einmal am Tag, die letzten 30 Tage. Ein Klick zeigt, was sich seitdem geändert hat.'), el('div', { class: 'row' }, tage.map((t) => el('button', { onclick: zeigen(t) }, new Date(`${t}T12:00`).toLocaleDateString('de-DE')))));
}
function druckerAdresse(s) {
  const i = el('input', { value: s.adresse, placeholder: 'aus dem Druckerprofil in Orca', 'aria-label': 'Adresse des Druckers', style: { width: '320px' } });
  return el('div', {}, el('div', { class: 'grp' }, 'Verbindung zum Drucker'), el('p', { class: 'sub' }, `Gilt für ${s.modell}. Leer lassen, wenn die Adresse schon im Druckerprofil steht. Es geht jeder Drucker mit Moonraker, das ist der Dienst hinter Fluidd und Mainsail. Orca-Buddy liest dort nur.`), el('div', { class: 'row' }, i, el('button', { onclick: act(async () => { await call('druckerAdresse', i.value); await refresh(); const r = await call('druckerStatus'); toast(r.status ? 'Drucker gefunden' : r.fehler); }) }, 'Speichern und testen')));
}

// ---------- Druckerstatus
const ZUSTAND = { printing: 'druckt', paused: 'pausiert', standby: 'bereit', complete: 'fertig', cancelled: 'abgebrochen', error: 'Fehler', completed: 'fertig', klippy_shutdown: 'Drucker-Absturz', klippy_disconnect: 'Verbindung verloren', interrupted: 'unterbrochen', server_exit: 'unterbrochen' };
let statusTimer; let rohFind = '';
RENDER.status = async () => {
  clearTimeout(statusTimer); const box = el('div', {}, el('p', { class: 'mute' }, 'Drucker wird gelesen …')); const mehr = el('div', {}); const rohBox = el('div', {}); let n = 0;
  const laden = async () => {
    const r = await call('druckerStatus').catch((e) => ({ fehler: e.message })); if (!box.isConnected) return;
    box.replaceChildren(...statusKarten(r).flat(9).filter(Boolean)); if (r.status && n++ % 3 === 0) { const d = await call('druckerDetails').catch((e) => ({ fehler: e.message })); if (!box.isConnected) return; mehr.replaceChildren(...(d.fehler ? [el('p', { class: 'note' }, `Die Einzelheiten fehlen gerade: ${d.fehler}`)] : detailKarten(d))); if (!d.fehler) rohWerte(rohBox, d.roh); }
    if (!r.status) { n = 0; mehr.replaceChildren(); rohBox.replaceChildren(); }
    clearTimeout(statusTimer); if (box.isConnected) statusTimer = setTimeout(laden, r.status?.druckt ? 5000 : 10000);
  };
  setTimeout(laden, 0);
  return [head('Drucker & CFS live', `${S.state.modell} · aktualisiert sich von selbst, nur lesend. Steuern kannst du weiter in Fluidd oder am Drucker.`, el('button', { onclick: act(() => call('druckerOeffnen')) }, 'Druckerseite öffnen')), box, mehr, rohBox];
};
function statusKarten({ status: s, fehler, filamente = [], bild }) {
  if (!s) return [el('p', { class: 'note' }, fehler), el('button', { onclick: () => go('settings') }, 'Adresse des Druckers prüfen')];
  const fil = (farbe) => filamente.find((f) => f.farbe && f.farbe.toUpperCase() === farbe);
  const fach = (f) => el('div', { class: 'fach' }, el('span', { class: 'sw', style: f.farbe ? { background: f.farbe } : {} }), el('b', {}, f.fach), el('div', { class: 'small' }, f.leer ? 'leer' : f.typ || 'unbekannt'), fil(f.farbe) ? el('div', { class: 'small', title: fil(f.farbe).profil }, fil(f.farbe).name) : null, f.leer ? null : el('div', { class: 'small mute' }, f.restlaenge ? `noch ${f.restlaenge} m laut Spule` : fil(f.farbe)?.rest ? `noch ${gr(fil(f.farbe).rest.rest)}` : f.farbe));
  const p = Math.round(s.fortschritt * 100);
  return [el('div', { class: 'card', style: { marginBottom: '14px' } }, el('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, bild ? el('img', { src: bild, alt: 'Vorschau des Drucks', class: 'vorschau' }) : null, el('div', { class: 'grow' }, el('h3', {}, s.druckt ? kurz(s.datei) : `Der Drucker ist ${ZUSTAND[s.zustand] || s.zustand}`),
    s.druckt ? [el('div', { class: 'mute' }, [ZUSTAND[s.zustand], s.schichten ? `Schicht ${s.schicht ?? '–'} von ${s.schichten}` : '', s.rest !== null ? `noch etwa ${dauer(s.rest)}, fertig gegen ${new Date(Date.now() + s.rest * 1000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : ''].filter(Boolean).join(' · ')), el('div', { class: 'balken', role: 'progressbar', 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 }, el('i', { style: { width: `${p}%` } })), el('b', {}, `${p} %`)] : s.datei ? el('div', { class: 'mute' }, `Letzter Druck: ${kurz(s.datei)}`) : null, s.meldung ? el('p', { class: 'note' }, s.meldung) : null))),
  el('div', { class: 'row', style: { gap: '28px', marginBottom: '14px' } }, s.temps.map((t) => el('div', {}, el('div', { class: 'small mute' }, t.name), el('b', { class: 'gross' }, grad(t.ist)), t.soll ? el('span', { class: 'mute' }, ` von ${grad(t.soll)}`) : null))),
  s.cfs.einheiten.map((e) => el('div', { class: 'card', style: { marginBottom: '12px' } }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, e.name), el('span', { class: 'mute small' }, [e.temperatur !== null && e.temperatur >= 0 ? grad(e.temperatur) : '', e.feuchte !== null && e.feuchte >= 0 ? `${e.feuchte} % Luftfeuchte` : '', e.version ? `Firmware ${e.version}` : ''].filter(Boolean).join(' · '))), el('div', { class: 'faecher' }, e.faecher.map(fach)))), s.cfs.aussen ? el('div', { class: 'card' }, el('h3', {}, 'Spule außen am Drucker'), el('div', { class: 'faecher' }, fach(s.cfs.aussen))) : null];
}

const druckerZeile = (s) => (s ? el('div', { class: 'card', style: { marginBottom: '14px' } }, el('div', { class: 'row' }, el('div', { class: 'grow' }, el('b', {}, s.druckt ? kurz(s.datei) : `Der Drucker ist ${ZUSTAND[s.zustand] || s.zustand}`), el('div', { class: 'mute' }, [s.druckt ? `${Math.round(s.fortschritt * 100)} %` : '', s.rest ? `noch etwa ${dauer(s.rest)}` : '', ...s.temps.slice(0, 3).map((t) => `${t.name} ${grad(t.ist)}`)].filter(Boolean).join(' · '))), el('div', { class: 'row' }, s.cfs.einheiten.flatMap((e) => e.faecher.map((f) => farbfleck(f.farbe)))), el('button', { onclick: () => go('status') }, 'Alles ansehen'))) : null);
const zaehlerTabelle = (l) => el('table', { class: 'breit' }, l.map((w) => el('tr', {}, el('td', {}, w.name, w.faellig ? el('div', {}, el('b', { class: 'faellig' }, 'fällig')) : null), el('td', { style: { width: '35%' } }, el('div', { class: 'balken' }, el('i', { class: w.faellig ? 'r' : w.anteil > 0.8 ? 'y' : 'g', style: { width: `${Math.min(100, w.anteil * 100)}%` } }))), el('td', { class: 'mute', style: { whiteSpace: 'nowrap' } }, `${w.ist} von ${w.soll}`))));
function detailKarten(d) {
  const tafel = (t) => el('div', { class: 'card' }, el('h3', {}, t.titel), el('dl', { class: 'werte' }, t.zeilen.map(([k, v, h]) => [el('dt', {}, k), el('dd', {}, v, h ? el('div', { class: 'small mute' }, h) : null)])));
  return [el('div', { class: 'tafeln' }, d.teile.map(tafel), d.wartung.length ? el('div', { class: 'card' }, el('h3', {}, 'Wartungszähler des Druckers'), zaehlerTabelle(d.wartung)) : null, d.karte ? bettKarte(d.karte) : null)];
}
// Höhenkarte: blau = tiefer, orange = höher als die Mitte
function bettKarte(k) {
  const r = Math.max(Math.abs(k.min), Math.abs(k.max)) || 1; const z = (x, st = 3) => x.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st, signDisplay: 'exceptZero' });
  const farbe = (v) => `color-mix(in srgb, ${v < 0 ? '#2f7fc1' : '#d9711c'} ${Math.round(Math.abs(v) / r * 85)}%, var(--soft))`;
  return el('div', { class: 'card' }, el('h3', {}, 'Höhenkarte des Betts'), el('div', { class: 'mute small' }, `Unterschied ${(k.max - k.min).toLocaleString('de-DE', { maximumFractionDigits: 3 })} mm, von ${z(k.min)} bis ${z(k.max)} mm. Blau liegt tiefer, Orange höher. Unten ist vorn.`),
    el('div', { class: 'karte', role: 'img', 'aria-label': `Höhenkarte, Unterschied ${(k.max - k.min).toFixed(3)} mm`, style: { gridTemplateColumns: `repeat(${k.matrix[0].length},1fr)` } }, [...k.matrix].reverse().map((zeile) => zeile.map((v) => el('span', { style: { background: farbe(v) }, title: `${z(v)} mm` }, z(v, 2))))));
}
function rohWerte(box, liste) {
  if (box.firstChild) { box.neu(liste); return; }
  const tab = el('table', { class: 'roh' }); const zahl = el('span', { class: 'small mute' });
  const paint = () => { const q = rohFind.toLowerCase(); const l = liste.filter((z) => z.join(' ').toLowerCase().includes(q)); zahl.textContent = `${l.length} von ${liste.length} Werten`; tab.replaceChildren(...l.slice(0, 1500).map((z) => el('tr', {}, z.map((x) => el('td', {}, x))))); };
  const auf = el('details', { ontoggle: () => { if (auf.open) paint(); } }, el('summary', {}, 'Alle Rohwerte des Druckers'), el('p', { class: 'sub' }, 'Unverändert so, wie der Drucker sie meldet, mit englischen Namen. Nicht jeder Wert ist dokumentiert.'), el('div', { class: 'row' }, el('input', { type: 'search', class: 'grow', placeholder: 'Rohwerte durchsuchen, z. B. box, fan, version', 'aria-label': 'Rohwerte durchsuchen', value: rohFind, oninput: (e) => { rohFind = e.target.value; paint(); } }), zahl), tab);
  box.neu = (l) => { liste = l; if (auf.open) paint(); }; box.replaceChildren(auf);
}

// ---------- Spulen
RENDER.spulen = async () => {
  if (!S.state.werk) return ohneDb('Spulen');
  const d = await call('spulen'); S.markiert ??= new Set(); for (const id of S.markiert) if (!d.spulen.some((s) => s.id === id)) S.markiert.delete(id);
  const grid = el('div', { class: 'grid' }); const druck = el('button', {}, ''); const knopf = () => { druck.disabled = !S.markiert.size; druck.textContent = S.markiert.size ? `Etiketten drucken (${S.markiert.size})` : 'Etiketten drucken'; };
  druck.addEventListener('click', () => {
    const f = el('select', { 'aria-label': 'Format' }, Object.entries(d.formate).map(([k, t]) => el('option', { value: k, selected: k === localStorage.etikett }, t))); const frei = el('input', { type: 'number', min: 0, max: 23, value: '0' });
    modal('Spulenetiketten', [el('p', { class: 'mute' }, 'Es entsteht eine PDF-Datei, die sich zum Drucken öffnet. Wähle dort „Tatsächliche Größe“ (100 %). Der QR-Code enthält Spulennummer, Profil und Druckwerte als Text.'), feld('Format', f), feld('Beim A4-Bogen: schon verbrauchte Etiketten', frei)], [['Abbrechen'], ['PDF öffnen', async () => { localStorage.etikett = f.value; await call('etiketten', [...S.markiert], f.value, frei.value); S.markiert.clear(); draw(); }, true]]);
  });
  const karte = (s) => { const w = s.voll ? Math.min(100, s.rest / s.voll * 100) : 0; const a = s.rest <= 0 ? 'r' : s.rest <= s.warnung ? 'y' : 'g'; const box = el('input', { type: 'checkbox', checked: S.markiert.has(s.id), 'aria-label': `${s.id} für Etikett auswählen`, onchange: (e) => { if (e.target.checked) S.markiert.add(s.id); else S.markiert.delete(s.id); knopf(); } });
    return el('div', { class: 'card' }, el('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, farbfleck(s.farbe), el('div', { class: 'grow' }, el('button', { class: 't', onclick: () => spuleDlg(d, s) }, s.name), el('div', { class: 'small mute' }, [s.id, s.ort, s.aktiv && s.rest > 0 ? 'in Gebrauch' : ''].filter(Boolean).join(' · '))), box),
      el('div', { class: 'balken' }, el('i', { class: a, style: { width: `${w}%` } })), el('div', { class: 'row' }, el('b', { class: 'grow' }, `${gr(s.rest)} von ${gr(s.voll)}`), s.preis !== null ? el('span', { class: 'small mute' }, eur(s.preis)) : null),
      s.notiz ? el('div', { class: 'small mute' }, s.notiz) : null, el('div', { class: 'row', style: { marginTop: 'auto' } }, el('button', { onclick: () => wiegen(s) }, 'Wiegen'), !s.aktiv && s.rest > 0 ? el('button', { onclick: act(async () => { await call('spuleAktiv', s.id); draw(); }) }, 'In Gebrauch nehmen') : null)); };
  const paint = () => { const q = (S.spulenFind || '').toLowerCase(); const l = d.spulen.filter((s) => `${s.id} ${s.name} ${s.profil} ${s.ort} ${s.typ}`.toLowerCase().includes(q)).sort((a, b) => (a.rest <= 0) - (b.rest <= 0) || a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id)); grid.replaceChildren(...(l.length ? l.map(karte) : [el('p', { class: 'mute' }, d.spulen.length ? 'Dazu gibt es keine Spule.' : 'Noch keine Spulen. Lege die erste an. Ab dann zählt jeder Druck mit diesem Filament sie automatisch herunter.')])); };
  paint(); knopf(); const wert = d.spulen.reduce((a, s) => a + (s.preis !== null && s.voll ? s.preis * s.rest / s.voll : 0), 0);
  return [head('Spulen', d.spulen.length ? `${gr(d.spulen.reduce((a, s) => a + s.rest, 0))} auf Lager${wert ? `, Wert etwa ${eur(wert)}` : ''}. Drucke zählen die Spule in Gebrauch automatisch herunter.` : 'Restmenge, Preis und Lagerort jeder Spule.', druck, el('button', { class: 'pri', onclick: () => spuleDlg(d) }, 'Neue Spule')),
    d.spulen.length ? el('div', { class: 'row', style: { marginBottom: '14px' } }, el('input', { type: 'search', class: 'grow', placeholder: 'Nummer, Name, Lagerort …', 'aria-label': 'Spule suchen', value: S.spulenFind || '', oninput: (e) => { S.spulenFind = e.target.value; paint(); } }), el('button', { onclick: () => { const alle = S.markiert.size < d.spulen.length; S.markiert = new Set(alle ? d.spulen.map((s) => s.id) : []); paint(); knopf(); } }, 'Alle auswählen')) : null, grid];
};
const komma = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
function spuleDlg(d, s) {
  const profil = el('select', {}, d.filamente.map((f) => el('option', { value: f.key, selected: f.key === (s?.profil || S.spulenFind) }, f.name)));
  const i = (k, std = '', o = {}) => el('input', { value: s ? komma(s[k]) : std, ...o }); const voll = i('voll', '1000'); const rest = i('rest', '1000'); const preis = i('preis'); const ort = i('ort', '', { list: 'orte' }); const gekauft = i('gekauft', '', { type: 'date' }); const warnung = i('warnung', '150'); const leer = i('leer'); const notiz = i('notiz');
  if (!s) voll.addEventListener('input', () => { rest.value = voll.value; });
  const daten = () => ({ voll: voll.value, rest: rest.value, preis: preis.value, ort: ort.value, gekauft: gekauft.value, warnung: warnung.value, leer: leer.value, notiz: notiz.value });
  modal(s ? `${s.id}: ${s.name}` : 'Neue Spule', [s ? null : feld('Filament', profil), el('datalist', { id: 'orte' }, d.orte.map((o) => el('option', { value: o }))),
    el('div', { class: 'zwei' }, feld('Inhalt, wenn voll (g)', voll), feld('Noch drauf (g)', rest), feld('Preis der vollen Spule (€)', preis), feld('Lagerort', ort), feld('Gekauft am', gekauft), feld('Warnen ab (g)', warnung), feld('Leere Spule wiegt (g, falls bekannt)', leer), feld('Notiz', notiz))].filter(Boolean),
  [['Abbrechen'], ...(s ? [['Löschen', () => { setTimeout(() => jaNein(`${s.id} löschen?`, 'Die Spule verschwindet aus dem Bestand. Der Druckverlauf bleibt.', 'Löschen', async () => { await call('spuleWeg', s.id); await refresh(); }), 50); }]] : []), [s ? 'Speichern' : 'Anlegen', async () => { if (s) await call('spuleAendern', s.id, daten()); else { const id = await call('spuleAnlegen', profil.value, daten()); toast(`Spule ${id} angelegt`); } await refresh(); }, true]]);
}
function wiegen(s) {
  const b = el('input', { inputMode: 'decimal' }); const l = el('input', { inputMode: 'decimal', value: komma(s.leer) });
  modal(`${s.id} wiegen`, [el('p', { class: 'mute' }, 'Lege die Spule auf eine Küchenwaage. Das korrigiert, was die Rechnung nicht kennt, zum Beispiel Spülreste beim Farbwechsel oder Testdrucke.'), feld('Gewicht mit Spule (g)', b), feld('Leere Spule (g)', l)], [['Abbrechen'], ['Übernehmen', async () => { await call('spuleWiegen', s.id, b.value, l.value); await refresh(); }, true]]);
}

// ---------- Druckverlauf
RENDER.verlauf = async () => {
  if (!S.state.werk) return ohneDb('Druckverlauf');
  const alle = await call('drucke'); if (S.druck) { const x = alle.find((d) => d.key === S.druck); if (x) return druckDetail(x, alle); S.druck = null; }
  const tab = el('div', {}); const sum = el('p', { class: 'sub' }); S.vFilter ??= 'alle'; let zeigen = 100;
  const paint = () => {
    const q = (S.vFind || '').toLowerCase(); const l = alle.filter((d) => `${d.datei} ${d.prozess} ${d.filamente.map((f) => f.profil).join(' ')}`.toLowerCase().includes(q) && (S.vFilter === 'alle' || (S.vFilter === 'offen' ? !d.ergebnis && d.status === 'completed' : S.vFilter === 'abbruch' ? d.status !== 'completed' : d.ergebnis === S.vFilter)));
    const kosten = l.filter((d) => d.kosten !== null); sum.textContent = `${l.length} Drucke · ${dauer(l.reduce((a, d) => a + d.dauer, 0))} · ${(l.reduce((a, d) => a + d.g, 0) / 1000).toFixed(2).replace('.', ',')} kg Filament${kosten.length ? ` · ${eur(kosten.reduce((a, d) => a + d.kosten, 0))} Material${kosten.length < l.length ? ` (für ${kosten.length} Drucke bekannt)` : ''}` : ''}`;
    tab.replaceChildren(el('table', { class: 'breit' }, el('tr', {}, ['Beginn', 'Druck', 'Dauer', 'Material', 'Kosten', 'Ergebnis'].map((t) => el('th', {}, t))), l.slice(0, zeigen).map((d) => el('tr', {}, el('td', { style: { whiteSpace: 'nowrap' } }, wann(d.start)), el('td', {}, el('button', { class: 'link', onclick: () => { S.druck = d.key; draw(); $('#main').scrollTop = 0; } }, kurz(d.datei)), d.status !== 'completed' ? el('div', { class: 'small mute' }, ZUSTAND[d.status] || d.status) : null), el('td', { style: { whiteSpace: 'nowrap' } }, dauer(d.dauer)),
      el('td', {}, el('div', { class: 'row', style: { gap: '4px', flexWrap: 'nowrap' } }, d.filamente.map((f) => farbfleck(f.farbe)), `${d.genau ? '' : '~'}${gr(d.g)}`)), el('td', {}, eur(d.kosten)), el('td', {}, el('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '4px' } }, urteil(d), d.foto ? el('span', { title: 'mit Foto' }, '📷') : null))))),
    l.length > zeigen ? el('button', { style: { marginTop: '10px' }, onclick: () => { zeigen += 200; paint(); } }, 'Mehr anzeigen') : '');
  };
  paint();
  return [head('Druckverlauf', 'Kommt aus dem Speicher deines Druckers. Orca-Buddy behält die Drucke auch dann, wenn du sie dort löschst.', el('button', { onclick: act(async () => { const n = await call('sync'); await refresh(); toast(n ? `${n} neue Drucke` : n === 0 ? 'Keine neuen Drucke' : 'Der Abgleich läuft schon'); }) }, 'Jetzt abgleichen')),
    S.state.abgleich?.laeuft ? el('p', { class: 'note', id: 'abgleich' }, S.state.abgleich.text || 'Der Druckverlauf wird gelesen …') : null,
    el('div', { class: 'row', style: { marginBottom: '6px' } }, el('input', { type: 'search', class: 'grow', placeholder: 'Datei, Filament oder Druckprofil', 'aria-label': 'Druck suchen', value: S.vFind || '', oninput: (e) => { S.vFind = e.target.value; paint(); } }), el('select', { 'aria-label': 'Filter', onchange: (e) => { S.vFilter = e.target.value; paint(); } }, [['alle', 'Alle Drucke'], ['offen', 'Noch nicht bewertet'], ['gut', 'Gut'], ['schlecht', 'Schlecht'], ['abbruch', 'Abgebrochen']].map(([v, t]) => el('option', { value: v, selected: v === S.vFilter }, t)))), sum, tab];
};
const urteil = (d) => ['gut', 'schlecht'].map((u) => el('button', { class: `urteil ${u}${d.ergebnis === u ? ' on' : ''}`, 'aria-pressed': d.ergebnis === u, onclick: act(async () => { await call('druckAendern', d.key, { ergebnis: d.ergebnis === u ? '' : u }); await draw(); }) }, u));
async function druckDetail(d, alle) {
  const fil = (await call('filaments').catch(() => [])).filter((f) => f.inOrca); const bilder = el('div', { class: 'row', style: { alignItems: 'flex-start' } });
  call('druckBilder', d.key).then((b) => { bilder.replaceChildren(...[b.vorschau ? el('img', { src: b.vorschau, class: 'vorschau', alt: 'Vorschau aus Orca' }) : null, b.foto ? el('img', { src: b.foto, class: 'foto', alt: 'Foto vom Druck' }) : null].filter(Boolean)); }).catch(() => {});
  const defs = { ...S.schema.kinds.filament, ...S.schema.kinds.process }; const gut = alle.find((x) => x.key !== d.key && x.ergebnis === 'gut' && x.filamente.some((f) => f.profil && d.filamente.some((y) => y.profil === f.profil)));
  const wahl = (f, i) => el('select', { 'aria-label': 'Filament zuordnen', onchange: act(async (e) => { await call('zuordnen', d.key, i, e.target.value); await refresh(); }) }, el('option', { value: '' }, 'unbekannt'), f.profil && !fil.some((x) => x.key === f.profil) ? el('option', { value: f.profil, selected: true }, f.profil) : null, fil.map((x) => el('option', { value: x.key, selected: x.key === f.profil }, x.name)));
  const w = (v, k) => (v === undefined ? '–' : defs[k] ? nice(defs[k], v) : v);
  return [el('div', { class: 'row', style: { marginBottom: '12px' } }, el('button', { onclick: () => { S.druck = null; draw(); } }, '‹ Alle Drucke')), head(kurz(d.datei), [wann(d.start), dauer(d.dauer), ZUSTAND[d.status] || d.status, eur(d.kosten)].join(' · ')), bilder,
    el('div', { class: 'grp' }, 'Ergebnis'), el('div', { class: 'row' }, urteil(d), el('button', { onclick: act(async () => { if (await call('druckFoto', d.key)) await draw(); }) }, d.foto ? 'Foto ersetzen' : 'Foto hinzufügen'), el('button', { onclick: () => { if (busy) { toast('Claude antwortet noch'); return; } document.body.classList.remove('nochat'); sendChat(`Schau dir den Druck „${kurz(d.datei)}“ an (Nummer ${d.key}).${d.ergebnis ? ` Ich finde ihn ${d.ergebnis}.` : ''}${d.foto ? ' Es gibt ein Foto dazu.' : ''} Vergleiche ihn mit meinen anderen Drucken und schlage vor, was ich ändern sollte.`); } }, 'Claude fragen')),
    el('textarea', { rows: 3, value: d.notiz, placeholder: 'Was war gut, was nicht? Zum Beispiel: Fäden zwischen den Türmen, Ecke hat sich abgelöst.', 'aria-label': 'Notiz', style: { width: '100%', marginTop: '10px' }, onchange: act(async (e) => { await call('druckAendern', d.key, { notiz: e.target.value }); toast('Notiz gespeichert'); }) }),
    el('div', { class: 'grp' }, 'Material'), el('table', {}, el('tr', {}, ['', 'Filament', 'Verbrauch', 'Kosten', 'Abgezogen von'].map((t) => el('th', {}, t))), d.filamente.map((f, i) => el('tr', {}, el('td', {}, farbfleck(f.farbe)), el('td', {}, wahl(f, i)), el('td', {}, `${komma(f.g)} g`), el('td', {}, eur(f.kosten)), el('td', {}, f.buchungen.length ? f.buchungen.map((b) => `${b.spule} (${gr(b.g)})`).join(', ') : 'keiner Spule')))),
    d.genau ? null : el('p', { class: 'small mute' }, d.prozess ? 'Der Druck wurde nicht fertig, das Gewicht ist nach der verbrauchten Fadenlänge geschätzt.' : 'Die Druckdatei gibt es so nicht mehr. Das Gewicht ist aus der Fadenlänge geschätzt, das Filament unbekannt.'),
    Object.keys(d.werte).length ? [el('div', { class: 'grp' }, 'Damit wurde gedruckt'), el('p', { class: 'sub' }, `${d.prozess}${gut ? `. Zum Vergleich dein guter Druck „${kurz(gut.datei)}“ mit demselben Filament.` : ''}`), el('table', {}, el('tr', {}, el('th', {}, 'Einstellung'), el('th', {}, 'dieser Druck'), gut ? el('th', {}, 'guter Druck') : null), Object.entries(d.werte).map(([k, v]) => el('tr', { class: gut && gut.werte[k] !== undefined && gut.werte[k] !== v ? 'anders' : '' }, el('td', {}, defs[k]?.full || k), el('td', {}, w(v, k)), gut ? el('td', {}, w(gut.werte[k], k)) : null)))] : null];
}

// ---------- Rezepte
RENDER.rezepte = async () => {
  if (!S.state.werk) return ohneDb('Rezepte'); const d = await call('rezepte'); const a = d.auswahl;
  const waehlen = (r) => act(async () => { const x = await call('rezeptWaehlen', r.id); await refresh(); modal(`„${r.name}“ ist vorgewählt`, el('p', {}, `Orca startet jetzt mit diesem Drucker, Druckprofil und Filament.${x.andereFarbe ? ' Die Filamentfarben haben sich geändert: Klicke in Orca bei „Spülvolumen“ einmal auf „Neu berechnen“, wenn du mehrfarbig druckst.' : ''}`), [['Schließen'], ['Orca starten', () => call('orcaStart'), true]]); });
  return [head('Rezepte', 'Ein Rezept merkt sich Drucker, Druckprofil und Filamente als feste Kombination. Orca startet dann genau damit.', el('button', { class: 'pri', onclick: () => rezeptDlg(d, { name: '', maschine: a.maschine, prozess: a.prozess, filamente: a.filamente, notiz: '' }) }, 'Neues Rezept')),
    d.rezepte.length ? el('div', { class: 'grid' }, d.rezepte.map((r) => { const fehlt = [d.maschinen.includes(r.maschine) ? '' : r.maschine, d.prozesse.includes(r.prozess) ? '' : r.prozess, ...r.filamente.filter((f) => !d.filamente.includes(f))].filter(Boolean);
      return el('div', { class: 'card' }, el('button', { class: 't', onclick: () => rezeptDlg(d, r) }, r.name), el('div', { class: 'small' }, el('div', {}, r.prozess), el('div', { class: 'mute' }, r.maschine), el('ol', { class: 'plaetze' }, r.filamente.map((f) => el('li', {}, f)))), r.notiz ? el('div', { class: 'small mute' }, r.notiz) : null, fehlt.length ? el('p', { class: 'note' }, `Fehlt in Orca: ${fehlt.join(', ')}`) : null, el('div', { style: { marginTop: 'auto' } }, el('button', { class: 'pri', disabled: !!fehlt.length, onclick: waehlen(r) }, 'In Orca vorwählen'))); }))
      : el('p', { class: 'mute' }, 'Noch keine Rezepte. „Neues Rezept“ ist schon mit dem ausgefüllt, was du zuletzt in Orca gewählt hattest.')];
};
function rezeptDlg(d, r) {
  const sel = (l, v, leer) => el('select', {}, leer ? el('option', { value: '' }, leer) : null, v && !l.includes(v) ? el('option', { value: v, selected: true }, v) : null, l.map((x) => el('option', { value: x, selected: x === v }, x)));
  const name = el('input', { value: r.name, placeholder: 'z. B. Haken für draußen' }); const m = sel(d.maschinen, r.maschine); const p = sel(d.prozesse, r.prozess); const notiz = el('input', { value: r.notiz }); const plaetze = el('div', {}); const l = [...r.filamente]; if (!l.length) l.push('');
  const paint = () => plaetze.replaceChildren(...l.map((f, i) => el('div', { class: 'row platz' }, el('span', {}, `${i + 1}`), (() => { const s = sel(d.filamente, f, '– keins –'); s.classList.add('grow'); s.addEventListener('change', () => { l[i] = s.value; }); return s; })(), l.length > 1 && i === l.length - 1 ? el('button', { type: 'button', title: 'Platz entfernen', onclick: () => { l.pop(); paint(); } }, '−') : null)), el('button', { type: 'button', onclick: () => { l.push(''); paint(); } }, 'Weiteres Filament'));
  paint();
  modal(r.id ? 'Rezept ändern' : 'Neues Rezept', [feld('Name', name), feld('Drucker und Düse', m), feld('Druckprofil', p), el('div', { class: 'mute' }, 'Filamente in der Reihenfolge wie in Orca. Plätze, die hier fehlen, lässt Orca-Buddy in Orca unverändert.'), plaetze, feld('Notiz', notiz)], [['Abbrechen'], ...(r.id ? [['Löschen', () => { setTimeout(() => jaNein('Rezept löschen?', `„${r.name}“ wird gelöscht. Deine Profile bleiben.`, 'Löschen', async () => { await call('rezeptWeg', r.id); draw(); }), 50); }]] : []),
    ['Speichern', async () => { if (l.slice(0, l.findLastIndex((x) => x) + 1).some((x) => !x)) throw new Error('Zwischen den Filamenten ist ein Platz leer'); await call('rezeptSpeichern', { id: r.id, name: name.value, maschine: m.value, prozess: p.value, filamente: l, notiz: notiz.value }); draw(); }, true]]);
}

// ---------- Wartung
RENDER.wartung = async () => {
  if (!S.state.werk) return ohneDb('Wartung'); const d = await call('wartung');
  const dlg = (w) => { const n = el('input', { value: w?.name || '' }); const h = el('input', { value: komma(w?.stunden), inputMode: 'decimal' }); const t = el('input', { value: komma(w?.tage), inputMode: 'decimal' });
    modal(w ? 'Aufgabe ändern' : 'Neue Aufgabe', [feld('Was ist zu tun?', n), el('div', { class: 'zwei' }, feld('Alle … Druckstunden', h), feld('oder alle … Tage', t)), el('p', { class: 'small mute' }, 'Ist beides ausgefüllt, zählt, was zuerst erreicht ist.')], [['Abbrechen'], ...(w ? [['Löschen', async () => { await call('wartungWeg', w.id); await refresh(); }]] : []), ['Speichern', async () => { await call('wartungSpeichern', { id: w?.id, name: n.value, stunden: h.value, tage: t.value }); await refresh(); }, true]]); };
  const vom = d.zaehler ? [el('div', { class: 'grp' }, 'Zähler deines Druckers'), el('p', { class: 'sub' }, `Die führt der Drucker selbst, mit Creality-Vorgaben. Zurücksetzen kannst du sie nur am Drucker. Stand: ${new Date(d.zaehler.am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`), zaehlerTabelle(d.zaehler.liste), el('div', { class: 'grp' }, 'Deine eigenen Aufgaben')] : null;
  return [head('Wartung', `${d.modell} · ${Math.round(d.stunden).toLocaleString('de-DE')} Druckstunden${d.vomDrucker ? ' laut Drucker' : ', aus dem Druckverlauf gezählt'}`, el('button', { class: d.aufgaben.length ? 'pri' : '', onclick: () => dlg() }, 'Neue Aufgabe')), vom,
    d.aufgaben.length ? el('table', { class: 'breit' }, el('tr', {}, ['Aufgabe', 'Rhythmus', 'Seit dem letzten Mal', ''].map((t) => el('th', {}, t))), d.aufgaben.map((w) => el('tr', {}, el('td', {}, el('button', { class: 'link', onclick: () => dlg(w) }, w.name), w.faellig ? el('div', {}, el('b', { class: 'faellig' }, 'fällig')) : null), el('td', { class: 'mute' }, [w.stunden ? `${komma(w.stunden)} h` : '', w.tage ? `${komma(w.tage)} Tage` : ''].filter(Boolean).join(' oder ')), el('td', { style: { minWidth: '160px' } }, el('div', { class: 'balken' }, el('i', { class: w.faellig ? 'r' : w.anteil > 0.8 ? 'y' : 'g', style: { width: `${Math.min(100, w.anteil * 100)}%` } })), el('span', { class: 'small mute' }, `${komma(w.seitH)} h, ${w.seitT} ${w.seitT === 1 ? 'Tag' : 'Tage'}`)), el('td', {}, el('button', { onclick: act(async () => { await call('wartungErledigt', w.id); await refresh(); toast('Zähler beginnt neu'); }) }, 'Erledigt')))))
      : d.zaehler ? el('p', { class: 'mute' }, 'Noch keine. Das meiste zählt dein Drucker schon selbst. Für alles andere legst du hier eine eigene Aufgabe an.') : el('div', { class: 'card' }, el('h3', {}, 'Mit Vorschlägen beginnen'), el('div', {}, 'Die Liste enthält die üblichen Aufgaben: Lüfter, Führungen, Spindeln, Filter, Düse. Die Abstände folgen den Wartungstipps von Creality für die K2-Reihe, umgerechnet mit 8 Druckstunden am Tag. Fett- und Ölsorte stehen im Handbuch deines Druckers. Die Zähler beginnen heute bei null, alles lässt sich ändern.'), el('div', {}, el('button', { class: 'pri', onclick: act(async () => { await call('wartungVorschlag'); await refresh(); }) }, 'Vorschläge übernehmen')))];
};
