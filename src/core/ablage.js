'use strict';
// Wo die Sicherungen liegen: im App-Ordner oder in einem Ordner, den der Mensch wählt (anderes Laufwerk, Cloud-Ordner).
// Je Rechner ein eigener Unterordner, damit sich zwei Rechner in derselben Cloud nicht mischen.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const NAME = 'Orca-Buddy-Sicherungen';
const erreichbar = (dir) => { try { fs.accessSync(dir, fs.constants.W_OK); return fs.statSync(dir).isDirectory(); } catch { return false; } };

// gewaehlt: Ordner aus den Einstellungen oder leer. Ist er weg (Laufwerk abgezogen), gilt solange der App-Ordner.
function ablage(appDir, gewaehlt, rechner = os.hostname()) {
  const lokal = { pfad: appDir, sicherungen: path.join(appDir, 'Sicherungen'), tage: '' };
  if (!gewaehlt) return { ...lokal, fehlt: false };
  if (!erreichbar(gewaehlt)) return { ...lokal, fehlt: true };
  const pfad = path.join(gewaehlt, NAME, rechner.replace(/[^\p{L}\p{N}._-]/gu, '_') || 'Rechner');
  return { pfad, sicherungen: path.join(pfad, 'Einzeln'), tage: path.join(pfad, 'Tage'), fehlt: false };
}
// Kopiert, was am neuen Ort noch fehlt. Am alten Ort wird nichts gelöscht. Die Kopie der OrcaSlicer.conf bleibt, wo sie ist.
function nachtragen(von, nach) {
  let n = 0; if (!fs.existsSync(von) || path.resolve(von) === path.resolve(nach)) return n; fs.mkdirSync(nach, { recursive: true });
  for (const d of fs.readdirSync(von)) {
    const ziel = path.join(nach, d); if (/\.(vorher|teil)$/.test(d) || fs.existsSync(ziel)) continue;
    // Erst unter anderem Namen, damit ein Abbruch keine halbe Sicherung hinterlässt
    const halb = `${ziel}.teil`; fs.rmSync(halb, { recursive: true, force: true }); fs.cpSync(path.join(von, d), halb, { recursive: true }); fs.renameSync(halb, ziel); n++;
  }
  return n;
}
module.exports = { ablage, nachtragen, erreichbar };
