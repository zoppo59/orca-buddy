'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { OrcaStore, writeAtomic } = require('./core/orca');
const { FilamentDb, HTML_K2, HTML_NEU, DATA: DB_FILE } = require('./core/filamentdb');
const { Project } = require('./core/project');
const { runTool } = require('./core/tools');
const { ApiChat, CodeChat, findClaude } = require('./core/claude');

const run = promisify(execFile);
const DATA = path.join(__dirname, '..', 'data');
const schema = JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8'));
if (process.env.ORCABUDDY_HOME) app.setPath('userData', process.env.ORCABUDDY_HOME); // für Tests
if (!app.requestSingleInstanceLock()) app.quit();

let win; let store = null; let db = null; let project = null; let projectDirty = false; let chat = null; let abort = null; let loadError = '';
const cfgFile = () => path.join(app.getPath('userData'), 'einstellungen.json');
let cfg = {};
const MODELS = { 'claude-opus-5-6': 'Claude Opus 5.6 (gründlich)', 'claude-sonnet-5-6': 'Claude Sonnet 5.6 (schneller, günstiger)' };

function loadCfg() {
  try { cfg = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { cfg = {}; }
  cfg.orcaDir ||= path.join(app.getPath('appData'), 'OrcaSlicer'); cfg.model = MODELS[cfg.model] ? cfg.model : 'claude-opus-5-6'; cfg.mode ||= 'code'; cfg.favorites ||= {};
}
function saveCfg() { fs.mkdirSync(path.dirname(cfgFile()), { recursive: true }); writeAtomic(cfgFile(), JSON.stringify(cfg, null, 1)); }

function reload() {
  loadError = ''; store = null; db = null;
  try { store = new OrcaStore({ dir: cfg.orcaDir, backupDir: path.join(app.getPath('userData'), 'Sicherungen'), schema }).load(); } catch (e) {
    loadError = `Die Orca-Daten unter „${cfg.orcaDir}“ lassen sich nicht lesen: ${e.message}`; return;
  }
  if (cfg.dbDir && !fs.existsSync(cfg.dbDir)) store.warnings.push(`Der Ordner deiner Filamentdatenbank ist nicht erreichbar: ${cfg.dbDir}`);
  else if (cfg.dbDir) try { db = new FilamentDb(cfg.dbDir, store, DATA).load(); } catch (e) { store.warnings.push(`Filamentdatenbank: ${e.message}`); }
  const names = store.printers().map((p) => p.name);
  if (!names.includes(cfg.printer)) cfg.printer = names.includes(store.conf.machine) ? store.conf.machine : names[0] || '';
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
const mustDb = () => { if (!db) throw new Error('Wähle zuerst den Ordner deiner Filamentdatenbank'); return db; };
const hasDb = (dir) => [HTML_K2, HTML_NEU, DB_FILE].some((f) => fs.existsSync(path.join(dir, f)));
let newDbDir = '';
const defaultDbDir = () => newDbDir || path.join(app.getPath('documents'), 'Orca-Buddy');
const send = (m) => { if (win && !win.isDestroyed()) win.webContents.send('ob-event', m); };
const toolCtx = () => ({ store: must(), db, project, schema, printer: cfg.printer, propose: (p) => send({ type: 'proposal', proposal: p }) });
const resetChat = () => { abort?.abort(); chat?.close(); chat = null; };
const refreshDb = (note) => { if (db) { db.save(note); } };

const api = {
  schema: () => schema,
  async state() {
    const base = { error: loadError, orcaDir: cfg.orcaDir, dbDir: cfg.dbDir || '', printer: cfg.printer || '', favorites: cfg.favorites, version: app.getVersion(), schemaVersion: schema.orca,
      claude: { mode: cfg.mode, model: cfg.model, models: MODELS, exe: findClaude(cfg.claudeExe), hasKey: !!cfg.key }, running: await orcaRunning().catch(() => false), warnings: [] };
    if (!store) return base;
    return { ...base, orcaVersion: store.conf.version, warnings: store.warnings, printers: store.printers(), counts: Object.fromEntries(Object.entries(store.own).map(([k, v]) => [k, v.size])), db: !!db, project: project ? { ...project.view(), dirty: projectDirty } : null };
  },
  running: () => orcaRunning(),
  reload: () => { reload(); },
  setPrinter: (name) => { cfg.printer = String(name); saveCfg(); },
  setFavorites: (kind, keys) => { cfg.favorites[kind] = keys.filter((k) => schema.kinds[kind][k]); saveCfg(); },
  list: (kind) => must().list(kind, cfg.printer),
  get: (kind, name) => must().get(kind, name),
  check: (kind, key, value) => must().check(kind, { [key]: value })[key],
  async apply(changes) { await needClosed(); must().apply(changes); if (changes.some((c) => c.kind === 'filament')) refreshDb('Filamentdatenbank nach Profiländerung aufgefrischt'); },
  async create(kind, name, from) { await needClosed(); must().create(kind, name, from); if (kind === 'filament' && db) { db.rename(from, name.trim()); refreshDb('Filamentdatenbank nach neuem Profil aufgefrischt'); } },
  async remove(kind, name) {
    await needClosed();
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Abbrechen', 'Löschen'], defaultId: 0, cancelId: 0, message: `„${name}“ löschen?`, detail: 'Das Profil verschwindet aus Orca und beim nächsten Abgleich auch aus deiner Orca-Cloud. Orca-Buddy legt vorher eine Sicherung an.' });
    if (r.response !== 1) return false;
    must().remove(kind, name); if (kind === 'filament') refreshDb('Filamentdatenbank nach Löschen aufgefrischt'); return true;
  },
  filaments: () => mustDb().list(),
  filamentUpdate: (name, patch) => { mustDb().update(name, patch); db.save(`Filamentdatenbank: ${name}`); },
  filamentForget: (name) => { mustDb().forget(name); db.save(`Eintrag entfernt: ${name}`); },
  openHtml: async () => { const e = await shell.openPath(path.join(mustDb().dir, db.html)); if (e) throw new Error(e); },
  async pickDbDir() {
    const r = await dialog.showOpenDialog(win, { title: 'Ordner deiner vorhandenen Filamentdatenbank wählen', properties: ['openDirectory'], defaultPath: cfg.dbDir });
    if (r.canceled) return false;
    if (!hasDb(r.filePaths[0])) throw new Error('In diesem Ordner liegt keine Filamentdatenbank. Mit „Aus meinen Profilen aufbauen“ legst du eine neue an.');
    cfg.dbDir = r.filePaths[0]; saveCfg(); reload(); return true;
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
    db = d; cfg.dbDir = dir; saveCfg(); return dir;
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
  async orcaStart() { const exe = await orcaExe(); if (exe) spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); },
  // Höflich schließen, wie ein Klick auf das X: Orca fragt selbst nach ungespeicherten Änderungen
  async orcaClose() {
    await run('taskkill', ['/IM', 'orca-slicer.exe'], { windowsHide: true }).catch(() => {});
    for (let i = 0; i < 60; i++) { if (!(await orcaRunning())) { reload(); return true; } await new Promise((r) => setTimeout(r, 500)); }
    return false;
  },
  backups: () => must().backups(),
  async restore(id) { await needClosed(); must().restore(id); reload(); },
  backupFolder: () => shell.openPath(must().backupDir),
  setClaude(o) {
    if (o.mode === 'api' || o.mode === 'code') cfg.mode = o.mode;
    if (MODELS[o.model]) cfg.model = o.model;
    if (typeof o.key === 'string') {
      if (!o.key) delete cfg.key;
      else { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows bietet gerade keine verschlüsselte Ablage an'); cfg.key = safeStorage.encryptString(o.key.trim()).toString('base64'); }
    }
    saveCfg(); resetChat();
  },
  async chatSend(text) {
    must();
    if (abort) throw new Error('Claude antwortet noch');
    const tool = (n, i) => runTool(toolCtx(), n, i);
    if (!chat) {
      if (cfg.mode === 'api') {
        if (!cfg.key) throw new Error('Trage in den Einstellungen zuerst einen API-Schlüssel ein oder wähle Claude Code.');
        chat = new ApiChat({ apiKey: safeStorage.decryptString(Buffer.from(cfg.key, 'base64')), model: cfg.model, run: tool });
      } else {
        const exe = findClaude(cfg.claudeExe);
        if (!exe) throw new Error('Claude Code ist auf diesem Rechner nicht zu finden. In den Einstellungen steht, wie du es einrichtest.');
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
});
app.on('window-all-closed', () => { resetChat(); app.quit(); });
