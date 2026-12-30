'use strict';
// MCP ist die gemeinsame Steckdose, über die KI-Programme Werkzeuge benutzen. Hier steht der Dienst, der
// die Werkzeuge von Orca-Buddy anbietet: nur auf diesem Rechner, nur mit Schlüssel.
// Er versteht die Fassung 2026-07-28 (jede Anfrage steht für sich) und die älteren mit „initialize“.
const http = require('node:http');
const crypto = require('node:crypto');
const { TOOLS, anweisung, alsInhalt } = require('./tools');

const NEU = '2026-07-28'; const ALT = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const M = 'io.modelcontextprotocol/'; const INFO = { name: 'orca-buddy', version: '1' };
const liste = () => TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema }));

// Beantwortet eine Nachricht. rufen(name, eingabe) liefert ein Werkzeugergebnis nach MCP. Rückgabe: { code, body }
async function antworten(m, rufen, kopf) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.method !== 'string') return { code: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Ungültige Anfrage' } } };
  if (m.id === undefined || m.id === null) return { code: 202 };
  const meta = m.params?._meta || {}; const version = meta[`${M}protocolVersion`]; const neu = version !== undefined;
  const fehler = (code, nr, message, data) => ({ code: neu ? code : 200, body: { jsonrpc: '2.0', id: m.id, error: { code: nr, message, ...(data ? { data } : {}) } } });
  const ok = (r) => ({ code: 200, body: { jsonrpc: '2.0', id: m.id, result: neu ? { resultType: 'complete', ...r, _meta: { [`${M}serverInfo`]: INFO } } : r } });
  if (neu && version !== NEU) return fehler(400, -32022, 'Diese Protokollfassung wird nicht unterstützt', { supported: [NEU, ...ALT], requested: version });
  if (neu && kopf) {
    const name = String(kopf['mcp-name'] ?? ''); const b64 = name.match(/^=\?base64\?(.*)\?=$/); const klar = b64 ? Buffer.from(b64[1], 'base64').toString('utf8') : name;
    if (kopf['mcp-protocol-version'] !== version || kopf['mcp-method'] !== m.method || (m.method === 'tools/call' && klar !== m.params?.name)) return fehler(400, -32020, 'Kopfzeilen und Anfrage passen nicht zusammen');
  }
  const merken = neu ? { ttlMs: 3600000, cacheScope: 'private' } : {};
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: ALT.includes(m.params?.protocolVersion) ? m.params.protocolVersion : ALT[0], capabilities: { tools: {} }, serverInfo: INFO, instructions: anweisung() });
    case 'server/discover': if (neu) return ok({ supportedVersions: [NEU, ...ALT], capabilities: { tools: {} }, instructions: anweisung(), ...merken }); break;
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: liste(), ...merken });
    case 'tools/call': {
      if (!TOOLS.some((t) => t.name === m.params?.name)) return fehler(400, -32602, 'Dieses Werkzeug gibt es nicht');
      return ok(await rufen(m.params.name, m.params.arguments || {}));
    }
    default:
  }
  return fehler(404, -32601, 'Unbekannter Aufruf');
}
const programm = (m) => String(m?.params?._meta?.[`${M}clientInfo`]?.name || (m?.method === 'initialize' && m.params?.clientInfo?.name) || '').slice(0, 60);

// run(name, eingabe, programm) führt ein Werkzeug aus, onTool meldet den Aufruf an die Oberfläche
function startMcp(run, onTool, { token = crypto.randomBytes(24).toString('hex'), port = 0 } = {}) {
  let zuletzt = ''; const soll = Buffer.from(`Bearer ${token}`);
  const server = http.createServer((req, res) => {
    const end = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body ? JSON.stringify(body) : ''); };
    if (req.headers.origin) return end(403); // Webseiten haben hier nichts zu suchen
    const ist = Buffer.from(String(req.headers.authorization || ''));
    if (ist.length !== soll.length || !crypto.timingSafeEqual(ist, soll)) return end(401);
    if (req.method !== 'POST') return end(405);
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { data += c; if (data.length > 2e6) req.destroy(); });
    req.on('end', async () => {
      let m; try { m = JSON.parse(data); } catch { return end(400); }
      let kopf = ''; try { kopf = decodeURIComponent(String(req.headers['x-programm'] || '')).slice(0, 60); } catch { /* unlesbarer Name */ }
      const wer = programm(m) || kopf || zuletzt; if (wer) zuletzt = wer;
      const r = await antworten(m, async (name, input) => {
        onTool(name, wer);
        try { return { content: alsInhalt(await run(name, input, wer), true) }; } catch (e) { return { content: [{ type: 'text', text: e.message }], isError: true }; }
      }, req.headers).catch(() => ({ code: 500 }));
      end(r.code, r.body);
    });
  });
  return new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, '127.0.0.1', () => resolve({ server, token, port: server.address().port })); });
}

module.exports = { antworten, programm, startMcp };
