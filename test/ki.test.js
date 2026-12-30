'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const http = require('node:http'); const os = require('node:os'); const path = require('node:path'); const { spawn } = require('node:child_process');
const { FreierChat, modelle, testen, pruefeUrl } = require('../src/core/ki'); const { startMcp } = require('../src/core/mcp'); const { TOOLS } = require('../src/core/tools');

// Nachgebauter Anbieter: Jede Anfrage bekommt die nächste vorbereitete Antwort
async function anbieter(t, antworten) {
  const seen = []; const s = http.createServer((q, r) => { let d = ''; q.on('data', (c) => { d += c; }); q.on('end', () => {
    seen.push({ url: q.url, auth: q.headers.authorization, body: d && JSON.parse(d) }); const a = antworten.shift(); const strom = Array.isArray(a);
    r.writeHead(a.status || 200, { 'content-type': strom ? 'text/event-stream' : 'application/json', connection: 'close' });
    if (!strom) return r.end(JSON.stringify(a.json));
    const text = a.map((x) => `data: ${typeof x === 'string' ? x : JSON.stringify({ choices: [x] })}\r\n\r\n`).join('') + 'data: [DONE]\n\n'; const b = Buffer.from(text);
    for (let i = 0; i < b.length; i += 7) r.write(b.subarray(i, i + 7)); r.end(); }); });
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); }); t.after(() => s.close());
  return { seen, dienst: { url: `http://127.0.0.1:${s.address().port}/v1`, key: 'sk-geheim', name: 'Probe' } };
}
const d = (delta, finish_reason = null) => ({ delta, finish_reason });

test('eigenes Modell: Werkzeugrunde, Zusatzfelder und verstecktes Nachdenken', async (t) => {
  const { seen, dienst } = await anbieter(t, [
    [d({ role: 'assistant', content: '<thi' }), d({ content: 'nk>grübel</think>Ich schaue für dich nach.' }), d({ tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'lesen', arguments: '' }, extra_content: { google: { thought_signature: 'SIG' } } }] }), d({ tool_calls: [{ index: 0, function: { arguments: '{"x":' } }] }), d({ tool_calls: [{ index: 0, function: { arguments: '1}' } }] }), d({ tool_calls: [{ index: 1, id: 'b', function: { name: 'kaputt', arguments: '{' } }] }), d({}, 'tool_calls')],
    [d({ content: 'Fertig: 1 < 2' }), d({}, 'stop')],
    { status: 401, json: { error: { message: 'Incorrect API key sk-geheim' } } },
  ]);
  const chat = new FreierChat({ dienst, model: 'm', run: (n, i) => ({ n, i }) }); let text = ''; const namen = [];
  await chat.send('hallo', (m) => { if (m.type === 'text') text += m.text; else namen.push(m.name); });
  assert.equal(text, 'Ich schaue für dich nach.\n\nFertig: 1 < 2'); assert.deepEqual(namen, ['lesen', 'kaputt']);
  const zweite = seen[1].body.messages; assert.equal(zweite[2].tool_calls[0].extra_content.google.thought_signature, 'SIG'); assert.equal(zweite[3].content, '{"n":"lesen","i":{"x":1}}'); assert.match(zweite[4].content, /kein gültiges JSON/);
  assert.equal(seen[0].body.tools.length, TOOLS.length); assert.match(seen[0].body.messages[0].content, /^Du bist der KI-Assistent/); assert.equal(seen[0].auth, 'Bearer sk-geheim');
  await assert.rejects(chat.send('nochmal', () => {}), (e) => /Schlüssel nicht an/.test(e.message) && !e.message.includes('sk-geheim')); assert.equal(chat.messages.length, 5);
});
test('eigenes Modell: kommt ohne Bildverständnis und ohne Werkzeuge nicht durcheinander', async (t) => {
  const ruf = { message: { role: 'assistant', content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'druckfoto_ansehen', arguments: '{}' } }] }, finish_reason: 'tool_calls' };
  const { seen, dienst } = await anbieter(t, [{ json: { choices: [ruf] } }, { status: 400, json: { error: { message: 'image input is not enabled' } } }, { json: { choices: [{ message: { content: 'ohne Foto' }, finish_reason: 'stop' }] } }, { status: 400, json: { error: 'model x does not support tools' } }, [d({ content: 'nur Text' }, 'stop')]]);
  const chat = new FreierChat({ dienst, model: 'm', run: () => ({ __bild: 'QUJD' }) }); let text = '';
  await chat.send('foto', (m) => { text += m.text || ''; }); assert.match(text, /ohne Foto/);
  assert.equal(seen[1].body.messages.at(-1).content[1].image_url.url, 'data:image/jpeg;base64,QUJD'); assert.match(seen[2].body.messages.at(-1).content, /keine Bilder/);
  await assert.rejects(chat.send('x', () => {}), /keine Werkzeuge benutzen/); assert.deepEqual(await testen(dienst, 'm'), { werkzeuge: false });
});
test('Modellliste ohne Unbrauchbares, Adressen nur sicher', async (t) => {
  const { dienst } = await anbieter(t, [{ json: { data: [{ id: 'models/gem-2' }, { id: 'text-embedding-9' }, { id: 'a', supported_parameters: ['temperature'] }, { id: 'b', supported_parameters: ['tools'] }, { id: 'c', capabilities: { function_calling: false } }] } }]);
  assert.deepEqual(await modelle(dienst), ['b', 'gem-2']);
  assert.equal(pruefeUrl('http://nas:11434/v1/'), 'http://nas:11434/v1'); assert.equal(pruefeUrl('https://x.de/v1/chat/completions'), 'https://x.de/v1');
  for (const u of ['http://x.de/v1', 'file:///x', 'http://10.0.0.1.x.de/v1', 'https://a:b@x.de', 'quatsch']) assert.throws(() => pruefeUrl(u), u);
});
test('MCP: alte und neue Fassung, Webseiten bleiben draußen', async (t) => {
  const rufe = []; const m = await startMcp((n, i, wer) => ({ n, wer }), (n, wer) => rufe.push([n, wer])); t.after(() => m.server.close());
  const rpc = async (method, params, kopf = {}) => { const r = await fetch(`http://127.0.0.1:${m.port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${m.token}`, connection: 'close', ...kopf }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return [r.status, await r.json().catch(() => null)]; };
  assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'Alt' } }))[1].result.protocolVersion, '2025-06-18'); assert.equal((await rpc('initialize', { protocolVersion: '1999' }))[1].result.protocolVersion, '2025-11-25');
  await rpc('tools/call', { name: 'profil_lesen', arguments: {} }); assert.deepEqual(rufe[0], ['profil_lesen', 'Alt']);
  const meta = (v) => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': v, 'io.modelcontextprotocol/clientInfo': { name: 'Neu' }, 'io.modelcontextprotocol/clientCapabilities': {} } }); const k = (v, me, n) => ({ 'mcp-protocol-version': v, 'mcp-method': me, ...(n ? { 'mcp-name': n } : {}) }); const V = '2026-07-28';
  const [, disc] = await rpc('server/discover', meta(V), k(V, 'server/discover')); assert.equal(disc.result.resultType, 'complete'); assert.ok(disc.result.supportedVersions.includes(V));
  assert.equal((await rpc('tools/list', meta(V), k(V, 'tools/list')))[1].result.tools.length, TOOLS.length); await rpc('tools/call', { ...meta(V), name: 'projekt_lesen' }, k(V, 'tools/call', 'projekt_lesen')); assert.deepEqual(rufe[1], ['projekt_lesen', 'Neu']);
  const falsch = await rpc('tools/call', { ...meta(V), name: 'projekt_lesen' }, k(V, 'tools/call', 'anders')); assert.deepEqual([falsch[0], falsch[1].error.code], [400, -32020]);
  const zukunft = await rpc('tools/list', meta('2030-01-01'), k('2030-01-01', 'tools/list')); assert.deepEqual([zukunft[0], zukunft[1].error.code], [400, -32022]); assert.equal((await rpc('x/y', meta(V), k(V, 'x/y')))[0], 404);
  assert.equal((await rpc('ping', {}, { origin: 'https://boese.example' }))[0], 403);
});
test('Brücke: antwortet auch bei geschlossener App und reicht Aufrufe weiter', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-bruecke-')); const f = path.join(dir, 'zugang.json'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'bruecke.js'), f]); t.after(() => p.kill()); let buf = ''; const warten = new Map(); let id = 0;
  p.stdout.on('data', (c) => { buf += c; const l = buf.split('\n'); buf = l.pop(); for (const z of l) { const j = JSON.parse(z); warten.get(j.id)(j); } });
  const rpc = (method, params) => new Promise((ok) => { warten.set(++id, ok); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); }); const ruf = () => rpc('tools/call', { name: 'spulen_lesen', arguments: { suche: 'ä' } });
  assert.equal((await rpc('server/discover', {})).error.code, -32601); await rpc('initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'Prüfer' } }); assert.equal((await rpc('tools/list', {})).result.tools.length, TOOLS.length);
  assert.match((await ruf()).result.content[0].text, /ausgeschaltet/);
  const m = await startMcp((n, i, wer) => ({ n, i, wer }), () => {}); fs.writeFileSync(f, JSON.stringify({ port: m.port, token: m.token }));
  assert.equal((await ruf()).result.content[0].text, '{"n":"spulen_lesen","i":{"suche":"ä"},"wer":"Prüfer"}');
  m.server.closeAllConnections(); await new Promise((ok) => { m.server.close(ok); }); assert.match((await ruf()).result.content[0].text, /nicht geöffnet/);
});
