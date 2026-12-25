// Builds report.html from tasks.json. Run: node make-report.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(dir, 'tasks.json'), 'utf8').replace(/^\uFEFF/, ''));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const { businesses } = loadConfig();
const names = Object.fromEntries(businesses.map(b => [b.key, b.name]));
const colors = Object.fromEntries(businesses.map(b => [b.key, b.color]));
const rank = { high: 0, medium: 1, low: 2 };
const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

const open = data.tasks.filter(t => t.status === 'open');
const dropped = data.tasks.filter(t => t.status === 'dropped');
const focusNames = { now: 'Do now: blocks revenue, launch or compliance', next: 'Next: important, not blocking', later: 'Later: nice to have' };
const focusColors = { now: '#c0392b', next: '#b9770e', later: '#7f8c8d' };
const done = data.tasks.filter(t => t.status === 'done');
const overdue = open.filter(t => t.due && t.due < today);

const section = focus => {
  const rows = open.filter(t => (t.focus || 'next') === focus)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || rank[a.priority] - rank[b.priority]);
  if (!rows.length) return '';
  return `<h2 style="border-color:${focusColors[focus]}">${focusNames[focus]} <span class="n">${rows.length} open</span></h2>
  <table><tr><th>ID</th><th>Task</th><th>Business</th><th>Due</th></tr>
  ${rows.map(t => `<tr class="${t.due && t.due < today ? 'late' : ''}"><td>${esc(t.id)}</td><td><b>${esc(t.title)}</b><br><span class="why">Why: ${esc(t.why || '')}</span><br><span class="d">${esc(t.details || '')}</span></td><td style="color:${colors[t.business] || '#555'};font-weight:bold">${esc(names[t.business] || t.business)}</td><td>${esc(t.due || 'No date')}</td></tr>`).join('')}
  </table>`;
};

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pending business tasks</title>
<style>
body{font-family:Segoe UI,Arial,sans-serif;max-width:1000px;margin:30px auto;padding:0 20px;color:#222}
h1{margin-bottom:4px} .sub{color:#666;margin-top:0}
.cards{display:flex;gap:12px;margin:18px 0}
.card{flex:1;border:1px solid #ddd;border-radius:8px;padding:12px}
.card b{font-size:28px;display:block}
h2{border-left:6px solid;padding-left:10px;margin-top:34px} .n{font-size:14px;color:#777;font-weight:normal}
table{border-collapse:collapse;width:100%} th,td{border-bottom:1px solid #eee;padding:8px;text-align:left;vertical-align:top}
th{background:#f6f6f6;font-size:13px} .d{color:#555;font-size:13px}
.why{color:#1d5fa8;font-size:13px} .p{text-transform:uppercase;font-size:12px;font-weight:bold} .high{color:#c0392b} .medium{color:#b9770e} .low{color:#7f8c8d}
tr.late td:last-child{color:#c0392b;font-weight:bold}
@media print{.cards{break-inside:avoid}}
</style></head><body>
<h1>Pending business tasks</h1>
<p class="sub">${esc(Object.values(names).join(', '))}. Built ${today} from tasks.json.</p>
<div class="cards">
<div class="card"><b>${open.length}</b>open tasks</div>
<div class="card"><b style="color:#c0392b">${open.filter(t => t.focus === 'now').length}</b>do now</div>
<div class="card"><b style="color:${overdue.length ? '#c0392b' : '#222'}">${overdue.length}</b>overdue</div>
<div class="card"><b>${done.length}</b>done</div>
</div>
${['now', 'next', 'later'].map(section).join('')}
${dropped.length ? `<h2 style="border-color:#999">Dropped</h2><ul>${dropped.map(t => `<li>${t.id} ${esc(t.title)}: ${esc(t.why || '')}</li>`).join('')}</ul>` : ''}
${done.length ? `<h2 style="border-color:#27ae60">Done</h2><ul>${done.map(t => `<li>${t.id} ${esc(t.title)}</li>`).join('')}</ul>` : ''}
</body></html>`;

fs.writeFileSync(path.join(dir, 'report.html'), html);
console.log(`report.html written: ${open.length} open, ${done.length} done, ${overdue.length} overdue`);
