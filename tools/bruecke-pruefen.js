'use strict';
// Startet das fertig gebaute Programm so, wie Claude Desktop es tut, und fragt die Werkzeugliste ab
const { spawn } = require('node:child_process'); const path = require('node:path'); const os = require('node:os');
const dir = process.argv[2] || path.join(__dirname, '..', 'dist', 'win-unpacked'); const exe = process.argv[3] || path.join(dir, 'Orca-Buddy.exe');
const p = spawn(exe, [path.join(dir, 'resources', 'app.asar', 'src', 'bruecke.js'), path.join(os.tmpdir(), 'gibt-es-nicht.json')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
const ende = (code, t) => { console.log(t); p.kill(); process.exit(code); }; setTimeout(() => ende(1, 'Keine Antwort nach 30 Sekunden'), 30000);
let buf = ''; p.on('error', (e) => ende(1, e.message));
p.stdout.on('data', (c) => { buf += c; for (const z of buf.split('\n').slice(0, -1)) { const m = JSON.parse(z); if (m.id === 2) ende(m.result.tools.length > 5 ? 0 : 1, `Die Brücke bietet ${m.result.tools.length} Werkzeuge an`); } });
for (const m of [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }, { id: 2, method: 'tools/list' }]) p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
