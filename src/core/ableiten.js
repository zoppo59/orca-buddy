'use strict';
// Rät Hersteller, Sorte, Farbe und einen lesbaren Namen aus einem Orca-Profilnamen wie „SUNLU PLA+ @K2 - olive“.
// Was sich nicht sicher ableiten lässt, bleibt leer, damit es im Assistenten auffällt.
const FARBEN = {
  '#1D1D1F': 'schwarz black anthrazit-schwarz', '#F3F2EE': 'weiß weiss white', '#8C8F93': 'grau grey gray', '#C9CBCE': 'silber silver', '#4A4D52': 'anthrazit anthracite charcoal dunkelgrau',
  '#C62828': 'rot red', '#7B1E2B': 'weinrot bordeaux burgundy', '#1E5FBF': 'blau blue', '#7FB6E6': 'hellblau skyblue', '#1F2B57': 'dunkelblau navy midnight', '#1AA7A1': 'türkis tuerkis turquoise teal', '#00A3C4': 'cyan',
  '#2E8B3D': 'grün gruen green', '#8CC63F': 'hellgrün limette lime', '#1F4D2B': 'dunkelgrün', '#6B7A3A': 'oliv olive', '#9CCFB4': 'mint', '#F6D31F': 'gelb yellow', '#A8962B': 'senf mustard', '#EF7D1A': 'orange', '#F4B183': 'apricot aprikose', '#F2A9A0': 'peach pfirsich', '#F26B4F': 'coral koralle',
  '#F06EA9': 'pink', '#F4B6C6': 'rosa rose', '#C2185B': 'magenta', '#6A3FA0': 'lila violett purple violet', '#7A4B2A': 'braun brown', '#6F4E37': 'coffee kaffee', '#5A3420': 'schokolade chocolate', '#7B4B2A': 'chestnut kastanie', '#9C6B3A': 'oak eiche', '#D8C3A0': 'beige sand', '#C8BC93': 'khaki', '#F1E7CF': 'creme cream elfenbein ivory', '#CFA63A': 'gold', '#B87333': 'kupfer copper', '#A97142': 'bronze',
};
const WORT = new Map(Object.entries(FARBEN).flatMap(([hex, w]) => w.split(' ').map((x) => [x, hex])));
// Wörter, die nur zu einer Farbe gehören, sie aber nicht bestimmen
const BEIWORT = new Set('light dark hell dunkel deep pale vivid roasted matt pastell neon classic'.split(' '));
const GRUND = new Set('schwarz black weiß weiss white grau grey gray rot red blau blue grün gruen green gelb yellow orange pink braun brown'.split(' '));
const MARKEN = { sunlu: 'Sunlu', esun: 'eSun', creality: 'Creality', bambu: 'Bambu Lab', 'bambu lab': 'Bambu Lab', prusa: 'Prusa', prusament: 'Prusament', polymaker: 'Polymaker', overture: 'Overture', elegoo: 'Elegoo', anycubic: 'Anycubic', eryone: 'Eryone', jayo: 'Jayo', dopro: 'DoPro', extrudr: 'Extrudr', fiberlogy: 'Fiberlogy', fillamentum: 'Fillamentum', colorfabb: 'colorFabb', formfutura: 'FormFutura', geeetech: 'Geeetech', hatchbox: 'Hatchbox', inland: 'Inland', amolen: 'Amolen', ziro: 'Ziro', azurefilm: 'AzureFilm', spectrum: 'Spectrum', recreus: 'Recreus', ninjatek: 'NinjaTek', kingroon: 'Kingroon', tinmorry: 'Tinmorry', sovol: 'Sovol', qidi: 'Qidi', voxelab: 'Voxelab', verbatim: 'Verbatim', basf: 'BASF' };
const DRUCKER = /^(system|base|all|bbl|bambu|lab|creality|prusa|voron|qidi|anycubic|elegoo|sovol|flashforge|max|plus|pro|mini|se|combo|nozzle|mm|kali|kalibriert|calibrated|kopie|kopieren|copy|eigenes|test)$/i;
const grenze = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}+]/gu, '');
const gross = (w) => (/^\p{Ll}/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w);

function ableiten(name, { hersteller = '', farbe = '' } = {}) {
  const at = name.indexOf('@'); const vorn = (at < 0 ? name : name.slice(0, at)).trim(); const hinten = at < 0 ? '' : name.slice(at + 1);
  let worte = vorn.split(/\s+/).filter(Boolean);
  // Hersteller: bekannte Marke am Namensanfang, sonst das Orca-Feld
  let marke = MARKEN[grenze(worte[0] || '')] || '';
  if (marke) worte = worte.slice(marke === 'Bambu Lab' && /^lab$/i.test(worte[1] || '') ? 2 : 1);
  else {
    const feld = /^(generic|undefined|unknown|\(undefined\))?$/i.test(hersteller.trim()) ? '' : hersteller.trim();
    marke = MARKEN[feld.toLowerCase()] || feld;
    if (feld && vorn.toLowerCase().startsWith(`${feld.toLowerCase()} `)) worte = vorn.slice(feld.length).trim().split(/\s+/);
  }
  // Zusatz nach dem @: Druckername und Düse weg, übrig bleibt meist die Farbe
  const rest = hinten.split(/[\s\-–_]+/).filter((w) => w && !DRUCKER.test(w) && !/\d/.test(w));
  // Farbwörter am Ende des vorderen Teils gehören nicht zur Sorte
  const farbworte = []; worte = worte.filter((w) => !/^[-–_]+$/.test(w));
  while (worte.length > 1 && (WORT.has(grenze(worte.at(-1))) || (farbworte.length && BEIWORT.has(grenze(worte.at(-1)))))) farbworte.unshift(worte.pop());
  const variante = [...farbworte, ...rest];
  // Das genauere Wort bestimmt: „mustard green“ ist Senf, nicht Grün
  const treffer = variante.map(grenze).filter((w) => WORT.has(w)); let hex = WORT.get(treffer.find((w) => !GRUND.has(w)) ?? treffer[0]) || '';
  if (/^#[0-9a-f]{6}/i.test(farbe)) hex = farbe.slice(0, 7).toUpperCase();
  const sorte = worte.join(' ');
  return { name: [marke, sorte, ...variante.map(gross)].filter(Boolean).join(' ') || name, hersteller: marke, sorte, farbe: hex };
}
module.exports = { ableiten };
