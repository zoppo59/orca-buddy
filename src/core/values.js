'use strict';
// Wandelt Eingaben in Orcas Schreibweise um und prüft Grenzen.
const isVec = (t) => t.endsWith('s') || t.endsWith('Groups');
const base = (t) => t.replace('FloatsOr', 'FloatOr').replace(/Groups$/, 's').replace(/s$/, '');

// Text fürs Eingabefeld. Zahlenlisten werden mit „; “ getrennt, Textlisten mit Zeilenumbruch.
function toText(def, v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.join(base(def.type) === 'coString' ? '\n' : '; ');
  return String(v);
}

function one(def, raw, label) {
  const b = base(def.type);
  let s = String(raw);
  if (b === 'coString') return s;
  s = s.trim();
  if (def.nullable && (s === 'nil' || s === '')) return 'nil';
  if (b === 'coBool') {
    if (/^(1|true|ja|an)$/i.test(s)) return '1';
    if (/^(0|false|nein|aus)$/i.test(s)) return '0';
    throw new Error(`„${label}“ erwartet Ja oder Nein`);
  }
  if (b === 'coEnum') {
    const hit = (def.enum || []).find(([k, l]) => k === s || l.toLowerCase() === s.toLowerCase());
    if (hit) return hit[0];
    throw new Error(`„${s}“ ist keine gültige Auswahl für „${label}“`);
  }
  if (b === 'coPoint' || b === 'coPoint3') {
    if (!/^-?[\d.]+(x-?[\d.]+){1,2}$/.test(s)) throw new Error(`„${label}“ erwartet Koordinaten wie 0x0`);
    return s;
  }
  s = s.replace(',', '.');
  let pct = false;
  if (s.endsWith('%')) { pct = true; s = s.slice(0, -1).trim(); }
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(s)) throw new Error(`„${raw}“ ist keine gültige Zahl für „${label}“`);
  const n = Number(s);
  if (b === 'coInt' && !Number.isInteger(n)) throw new Error(`„${label}“ erwartet eine ganze Zahl`);
  if (pct && b !== 'coPercent' && b !== 'coFloatOrPercent') throw new Error(`„${label}“ erwartet keinen Prozentwert`);
  if (!(pct && b === 'coFloatOrPercent')) {
    const unit = def.unit ? ' ' + def.unit : '';
    if (def.min !== undefined && n < def.min) throw new Error(`„${label}“ darf nicht kleiner als ${def.min}${unit} sein`);
    if (def.max !== undefined && n > def.max) throw new Error(`„${label}“ darf nicht größer als ${def.max}${unit} sein`);
  }
  return String(n) + (pct || b === 'coPercent' ? '%' : '');
}

function normalize(def, raw) {
  const label = def.label;
  if (!isVec(def.type)) return one(def, Array.isArray(raw) ? raw[0] : raw, label);
  if (Array.isArray(raw)) return raw.map((x) => one(def, x, label));
  const s = String(raw);
  if (base(def.type) === 'coString') return def.multiline ? [s] : s === '' ? [] : s.split('\n').map((x) => x.replace(/\r$/, ''));
  return s.split(';').map((x) => one(def, x, label));
}

const same = (a, b) => {
  const f = (x) => (Array.isArray(x) ? x : [x]).map((v) => {
    const s = String(v);
    const n = /^-?[\d.]+%?$/.test(s) ? Number(s.replace('%', '')) : NaN;
    return Number.isNaN(n) ? s : n + (s.endsWith('%') ? '%' : '');
  }).join('\u0001');
  if (a === undefined || b === undefined) return a === b;
  return f(a) === f(b);
};

module.exports = { toText, normalize, same, isVec };
