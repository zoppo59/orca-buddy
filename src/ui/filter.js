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

  const LEER = () => ({ typ: 'all', vendor: 'all', stock: 'all', sort: '', dir: 1 });
  function filtern(rows, f, suche = '') {
    const q = suche.trim().toLowerCase(); const s = SORT[f.sort];
    const out = rows.filter((r) => `${r.name} ${r.key} ${r.typ} ${r.sorte} ${r.hersteller}`.toLowerCase().includes(q) && (f.typ === 'all' || r.typ === f.typ) && (f.vendor === 'all' || r.hersteller === f.vendor) && (f.stock === 'all' || bestandVon(r) === f.stock));
    return s ? out.sort((a, b) => s[1](a, b, f.dir) * f.dir || a.name.localeCompare(b.name, 'de')) : out;
  }
  // Wie auf der HTML-Seite: noch einmal klicken dreht die Richtung um
  const sortKlick = (f, k) => (f.sort === k ? { ...f, dir: -f.dir } : { ...f, sort: k, dir: SORT[k][2] || 1 });
  const api = { SORT, LEER, filtern, sortKlick, bestandVon };
  if (typeof module !== 'undefined') module.exports = api; else window.Filter = api;
})();
