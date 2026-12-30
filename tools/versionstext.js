'use strict';
// Schneidet den Abschnitt einer Version aus VERSIONEN.md heraus. Bilder bekommen volle Adressen, sonst fehlen sie im Release.
const fs = require('node:fs'); const path = require('node:path');
const [version, ziel] = process.argv.slice(2); const repo = process.env.GITHUB_REPOSITORY || 'zoppo59/orca-buddy';
const teil = fs.readFileSync(path.join(__dirname, '..', 'VERSIONEN.md'), 'utf8').split(/\r?\n(?=## )/).find((t) => t.startsWith(`## ${version} `));
if (!teil) { console.error(`Version ${version} steht nicht in VERSIONEN.md`); process.exit(1); }
fs.writeFileSync(ziel, `${teil.replace(/^## .*\r?\n+/, '').replace(/\]\(docs\//g, `](https://github.com/${repo}/raw/main/docs/`).trim()}\n\n[Alle Versionen](https://github.com/${repo}/blob/main/VERSIONEN.md)\n`);
