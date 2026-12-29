'use strict';
// Kleiner ZIP-Leser/-Schreiber für 3MF-Projekte. Unveränderte Einträge werden unangetastet übernommen.
const zlib = require('node:zlib');

function openZip(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Das ist keine gültige 3MF-Datei');
  let count = buf.readUInt16LE(e + 10); let off = buf.readUInt32LE(e + 16);
  if ((count === 0xffff || off === 0xffffffff) && e >= 20 && buf.readUInt32LE(e - 20) === 0x07064b50) {
    const z = Number(buf.readBigUInt64LE(e - 12));
    count = Number(buf.readBigUInt64LE(z + 32)); off = Number(buf.readBigUInt64LE(z + 48));
  }
  const entries = [];
  for (let i = 0, p = off; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('3MF-Inhaltsverzeichnis ist beschädigt');
    const nl = buf.readUInt16LE(p + 28); const xl = buf.readUInt16LE(p + 30); const cl = buf.readUInt16LE(p + 32);
    const en = { flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10), time: buf.readUInt32LE(p + 12), crc: buf.readUInt32LE(p + 16),
      csize: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), attr: buf.readUInt32LE(p + 38), nameBuf: buf.subarray(p + 46, p + 46 + nl) };
    let lho = buf.readUInt32LE(p + 42);
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end;) {
      const id = buf.readUInt16LE(x); const l = buf.readUInt16LE(x + 2); let q = x + 4;
      if (id === 1) {
        if (en.size === 0xffffffff) { en.size = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (en.csize === 0xffffffff) { en.csize = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (lho === 0xffffffff) lho = Number(buf.readBigUInt64LE(q));
      }
      x += 4 + l;
    }
    if (en.flags & 1) throw new Error('Verschlüsselte 3MF-Dateien gehen nicht');
    en.name = en.nameBuf.toString('utf8');
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    en.data = buf.subarray(start, start + en.csize);
    entries.push(en);
    p += 46 + nl + xl + cl;
  }
  return entries;
}

function read(entries, name) {
  const e = entries.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!e) return null;
  if (e.method === 0) return Buffer.from(e.data);
  if (e.method === 8) return zlib.inflateRawSync(e.data);
  throw new Error('Unbekannte Komprimierung in der 3MF-Datei');
}

function replace(entries, name, data) {
  const e = entries.find((x) => x.name.toLowerCase() === name.toLowerCase());
  Object.assign(e, { method: 8, data: zlib.deflateRawSync(data), size: data.length, crc: zlib.crc32(data) });
  e.csize = e.data.length;
}

function writeZip(entries) {
  const parts = []; const cen = []; let off = 0;
  for (const e of entries) {
    if (e.size >= 0xffffffff || off >= 0xffffffff) throw new Error('Projekt ist zu groß (über 4 GB)');
    const flags = e.flags & ~8; // Größen stehen immer im Kopf
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(e.method, 8); h.writeUInt32LE(e.time, 10);
    h.writeUInt32LE(e.crc, 14); h.writeUInt32LE(e.csize, 18); h.writeUInt32LE(e.size, 22); h.writeUInt16LE(e.nameBuf.length, 26);
    parts.push(h, e.nameBuf, e.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(e.method, 10); c.writeUInt32LE(e.time, 12);
    c.writeUInt32LE(e.crc, 16); c.writeUInt32LE(e.csize, 20); c.writeUInt32LE(e.size, 24); c.writeUInt16LE(e.nameBuf.length, 28); c.writeUInt32LE(e.attr, 38); c.writeUInt32LE(off, 42);
    cen.push(c, e.nameBuf);
    off += 30 + e.nameBuf.length + e.data.length;
  }
  const cd = Buffer.concat(cen); const end = Buffer.alloc(22);
  if (entries.length >= 0xffff || off + cd.length >= 0xffffffff) throw new Error('Projekt ist zu groß');
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
module.exports = { openZip, read, replace, writeZip };
