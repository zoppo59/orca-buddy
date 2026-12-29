'use strict';
// Liest OrcaSlicers Systemprofil-Pakete (<Hersteller>.opc, Format 2, ab Orca 2.5).
// Aufbau nach src/libslic3r/PresetCacheFormat.cpp. Es wird nur gelesen, nie geschrieben.
const zlib = require('node:zlib');

const VEC = 0x4000;
const INT_NIL = 2147483647;

class Reader {
  constructor(buf) { this.b = buf; this.p = 0; }
  need(n) { if (n < 0 || this.p + n > this.b.length) throw new Error('Profilpaket ist unvollständig'); }
  u8() { this.need(1); return this.b[this.p++]; }
  u16() { this.need(2); const v = this.b.readUInt16LE(this.p); this.p += 2; return v; }
  u32() { this.need(4); const v = this.b.readUInt32LE(this.p); this.p += 4; return v; }
  i32() { this.need(4); const v = this.b.readInt32LE(this.p); this.p += 4; return v; }
  f64() { this.need(8); const v = this.b.readDoubleLE(this.p); this.p += 8; return v; }
  size() {
    this.need(8);
    const v = Number(this.b.readBigUInt64LE(this.p)); this.p += 8;
    if (v > this.b.length) throw new Error('Profilpaket enthält eine unmögliche Länge');
    return v;
  }
  str() { const n = this.size(); this.need(n); const s = this.b.toString('utf8', this.p, this.p + n); this.p += n; return s; }
  list(fn) { const n = this.size(); const out = []; for (let i = 0; i < n; i++) out.push(fn()); return out; }
}

const num = (v) => (Number.isNaN(v) ? 'nil' : String(Number(v.toPrecision(12))));
const int = (v) => (v === INT_NIL ? 'nil' : String(v));

function readValue(r, type, enums) {
  switch (type) {
    case 1: return num(r.f64());
    case 1 + VEC: return r.list(() => num(r.f64()));
    case 2: return int(r.i32());
    case 2 + VEC: return r.list(() => int(r.i32()));
    case 3: return r.str();
    case 3 + VEC: return r.list(() => r.str());
    case 4: return num(r.f64()) + '%';
    case 4 + VEC: return r.list(() => { const v = num(r.f64()); return v === 'nil' ? v : v + '%'; });
    case 5: { const v = num(r.f64()); return r.u8() ? v + '%' : v; }
    case 5 + VEC: return r.list(() => { const v = num(r.f64()); const pc = r.u8(); return v !== 'nil' && pc ? v + '%' : v; });
    case 6: return `${num(r.f64())}x${num(r.f64())}`;
    case 6 + VEC: return r.list(() => `${num(r.f64())}x${num(r.f64())}`);
    case 7: return `${num(r.f64())}x${num(r.f64())}x${num(r.f64())}`;
    case 8: return r.u8() ? '1' : '0';
    case 8 + VEC: return r.list(() => { const v = r.u8(); return v === 255 ? 'nil' : v ? '1' : '0'; });
    case 9: case 9 + VEC: {
      const n = r.u32(); const out = [];
      for (let i = 0; i < n; i++) { const idx = r.u16(); out.push(idx === 0 ? int(r.i32()) : enums[idx]); }
      return type === 9 ? out[0] : out;
    }
    case 10 + VEC: return r.list(() => r.list(() => `${num(r.f64())}x${num(r.f64())}`).join(','));
    case 11 + VEC: return r.list(() => r.list(() => int(r.i32())).join(','));
    default: throw new Error(`Unbekannter Wertetyp ${type} im Profilpaket`);
  }
}

function parseOpc(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x4f52435a) throw new Error('Das ist kein OrcaSlicer-Profilpaket');
  if (buf.readUInt32LE(4) !== 2) throw new Error(`Profilpaket-Format ${buf.readUInt32LE(4)} kennt Orca-Buddy noch nicht`);
  const body = buf.subarray(20);
  if (Number(buf.readBigUInt64LE(8)) !== body.length) throw new Error('Profilpaket ist unvollständig');
  if (zlib.crc32(body) !== buf.readUInt32LE(16)) throw new Error('Prüfsumme des Profilpakets stimmt nicht');
  const r = new Reader(body);
  if (r.u32() !== 2) throw new Error('Unerwartete Version im Profilpaket');
  const vendor = r.str(); const version = r.str();
  const keys = r.list(() => r.str()); const types = r.list(() => r.u16()); const enums = r.list(() => r.str());
  const strs = () => r.list(() => r.str());
  // Herstellerdaten: gebraucht werden nur die Druckermodelle
  const models = [];
  const vendors = r.size();
  for (let i = 0; i < vendors; i++) {
    r.str(); // Schlüssel der Zuordnung
    r.str(); r.str();
    r.str(); r.str(); r.str(); // Version und Adressen
    const n = r.size();
    for (let k = 0; k < n; k++) {
      const m = { id: r.str(), name: r.str(), modelId: r.str() };
      r.u8(); r.str();
      m.variants = strs(); strs(); strs();
      for (let j = 0; j < 9; j++) r.str();
      models.push(m);
    }
    strs(); strs();
  }
  const entries = () => {
    const n = r.u32(); const out = [];
    for (let i = 0; i < n; i++) {
      const e = { name: r.str(), path: r.str(), values: {} };
      const c = r.u32();
      for (let k = 0; k < c; k++) {
        const idx = r.u16();
        if (idx >= keys.length) throw new Error('Profilpaket verweist auf unbekannte Einstellung');
        e.values[keys[idx]] = readValue(r, types[idx], enums);
      }
      e.inherits = r.str(); e.includes = strs(); e.description = r.str();
      e.instantiation = r.str() === 'true'; e.settingId = r.str(); e.filamentId = r.str(); e.renamedFrom = strs();
      out.push(e);
    }
    return out;
  };
  return { vendor, version, models, process: entries(), filament: entries(), machine: entries() };
}
module.exports = { parseOpc, Reader };
