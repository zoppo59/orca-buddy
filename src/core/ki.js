'use strict';
// Eigene KI-Modelle über die weit verbreitete „Chat Completions“-Schnittstelle. Sie stammt von OpenAI, und
// viele andere Anbieter sowie Programme für lokale Modelle verstehen sie ebenfalls.
const { TOOLS, anweisung } = require('./tools');

const ANBIETER = {
  openai: { name: 'OpenAI', kurz: 'ChatGPT-Modelle', url: 'https://api.openai.com/v1', schluessel: 'https://platform.openai.com/api-keys' },
  google: { name: 'Google Gemini', kurz: 'Gemini-Modelle', url: 'https://generativelanguage.googleapis.com/v1beta/openai', schluessel: 'https://aistudio.google.com/apikey' },
  mistral: { name: 'Mistral', kurz: 'Anbieter aus Frankreich', url: 'https://api.mistral.ai/v1', schluessel: 'https://console.mistral.ai/api-keys' },
  openrouter: { name: 'OpenRouter', kurz: 'viele Modelle, ein Schlüssel', url: 'https://openrouter.ai/api/v1', schluessel: 'https://openrouter.ai/settings/keys' },
  ollama: { name: 'Ollama', kurz: 'läuft auf deinem Rechner', url: 'http://127.0.0.1:11434/v1', lokal: true, seite: 'https://ollama.com/download' },
  lmstudio: { name: 'LM Studio', kurz: 'läuft auf deinem Rechner', url: 'http://127.0.0.1:1234/v1', lokal: true, seite: 'https://lmstudio.ai/' },
  andere: { name: 'Anderer Dienst', kurz: 'eigene Adresse eintragen', url: '', frei: true },
};

// Unverschlüsselt (http) nur im eigenen Netz, sonst könnten Schlüssel und Profile mitgelesen werden
const imNetz = (h) => /^(localhost|\[::1\]|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(h) || !/[.:]/.test(h) || /\.(local|lan|home\.arpa|fritz\.box)$/.test(h);
function pruefeUrl(text) {
  let u; try { u = new URL(String(text).trim()); } catch { throw new Error('Das ist keine gültige Adresse. Beispiel: https://api.beispiel.de/v1'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Die Adresse muss mit https:// oder http:// beginnen');
  if (u.username || u.password || u.search) throw new Error('Bitte nur die Adresse eintragen, ohne Zugangsdaten');
  if (u.protocol === 'http:' && !imNetz(u.hostname)) throw new Error('Außerhalb deines Heimnetzes geht nur eine verschlüsselte Adresse, also https://');
  return (u.origin + u.pathname).replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
}

const klartext = (t) => { try { const j = JSON.parse(t); const e = [].concat(j)[0]; return String(e?.error?.message || e?.message || e?.detail || e?.error || t); } catch { return t; } };
async function holen({ url, key, name }, pfad, body, signal) {
  let r;
  try {
    r = await fetch(url + pfad, { method: body ? 'POST' : 'GET', redirect: 'error', signal, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  } catch (e) {
    if (signal?.aborted) throw new Error(signal.reason?.name === 'TimeoutError' ? `${name} antwortet nicht` : 'Angehalten');
    if (e.cause?.code === 'UND_ERR_HEADERS_TIMEOUT') throw new Error(`${name} hat fünf Minuten lang nichts geantwortet. Für lokale Modelle hilft oft ein kleineres.`);
    throw new Error(`${name} ist unter ${url} nicht erreichbar. ${imNetz(new URL(url).hostname) ? 'Läuft das Programm und ist sein Server eingeschaltet?' : 'Ist das Internet da?'}`);
  }
  if (r.ok) return r;
  const roh = klartext((await r.text().catch(() => '')).slice(0, 4000)).replace(/\s+/g, ' ').slice(0, 300); const text = key ? roh.replaceAll(key, '•••') : roh;
  const f = new Error(r.status === 401 || r.status === 403 ? `${name} nimmt den API-Schlüssel nicht an. (${text})`
    : r.status === 402 || /insufficient_quota|exceeded your current quota|credit/i.test(text) ? `Bei ${name} ist kein Guthaben mehr da. (${text})`
      : r.status === 429 ? `${name} bremst gerade, das Anfragelimit ist erreicht. Bitte kurz warten. (${text})`
        : /tool|function/i.test(text) && /support/i.test(text) ? `Dieses Modell kann keine Werkzeuge benutzen und deshalb deine Profile nicht lesen. Wähle ein anderes. (${text})`
          : r.status === 404 ? `${name} kennt diese Adresse oder dieses Modell nicht. (${text})` : `${name} meldet Fehler ${r.status}: ${text || 'ohne Erklärung'}`);
  f.status = r.status; throw f;
}

// Modelle, die der Anbieter nennt. Was erkennbar nicht für Gespräche taugt, fällt weg.
async function modelle(dienst) {
  const j = await (await holen(dienst, '/models', null, AbortSignal.timeout(15000))).json();
  return (j.data || []).filter((m) => m?.id && !/embed|whisper|tts|transcri|moderation|dall-e|image|audio|realtime|sora|veo|imagen|rerank|ocr/i.test(m.id)
    && (!m.supported_parameters || m.supported_parameters.includes('tools')) && m.capabilities?.function_calling !== false).map((m) => String(m.id).replace(/^models\//, '')).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a.localeCompare(b));
}

// Liest eine Antwort am Stück oder als Strom und setzt Text und Werkzeugaufrufe zusammen
async function lesen(r, onText, signal) {
  const msg = { role: 'assistant', content: '' }; let grund = ''; const rufe = [];
  // Zusatzfelder (z. B. Denk-Signaturen von Gemini) unverändert merken: Der Anbieter will sie zurückhaben
  const teil = (d) => {
    if (typeof d.content === 'string') { msg.content += d.content; if (d.content) onText(msg.content); }
    if (typeof d.reasoning_content === 'string') msg.reasoning_content = (msg.reasoning_content || '') + d.reasoning_content;
    if (Array.isArray(d.reasoning_details)) (msg.reasoning_details ||= []).push(...d.reasoning_details);
    for (const [n, t] of (d.tool_calls || []).entries()) {
      const i = t.index ?? (t.id && !rufe.some((x) => x?.id === t.id) ? rufe.length : n); const { index, function: f, id, type, ...rest } = t;
      const c = rufe[i] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (id) c.id = id; if (f?.name && !c.function.name) c.function.name = f.name; if (f?.arguments) c.function.arguments += typeof f.arguments === 'string' ? f.arguments : JSON.stringify(f.arguments); Object.assign(c, rest);
    }
  };
  const stueck = (j, k) => {
    if (j.error) throw new Error(`Der Anbieter meldet: ${klartext(JSON.stringify(j)).slice(0, 300)}`);
    const c = j.choices?.[0]; if (!c) return; if (c[k]) teil(c[k]); if (c.finish_reason) grund = c.finish_reason;
  };
  if (!/event-stream/.test(r.headers.get('content-type') || '')) stueck(await r.json(), 'message');
  else {
    let buf = ''; const dec = new TextDecoder(); const zeile = (l) => { const t = l.match(/^data:\s*(.*)$/)?.[1]?.trim(); if (!t || t === '[DONE]') return; let j; try { j = JSON.parse(t); } catch { return; } stueck(j, 'delta'); };
    try { for await (const c of r.body) { buf += dec.decode(c, { stream: true }); const l = buf.split(/\r?\n/); buf = l.pop(); l.forEach(zeile); } } catch (e) { if (signal?.aborted) throw new Error('Angehalten'); if (/Anbieter meldet/.test(e.message)) throw e; throw new Error('Die Verbindung zum Modell ist mitten in der Antwort abgerissen'); }
    zeile(buf);
  }
  const fertig = rufe.filter((c) => c?.function.name); fertig.forEach((c, i) => { c.id ||= `ruf_${Date.now()}_${i}`; });
  if (fertig.length) msg.tool_calls = fertig;
  return { msg, grund };
}
// Lokale Modelle schreiben ihr Nachdenken manchmal in den Text. Das bleibt unsichtbar.
const ohneDenken = (t, ende) => { const s = t.replace(/<think>[\s\S]*?(<\/think>\s*|$)/g, ''); return ende ? s : s.replace(/<(t(h(i(n(k)?)?)?)?)?$/, ''); };

class FreierChat {
  // dienst: { url, key, name }, run(name, eingabe) führt ein Werkzeug aus
  constructor({ dienst, model, run }) { this.dienst = dienst; this.model = model; this.run = run; this.messages = []; }

  async runde(on, signal) {
    let gezeigt = 0; const zeig = (t, ende) => { const s = ohneDenken(t, ende); if (s.length > gezeigt) { on({ type: 'text', text: s.slice(gezeigt) }); gezeigt = s.length; } };
    const r = await holen(this.dienst, '/chat/completions', { model: this.model, stream: true, messages: [{ role: 'system', content: anweisung() }, ...this.messages], tools: TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })) }, signal);
    const a = await lesen(r, (t) => zeig(t), signal); zeig(a.msg.content, true); return a;
  }

  async send(text, on, signal) {
    const start = this.messages.length; this.messages.push({ role: 'user', content: text });
    try {
      for (let step = 0; step < 25; step++) {
        let a;
        try { a = await this.runde(on, signal); } catch (e) {
          // Kann das Modell keine Bilder sehen, geht es ohne das Bild weiter
          const b = this.messages.at(-1); if (!(e.status >= 400 && e.status < 500 && ![401, 402, 403, 429].includes(e.status) && Array.isArray(b.content))) throw e;
          b.content = 'Das Foto ließ sich nicht zeigen: Dieses Modell kann keine Bilder ansehen. Sag das dem Nutzer.'; a = await this.runde(on, signal);
        }
        const { msg, grund } = a;
        if (grund === 'content_filter') throw new Error(`${this.dienst.name} hat diese Anfrage abgelehnt. Formuliere sie bitte anders.`);
        if (grund === 'length') throw new Error('Die Antwort wurde abgeschnitten, weil der Platz im Modell nicht reicht. Beginne ein neues Gespräch. Bei lokalen Modellen hilft eine größere Kontextlänge.');
        if (!msg.tool_calls && !ohneDenken(msg.content, true).trim()) throw new Error('Das Modell hat nichts geantwortet. Versuch es noch einmal oder wähle ein anderes.');
        this.messages.push(msg);
        if (!msg.tool_calls) return;
        const bilder = [];
        for (const c of msg.tool_calls) {
          on({ type: 'tool', name: c.function.name }); let content;
          try {
            let input; try { input = JSON.parse(c.function.arguments || '{}'); } catch { throw new Error('Die Angaben zum Werkzeug waren kein gültiges JSON. Bitte noch einmal aufrufen.'); }
            const r = this.run(c.function.name, input && typeof input === 'object' ? input : {});
            if (r?.__bild) { bilder.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${r.__bild}` } }); content = 'Das Foto folgt in der nächsten Nachricht.'; } else content = JSON.stringify(r);
          } catch (e) { content = `Fehler: ${e.message}`; }
          this.messages.push({ role: 'tool', tool_call_id: c.id, content });
        }
        if (bilder.length) this.messages.push({ role: 'user', content: [{ type: 'text', text: 'Hier ist das angeforderte Foto vom Druck.' }, ...bilder] });
        on({ type: 'text', text: '\n\n' });
      }
      throw new Error('Das Modell hat zu viele Schritte gebraucht und wurde angehalten.');
    } catch (e) { this.messages.length = start; throw e; }
  }
  close() {}
}

// Kurze Probe: Antwortet das Modell, und kann es Werkzeuge benutzen?
async function testen(dienst, model) {
  const signal = AbortSignal.timeout(120000);
  const tools = [{ type: 'function', function: { name: 'probe_melden', description: 'Meldet, dass die Verbindung funktioniert', parameters: { type: 'object', properties: { ok: { type: 'boolean', description: 'immer true' } }, required: ['ok'], additionalProperties: false } } }];
  const a = await lesen(await holen(dienst, '/chat/completions', { model, stream: true, messages: [{ role: 'user', content: 'Rufe jetzt das Werkzeug probe_melden mit ok = true auf. Antworte nicht mit Text.' }], tools }, signal), () => {}, signal);
  return { werkzeuge: a.msg.tool_calls?.[0]?.function.name === 'probe_melden' };
}

module.exports = { ANBIETER, FreierChat, modelle, testen, pruefeUrl };
