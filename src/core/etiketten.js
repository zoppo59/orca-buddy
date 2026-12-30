'use strict';
// Spulenetiketten als druckfertige HTML-Seite. Der QR-Code enthält lesbaren Text, er funktioniert also ohne Internet.
const qrcode = require('qrcode-generator');
const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
qrcode.stringToBytes = (s) => [...Buffer.from(s, 'utf8')];
// Breite und Höhe in mm; bogen = Etiketten je A4-Blatt
const FORMATE = { a4: { name: 'A4-Bogen, 24 Etiketten 70 × 37 mm', w: 70, h: 37, bogen: 24 }, brother: { name: 'Etikettendrucker 62 × 29 mm', w: 62, h: 29 }, klein: { name: 'Etikettendrucker 50 × 30 mm', w: 50, h: 30 } };
function qr(t) {
  const q = qrcode(0, 'M'); q.addData(t, 'Byte'); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}
// spulen: [{ id, name, hersteller, sorte, profil, farbe, duese, bett, fluss, pa }]
function etiketten(spulen, format, frei = 0) {
  const f = FORMATE[format]; if (!f) throw new Error('Dieses Etikettenformat gibt es nicht'); const de = (x) => String(x ?? '').replace('.', ',');
  const klein = f.h < 35; const leer = f.bogen ? Math.min(f.bogen - 1, Math.max(0, Math.floor(Number(frei) || 0))) : 0;
  const karte = (s) => {
    const w = [s.duese && `Düse ${de(s.duese)} °C`, s.bett && `Bett ${de(s.bett)} °C`].filter(Boolean).join(' · '); const k = [s.fluss && `Fluss ${de(s.fluss)}`, s.pa && `PA ${de(s.pa)}`].filter(Boolean).join(' · ');
    return `<div class="e"><div class="q">${qr(`Spule ${s.id}\n${s.name}\n${s.profil}\n${w}\n${k}`)}<b>${h(s.id)}</b></div><div class="t"><h1>${s.farbe ? `<i style="background:${h(s.farbe)}"></i>` : ''}${h(s.name)}</h1><p>${h([s.hersteller, s.sorte].filter(Boolean).join(' · '))}</p><p><b>${h(w)}</b></p><p>${h(k)}</p></div></div>`;
  };
  const alle = [...Array(leer).fill('<div class="e"></div>'), ...spulen.map(karte)]; const je = f.bogen || 1; const seiten = [];
  for (let i = 0; i < alle.length; i += je) seiten.push(`<section>${alle.slice(i, i + je).join('')}</section>`);
  return `<!doctype html><html lang="de"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Spulenetiketten</title><style>
@page{size:${f.bogen ? '210mm 297mm' : `${f.w}mm ${f.h}mm`};margin:0}*{box-sizing:border-box;margin:0}body{font-family:"Segoe UI",Arial,sans-serif;color:#000;-webkit-print-color-adjust:exact}
section{page-break-after:always;display:grid;grid-template-columns:repeat(${f.bogen ? 3 : 1},${f.w}mm);grid-auto-rows:${f.h}mm;${f.bogen ? 'height:297mm;padding-top:.5mm' : ''}}section:last-child{page-break-after:auto}
.e{padding:${klein ? 2 : 4}mm;display:flex;gap:${klein ? 1.5 : 3}mm;align-items:center;overflow:hidden}.q{flex:none;width:${klein ? 19 : 23}mm;text-align:center}.q svg{width:100%;display:block}.q b{font-size:${klein ? 8 : 10}pt;line-height:1}
.t{min-width:0;font-size:${klein ? 6.5 : 8}pt;line-height:1.3}h1{font-size:${klein ? 8 : 10}pt;line-height:1.15;margin-bottom:.8mm;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}h1 i{display:inline-block;width:3.2mm;height:3.2mm;border-radius:50%;border:.2mm solid #000;margin-right:1mm;vertical-align:-.4mm}</style><body>${seiten.join('')}</body></html>`;
}
module.exports = { etiketten, FORMATE };
