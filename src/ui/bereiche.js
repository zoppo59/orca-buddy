'use strict';
// Abschnitte der App: Jeder hat eine Farbe, jede Ansicht ein Zeichen. Farbe ist nie das einzige Merkmal.
const BEREICHE = [
  ['profile', 'Profile', ['filament', 'process', 'machine', 'project']],
  ['druck', 'Drucken', ['status', 'verlauf', 'rezepte']],
  ['lager', 'Lager & Pflege', ['spulen', 'wartung']],
  ['system', 'Assistent & System', ['ki', 'backups', 'settings']],
];
const bereichVon = (v) => BEREICHE.find((b) => b[2].includes(v === 'aufbau' ? 'filament' : v))?.[0] || 'start';
const ZEICHEN = {
  start: 'M3 11l9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5',
  filament: 'M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.400 6-11 6-11z',
  process: 'M12 3l9 4.500-9 4.500-9-4.500zM3 12l9 4.500 9-4.500M3 16.500l9 4.500 9-4.500',
  machine: 'M4 3h16v18H4zM4 7h16M12 7v4M9.500 11h5L12 14zM8 18h8',
  project: 'M12 2.500l8.500 4.700v9.600L12 21.500l-8.500-4.700V7.200zM3.500 7.200L12 12l8.500-4.800M12 12v9.500',
  status: 'M3 12h4l3-8 4 16 3-8h4',
  verlauf: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2',
  rezepte: 'M6 3h12v18l-6-4.500L6 21z',
  spulen: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v6M12 15v6M3 12h6M15 12h6',
  wartung: 'M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z',
  ki: 'M4 4h16v12h-8l-5 4.500V16H4zM12 6.500l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z',
  backups: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0 3 3 0 0 0-6 0M5 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  hinweis: 'M12 3.500l9.500 16.500h-19zM12 10v4.500M12 17v.500',
};
function zeichen(name, gross) {
  const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', gross ? 'z gross-z' : 'z'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ZEICHEN[name] || ZEICHEN.start); s.append(p); return s;
}
