// Business Assistant local server. Serves the desktop screen (ui/) and a small API.
// Listens on 127.0.0.1 only. Start: node server.mjs --open   (launch-dashboard.vbs does this hidden)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, claudeDir } from './config.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = loadConfig();
const PORT = CONFIG.port;
const PROJECTS = path.join(claudeDir(), 'projects');
const TASKS = path.join(ROOT, 'tasks.json');
const EVENTS = path.join(ROOT, 'events.jsonl');
const SCHEDULE = path.join(ROOT, 'schedule.json');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png',
};

// ---------- helpers ----------
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return fb; } };
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2), { encoding: 'utf8' });
const pad = n => String(n).padStart(2, '0');
const localIso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const today = () => localIso().slice(0, 10);

function appendEvent(kind, title, message, source = 'Desktop screen') {
  const line = JSON.stringify({ ts: localIso(), kind, source, title, message }) + '\n';
  fs.appendFileSync(EVENTS, line, 'utf8');
}

function openUrl(url) {
  // No shell on any platform, so & and ? in the URL stay intact.
  const [cmd, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => console.log('Could not open ' + url));
  child.unref();
}
function openScreen() {
  const url = `http://127.0.0.1:${PORT}/`;
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
    .map(d => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(f => fs.existsSync(f));
  if (process.platform !== 'win32' || !edge) return openUrl(url);
  // Edge app window: no tabs and no address bar.
  const profile = path.join(process.env.LOCALAPPDATA || ROOT, 'AiBusinessAssistant', 'edge-window');
  spawn(edge, [`--app=${url}`, `--user-data-dir=${profile}`, '--window-size=1320,860', '--no-first-run', '--no-default-browser-check'], { detached: true, stdio: 'ignore' }).unref();
}

function readTail(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    return lines;
  } finally { fs.closeSync(fd); }
}
function readHead(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    const lines = buf.subarray(0, n).toString('utf8').split('\n');
    lines.pop();
    return lines;
  } finally { fs.closeSync(fd); }
}
const parse = l => { try { return JSON.parse(l); } catch { return null; } };

// ---------- tasks ----------
function getTasks() {
  const d = readJson(TASKS, { tasks: [] });
  return d.tasks || [];
}

// ---------- events ----------
function getEvents(limit = 120) {
  if (!fs.existsSync(EVENTS)) return [];
  return readTail(EVENTS, 200000).map(parse).filter(Boolean).slice(-limit).reverse();
}

// ---------- live Claude agents (from Claude Code transcripts) ----------
const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsRe = words => new RegExp(`(^|[^a-z0-9])(${words.map(escapeRe).join('|')})(?![a-z0-9])`, 'i');
const BIZ_WORDS = [
  ...CONFIG.businesses.map(b => [b.key, wordsRe([b.key, b.name, ...b.keywords])]),
  ['Assistant', wordsRe(['business assistant', 'briefing', 'dashboard', 'task list', 'tasks.json'])],
];
const norm = p => path.resolve(p).toLowerCase();
function bizFor(title, cwd) {
  for (const [b, re] of BIZ_WORDS) if (re.test(title || '')) return b;
  if (cwd) {
    const c = norm(cwd);
    const inside = f => c === norm(f) || c.startsWith(norm(f) + path.sep);
    for (const b of CONFIG.businesses) if (b.folder && inside(b.folder)) return b.key;
    if (inside(ROOT)) return 'Assistant';
  }
  return 'Other';
}
function toolLabel(name, input = {}) {
  const base = s => (s ? path.basename(String(s)) : '');
  const cut = (s, n = 70) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '...' : s; };
  switch (name) {
    case 'Bash': case 'PowerShell': return 'Running: ' + cut(input.description || input.command);
    case 'Edit': case 'MultiEdit': return 'Editing ' + base(input.file_path);
    case 'Write': return 'Writing ' + base(input.file_path);
    case 'Read': return 'Reading ' + base(input.file_path);
    case 'Grep': case 'Glob': return 'Searching: ' + cut(input.pattern, 50);
    case 'Agent': case 'Task': return 'Helper agent: ' + cut(input.description, 50);
    case 'WebSearch': return 'Web search: ' + cut(input.query, 50);
    case 'WebFetch': return 'Reading a web page';
    case 'Skill': return 'Using skill ' + cut(input.skill, 40);
    case 'Artifact': return 'Publishing a page';
  }
  if (name.startsWith('mcp__')) {
    const parts = name.split('__');
    const server = parts[1] || '';
    const tool = (parts.slice(2).join(' ') || '').replace(/_/g, ' ');
    let area = 'Connector';
    if (/browser|chrome/i.test(server)) area = 'Browser';
    else if (/ccd_turn/.test(server)) return 'Updating the task list';
    else if (/ccd/.test(server)) area = 'Claude app';
    else if (/scheduled/.test(server)) area = 'Scheduler';
    else if (/calendar|events?/i.test(tool)) area = 'Calendar';
    else if (/outlook|email|mail/i.test(tool)) area = 'Email';
    return `${area}: ${tool}`;
  }
  return name;
}

let agentCache = { at: 0, data: null };
function getAgents() {
  if (Date.now() - agentCache.at < 2500 && agentCache.data) return agentCache.data;
  const now = Date.now();
  const WINDOW = 8 * 3600 * 1000;
  const files = [];
  let dirs = [];
  try { dirs = fs.readdirSync(PROJECTS); } catch { }
  for (const d of dirs) {
    const full = path.join(PROJECTS, d);
    let entries = [];
    try { entries = fs.readdirSync(full, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
      const f = path.join(full, e.name);
      try { const st = fs.statSync(f); if (now - st.mtimeMs < WINDOW) files.push({ f, dir: full, id: e.name.slice(0, -6), mtime: st.mtimeMs }); } catch { }
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  const events = getEvents(200);
  const buckets = new Array(24).fill(0); // 5 minute buckets, last 2 hours
  const agents = [];
  for (const file of files.slice(0, 14)) {
    let lines;
    try { lines = readTail(file.f, 400000); } catch { continue; }
    let title = '', cwd = '', lastTool = null, lastText = '', lastTs = 0, entry = '', prompt = '';
    let tools10 = 0;
    for (const l of lines) {
      const j = parse(l); if (!j) continue;
      if (j.type === 'custom-title' && j.customTitle) title = j.customTitle;
      if (j.type === 'ai-title' && j.aiTitle && !title) title = j.aiTitle;
      if (j.type === 'summary' && j.summary && !title) title = j.summary;
      if (j.type === 'last-prompt' && j.lastPrompt) prompt = j.lastPrompt;
      if (j.cwd) cwd = j.cwd;
      if (j.entrypoint) entry = j.entrypoint;
      if (j.type === 'assistant' && j.message && Array.isArray(j.message.content)) {
        const ts = Date.parse(j.timestamp || '') || 0;
        if (ts) {
          lastTs = Math.max(lastTs, ts);
          const age = now - ts;
          if (age < 2 * 3600 * 1000) buckets[23 - Math.floor(age / 300000)]++;
          if (age < 600000) tools10++;
        }
        if (j.isSidechain) continue;
        for (const c of j.message.content) {
          if (c.type === 'tool_use' && !/^mcp__ccd_(turn|view|sidebar)/.test(c.name) && c.name !== 'ToolSearch') lastTool = { label: toolLabel(c.name, c.input), ts };
          if (c.type === 'text' && c.text && c.text.trim()) lastText = c.text;
        }
      }
    }
    if (!title) {
      try {
        for (const l of readHead(file.f, 300000)) {
          const j = parse(l); if (!j) continue;
          if (j.type === 'custom-title' && j.customTitle) { title = j.customTitle; break; }
          if (j.type === 'user' && j.message && !title) {
            const c = j.message.content;
            const t = typeof c === 'string' ? c : (Array.isArray(c) ? (c.find(x => x.type === 'text') || {}).text : '');
            if (t && !t.startsWith('<')) title = t.replace(/\s+/g, ' ').slice(0, 70);
          }
        }
      } catch { }
    }
    // helper agents working right now
    let helpers = 0;
    try {
      const sd = path.join(file.dir, file.id, 'subagents');
      for (const n of fs.readdirSync(sd)) if (n.endsWith('.jsonl') && now - fs.statSync(path.join(sd, n)).mtimeMs < 60000) helpers++;
    } catch { }
    const age = now - file.mtime;
    const project = cwd ? path.basename(cwd) : '';
    // latest hook event for this project after the last write tells us if it finished or needs you
    const evt = events.find(e => e.source === 'Claude Code' && (e.session ? e.session === file.id : project && e.title && e.title.includes(`(${project})`)));
    const evtTs = evt ? Date.parse(evt.ts) : 0;
    let status = 'idle';
    if (age < 45000 || helpers > 0) status = 'working';
    else if (evt && evtTs >= file.mtime - 20000 && evt.kind === 'alert') status = 'needs_you';
    else if (age < 15 * 60000) status = 'finished';
    const snippet = (lastText || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`#>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
    agents.push({
      id: file.id, title: title || project || 'Claude session', project, cwd,
      business: bizFor(title + ' ' + prompt, cwd), status, helpers,
      lastAction: lastTool ? lastTool.label : (snippet ? 'Replied' : ''),
      lastText: snippet, updated: file.mtime, activity: tools10,
      app: entry === 'cli' ? 'Terminal' : 'Claude app',
    });
  }
  agentCache = { at: Date.now(), data: { agents, buckets } };
  return agentCache.data;
}

// ---------- scheduled agents ----------
function cronField(spec, min, max) {
  const out = new Set();
  for (const part of spec.split(',')) {
    let [range, step] = part.split('/'); step = +step || 1;
    let [a, b] = range === '*' ? [min, max] : range.split('-').map(Number);
    if (b === undefined) b = range === '*' ? max : a;
    for (let i = a; i <= b; i += step) out.add(i);
  }
  return out;
}
function nextRun(cron, from = new Date()) {
  const [mi, h, dom, mon, dow] = cron.trim().split(/\s+/);
  const M = cronField(mi, 0, 59), H = cronField(h, 0, 23), D = cronField(dom, 1, 31), MO = cronField(mon, 1, 12), W = cronField(dow, 0, 6);
  const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  for (let i = 0; i < 60 * 24 * 40; i++) {
    if (MO.has(d.getMonth() + 1) && D.has(d.getDate()) && W.has(d.getDay()) && H.has(d.getHours()) && M.has(d.getMinutes())) return d.getTime();
    d.setMinutes(d.getMinutes() + 1);
  }
  return null;
}
function getSchedule() {
  const s = readJson(SCHEDULE, { agents: [] });
  return (s.agents || []).map(a => ({ ...a, next: nextRun(a.cron) })).sort((a, b) => (a.next || 9e15) - (b.next || 9e15));
}

// ---------- Claude hand off for a task ----------
function taskPrompt(t) {
  const lines = [
    `Help me with my ${t.business} task ${t.id}: ${t.title}`,
    '',
    `Details: ${t.details || 'none'}`,
    t.why ? `Why it matters: ${t.why}` : '',
    t.due ? `Due: ${t.due}` : '',
    '',
    'First tell me in a few lines what you can do yourself and what only I can do (payments, passwords, signatures, legal decisions stay mine). Then start on your part.',
    `When the task is finished, set ${t.id} to done in ${TASKS} (add "done_on") and run: node "${path.join(ROOT, 'make-report.mjs')}"`,
  ].filter(x => x !== '');
  return lines.join('\n').slice(0, 4500);
}

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function serveFile(res, base, rel) {
  const f = path.normalize(path.join(base, rel));
  if (!f.startsWith(base + path.sep)) return send(res, 403, 'no', 'text/plain');
  fs.readFile(f, (err, buf) => err ? send(res, 404, 'not found', 'text/plain') : send(res, 200, buf, MIME[path.extname(f)] || 'application/octet-stream'));
}
function readBody(req) {
  return new Promise(resolve => { let s = ''; req.on('data', c => { s += c; if (s.length > 1e5) req.destroy(); }); req.on('end', () => resolve(parse(s) || {})); });
}

const server = http.createServer(async (req, res) => {
  // Only this machine, only our own host name (blocks DNS rebinding and other web pages).
  const host = req.headers.host || '';
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return send(res, 403, 'no', 'text/plain');
  const url = new URL(req.url, `http://${host}`);
  const p = url.pathname;

  if (req.method === 'GET') {
    if (p === '/' || p === '/index.html') return serveFile(res, path.join(ROOT, 'ui'), 'index.html');
    if (p.startsWith('/ui/')) return serveFile(res, path.join(ROOT, 'ui'), p.slice(4));
    if (p.startsWith('/vendor/three/')) return serveFile(res, path.join(ROOT, 'node_modules', 'three'), p.slice('/vendor/three/'.length));
    if (p === '/api/state') {
      const tasks = getTasks();
      const { agents, buckets } = getAgents();
      return send(res, 200, { now: Date.now(), today: today(), tasks, businesses: CONFIG.businesses.map(({ key, name, color }) => ({ key, name, color })), events: getEvents(120), agents, buckets, schedule: getSchedule() });
    }
    return send(res, 404, 'not found', 'text/plain');
  }

  if (req.method === 'POST') {
    // A custom header forces a CORS preflight, which we never approve, so other sites cannot post here.
    if (req.headers['x-ba'] !== '1') return send(res, 403, { error: 'forbidden' });
    const body = await readBody(req);
    const tasksDoc = () => readJson(TASKS, { tasks: [] });

    if (p === '/api/task/done' || p === '/api/task/reopen') {
      const doc = tasksDoc();
      const t = (doc.tasks || []).find(x => x.id === body.id);
      if (!t) return send(res, 404, { error: 'no such task' });
      if (p.endsWith('done')) { t.status = 'done'; t.done_on = today(); }
      else { t.status = 'open'; delete t.done_on; }
      writeJson(TASKS, doc);
      spawn(process.execPath, [path.join(ROOT, 'make-report.mjs')], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
      appendEvent('done', p.endsWith('done') ? `Task done: ${t.id}` : `Task reopened: ${t.id}`, t.title, 'You');
      return send(res, 200, { ok: true });
    }
    if (p === '/api/task/claude') {
      const t = getTasks().find(x => x.id === body.id);
      if (!t) return send(res, 404, { error: 'no such task' });
      const prompt = taskPrompt(t);
      const folder = CONFIG.businesses.find(b => b.key === t.business)?.folder || ROOT;
      const q = encodeURIComponent(prompt);
      const link = body.where === 'terminal'
        ? `claude-cli://open?cwd=${encodeURIComponent(folder)}&q=${q}`
        : `claude://code/new?q=${q}&folder=${encodeURIComponent(folder)}`;
      openUrl(link);
      appendEvent('info', `Opened Claude for ${t.id}`, t.title, 'You');
      return send(res, 200, { ok: true, folder });
    }
    if (p === '/api/open') {
      const map = {
        report: path.join(ROOT, 'report.html'),
        calendar: CONFIG.calendarUrl,
        folder: ROOT,
        claude: 'claude://code/new',
      };
      const target = map[body.what];
      if (!target) return send(res, 400, { error: 'unknown' });
      if (body.what === 'report') spawn(process.execPath, [path.join(ROOT, 'make-report.mjs')], { cwd: ROOT, stdio: 'ignore', windowsHide: true }).on('exit', () => openUrl(target));
      else openUrl(target);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/events/clear') {
      if (fs.existsSync(EVENTS)) fs.renameSync(EVENTS, path.join(ROOT, `events.archive-${Date.now()}.jsonl`));
      fs.writeFileSync(EVENTS, '', 'utf8');
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'not found' });
  }
  send(res, 405, 'no', 'text/plain');
});

const OPEN = process.argv.includes('--open');
server.on('error', e => { if (e.code !== 'EADDRINUSE') throw e; console.log(`Port ${PORT} is in use, so the assistant is probably already running.`); if (OPEN) openScreen(); });
server.listen(PORT, '127.0.0.1', () => { console.log(`Business Assistant on http://127.0.0.1:${PORT}`); if (OPEN) openScreen(); });
