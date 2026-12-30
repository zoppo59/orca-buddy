'use strict';
// Übersicht als Kacheln, geordnet nach den Abschnitten der Navigation
// o: { v: Ansicht, titel, wert, text, extra, rot, breit, auf } – eine Kachel ist immer genau ein Knopf
const kachel = (o) => el('button', { class: `kachel${o.breit ? ' breit2' : ''}`, onclick: o.auf || (() => go(o.v)) },
  el('span', { class: 'kopf' }, el('span', { class: 'chip' }, zeichen(o.zeichen || o.v)), el('span', { class: 'titel' }, o.titel || VIEWS[o.v]), o.rot ? el('span', { class: 'marke' }, zeichen('hinweis'), o.rot) : null),
  o.wert !== undefined && o.wert !== null ? el('span', { class: 'wert' }, String(o.wert)) : null, o.text ? el('span', { class: 'text' }, o.text) : null, o.extra || null);
const abschnitt = (b, titel, ...inhalt) => el('section', { class: `abschnitt f-${b}`, 'aria-label': titel }, el('h3', {}, titel), el('div', { class: 'kacheln' }, inhalt));
const zahlwort = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

function druckerKachel(s) {
  if (!s) return kachel({ v: 'status', breit: true, titel: 'Drucker live', wert: S.state.druckerFehler ? 'Nicht erreichbar' : 'Wird gesucht …', text: !S.state.druckerFehler ? 'Der Drucker wird gerade abgefragt' : S.state.modell ? `${S.state.modell} meldet sich gerade nicht` : 'Noch kein Drucker gewählt' });
  const p = Math.round(s.fortschritt * 100); const farben = s.cfs.einheiten.flatMap((e) => e.faecher).filter((f) => !f.leer);
  return kachel({ v: 'status', breit: true, titel: s.druckt ? 'Druckt gerade' : 'Drucker live', wert: s.druckt ? `${p} %` : `Drucker ist ${ZUSTAND[s.zustand] || s.zustand}`,
    text: s.druckt ? [kurz(s.datei), s.rest ? `noch etwa ${dauer(s.rest)}` : ''].filter(Boolean).join(' · ') : s.temps.slice(0, 3).map((t) => `${t.name} ${grad(t.ist)}`).join(' · '),
    extra: [s.druckt ? el('span', { class: 'balken' }, el('i', { style: { width: `${p}%` } })) : null, farben.length ? el('span', { class: 'farben', title: 'Eingelegte Filamente' }, farben.map((f) => farbfleck(f.farbe))) : null].filter(Boolean) });
}

// Die Filamentdatenbank einrichten: überall dieselbe Karte, wo sie gebraucht wird
const dbVerbinden = act(async () => { $('#dlg').close(); if (await call('pickDbDir')) { await refresh(); toast('Die Filamentdatenbank ist verbunden.'); } });
function dbKarte() {
  const n = S.state.counts?.filament;
  return el('div', { class: 'card hervor' }, el('h3', {}, 'Deine Filamentdatenbank einrichten'), el('div', {}, n ? `Orca-Buddy kann sie aus deinen ${n} gespeicherten Filamentprofilen aufbauen. Name, Hersteller, Sorte und Farbe schlägt es vor, du prüfst sie vor dem Anlegen. Hast du schon eine, wähle ihren Ordner.` : 'Du hast in Orca noch kein eigenes Filamentprofil. Lege zuerst eines aus einer Vorlage an, dann entsteht daraus deine Datenbank.'),
    el('div', { class: 'row' }, n ? el('button', { class: 'pri', onclick: () => { $('#dlg').close(); go('aufbau'); } }, 'Aus meinen Profilen aufbauen') : el('button', { class: 'pri', onclick: () => { $('#dlg').close(); S.vorlagen = true; go('filament'); } }, 'Erstes Filament anlegen'), el('button', { onclick: dbVerbinden }, 'Vorhandene verbinden')));
}
const sicherWahl = (neu) => act(async () => { if (await call('sicherOrdner', neu)) { await refresh(); toast(neu ? 'Ab jetzt liegen deine Sicherungen dort. Die bisherigen sind mitkopiert.' : 'Die Sicherungen liegen im App-Ordner.'); } });
const CLOUD = 'Hinweis zu Cloud-Ordnern: Steht in deinem Druckerprofil ein Zugangsschlüssel, landet er mit der Sicherung in der Cloud.';
const sicherFrage = () => el('div', { class: 'card hervor' }, el('h3', {}, 'Wo sollen deine Sicherungen liegen?'), el('div', {}, 'Bisher liegen sie im App-Ordner auf diesem Rechner. Geht die Festplatte kaputt, sind sie mit weg. Sicherer ist ein anderes Laufwerk oder ein Cloud-Ordner.'), el('p', { class: 'small mute' }, CLOUD),
  el('div', { class: 'row' }, el('button', { class: 'pri', onclick: sicherWahl(true) }, 'Ordner wählen'), el('button', { onclick: sicherWahl(false) }, 'Im App-Ordner lassen')));

RENDER.start = async () => {
  const s = S.state; const c = s.counts || {}; const w = s.werk; const notes = [...(s.warnings || [])]; let low = []; let offen = 0; let farben = [];
  if (s.orcaVersion && s.orcaVersion.split('.').slice(0, 2).join('.') !== s.schemaVersion.split('.').slice(0, 2).join('.')) notes.push(`Orca-Buddy kennt die Einstellungen von Orca ${s.schemaVersion}, bei dir läuft ${s.orcaVersion}. Neue Einstellungen fehlen eventuell.`);
  if (s.db) {
    const f = await call('filaments'); offen = (await call('dbDraft')).rows.length; low = f.filter((r) => r.bestand === 'y' || r.bestand === 'r'); farben = [...new Set(f.filter((r) => r.inOrca && r.farbe).map((r) => r.farbe))];
    for (const r of f.filter((x) => !x.inOrca && !s.befund?.some((b) => b.name === x.key))) notes.push(`„${r.name}“ steht in deiner Filamentdatenbank, das Profil „${r.key}“ gibt es in Orca aber nicht.`);
  }
  const sich = (await call('backups'))[0]; const k = s.ki; const l = w?.letzter; const ohne = 'Filamentdatenbank einrichten'; const auf = w ? undefined : () => modal('Dafür fehlt noch die Filamentdatenbank', dbKarte(), [['Schließen']]);
  return [head('Übersicht', `OrcaSlicer ${s.orcaVersion} · ${s.modell}`, el('button', { onclick: act(async () => { await call('reload'); await refresh(); toast('Neu eingelesen'); }) }, 'Neu einlesen'), el('button', { class: 'pri', onclick: act(() => call('orcaStart')) }, 'Orca starten')),
    s.db ? null : dbKarte(), s.sicherung.gefragt ? null : sicherFrage(),
    befundKarte(s.befund || []), notes.map((n) => el('p', { class: 'note' }, n)),
    offen ? el('p', { class: 'note' }, offen === 1 ? 'Ein Filamentprofil hat noch keinen Eintrag in deiner Datenbank. ' : `${offen} Filamentprofile haben noch keinen Eintrag in deiner Datenbank. `, el('button', { class: 'link', onclick: () => go('aufbau') }, 'Jetzt ergänzen')) : null,
    abschnitt('druck', 'Drucken', druckerKachel(s.drucker),
      kachel({ v: 'verlauf', auf, wert: w ? w.drucke : '–', text: !w ? ohne : l ? `Zuletzt: ${kurz(l.datei)}, ${ZUSTAND[l.status] || l.status}` : 'Noch keine Drucke übernommen' }),
      kachel({ v: 'rezepte', auf, wert: w ? w.rezepte : '–', text: !w ? ohne : 'Kombinationen für Orca' })),
    abschnitt('profile', 'Profile',
      kachel({ v: 'filament', wert: c.filament, text: s.db ? (low.length ? `${low.length} davon knapp oder leer` : 'Alle vorhanden') : 'eigene Profile', extra: farben.length ? el('span', { class: 'farben' }, farben.slice(0, 6).map(farbfleck)) : null }),
      kachel({ v: 'process', wert: c.process, text: c.process === 1 ? 'eigenes Profil' : 'eigene Profile' }),
      kachel({ v: 'machine', wert: c.machine, text: c.machine === 1 ? 'eigenes Druckerprofil' : 'eigene Druckerprofile' }),
      kachel({ v: 'project', wert: s.project ? zahlwort(s.project.objects.length, 'Objekt', 'Objekte') : 'Keines offen', text: s.project ? s.project.name : 'Eigene Werte je Objekt vergeben' })),
    abschnitt('lager', 'Lager & Pflege',
      kachel({ v: 'spulen', auf, breit: true, wert: w ? w.spulen : '–', text: !w ? ohne : w.spulen ? `${gr(w.gramm)} auf Lager` : 'Erste Spule anlegen', rot: low.length ? `${low.length} knapp` : '' }),
      kachel({ v: 'wartung', auf, breit: true, wert: w ? (w.faellig.length ? `${w.faellig.length} fällig` : 'Nichts fällig') : '–', text: !w ? ohne : w.faellig.length ? w.faellig.join(', ') : 'Der Drucker ist gepflegt', rot: w?.faellig.length ? 'Bitte ansehen' : '' })),
    abschnitt('system', 'Assistent & System',
      kachel({ v: 'ki', breit: true, wert: k.name, text: k.bereit ? k.modell : 'Noch nicht eingerichtet', rot: k.bereit ? '' : 'Einrichten' }),
      kachel({ v: 'backups', wert: sich ? new Date(sich.date).toLocaleDateString('de-DE') : 'Noch keine', text: sich ? `Letzte Sicherung: ${sich.note}` : 'Entsteht vor der ersten Änderung' }),
      kachel({ v: 'settings', wert: `${s.version} Beta`, text: 'Ordner, Sicherungen und Drucker' })),
    low.length ? el('section', { class: 'abschnitt f-lager' }, el('h3', {}, 'Geht zur Neige oder ist leer'), el('div', { class: 'grid' }, low.map((r) => el('div', { class: 'card' }, el('div', { class: 'row', style: { flexWrap: 'nowrap' } }, swatch(r), el('button', { class: 't grow', onclick: () => { S.sel.filament = r.inOrca ? r.key : null; go('filament'); } }, r.name), amp(r)))))) : null];
};

// Einstellungen als Zeilen: links Name und Erklärung, rechts das Bedienelement
const zeile = (titel, text, ...rechts) => el('div', { class: 'zeile' }, el('div', { class: 'grow' }, el('b', {}, titel), text ? el('div', { class: 'mute' }, text) : null), el('div', { class: 'row' }, rechts));
RENDER.settings = async () => {
  const s = S.state;
  return [head('Einstellungen', `Orca-Buddy ${s.version} (Beta)`), el('div', { class: 'grp' }, 'Ordner'),
    zeile('Orca-Daten', el('code', {}, s.orcaDir), el('button', { onclick: act(async () => { if (await call('pickOrcaDir')) await refresh(); }) }, 'Ändern')),
    zeile('Filamentdatenbank', el('code', {}, s.dbDir || 'noch nicht eingerichtet'), s.db ? el('button', { onclick: act(() => call('openDbDir')) }, 'Öffnen') : el('button', { class: 'pri', onclick: () => go('aufbau') }, 'Neu aufbauen'), el('button', { onclick: dbVerbinden }, s.dbDir ? 'Andere verbinden' : 'Vorhandene verbinden')),
    zeile('Sicherungen', [el('code', {}, s.sicherung.pfad), el('div', { class: 'small' }, CLOUD)], el('button', { onclick: act(() => call('backupFolder')) }, 'Öffnen'), el('button', { onclick: sicherWahl(true) }, 'Ändern'), s.sicherung.gewaehlt ? el('button', { onclick: sicherWahl(false) }, 'App-Ordner') : null),
    druckerAdresse(s), el('div', { class: 'grp' }, 'KI-Assistent'), zeile(s.ki.name, s.ki.bereit ? s.ki.modell : 'Noch nicht eingerichtet', el('button', { onclick: () => go('ki') }, 'KI auswählen'))];
};
