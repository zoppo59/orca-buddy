'use strict';
// Zwei Wege zu Claude: über das installierte Claude Code (Claude-Abo) oder über einen eigenen API-Schlüssel.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { TOOLS, SYSTEM, alsInhalt } = require('./tools');
const { startMcp } = require('./mcp');

// ---------- Weg 1: API-Schlüssel
class ApiChat {
  constructor({ apiKey, model, run, client }) {
    const Anthropic = require('@anthropic-ai/sdk');
    this.Anthropic = Anthropic.default || Anthropic;
    this.client = client || new this.Anthropic({ apiKey }); this.model = model; this.run = run; this.messages = [];
  }

  async send(text, on, signal) {
    const start = this.messages.length;
    this.messages.push({ role: 'user', content: text });
    try {
      for (let step = 0; step < 25; step++) {
        const stream = this.client.beta.messages.stream({
          model: this.model, max_tokens: 32000, system: SYSTEM, messages: this.messages,
          tools: TOOLS.map((t) => ({ ...t, strict: true })), cache_control: { type: 'ephemeral' },
          thinking: { type: 'adaptive' }, output_config: { effort: 'medium' },
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        }, { signal });
        stream.on('text', (t) => on({ type: 'text', text: t }));
        const msg = await stream.finalMessage();
        if (msg.stop_reason === 'refusal') throw new Error('Claude hat diese Anfrage abgelehnt. Formuliere sie bitte anders.');
        if (msg.stop_reason === 'schema_enforcement_failed') throw new Error('Die Antwort war unvollständig. Bitte noch einmal senden.');
        if (msg.stop_reason === 'max_tokens') throw new Error('Die Antwort wurde zu lang. Bitte teile die Frage auf.');
        this.messages.push({ role: 'assistant', content: msg.content });
        if (msg.stop_reason === 'pause_turn') continue;
        if (msg.stop_reason !== 'tool_use') return;
        const results = msg.content.filter((b) => b.type === 'tool_use').map((b) => {
          on({ type: 'tool', name: b.name });
          try { return { type: 'tool_result', tool_use_id: b.id, content: alsInhalt(this.run(b.name, b.input)) }; } catch (e) { return { type: 'tool_result', tool_use_id: b.id, content: e.message, is_error: true }; }
        });
        this.messages.push({ role: 'user', content: results });
        on({ type: 'text', text: '\n\n' });
      }
      throw new Error('Claude hat zu viele Schritte gebraucht und wurde angehalten.');
    } catch (e) {
      this.messages.length = start; // unvollständige Runde verwerfen, damit das Gespräch gültig bleibt
      const A = this.Anthropic;
      if (signal?.aborted) throw new Error('Angehalten');
      if (e instanceof A.AuthenticationError) throw new Error('Der API-Schlüssel wird nicht angenommen. Prüfe ihn unter „KI-Assistent“.');
      if (e instanceof A.RateLimitError) throw new Error('Das Anfragelimit ist erreicht. Bitte kurz warten.');
      if (e instanceof A.APIConnectionError) throw new Error('Keine Verbindung zu Claude. Ist das Internet da?');
      throw e;
    }
  }
  // Kostenlose Abfrage, die nur den Schlüssel und das Modell prüft
  async pruefen() {
    const A = this.Anthropic;
    try { await this.client.models.retrieve(this.model); } catch (e) {
      if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) throw new Error('Der API-Schlüssel wird nicht angenommen.');
      if (e instanceof A.APIConnectionError) throw new Error('Keine Verbindung zu Claude. Ist das Internet da?'); throw e;
    }
  }
  close() {}
}

// ---------- Weg 2: Claude Code. Es erreicht unsere Werkzeuge über einen kleinen Dienst auf diesem Rechner (mcp.js).
function findClaude(custom) {
  const home = os.homedir(); const win = process.platform === 'win32';
  const list = [custom, path.join(home, '.local', 'bin', win ? 'claude.exe' : 'claude')];
  if (win && process.env.APPDATA) list.push(path.join(process.env.APPDATA, 'npm', 'claude.cmd'));
  for (const d of (process.env.PATH || '').split(path.delimiter)) if (d) for (const n of win ? ['claude.exe', 'claude.cmd'] : ['claude']) list.push(path.join(d, n));
  return list.find((f) => f && fs.existsSync(f)) || '';
}

class CodeChat {
  constructor({ exe, model, run, workDir, env }) { this.exe = exe; this.model = model; this.run = run; this.dir = workDir; this.env = env; this.session = null; this.on = () => {}; }

  async send(text, on, signal) {
    this.on = on;
    this.mcp ??= await startMcp(this.run, (name) => this.on({ type: 'tool', name }));
    fs.mkdirSync(this.dir, { recursive: true });
    const cfg = path.join(this.dir, 'werkzeuge.json'); const sys = path.join(this.dir, 'anweisung.txt');
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { orcabuddy: { type: 'http', url: `http://127.0.0.1:${this.mcp.port}/mcp`, headers: { Authorization: `Bearer ${this.mcp.token}` } } } }), { mode: 0o600 });
    fs.writeFileSync(sys, SYSTEM);
    // Nur unsere Werkzeuge: kein Datei- oder Befehlszugriff für Claude Code in diesem Fenster
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--strict-mcp-config', '--mcp-config', cfg,
      '--allowedTools', 'mcp__orcabuddy', '--setting-sources', '', '--disable-slash-commands', '--system-prompt-file', sys, '--model', this.model];
    if (this.session) args.push('--resume', this.session);
    const shell = /\.cmd$/i.test(this.exe); const q = (s) => `"${s}"`;
    await new Promise((resolve, reject) => {
      const p = spawn(shell ? q(this.exe) : this.exe, shell ? args.map(q) : args, { cwd: this.dir, shell, windowsHide: true, env: { ...process.env, ...this.env } });
      let buf = ''; let err = ''; let result = null; let wrote = false; let gap = false;
      const stop = () => { if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }); else p.kill(); };
      signal?.addEventListener('abort', stop, { once: true });
      p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
      p.stdout.on('data', (c) => {
        buf += c; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.type === 'system' && m.subtype === 'init') {
            const s = (m.mcp_servers || []).find((x) => x.name === 'orcabuddy');
            on({ type: 'init', tools: s?.status });
          }
          const ev = m.type === 'stream_event' ? m.event : null;
          if (ev?.type === 'content_block_start' && ev.content_block?.type === 'text' && wrote) gap = true;
          if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { on({ type: 'text', text: (gap ? '\n\n' : '') + ev.delta.text }); gap = false; wrote = true; }
          if (m.type === 'result') { result = m; if (m.session_id && !m.is_error) this.session = m.session_id; }
        }
      });
      p.stderr.on('data', (c) => { err = (err + c).slice(-2000); });
      p.on('error', (e) => reject(new Error(`Claude Code lässt sich nicht starten: ${e.message}`)));
      p.on('close', () => {
        signal?.removeEventListener('abort', stop);
        if (signal?.aborted) return reject(new Error('Angehalten'));
        if (!result || result.is_error) {
          const why = String(result?.result || err || 'keine Antwort').slice(0, 400);
          return reject(new Error(/log ?in|authenticat|api key|oauth/i.test(why) ? `Claude Code ist nicht angemeldet. Öffne ein Terminal, tippe „claude“ und melde dich an. (${why})` : `Claude Code meldet: ${why}`));
        }
        if (!wrote && result.result) on({ type: 'text', text: result.result });
        resolve();
      });
      p.stdin.on('error', () => {});
      p.stdin.end(text);
    });
  }
  close() { this.mcp?.server.close(); this.mcp = null; }
}

module.exports = { ApiChat, CodeChat, findClaude };
