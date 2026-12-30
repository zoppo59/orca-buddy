'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu, nativeImage, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { OrcaStore, writeAtomic, innerhalb } = require('./core/orca');
const { FilamentDb, HTML_K2, HTML_NEU, DATA: DB_FILE } = require('./core/filamentdb');
const { Project } = require('./core/project');
const { untersuchen, bereinigen } = require('./core/bereinigen');
const { runTool } = require('./core/tools');
const { Drucker, adressen } = require('./core/drucker');
const { Waechter } = require('./core/waechter');
const { ablage, nachtragen, erreichbar } = require('./core/ablage');
const { Werkstatt, DATEI: WERK_FILE } = require('./core/werkstatt');
const { etiketten, FORMATE } = require('./core/etiketten');
const { ApiChat, CodeChat, findClaude } = require('./core/claude');
const { ANBIETER, FreierChat, modelle, testen, pruefeUrl } = require('./core/ki');
const { startMcp } = require('./core/mcp');

const run = promisify(execFile);
const DATA = path.join(__dirname, '..', 'data');
const schema = JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8'));
if (process.env.ORCABUDDY_HOME) app.setPath('userData', process.env.ORCABUDDY_HOME); // für Tests
if (!app.requestSingleInstanceLock()) app.quit();

let win; let store = null; let db = null; let project = null; let projectDirty = false; let chat = null; let abort = null; let loadError = '';
let waechter = null; let befund = []; let werk = null; let drucker = null; let status = null; let statusFehler = ''; let abgleich = { laeuft: false, text: '' };
const cfgFile = () => path.join(app.getPath('userData'), 'einstellungen.json');
let cfg = {};
const MODELS = { 'claude-opus-5-6': 'Claude Opus 5.6 (gründlich)', 'claude-sonnet-5-6': 'Claude Sonnet 5.6 (schneller, günstiger)' };

function loadCfg() {
  try { cfg = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { cfg = {}; }
  cfg.orcaDir ||= path.join(app.getPath('appData'), 'OrcaSlicer'); cfg.model = MODELS[cfg.model] ? cfg.model : 'claude-opus-5-6'; cfg.mode = ['code', 'api'].includes(cfg.mode) || ANBIETER[cfg.mode] ? cfg.mode : 'code'; cfg.favorites ||= {}; cfg.adressen ||= {}; cfg.dienste ||= {};
}
function saveCfg() { fs.mkdirSync(path.dirname(cfgFile()), { recursive: true }); writeAtomic(cfgFile(), JSON.stringify(cfg, null, 1)); }

// Sicherungen: im App-Ordner oder dort, wo der Mensch sie haben will. sicherDir fehlt = noch nicht gefragt, '' = App-Ordner
let ort = null;
const appOrt = () => app.getPath('userData');
const tageRoot = (o) => o.tage || path.join(appOrt(), 'Waechter');
function tageKopieren(von, nach) {
  const a = tageRoot(von); const b = tageRoot(nach); if (a === b || !fs.existsSync(a)) return;
  for (const h of fs.readdirSync(a)) { const q = von.tage ? path.join(a, h) : path.join(a, h, 'Tage'); if (fs.existsSync(q)) nachtragen(q, nach.tage ? path.join(b, h) : path.join(b, h, 'Tage')); }
}
const umziehen = (von, nach) => { nachtragen(von.sicherungen, nach.sicherungen); tageKopieren(von, nach); };
function reload() {
  ort = ablage(appOrt(), cfg.sicherDir); const ortWarnung = [];
  if (ort.fehlt) { ortWarnung.push(`Dein Ordner für Sicherungen ist nicht erreichbar: ${cfg.sicherDir}. Bis er wieder da ist, sichert Orca-Buddy in den App-Ordner.`); if (!cfg.nachtrag) { cfg.nachtrag = true; saveCfg(); } }
  else if (cfg.sicherDir && cfg.nachtrag) try { umziehen(ablage(appOrt(), ''), ort); delete cfg.nachtrag; saveCfg(); } catch (e) { ortWarnung.push(`Sicherungen aus dem App-Ordner ließen sich nicht nachtragen: ${e.message}`); }
  loadError = ''; store = null; db = null; waechter = null; befund = []; werk = null; drucker = null; status = null;
  try { store = new OrcaStore({ dir: cfg.orcaDir, backupDir: ort.sicherungen, confDir: path.join(appOrt(), 'Sicherungen'), schema }).load(); store.warnings.push(...ortWarnung); } catch (e) {
    loadError = `Die Orca-Daten unter „${cfg.orcaDir}“ lassen sich nicht lesen: ${e.message}`; return;
  }
  if (cfg.dbDir && !fs.existsSync(cfg.dbDir)) store.warnings.push(`Der Ordner deiner Filamentdatenbank ist nicht erreichbar: ${cfg.dbDir}`);
  else if (cfg.dbDir) try { db = new FilamentDb(cfg.dbDir, store, DATA).load(); } catch (e) { store.warnings.push(`Filamentdatenbank: ${e.message}`); }
  const names = store.printers().map((p) => p.name);
  if (!names.includes(cfg.printer)) cfg.printer = names.includes(store.conf.machine) ? store.conf.machine : names[0] || '';
  ladeWerk(); wache();
}
function ladeWerk() { werk = null; if (db) try { werk = new Werkstatt(db.dir); ampeln(); } catch (e) { store.warnings.push(`Spulen und Druckverlauf (${WERK_FILE}) sind nicht lesbar: ${e.message}`); } }
// Profilwächter: Fehler hier dürfen den Start nicht verhindern
function wache() {
  if (!store) return;
  try { waechter ??= new Waechter(path.join(app.getPath('userData'), 'Waechter'), store, ort.tage); befund = waechter.pruefen(db ? [DB_FILE, WERK_FILE].map((f) => path.join(db.dir, f)) : []); } catch (e) { waechter = null; store.warnings.push(`Der Profilwächter kann gerade nicht prüfen: ${e.message}`); }
}
// Nach eigenem Schreiben: nur die selbst geänderten Profile gelten als bekannt
function eigene(liste, fn) { const ids = liste.map(([k, n]) => waechter?.id(k, n)); const r = fn(); if (waechter) { ids.push(...liste.map(([k, n]) => waechter.id(k, n))); waechter.annehmen([...new Set(ids.filter(Boolean))]); wache(); } return r; }
// Liegen Spulen vor, folgt die Ampel den Gramm
function ampeln() {
  if (!db || !werk) return; let neu = false;
  for (const [p, b] of Object.entries(werk.bestand())) if (store.own.filament.has(p) && db.note(p).bestand !== b.ampel) { db.update(p, { bestand: b.ampel }); neu = true; }
  if (neu) db.save('Ampel nach Spulenbestand aktualisiert');
}
const mustWerk = () => { if (!werk) throw new Error('Lege zuerst deine Filamentdatenbank an (Übersicht). Spulen und Druckverlauf werden daneben gespeichert.'); return werk; };
const modell = () => store?.printers().find((p) => p.name === cfg.printer)?.model || cfg.printer || 'Drucker';
function holeDrucker() {
  if (drucker) return drucker;
  const wert = (k) => [].concat(must().value('machine', cfg.printer, k) ?? '')[0]; const eigen = cfg.adressen[modell()];
  // Der Zugangsschlüssel aus dem Profil geht nur an die Adresse aus demselben Profil
  drucker = new Drucker(eigen ? { kandidaten: adressen(eigen) } : { kandidaten: adressen(wert('print_host_webui'), wert('print_host')), apikey: wert('printhost_apikey') || '' });
  return drucker;
}
async function leseStatus() {
  const d = holeDrucker();
  try { const s = await d.status(); if (d !== drucker) return; const war = status?.druckt; status = { ...s, am: new Date().toISOString() }; statusFehler = ''; if (war && !s.druckt) setTimeout(() => sync().catch(() => {}), 5000); } catch (e) { if (d === drucker) { status = null; statusFehler = e.message; } }
}
// Je Druck einmal lesen: Zustandswechsel zählt als neuer Druck, die Datei kann inzwischen ersetzt sein
let aktiv = { key: '', filamente: [] };
async function aktiveFilamente(datei) { const key = `${cfg.printer}|${datei}|${status?.zustand}`; if (aktiv.key !== key) aktiv = { key, filamente: (await holeDrucker().druckdatei(datei).catch(() => null))?.filamente || [] }; return aktiv.filamente; }
// Neue Drucke übernehmen. Die Druckdatei zählt nur, wenn sie seit dem Druck nicht ersetzt wurde.
async function sync() {
  if (abgleich.laeuft || !werk) return; const d = holeDrucker(); const w = werk; const m = modell(); const melde = (t) => { abgleich.text = t; send({ type: 'abgleich', text: t }); };
  abgleich.laeuft = true; let neu = 0;
  try {
    await leseStatus(); if (statusFehler) throw new Error(statusFehler);
    const jobs = (await d.drucke((j) => w.kennt(j))).reverse(); const dateien = jobs.length ? await d.dateien() : new Map(); const infos = new Map();
    for (let i = 0; i < jobs.length; i += 10) {
      const teil = [];
      for (const job of jobs.slice(i, i + 10)) {
        const mt = dateien.get(job.filename); let info = null;
        if (mt && mt <= job.start_time + 60) { if (!infos.has(job.filename)) infos.set(job.filename, await d.druckdatei(job.filename).catch(() => null)); info = infos.get(job.filename); }
        teil.push({ job, info });
      }
      if (w !== werk) return; neu += w.eintragen(teil, m); if (jobs.length > 10) melde(`Lese Druckverlauf: ${Math.min(i + 10, jobs.length)} von ${jobs.length}`);
    }
    w.setStunden(m, await d.stunden()); await d.details().then((x) => w.setZaehler(m, x.wartung)).catch(() => {}); if (neu) ampeln();
  } finally { abgleich = { laeuft: false, text: '' }; send({ type: 'werkstatt', neu }); }
  return neu;
}

async function orcaRunning() {
  if (process.platform !== 'win32') return false;
  const { stdout } = await run('tasklist', ['/FI', 'IMAGENAME eq orca-slicer.exe', '/NH', '/FO', 'CSV'], { windowsHide: true });
  return /orca-slicer\.exe/i.test(stdout);
}
async function needClosed() { if (await orcaRunning()) throw new Error('ORCA_OFFEN'); }

async function orcaExe() {
  if (cfg.orcaExe && fs.existsSync(cfg.orcaExe)) return cfg.orcaExe;
  const c = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.join(d, 'OrcaSlicer', 'orca-slicer.exe'));
  const hit = c.find((f) => fs.existsSync(f));
  if (hit) return hit;
  const r = await dialog.showOpenDialog(win, { title: 'Wo liegt orca-slicer.exe?', properties: ['openFile'], filters: [{ name: 'OrcaSlicer', extensions: ['exe'] }] });
  if (r.canceled) return '';
  if (path.basename(r.filePaths[0]).toLowerCase() !== 'orca-slicer.exe') throw new Error('Bitte die Datei orca-slicer.exe auswählen');
  cfg.orcaExe = r.filePaths[0]; saveCfg(); return cfg.orcaExe;
}
const must = () => { if (!store) throw new Error(loadError || 'Orca-Daten sind nicht geladen'); return store; };
// fremd: Profile aus dem Projekt, die es hier nicht gibt, etwa aus einer heruntergeladenen Datei
function projektAnsicht() {
  const v = project.view(); const { machine, process: p, filament } = v.presets;
  const fremd = [['machine', machine], ['process', p], ...filament.map((f) => ['filament', f])].filter(([k, n]) => n && !store.exists(k, n)).map(([, n]) => n); return { ...v, dirty: projectDirty, fremd: [...new Set(fremd)] };
}
const mustDb = () => { if (!db) throw new Error('Wähle zuerst den Ordner deiner Filamentdatenbank'); return db; };
const hasDb = (dir) => [HTML_K2, HTML_NEU, DB_FILE].some((f) => fs.existsSync(path.join(dir, f)));
// Auch eine Ebene tiefer suchen, falls der übergeordnete Ordner gewählt wurde
const findDb = (dir) => { if (hasDb(dir)) return [dir]; try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name)).filter(hasDb); } catch { return []; } };
let newDbDir = ''; let fremdDatei = ''; let fremdErgebnis = '';
const defaultDbDir = () => newDbDir || path.join(app.getPath('documents'), 'Orca-Buddy');
const send = (m) => { if (win && !win.isDestroyed()) win.webContents.send('ob-event', m); };
const toolCtx = (quelle = '') => ({ store: must(), db, project, schema, printer: cfg.printer, werkstatt: werk, status: status && { ...status, wartungszaehler: werk?.d.zaehler?.[modell()]?.liste || [] }, foto: (k) => { const f = werk?.fotoPfad(String(k)); return f && fs.existsSync(f) ? nativeImage.createFromPath(f).resize({ width: 1000 }).toJPEG(80).toString('base64') : null; }, propose: (p) => send({ type: 'proposal', proposal: { ...p, quelle } }) });
const resetChat = () => { abort?.abort(); chat?.close(); chat = null; };
// ---------- KI: Claude, andere Anbieter, lokale Modelle
const geheim = (t) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows bietet gerade keine verschlüsselte Ablage an'); return safeStorage.encryptString(t.trim()).toString('base64'); };
const offen = (t) => { try { return safeStorage.decryptString(Buffer.from(t, 'base64')); } catch { throw new Error('Der gespeicherte API-Schlüssel ist nicht mehr lesbar. Bitte trage ihn neu ein.'); } };
const dienstInfo = (id) => { const a = ANBIETER[id]; const d = cfg.dienste[id] || {}; return { id, name: d.name || a.name, kurz: a.kurz, url: d.url || a.url, standard: a.url, lokal: !!a.lokal, frei: !!a.frei, schluessel: a.schluessel || '', seite: a.seite || '', model: d.model || '', hasKey: !!d.key }; };
function dienst(id) {
  if (!ANBIETER[id]) throw new Error('Unbekannter Anbieter'); const i = dienstInfo(id);
  if (!i.url) throw new Error('Trage zuerst die Adresse des Dienstes ein');
  if (!i.hasKey && i.schluessel) throw new Error(`Trage zuerst deinen API-Schlüssel für ${i.name} ein`);
  return { name: i.name, url: i.url, key: i.hasKey ? offen(cfg.dienste[id].key) : '' };
}
const kiName = () => (ANBIETER[cfg.mode] ? dienstInfo(cfg.mode).name : 'Claude');
const kiBereit = () => { if (cfg.mode === 'code') return !!findClaude(cfg.claudeExe); if (cfg.mode === 'api') return !!cfg.key; const i = dienstInfo(cfg.mode); return !!(i.url && i.model && (i.hasKey || !i.schluessel)); };

// Zugang für andere KI-Programme (MCP). Nur an, wenn der Mensch ihn einschaltet, und nur auf diesem Rechner.
let mcp = null; let mcpFehler = ''; let mcpZuletzt = null;
const mcpDatei = () => path.join(app.getPath('userData'), 'mcp-zugang.json');
async function mcpAn(erneuern) {
  mcpAus(false); let alt = {}; try { alt = JSON.parse(fs.readFileSync(mcpDatei(), 'utf8')); } catch { /* erster Start */ }
  const wunsch = { port: cfg.mcpPort || 47821, token: (!erneuern && alt.token) || undefined };
  const tun = (n, i, wer) => runTool(toolCtx(wer || 'einem verbundenen KI-Programm'), n, i);
  const melden = (name, wer) => { mcpZuletzt = { name: wer, am: new Date().toISOString() }; send({ type: 'mcp', tool: name, zuletzt: mcpZuletzt }); };
  try { mcp = await startMcp(tun, melden, wunsch).catch((e) => { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; return startMcp(tun, melden, { ...wunsch, port: 0 }); }); } catch (e) { mcpFehler = e.message; throw e; }
  mcpFehler = ''; fs.mkdirSync(path.dirname(mcpDatei()), { recursive: true }); fs.writeFileSync(mcpDatei(), JSON.stringify({ port: mcp.port, token: mcp.token }), { mode: 0o600 });
  cfg.mcpPort = mcp.port; cfg.mcp = true; saveCfg();
}
function mcpAus(weg = true) { mcp?.server.close(); mcp?.server.closeAllConnections(); mcp = null; if (weg) { fs.rmSync(mcpDatei(), { force: true }); cfg.mcp = false; saveCfg(); } }
const mcpText = (art) => (art === 'http'
  ? { 'orca-buddy': { type: 'http', url: `http://127.0.0.1:${mcp.port}/mcp`, headers: { Authorization: `Bearer ${mcp.token}` } } }
  : { 'orca-buddy': { command: process.execPath, args: [path.join(__dirname, 'bruecke.js'), mcpDatei()], env: { ELECTRON_RUN_AS_NODE: '1' } } });
const refreshDb = (note) => { if (db) { db.save(note); } };

const api = {
  schema: () => schema,
  async state() {
    const base = { error: loadError, orcaDir: cfg.orcaDir, dbDir: cfg.dbDir || '', sicherung: { pfad: ort.pfad, gewaehlt: !!cfg.sicherDir, gefragt: cfg.sicherDir !== undefined }, printer: cfg.printer || '', favorites: cfg.favorites, version: app.getVersion(), schemaVersion: schema.orca,
      ki: { mode: cfg.mode, name: kiName(), modell: ANBIETER[cfg.mode] ? dienstInfo(cfg.mode).model : MODELS[cfg.model].replace(/ \(.*/, ''), bereit: kiBereit(), lokal: !!ANBIETER[cfg.mode]?.lokal, model: cfg.model, models: MODELS, exe: findClaude(cfg.claudeExe), hasKey: !!cfg.key, dienste: Object.keys(ANBIETER).map(dienstInfo), mcp: { an: !!mcp, port: mcp?.port, fehler: mcpFehler, zuletzt: mcpZuletzt } }, drucker: status, druckerFehler: statusFehler, adresse: cfg.adressen[store ? modell() : ''] || '', running: await orcaRunning().catch(() => false), warnings: [] };
    if (!store) return base;
    return { ...base, orcaVersion: store.conf.version, warnings: store.warnings, printers: store.printers(), counts: Object.fromEntries(Object.entries(store.own).map(([k, v]) => [k, v.size])), db: !!db, befund, modell: modell(), werk: werk ? { spulen: werk.d.spulen.length, gramm: werk.d.spulen.reduce((n, x) => n + x.rest, 0), drucke: Object.keys(werk.d.drucke).length, letzter: Object.values(werk.d.drucke).reduce((l, x) => (!l || x.start > l.start ? { start: x.start, datei: x.datei, status: x.status } : l), null), rezepte: werk.d.rezepte.length, faellig: [...werk.wartung(modell()), ...(werk.d.zaehler?.[modell()]?.liste || [])].filter((w) => w.faellig).map((w) => w.name) } : null, abgleich, project: project ? projektAnsicht() : null };
  },
  running: () => orcaRunning(),
  reload: () => { reload(); },
  setPrinter: (name) => { cfg.printer = String(name); drucker = null; status = null; statusFehler = ''; saveCfg(); setTimeout(() => sync().catch(() => {}), 100); },
  setFavorites: (kind, keys) => { cfg.favorites[kind] = keys.filter((k) => schema.kinds[kind][k]); saveCfg(); },
  list: (kind) => must().list(kind, cfg.printer),
  get: (kind, name) => must().get(kind, name),
  check: (kind, key, value) => must().check(kind, { [key]: value })[key],
  async apply(changes) { await needClosed(); wache(); eigene(changes.map((c) => [c.kind, c.name]), () => must().apply(changes)); if (changes.some((c) => c.kind === 'filament')) refreshDb('Filamentdatenbank nach Profiländerung aufgefrischt'); },
  async create(kind, name, from) { await needClosed(); wache(); eigene([[kind, String(name).trim()]], () => must().create(kind, name, from)); if (kind === 'filament' && db) { db.rename(from, name.trim()); refreshDb('Filamentdatenbank nach neuem Profil aufgefrischt'); } },
  async remove(kind, name) {
    await needClosed();
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Abbrechen', 'Löschen'], defaultId: 0, cancelId: 0, message: `„${name}“ löschen?`, detail: 'Das Profil verschwindet aus Orca und beim nächsten Abgleich auch aus deiner Orca-Cloud. Orca-Buddy legt vorher eine Sicherung an.' });
    if (r.response !== 1) return false;
    wache(); eigene([[kind, name]], () => must().remove(kind, name)); if (kind === 'filament') refreshDb('Filamentdatenbank nach Löschen aufgefrischt'); return true;
  },
  filaments: () => { const b = werk?.bestand() || {}; return mustDb().list().map((r) => ({ ...r, spulen: b[r.key] || null })); },
  filamentUpdate: (name, patch) => { mustDb().update(name, patch); db.save(`Filamentdatenbank: ${name}`); },
  filamentForget: (name) => { mustDb().forget(name); db.save(`Eintrag entfernt: ${name}`); },
  openHtml: async () => { const e = await shell.openPath(path.join(mustDb().dir, db.html)); if (e) throw new Error(e); },
  async pickDbDir() {
    const r = await dialog.showOpenDialog(win, { title: 'Ordner deiner vorhandenen Filamentdatenbank wählen', properties: ['openDirectory'], defaultPath: cfg.dbDir });
    if (r.canceled) return false;
    const da = findDb(r.filePaths[0]);
    if (!da.length) throw new Error('In diesem Ordner liegt keine Filamentdatenbank. Mit „Aus meinen Profilen aufbauen“ legst du eine neue an.');
    if (da.length > 1) throw new Error(`Dort gibt es mehrere Filamentdatenbanken. Wähle den genauen Ordner: ${da.join(' oder ')}`);
    cfg.dbDir = da[0]; saveCfg(); reload(); return true;
  },
  // Startassistent: erst nur Vorschläge, geschrieben wird mit dbCreate
  dbDraft: () => { const d = db || new FilamentDb(defaultDbDir(), must(), DATA); d.items ||= {}; return { neu: !db, dir: d.dir, rows: d.missing().map((n) => d.row(n)) }; },
  async pickNewDbDir() {
    const r = await dialog.showOpenDialog(win, { title: 'Wo soll die Filamentdatenbank liegen?', properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') });
    if (r.canceled) return '';
    if (hasDb(r.filePaths[0])) throw new Error('Dort liegt schon eine Filamentdatenbank. Verbinde sie über „Vorhandene verbinden“.');
    newDbDir = r.filePaths[0]; return newDbDir;
  },
  dbCreate(rows) {
    if (db) { db.adopt(rows); db.save('Filamentdatenbank ergänzt'); return db.dir; }
    const dir = newDbDir || defaultDbDir();
    if (hasDb(dir)) throw new Error(`In „${dir}“ liegt schon eine Filamentdatenbank. Verbinde sie über „Vorhandene verbinden“.`);
    fs.mkdirSync(dir, { recursive: true });
    const d = new FilamentDb(dir, must(), DATA).load(); d.adopt(rows); d.save('Filamentdatenbank aus Profilen aufgebaut');
    db = d; cfg.dbDir = dir; saveCfg(); ladeWerk(); setTimeout(() => sync().catch(() => {}), 500); return dir;
  },
  async pickOrcaDir() {
    const r = await dialog.showOpenDialog(win, { title: 'Orca-Datenordner (enthält OrcaSlicer.conf)', properties: ['openDirectory', 'showHiddenFiles'], defaultPath: cfg.orcaDir });
    if (r.canceled) return false;
    if (!fs.existsSync(path.join(r.filePaths[0], 'OrcaSlicer.conf'))) throw new Error('In diesem Ordner liegt keine OrcaSlicer.conf');
    cfg.orcaDir = r.filePaths[0]; saveCfg(); reload(); return true;
  },
  async projectOpen() {
    const r = await dialog.showOpenDialog(win, { title: 'Orca-Projekt öffnen', properties: ['openFile'], filters: [{ name: 'Orca-Projekt', extensions: ['3mf'] }] });
    if (r.canceled) return false;
    project = new Project(r.filePaths[0], schema); projectDirty = false; return true;
  },
  projectApply: (changes) => { if (!project) throw new Error('Kein Projekt geöffnet'); project.apply(changes); projectDirty = true; },
  projectSave: () => { if (!project) throw new Error('Kein Projekt geöffnet'); const f = project.save(); projectDirty = false; return f; },
  projectClose: () => { project = null; projectDirty = false; },
  async projectShow() { if (!project) return; const exe = await orcaExe(); if (exe) spawn(exe, [project.file], { detached: true, stdio: 'ignore' }).unref(); },
  // Fremde Profile entfernen: erst zeigen, was drinsteckt, geschrieben wird nur eine Kopie
  async fremdWaehlen(offen) {
    let f = offen && project ? project.file : '';
    if (!f) { const r = await dialog.showOpenDialog(win, { title: '3MF-Datei wählen', properties: ['openFile'], filters: [{ name: '3MF-Datei', extensions: ['3mf'] }] }); if (r.canceled) return null; f = r.filePaths[0]; }
    const i = untersuchen(f, schema); fremdDatei = f; return i;
  },
  fremdWeg(werte) { if (!fremdDatei) throw new Error('Wähle zuerst eine Datei'); fremdErgebnis = bereinigen(fremdDatei, schema, { werte: !!werte }); fremdDatei = ''; return fremdErgebnis; },
  async fremdOeffnen() { if (!fremdErgebnis) return; const exe = await orcaExe(); if (exe) spawn(exe, [fremdErgebnis], { detached: true, stdio: 'ignore' }).unref(); },
  fremdZeigen: () => { if (fremdErgebnis) shell.showItemInFolder(fremdErgebnis); },
  async orcaStart() { const exe = await orcaExe(); if (exe) spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); },
  // Höflich schließen, wie ein Klick auf das X: Orca fragt selbst nach ungespeicherten Änderungen
  async orcaClose() {
    await run('taskkill', ['/IM', 'orca-slicer.exe'], { windowsHide: true }).catch(() => {});
    for (let i = 0; i < 60; i++) { if (!(await orcaRunning())) { reload(); return true; } await new Promise((r) => setTimeout(r, 500)); }
    return false;
  },
  backups: () => must().backups(),
  async restore(id) { await needClosed(); wache(); const alt = new Set(befund.map((b) => b.id)); must().restore(id, [cfg.orcaDir, cfg.dbDir].filter(Boolean)); reload(); waechter?.annehmen(befund.map((b) => b.id).filter((x) => !alt.has(x))); wache(); },
  // Profilwächter
  wache: () => { wache(); return befund; },
  waechterOk: (ids) => { waechter?.annehmen(ids); wache(); },
  waechterTage: () => waechter?.tage() || [],
  waechterTag: (t) => waechter.tagVergleich(String(t)),
  async waechterHolen(id, t) { await needClosed(); if (!waechter) throw new Error('Der Profilwächter ist nicht bereit'); waechter.zurueckholen(String(id), t ? String(t) : null); reload(); if (db) refreshDb('Filamentdatenbank nach Zurückholen aufgefrischt'); },
  // Spulen
  spulen: () => { const w = mustWerk(); const f = new Map(mustDb().list().map((r) => [r.key, r])); return { formate: Object.fromEntries(Object.entries(FORMATE).map(([k, v]) => [k, v.name])), filamente: [...f.values()].filter((r) => r.inOrca).map((r) => ({ key: r.key, name: r.name, farbe: r.farbe })), spulen: w.d.spulen.map((s) => ({ ...s, name: f.get(s.profil)?.name || s.profil, farbe: f.get(s.profil)?.farbe || '', typ: f.get(s.profil)?.typ || '' })), orte: [...new Set(w.d.spulen.map((s) => s.ort).filter(Boolean))] }; },
  spuleAnlegen: (profil, o) => { const id = mustWerk().spuleAnlegen(profil, o); ampeln(); return id; },
  spuleAendern: (id, o) => { mustWerk().spuleAendern(id, o); ampeln(); },
  spuleWiegen: (id, brutto, leer) => { mustWerk().spuleWiegen(id, brutto, leer); ampeln(); },
  spuleAktiv: (id) => mustWerk().spuleAktiv(id),
  spuleWeg: (id) => { mustWerk().spuleWeg(id); ampeln(); },
  async etiketten(ids, format, frei) {
    const f = new Map(mustDb().list().map((r) => [r.key, r])); const list = mustWerk().d.spulen.filter((s) => ids.includes(s.id)); if (!list.length) throw new Error('Wähle mindestens eine Spule aus');
    const html = etiketten(list.map((s) => { const r = f.get(s.profil); const w = r?.w || {}; return { id: s.id, name: r?.name || s.profil, hersteller: r?.hersteller, sorte: r?.sorte, profil: s.profil, farbe: r?.farbe, duese: w.t?.v, bett: w.b?.v, fluss: w.flow?.v, pa: w.pa?.v }; }), format, frei);
    const dir = path.join(app.getPath('userData'), 'Etiketten'); fs.mkdirSync(dir, { recursive: true }); const quelle = path.join(dir, 'etiketten.html'); fs.writeFileSync(quelle, html);
    const b = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try { await b.loadFile(quelle); const pdf = path.join(dir, `Spulenetiketten ${Date.now()}.pdf`); for (const x of fs.readdirSync(dir)) if (x.endsWith('.pdf')) try { fs.rmSync(path.join(dir, x)); } catch { /* noch geöffnet */ }
      fs.writeFileSync(pdf, await b.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })); const e = await shell.openPath(pdf); if (e) throw new Error(e); return pdf; } finally { b.destroy(); }
  },
  // Drucker und Verlauf
  async druckerStatus() { await leseStatus(); return { status, fehler: statusFehler, adresse: drucker?.base || '', filamente: (status?.datei ? await aktiveFilamente(status.datei) : []).map((f) => ({ ...f, name: db?.items[f.profil]?.name || f.profil, rest: werk?.bestand()[f.profil] || null })), bild: status?.datei ? await holeDrucker().bild(status.datei).catch(() => '') : '' }; },
  druckerDetails: async () => { const d = await holeDrucker().details(); werk?.setZaehler(modell(), d.wartung); return d; },
  druckerAdresse: (a) => { const t = String(a || '').trim(); if (t && !adressen(t).length) throw new Error('Das ist keine gültige Adresse'); if (t) cfg.adressen[modell()] = t; else delete cfg.adressen[modell()]; drucker = null; status = null; saveCfg(); },
  druckerOeffnen: () => { if (drucker?.base) shell.openExternal(drucker.base); },
  sync: () => sync(),
  drucke: () => mustWerk().drucke(),
  druckAendern: (key, o) => mustWerk().druckAendern(key, o),
  zuordnen: (key, nr, profil, g) => { mustWerk().zuordnen(key, nr, profil, g); ampeln(); },
  async druckBilder(key) { const w = mustWerk(); const f = w.fotoPfad(key); const foto = f && fs.existsSync(f) ? `data:image/jpeg;base64,${nativeImage.createFromPath(f).resize({ width: 900 }).toJPEG(82).toString('base64')}` : ''; const x = w.druck(key); return { foto, vorschau: x.genau || x.prozess ? await holeDrucker().bild(x.datei).catch(() => '') : '' }; },
  async druckFoto(key) {
    const w = mustWerk(); const r = await dialog.showOpenDialog(win, { title: 'Foto vom Druck', properties: ['openFile'], filters: [{ name: 'Bilder', extensions: ['jpg', 'jpeg', 'png'] }] }); if (r.canceled) return false;
    let i = nativeImage.createFromPath(r.filePaths[0]); if (i.isEmpty()) throw new Error('Dieses Bild lässt sich nicht lesen. JPG und PNG funktionieren.');
    const { width, height } = i.getSize(); if (Math.max(width, height) > 1600) i = i.resize(width > height ? { width: 1600 } : { height: 1600 });
    w.fotoSpeichern(key, i.toJPEG(85)); return true; // verkleinerte Kopie ohne Aufnahmeort
  },
  // Rezepte
  rezepte: () => { const s = must(); const a = s.auswahl(); const opt = (k, extra) => [...new Set([...s.own[k].keys(), ...extra])].filter((n) => n && s.exists(k, n)).sort((x, y) => x.localeCompare(y, 'de')); return { auswahl: a, rezepte: mustWerk().d.rezepte, maschinen: opt('machine', a.bekannt), prozesse: opt('process', [a.prozess]), filamente: opt('filament', a.filamente) }; },
  rezeptSpeichern: (o) => mustWerk().rezeptSpeichern(o),
  rezeptWeg: (id) => mustWerk().rezeptWeg(id),
  async rezeptWaehlen(id) { const r = mustWerk().rezept(id); await needClosed(); return must().vorwaehlen(r, r.filamente.map((f) => (db.items[f]?.farbe || '').toUpperCase())); },
  // Wartung
  wartung: () => { const w = mustWerk(); return { modell: modell(), stunden: w.stunden(modell()), vomDrucker: !!w.d.stunden[modell()], aufgaben: w.wartung(modell()), zaehler: w.d.zaehler?.[modell()] || null }; },
  wartungSpeichern: (o) => mustWerk().wartungSpeichern(modell(), o),
  wartungVorschlag: () => mustWerk().wartungVorschlag(modell()),
  wartungErledigt: (id) => mustWerk().wartungErledigt(id),
  wartungWeg: (id) => mustWerk().wartungWeg(id),
  async backupFolder() { fs.mkdirSync(ort.pfad, { recursive: true }); const e = await shell.openPath(ort.pfad); if (e) throw new Error(e); },
  // neu: true = Ordner auswählen, false = App-Ordner benutzen. Vorhandene Sicherungen werden kopiert, nichts wird gelöscht.
  async sicherOrdner(neu) {
    let dir = '';
    if (neu) {
      const r = await dialog.showOpenDialog(win, { title: 'Wo sollen die Sicherungen liegen?', buttonLabel: 'Hier sichern', properties: ['openDirectory', 'createDirectory'], defaultPath: cfg.sicherDir || app.getPath('documents') });
      if (r.canceled) return false; dir = r.filePaths[0];
      if (path.resolve(dir) === path.resolve(cfg.orcaDir) || innerhalb(cfg.orcaDir, dir)) throw new Error('Bitte wähle einen Ordner außerhalb der Orca-Daten, sonst gehen Sicherung und Original zusammen verloren.');
      if (!erreichbar(dir)) throw new Error('In diesen Ordner darf Orca-Buddy nicht schreiben.');
    }
    const nach = ablage(appOrt(), dir); if (nach.fehlt) throw new Error('Dieser Ordner ist nicht erreichbar.');
    umziehen(ort, nach); cfg.sicherDir = dir; delete cfg.nachtrag; saveCfg(); reload(); return true;
  },
  eigeneNamen: () => Object.fromEntries(Object.entries(must().own).map(([k, m]) => [k, [...m.keys()]])),
  passendeProfile: (drucker) => must().list('process', String(drucker)).filter((p) => p.user && p.compatible).map((p) => p.name),
  openDbDir: async () => { const e = await shell.openPath(mustDb().dir); if (e) throw new Error(e); },
  setClaude(o) {
    if (['api', 'code'].includes(o.mode) || ANBIETER[o.mode]) cfg.mode = o.mode;
    if (MODELS[o.model]) cfg.model = o.model;
    if (typeof o.key === 'string') { if (o.key) cfg.key = geheim(o.key); else delete cfg.key; }
    saveCfg(); resetChat();
  },
  // o: { url?, key?, model?, name? }. Ein Schlüssel gilt nur für die Adresse, für die er eingegeben wurde.
  setDienst(id, o) {
    if (!ANBIETER[id]) throw new Error('Unbekannter Anbieter'); const d = { ...cfg.dienste[id] }; const a = ANBIETER[id];
    if (typeof o.url === 'string' && (a.frei || a.lokal)) { const neu = o.url.trim() ? pruefeUrl(o.url) : a.url; const alt = d.url || a.url; if (alt && (!neu || new URL(alt).origin !== new URL(neu).origin)) { delete d.key; d.model = ''; } d.url = neu; }
    if (typeof o.name === 'string' && a.frei) d.name = o.name.trim().slice(0, 40);
    if (typeof o.key === 'string') { if (o.key.trim()) d.key = geheim(o.key); else delete d.key; }
    if (typeof o.model === 'string') d.model = o.model.trim().slice(0, 200);
    cfg.dienste[id] = d; saveCfg(); if (cfg.mode === id) resetChat();
  },
  dienstModelle: (id) => modelle(dienst(id)),
  async kiTesten() {
    if (ANBIETER[cfg.mode]) { const i = dienstInfo(cfg.mode); const d = dienst(cfg.mode); if (!i.model) throw new Error('Wähle zuerst ein Modell aus'); const r = await testen(d, i.model); return r.werkzeuge ? { ok: true, text: `${i.name} antwortet, und das Modell kann deine Profile lesen.` } : { ok: false, text: 'Das Modell antwortet, benutzt aber keine Werkzeuge. Es kann deine Profile deshalb nicht zuverlässig lesen. Probier ein anderes.' }; }
    if (cfg.mode === 'api') { if (!cfg.key) throw new Error('Trage zuerst einen API-Schlüssel ein'); const c = new ApiChat({ apiKey: offen(cfg.key), model: cfg.model }); await c.pruefen(); return { ok: true, text: 'Claude nimmt den Schlüssel an.' }; }
    const exe = findClaude(cfg.claudeExe); if (!exe) throw new Error('Claude Code ist auf diesem Rechner nicht zu finden'); const { stdout } = await run(`"${exe}"`, ['--version'], { windowsHide: true, shell: true, timeout: 30000 }); return { ok: true, text: `Claude Code ${stdout.trim().split(' ')[0]} ist da. Ob du angemeldet bist, zeigt sich bei der ersten Frage.` };
  },
  linkOeffnen: (id) => { const a = ANBIETER[id]; const u = id === 'claude' ? 'https://platform.claude.com/settings/keys' : a?.schluessel || a?.seite; if (u) shell.openExternal(u); },
  mcpSchalten: async (an) => { if (an) await mcpAn(false); else mcpAus(); },
  mcpErneuern: () => mcpAn(true),
  mcpKopieren: (art) => { if (!mcp) throw new Error('Schalte den Zugang zuerst ein'); clipboard.writeText(JSON.stringify({ mcpServers: mcpText(art) }, null, 2)); },
  async chatSend(text) {
    must();
    if (abort) throw new Error('Die KI antwortet noch');
    const tool = (n, i) => runTool(toolCtx(), n, i);
    if (!chat) {
      if (ANBIETER[cfg.mode]) {
        const model = dienstInfo(cfg.mode).model; const d = dienst(cfg.mode); if (!model) throw new Error('Wähle unter „KI-Assistent“ zuerst ein Modell aus.');
        chat = new FreierChat({ dienst: d, model, run: tool });
      } else if (cfg.mode === 'api') {
        if (!cfg.key) throw new Error('Trage unter „KI-Assistent“ zuerst einen API-Schlüssel ein oder wähle einen anderen Weg.');
        chat = new ApiChat({ apiKey: offen(cfg.key), model: cfg.model, run: tool });
      } else {
        const exe = findClaude(cfg.claudeExe);
        if (!exe) throw new Error('Claude Code ist auf diesem Rechner nicht zu finden. Unter „KI-Assistent“ steht, wie du es einrichtest.');
        chat = new CodeChat({ exe, model: cfg.model, run: tool, workDir: path.join(app.getPath('userData'), 'Claude') });
      }
    }
    abort = new AbortController();
    try { await chat.send(String(text), (m) => send({ ...m, type: 'chat' }), abort.signal); } finally { abort = null; }
  },
  chatStop: () => { abort?.abort(); },
  chatReset: () => { resetChat(); },
};

ipcMain.handle('ob', async (e, name, args) => {
  try {
    if (e.sender !== win?.webContents || !Object.hasOwn(api, name)) throw new Error('Unbekannter Aufruf');
    return { ok: true, value: await api[name](...args) };
  } catch (err) { return { ok: false, error: err.message }; }
});

// Projektdatei per Doppelklick bzw. „Öffnen mit“
function openArg(argv) {
  const f = argv.slice(1).find((a) => /\.3mf$/i.test(a) && fs.existsSync(a));
  if (!f || projectDirty) return;
  try { project = new Project(path.resolve(f), schema); } catch (e) { dialog.showErrorBox('Projekt nicht lesbar', e.message); }
}
app.on('second-instance', (_e, argv) => { openArg(argv); send({ type: 'project' }); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  loadCfg(); reload(); openArg(process.argv);
  Menu.setApplicationMenu(process.env.ORCABUDDY_DEV ? Menu.getApplicationMenu() : null);
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 980, minHeight: 620, title: 'Orca-Buddy', icon: path.join(__dirname, 'ui', 'icon.png'), backgroundColor: '#f6f4ef',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!projectDirty) return;
    if (dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Zurück', 'Trotzdem schließen'], defaultId: 0, cancelId: 0, message: 'Im Projekt gibt es ungespeicherte Änderungen.' }) === 0) e.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  setTimeout(() => sync().catch(() => {}), 2000);
  if (cfg.mcp) mcpAn(false).catch(() => {});
  setInterval(() => { if (store) sync().catch(() => {}); }, 5 * 60e3);
  setInterval(() => { const n = JSON.stringify(befund); wache(); if (JSON.stringify(befund) !== n) send({ type: 'befund' }); }, 10 * 60e3);
});
app.on('window-all-closed', () => { resetChat(); app.quit(); });
