// Business Assistant desktop screen
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BIZ = { Assistant: 'var(--assistant)', Other: 'var(--other)' };
const STATUS = { working: ['Working', 'var(--working)'], needs_you: ['Needs you', 'var(--needs)'], finished: ['Just finished', 'var(--finished)'], idle: ['Idle', 'var(--idle)'] };
const FOCUS = [
  { key: 'now', name: 'Do now', sub: 'Blocks revenue, launch or compliance', c: '#ff7a90' },
  { key: 'next', name: 'Next', sub: 'Important, not blocking', c: '#7c9cff' },
  { key: 'later', name: 'Later', sub: 'Nice to have', c: '#6b7488' },
];
const KINDS = { all: 'All', claude: 'Claude', alert: 'Needs you', done: 'Done', info: 'Info' };
const KIND_ICON = { done: ['+', 'var(--finished)'], alert: ['!', 'var(--needs)'], info: ['i', 'var(--accent)'], reminder: ['R', 'var(--reminder)'], whatsapp: ['W', '#25d366'] };

const store = (() => { try { return window.localStorage; } catch { return null; } })();
const pref = (k, d) => { try { return store?.getItem('ba.' + k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { store?.setItem('ba.' + k, v); } catch { } };

let S = null;                       // last state from the server
let view = pref('view', 'tasks');
let bizFilter = pref('biz', 'All');
let kindFilter = 'all';
let query = '';
let openTaskId = null;
let scene = null;
let seenEvents = Number(pref('seen', '0'));

// ---------- time helpers ----------
const DAY = 86400000;
const dateOnly = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function dueInfo(t) {
  if (!t.due) return { text: 'No date', cls: '' };
  const days = Math.round((dateOnly(t.due) - dateOnly(S.today)) / DAY);
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} late`, cls: 'late', days };
  if (days === 0) return { text: 'Due today', cls: 'late', days };
  if (days === 1) return { text: 'Tomorrow', cls: 'soon', days };
  if (days <= 3) return { text: fmtDate(dateOnly(t.due)), cls: 'soon', days };
  return { text: fmtDate(dateOnly(t.due)), cls: '', days };
}
function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m ago`;
}
function until(ms) {
  const m = Math.round((ms - Date.now()) / 60000);
  if (m < 60) return `in ${m}m`;
  if (m < 60 * 24) return `in ${Math.floor(m / 60)}h ${m % 60}m`;
  const d = new Date(ms);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ---------- api ----------
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BA': '1' }, body: JSON.stringify(body || {}) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3500);
}

// ---------- tabs ----------
function setView(v) {
  view = v; setPref('view', v);
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => (s.hidden = s.id !== 'view-' + v));
  if (v === 'agents') ensureScene();
  if (v === 'tasks' && S) ensureMini();
  if (v === 'activity' && S) { seenEvents = S.events.length ? Date.parse(S.events[0].ts) : 0; setPref('seen', seenEvents); renderBadge(); }
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => post('/api/open', { what: b.dataset.open }).catch(e => toast('Could not open: ' + e.message))));

// ---------- stats ----------
function renderStats() {
  const open = S.tasks.filter(t => t.status === 'open');
  const now = open.filter(t => t.focus === 'now').length;
  const week = open.filter(t => t.due && dueInfo(t).days >= 0 && dueInfo(t).days <= 7).length;
  const late = open.filter(t => t.due && dueInfo(t).days < 0).length;
  const done = S.tasks.filter(t => t.status === 'done').length;
  const working = S.agents.filter(a => a.status === 'working').length;
  const needs = S.agents.filter(a => a.status === 'needs_you').length;
  const cards = [
    [open.length, 'Open tasks', 'var(--accent)'],
    [now, 'Do now', '#ff7a90'],
    [week, 'Due in 7 days', 'var(--needs)'],
    [late, 'Late', 'var(--late)'],
    [done, 'Done', 'var(--finished)'],
    [working + (needs ? ` / ${needs}` : ''), needs ? 'Agents working / need you' : 'Agents working', 'var(--working)', working > 0],
  ];
  $('#stats').innerHTML = cards.map(([n, l, c, p]) => `<div class="stat${p ? ' pulse' : ''}" style="--c:${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
}

// ---------- tasks ----------
function renderChips() {
  const open = S.tasks.filter(t => t.status === 'open');
  const list = ['All', ...S.businesses.map(b => b.key)];
  if (!list.includes(bizFilter)) bizFilter = 'All';
  $('#bizChips').innerHTML = list.map(b => {
    const n = b === 'All' ? open.length : open.filter(t => t.business === b).length;
    return `<button class="chip${bizFilter === b ? ' active' : ''}" data-biz="${esc(b)}" style="--c:${BIZ[b] || 'var(--accent)'}">${b === 'All' ? '' : '<i></i>'}${b === 'All' ? 'All businesses' : esc(b)} <span class="ct">${n}</span></button>`;
  }).join('');
  $('#bizChips').querySelectorAll('.chip').forEach(c => c.onclick = () => { bizFilter = c.dataset.biz; setPref('biz', bizFilter); renderTasks(); });
}
function matches(t) {
  if (bizFilter !== 'All' && t.business !== bizFilter) return false;
  if (!query) return true;
  return [t.id, t.title, t.details, t.why, t.business].join(' ').toLowerCase().includes(query);
}
function card(t) {
  const d = dueInfo(t);
  return `<button class="card" data-task="${esc(t.id)}" style="--c:${BIZ[t.business] || 'var(--other)'}">
    <div class="card-top"><span class="pill">${esc(t.business)}</span><span class="id">${esc(t.id)}</span><span class="due ${d.cls}">${d.text}</span></div>
    <div class="card-title">${esc(t.title)}</div>
    ${t.why ? `<div class="card-why">${esc(t.why)}</div>` : ''}
    <span class="go">Open in Claude</span>
  </button>`;
}
function renderTasks() {
  renderChips();
  const open = S.tasks.filter(t => t.status === 'open' && matches(t));
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
  $('#board').innerHTML = FOCUS.map(f => {
    const items = open.filter(t => (t.focus || 'next') === f.key).sort(byDue);
    return `<div class="col ${f.key}" style="--c:${f.c}">
      <div class="col-head"><div class="col-title"><i></i>${f.name}<span class="ct">${items.length}</span></div><div class="col-sub">${f.sub}</div></div>
      <div class="col-body">${items.map(card).join('') || '<div class="empty">Nothing here</div>'}</div>
    </div>`;
  }).join('');
  const done = S.tasks.filter(t => t.status === 'done').sort((a, b) => (b.done_on || '').localeCompare(a.done_on || ''));
  $('#doneCount').textContent = done.length;
  $('#doneList').innerHTML = done.map(t => `<div class="done-row" data-task="${esc(t.id)}"><span class="id">${esc(t.id)}</span><s>${esc(t.title)}</s><span>${t.done_on ? fmtDate(dateOnly(t.done_on)) : ''}</span></div>`).join('') || '<div class="empty">No finished tasks yet</div>';
  document.querySelectorAll('[data-task]').forEach(el => el.onclick = () => openTask(el.dataset.task));
}
$('#search').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); renderTasks(); });

// ---------- task drawer ----------
function openTask(id) {
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  openTaskId = id;
  const d = dueInfo(t);
  const isDone = t.status === 'done';
  const dr = $('#drawer');
  dr.innerHTML = `
    <div class="dr-top" style="--c:${BIZ[t.business] || 'var(--other)'}"><span class="pill">${esc(t.business)}</span><span class="id">${esc(t.id)}</span>${isDone ? '<span style="color:var(--finished)">Done</span>' : `<span class="due ${d.cls}">${d.text}</span>`}<button class="dr-close" aria-label="Close">x</button></div>
    <h2>${esc(t.title)}</h2>
    <div class="meta">
      <div><small>Due</small><b>${t.due ? fmtDate(dateOnly(t.due)) : 'None'}</b></div>
      <div><small>Focus</small><b>${esc(({ now: 'Do now', next: 'Next', later: 'Later' })[t.focus] || t.focus || '')}</b></div>
      <div><small>Priority</small><b>${esc(t.priority || '')}</b></div>
      <div><small>Status</small><b>${esc(t.status)}</b></div>
    </div>
    ${t.why ? `<h5>Why it matters</h5><p class="why">${esc(t.why)}</p>` : ''}
    <h5>Details</h5><p>${esc(t.details || 'No details yet.')}</p>
    <div class="dr-actions">
      ${isDone ? '' : `<button class="btn primary" data-act="claude">Work on this in Claude</button>
      <div class="dr-note">Opens a new chat in the Claude app's Code tab with this task already typed in. Check it, then press Enter.</div>`}
      <div class="dr-row">
        ${isDone ? '' : '<button class="btn" data-act="terminal">Open in terminal</button>'}
        <button class="btn" data-act="copy">Copy task</button>
        ${isDone ? '<button class="btn" data-act="reopen">Reopen</button>' : '<button class="btn good" data-act="done">Mark done</button>'}
      </div>
    </div>`;
  dr.querySelector('.dr-close').onclick = closeTask;
  dr.querySelectorAll('[data-act]').forEach(b => b.onclick = () => taskAction(t, b.dataset.act));
  dr.classList.add('open'); dr.setAttribute('aria-hidden', 'false'); $('#scrim').hidden = false;
}
function closeTask() {
  openTaskId = null;
  $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').hidden = true;
}
$('#scrim').onclick = closeTask;
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeTask(); $('#tip').hidden = true; } });
async function taskAction(t, act) {
  try {
    if (act === 'claude' || act === 'terminal') {
      await post('/api/task/claude', { id: t.id, where: act === 'terminal' ? 'terminal' : 'app' });
      toast(act === 'terminal' ? 'Opening Claude in a terminal window' : 'Opening Claude. Confirm the folder if it asks, then press Enter.');
    } else if (act === 'done' || act === 'reopen') {
      await post('/api/task/' + act, { id: t.id });
      toast(act === 'done' ? `${t.id} marked done` : `${t.id} reopened`);
      closeTask(); await refresh();
    } else if (act === 'copy') {
      await navigator.clipboard.writeText(`${t.id} (${t.business}): ${t.title}\n${t.details || ''}`);
      toast('Copied');
    }
  } catch (e) { toast('Something went wrong: ' + e.message); }
}

// ---------- agents side panel ----------
function renderAgents() {
  const list = S.agents;
  const working = list.filter(a => a.status === 'working').length;
  $('#agentCount').textContent = list.length ? `${working} working, ${list.length} today` : '';
  $('#agentList').innerHTML = list.length ? list.map(a => {
    const [label, c] = STATUS[a.status];
    return `<div class="agent ${a.status}" data-agent="${esc(a.id)}">
      <div class="agent-top"><i class="dot" style="--c:${c}"></i><span class="agent-name" title="${esc(a.title)}">${esc(a.title)}</span><span class="agent-age">${ago(a.updated)}</span></div>
      <div class="agent-act">${esc(a.status === 'needs_you' ? 'Waiting for your answer' : (a.lastAction || label))}</div>
      <div class="agent-meta"><span class="pill" style="--c:${BIZ[a.business]}">${esc(a.business)}</span><span>${esc(label)}</span>${a.helpers ? `<span>${a.helpers} helper${a.helpers > 1 ? 's' : ''}</span>` : ''}<span>${esc(a.app)}</span></div>
    </div>`;
  }).join('') : '<div class="empty">No Claude sessions in the last 8 hours</div>';
  document.querySelectorAll('[data-agent]').forEach(el => el.onclick = () => scene?.focusAgent(el.dataset.agent));

  $('#schedList').innerHTML = S.schedule.map(s => {
    const soon = s.next && s.next - Date.now() < 3 * 3600000;
    return `<div class="sched${soon ? ' soon' : ''}" style="--c:${BIZ[s.business] || 'var(--accent)'}"><i></i><span class="nm">${esc(s.name)}</span><span class="nx">${s.next ? until(s.next) : ''}</span></div>`;
  }).join('');

  const b = S.buckets, max = Math.max(1, ...b);
  $('#spark').innerHTML = b.map((v, i) => `<span style="height:${Math.round((v / max) * 100)}%" title="${v} steps, ${(23 - i) * 5} to ${(24 - i) * 5} min ago"></span>`).join('');
  if (!$('#sparkCap')) $('#spark').insertAdjacentHTML('afterend', '<div class="spark-cap" id="sparkCap"><span>2 hours ago</span><span>now</span></div>');
}

// ---------- activity ----------
function evKind(e) { return e.source === 'Claude Code' ? 'claude' : e.kind; }
function renderFeed() {
  const counts = { all: S.events.length };
  S.events.forEach(e => { const k = evKind(e); counts[k] = (counts[k] || 0) + 1; if (e.kind === 'alert' && k !== 'alert') counts.alert = (counts.alert || 0) + 1; });
  $('#kindChips').innerHTML = Object.entries(KINDS).map(([k, l]) => `<button class="chip${kindFilter === k ? ' active' : ''}" data-kind="${k}">${l} <span class="ct">${counts[k] || 0}</span></button>`).join('');
  $('#kindChips').querySelectorAll('.chip').forEach(c => c.onclick = () => { kindFilter = c.dataset.kind; renderFeed(); });
  const evs = S.events.filter(e => kindFilter === 'all' || evKind(e) === kindFilter || (kindFilter === 'alert' && e.kind === 'alert'));
  let html = '', lastDay = '';
  for (const e of evs) {
    const day = e.ts.slice(0, 10);
    if (day !== lastDay) {
      lastDay = day;
      const label = day === S.today ? 'Today' : dateOnly(day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
      html += `<div class="day">${label}</div>`;
    }
    const [ic, c] = KIND_ICON[e.kind] || KIND_ICON.info;
    const tm = new Date(e.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    html += `<div class="ev" style="--c:${c}"><span class="t">${tm}</span><span class="ic">${ic}</span><div><div class="tt">${esc(e.title)}<span class="src">${esc(e.source || '')}</span></div>${e.message ? `<div class="m">${esc(e.message)}</div>` : ''}</div></div>`;
  }
  $('#feed').innerHTML = html || '<div class="empty">No activity yet</div>';
}
$('#clearFeed').onclick = async () => { if (!confirm('Archive the activity feed and start a clean one?')) return; await post('/api/events/clear'); refresh(); };
function renderBadge() {
  if (!S) return;
  const n = S.events.filter(e => Date.parse(e.ts) > seenEvents).length;
  const b = $('#newBadge'); b.hidden = !n || view === 'activity'; b.textContent = n;
}

// ---------- 3D ----------
// Only a failure to start WebGL shows the "3D is not available" note.
// A problem while updating is logged and the map keeps running.
function safeUpdate(sc) { if (!sc || !S) return; try { sc.update(S); } catch (e) { console.error('3D update', e); } }
async function ensureScene() {
  if (!S || scene || ensureScene.loading) return;
  ensureScene.loading = true;
  try {
    const mod = await import('/ui/scene.js');
    scene = mod.createScene($('#stage'), $('#labels'), {
      onTask: id => openTask(id),
      onAgent: (a, x, y) => showTip(a, x, y),
      onEmpty: () => ($('#tip').hidden = true),
    }, { businesses: S.businesses });
    window.__baScene = scene;
  } catch (e) {
    console.error(e); $('#nogl').hidden = false; return;
  }
  safeUpdate(scene);
}

// small 3D preview on the Tasks page
let mini = null;
async function ensureMini() {
  if (mini || ensureMini.loading || !$('#miniStage').offsetParent) return;
  ensureMini.loading = true;
  try {
    const mod = await import('/ui/scene.js');
    mini = mod.createScene($('#miniStage'), $('#miniLabels'), {
      onTask: id => openTask(id),
      onAgent: a => openMap(a.id),
      onEmpty: () => openMap(),
    }, { compact: true, businesses: S.businesses });
  } catch (e) {
    console.error(e); $('#miniStage').innerHTML = '<div class="empty">3D preview is not available here</div>'; return;
  }
  safeUpdate(mini);
}
function openMap(agentId) {
  setView('agents');
  if (agentId) setTimeout(() => scene?.focusAgent(agentId), 700);
}
$('#openMap').onclick = () => openMap();
function renderMini() {
  const active = S.agents.filter(a => a.status !== 'idle');
  const working = S.agents.filter(a => a.status === 'working').length;
  $('#miniCount').textContent = working ? `${working} working` : '';
  $('#miniList').innerHTML = active.slice(0, 5).map(a => {
    const [label, c] = STATUS[a.status];
    return `<div class="mini-agent ${a.status}" data-mini="${esc(a.id)}"><i class="dot" style="--c:${c}"></i><b title="${esc(a.title)}">${esc(a.title)}</b><span>${esc(a.status === 'needs_you' ? 'Waiting for your answer' : (a.lastAction || label))}</span></div>`;
  }).join('') || '<div class="empty">No agent is working right now</div>';
  document.querySelectorAll('[data-mini]').forEach(el => el.onclick = () => openMap(el.dataset.mini));
  const n = S.schedule[0];
  $('#miniNext').innerHTML = n && n.next ? `Next scheduled: <b>${esc(n.name)}</b> ${until(n.next)}` : '';
}
function showTip(a, x, y) {
  const tip = $('#tip'), [label, c] = STATUS[a.status];
  tip.innerHTML = `<h4>${esc(a.title)}</h4>
    <div class="row"><i class="dot" style="--c:${c}"></i> ${label}, updated ${ago(a.updated)}</div>
    <div class="row">Business: <span style="color:${BIZ[a.business]}">${esc(a.business)}</span>   Folder: ${esc(a.project || 'none')}</div>
    ${a.lastAction ? `<div class="row">Last step: ${esc(a.lastAction)}</div>` : ''}
    ${a.lastText ? `<div class="row" style="color:var(--text)">${esc(a.lastText)}</div>` : ''}`;
  const st = $('#stage').getBoundingClientRect();
  tip.style.left = Math.min(Math.max(8, x - st.left + 14), st.width - 300) + 'px';
  tip.style.top = Math.min(Math.max(8, y - st.top + 14), st.height - 200) + 'px';
  tip.hidden = false;
}

// ---------- loop ----------
function renderClock() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + '   ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
let lastSig = '';
async function refresh() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    S = await r.json();
    S.businesses.forEach(b => (BIZ[b.key] = b.color));
  } catch { $('#clock').textContent = 'Server not running. Start it with launch-dashboard.vbs or npm start.'; return; }
  renderClock(); renderStats(); renderAgents(); renderMini(); renderBadge();
  const sig = JSON.stringify([S.tasks.map(t => t.id + t.status + t.focus + t.due + t.title), S.events.length && S.events[0].ts]);
  if (sig !== lastSig) { lastSig = sig; renderTasks(); renderFeed(); if (openTaskId) openTask(openTaskId); }
  if (view === 'agents') ensureScene();
  safeUpdate(scene);
  if (view === 'tasks') ensureMini();
  safeUpdate(mini);
}

setView(view);
refresh();
setInterval(refresh, 3000);
setInterval(renderClock, 20000);
