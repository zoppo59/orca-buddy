'use strict';
// Filter und Sortierung der Filamentdatenbank. Ohne Oberfläche, damit es sich testen lässt.
(function () {
  const AMPEL = { g: 0, y: 1, r: 2, '': 3 }; const zahl = (x) => { const v = parseFloat(x?.v); return Number.isNaN(v) ? null : v; };
  const bestandVon = (r) => (r.spulen ? r.spulen.ampel : r.bestand) || '';
  const nachText = (...k) => (a, b) => { for (const f of k) { const c = String(a[f] || '').localeCompare(String(b[f] || ''), 'de'); if (c) return c; } return 0; };
  // Fehlende Werte stehen in beiden Richtungen hinten
  const nachWert = (k) => (a, b, d) => { const x = zahl(a.w?.[k]); const y = zahl(b.w?.[k]); if (x === null || y === null) return ((x === null) - (y === null)) * d; return x - y; };
  // Name auf dem Knopf, Vergleich, Richtung beim ersten Klick
  const SORT = {
    sorte: ['Sorte', nachText('typ', 'sorte', 'hersteller')], vendor: ['Hersteller', nachText('hersteller', 'typ', 'sorte')], name: ['Name', nachText('name')],
    t: ['Düse', nachWert('t')], flow: ['Fluss', nachWert('flow')], pa: ['PA', nachWert('pa')], vol: ['Volumen', nachWert('vol'), -1],
    s: ['★ Sterne', (a, b) => (a.sterne || 0) - (b.sterne || 0), -1], amp: ['● Bestand', (a, b) => AMPEL[bestandVon(a)] - AMPEL[bestandVon(b)]],
  };

  // Farbabstand im Farbraum OKLab: Er entspricht besser dem Sehen als der Abstand der RGB-Zahlen.
  // Helligkeit zählt nur zu 60 %, damit ein dunkles Rot noch als Rot gefunden wird. Bei blassen Farben zählt der Farbton mehr,
  // sonst gälte ein mattes Oliv als Grau.
  function lab(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); if (!m) return null;
    const [r, g, b] = m.slice(1).map((x) => { const c = parseInt(x, 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b); const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b); const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * M - 0.0040720468 * s; const t = 1.170873786 * L - 0.206; // Helligkeit wie im Auge, nicht gespreizt bei dunklen Tönen
    return [(t + Math.sqrt(t * t + 0.14050485 * L)) / 2, 1.9779984951 * l - 2.428592205 * M + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * M - 0.8086757660 * s];
  }
  function abstand(a, b) { const x = lab(a); const y = lab(b); if (!x || !y) return Infinity; const k = 1.6 / (1 + 2.5 * (Math.hypot(x[1], x[2]) + Math.hypot(y[1], y[2]))); return Math.hypot(0.6 * (x[0] - y[0]), k * (x[1] - y[1]), k * (x[2] - y[2])); }
  const NAEHE = { eng: ['sehr ähnlich', 0.07], mittel: ['ähnlich', 0.11], weit: ['entfernt ähnlich', 0.18] };

  const LEER = () => ({ typ: 'all', vendor: 'all', stock: 'all', farbe: '', naehe: 'mittel', sort: '', dir: 1 });
  // → { rows, ohneFarbe }: ohneFarbe zählt Treffer, die nur wegen fehlender Farbe wegfallen
  function filtern(rows, f, suche = '') {
    const q = suche.trim().toLowerCase(); let ohneFarbe = 0;
    let out = rows.filter((r) => `${r.name} ${r.key} ${r.typ} ${r.sorte} ${r.hersteller}`.toLowerCase().includes(q) && (f.typ === 'all' || r.typ === f.typ) && (f.vendor === 'all' || r.hersteller === f.vendor) && (f.stock === 'all' || bestandVon(r) === f.stock));
    if (f.farbe) out = out.filter((r) => { if (!lab(r.farbe)) { ohneFarbe++; return false; } return abstand(r.farbe, f.farbe) <= NAEHE[f.naehe][1]; });
    const s = SORT[f.sort]; const cmp = s ? (a, b) => s[1](a, b, f.dir) * f.dir || a.name.localeCompare(b.name, 'de') : f.farbe ? (a, b) => abstand(a.farbe, f.farbe) - abstand(b.farbe, f.farbe) : null;
    return { rows: cmp ? [...out].sort(cmp) : out, ohneFarbe };
  }
  // Wie auf der HTML-Seite: noch einmal klicken dreht die Richtung um
  const sortKlick = (f, k) => (f.sort === k ? { ...f, dir: -f.dir } : { ...f, sort: k, dir: SORT[k][2] || 1 });
  const api = { SORT, NAEHE, LEER, filtern, sortKlick, abstand, bestandVon };
  if (typeof module !== 'undefined') module.exports = api; else window.Filter = api;
})();
