'use strict';
// Brücke für KI-Programme, die Werkzeuge nur als eigenes Programm starten können (z. B. Claude Desktop).
// Sie läuft ohne Fenster, liest Anfragen zeilenweise und reicht Werkzeugaufrufe an die offene App weiter.
// Aufruf: Orca-Buddy.exe bruecke.js <Zugangsdatei>, mit ELECTRON_RUN_AS_NODE=1
const fs = require('node:fs');
const readline = require('node:readline');
const { antworten, programm } = require('./core/mcp');

const datei = process.argv[2]; let wer = '';
const nein = (text) => ({ content: [{ type: 'text', text }], isError: true });
async function rufen(name, eingabe) {
  let z; try { z = JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { return nein('Der Zugang ist in Orca-Buddy ausgeschaltet. Einschalten: Ansicht „KI-Assistent“, Abschnitt „Andere KI-Programme“.'); }
  try {
    const r = await fetch(`http://127.0.0.1:${z.port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${z.token}`, 'content-type': 'application/json', 'x-programm': encodeURIComponent(wer) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: eingabe } }) });
    if (!r.ok) return nein('Orca-Buddy nimmt den Zugang nicht an. Schalte ihn dort einmal aus und wieder ein.');
    const a = await r.json(); return a.result || nein(a.error?.message || 'Unbekannter Fehler');
  } catch { return nein('Orca-Buddy ist nicht geöffnet. Bitte die App starten und noch einmal versuchen.'); }
}
readline.createInterface({ input: process.stdin }).on('line', async (zeile) => {
  if (!zeile.trim()) return;
  let m; try { m = JSON.parse(zeile); } catch { return; }
  wer = programm(m) || wer;
  const r = await antworten(m, rufen);
  if (r.body) process.stdout.write(`${JSON.stringify(r.body)}\n`);
});
