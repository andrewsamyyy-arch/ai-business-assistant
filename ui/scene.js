// 3D live agent map: assistant core in the middle, one planet per business,
// small moons for Do now tasks, and a glowing satellite for every Claude session.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_COLORS = { working: 0x3ee0ff, needs_you: 0xffb547, finished: 0x4ade80, idle: 0x6b7488 };
const STATUS_TEXT = { working: 'Working', needs_you: 'Needs you', finished: 'Just finished', idle: 'Idle' };
const ORBIT = 7.2;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createScene(container, labelLayer, cb, opts = {}) {
  const compact = !!opts.compact; // small preview on the Tasks page
  // One planet per business in config.json, spread evenly around the core.
  const list = opts.businesses || [];
  const PLANETS = list.map((b, i) => ({ key: b.key, color: b.color, angle: Math.PI / 2 + (i * 2 * Math.PI) / list.length }));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070a11, 0.018);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
  if (compact) camera.position.set(0, 9.5, 14.5); else camera.position.set(0, 12, 21);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.autoRotate = true; controls.autoRotateSpeed = 0.35;
  controls.minDistance = 7; controls.maxDistance = 42; controls.maxPolarAngle = Math.PI * 0.47;
  controls.enablePan = false;
  if (compact) { controls.enableZoom = false; controls.autoRotateSpeed = 0.6; }
  let idleTimer; controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(idleTimer); });
  controls.addEventListener('end', () => { idleTimer = setTimeout(() => (controls.autoRotate = true), 8000); });

  scene.add(new THREE.AmbientLight(0x8fa4ff, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(6, 12, 8); scene.add(key);
  const coreLight = new THREE.PointLight(0x39d0b8, 30, 30, 1.6); scene.add(coreLight);

  const GLOW = glowTexture();
  const glow = (color, size, opacity = 0.8) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size); return s;
  };

  // stars
  {
    const n = 1600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 60 + Math.random() * 90, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.8 - 10; pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fb2ff, size: 0.22, transparent: true, opacity: 0.7, fog: false })));
  }
  // floor grid
  {
    const grid = new THREE.PolarGridHelper(15, 24, 7, 96, 0x2b3a5f, 0x1a2440);
    grid.position.y = -1.6; grid.material.transparent = true; grid.material.opacity = 0.55; scene.add(grid);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(15, 96), new THREE.MeshBasicMaterial({ color: 0x0d1530, transparent: true, opacity: 0.55 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = -1.62; scene.add(disc);
  }

  // core
  const core = new THREE.Group(); scene.add(core);
  const coreBall = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 48), new THREE.MeshStandardMaterial({ color: 0x0d3b36, emissive: 0x39d0b8, emissiveIntensity: 1.4, roughness: 0.3 }));
  const coreCage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshBasicMaterial({ color: 0x7c9cff, wireframe: true, transparent: true, opacity: 0.45 }));
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.025, 8, 128), new THREE.MeshBasicMaterial({ color: 0x39d0b8, transparent: true, opacity: 0.6 }));
  coreRing.rotation.x = Math.PI / 2.3;
  const coreRing2 = coreRing.clone(); coreRing2.rotation.set(Math.PI / 1.7, 0.6, 0);
  core.add(coreBall, coreCage, coreRing, coreRing2, glow(0x39d0b8, 7, 0.55));

  // labels
  const labels = new Map();
  function label(id, cls) {
    let el = labels.get(id);
    if (!el) { el = document.createElement('div'); el.className = 'lbl ' + cls; labelLayer.appendChild(el); labels.set(id, el); }
    return el;
  }
  function dropLabel(id) { const el = labels.get(id); if (el) { el.remove(); labels.delete(id); } }
  if (!compact) label('core', 'core').innerHTML = '<b>Assistant core</b><small>you and Claude</small>';

  // business planets
  const planets = {};
  for (const p of PLANETS) {
    const color = new THREE.Color(p.color).getHex();
    const g = new THREE.Group();
    g.position.set(Math.cos(p.angle) * ORBIT, 0, Math.sin(p.angle) * ORBIT);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.25 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5 }));
    ring.rotation.x = Math.PI / 2.4;
    const halo = glow(color, 4.5, 0.45);
    g.add(ball, ring, halo);
    scene.add(g);
    // link to core
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), g.position.clone()]);
    const line = new THREE.Line(lg, new THREE.LineDashedMaterial({ color, dashSize: 0.3, gapSize: 0.25, transparent: true, opacity: 0.45 }));
    line.computeLineDistances(); scene.add(line);
    planets[p.key] = { group: g, ball, ring, halo, size: 1, moons: new Map(), base: g.position.clone(), phase: Math.random() * 6 };
  }

  // agents
  const agents = new Map();
  const agentGeo = new THREE.OctahedronGeometry(0.34, 0);
  const pulseGeo = new THREE.SphereGeometry(0.08, 12, 12);
  function anchorFor(biz) { return planets[biz] ? planets[biz] : null; }
  function addAgent(a, index) {
    const color = STATUS_COLORS[a.status];
    const mesh = new THREE.Mesh(agentGeo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.4, flatShading: true }));
    const halo = glow(color, 2.2, 0.7);
    const g = new THREE.Group(); g.add(mesh, halo); scene.add(g);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 }));
    scene.add(line);
    const pulses = [0, 1, 2].map(() => { const m = new THREE.Mesh(pulseGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })); scene.add(m); return m; });
    mesh.userData = { kind: 'agent', id: a.id };
    const hit = new THREE.Mesh(hitGeo, hitMat); hit.scale.setScalar(1.4); hit.userData = mesh.userData; g.add(hit);
    const rec = { data: a, group: g, mesh, hit, halo, line, pulses, phase: index * 1.9 + Math.random(), tilt: 0.25 + Math.random() * 0.5, speed: 0.25 + Math.random() * 0.15 };
    agents.set(a.id, rec);
    return rec;
  }
  function setAgentColor(rec, status) {
    const c = STATUS_COLORS[status];
    rec.mesh.material.color.setHex(c); rec.mesh.material.emissive.setHex(c);
    rec.halo.material.color.setHex(c); rec.line.material.color.setHex(c);
    rec.pulses.forEach(p => p.material.color.setHex(c));
  }
  function removeAgent(id) {
    const r = agents.get(id); if (!r) return;
    scene.remove(r.group, r.line, ...r.pulses); r.mesh.material.dispose(); r.line.geometry.dispose();
    agents.delete(id); dropLabel('a:' + id);
  }

  // task moons (Do now tasks)
  const moonGeo = new THREE.SphereGeometry(0.16, 16, 16);
  const hitGeo = new THREE.SphereGeometry(0.5, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const taskTitles = new Map();
  function syncMoons(tasks) {
    for (const p of PLANETS) {
      const P = planets[p.key];
      const list = tasks.filter(t => t.status === 'open' && t.focus === 'now' && t.business === p.key);
      const ids = new Set(list.map(t => t.id));
      for (const [id, m] of P.moons) if (!ids.has(id)) { P.group.remove(m.mesh); P.moons.delete(id); }
      list.forEach((t, i) => {
        let m = P.moons.get(t.id);
        if (!m) {
          const mesh = new THREE.Mesh(moonGeo, new THREE.MeshStandardMaterial({ color: 0xff7a90, emissive: 0xff4d6d, emissiveIntensity: 0.9, roughness: 0.3 }));
          mesh.userData = { kind: 'task', id: t.id };
          const hit = new THREE.Mesh(hitGeo, hitMat); hit.userData = mesh.userData; mesh.add(hit);
          P.group.add(mesh); m = { mesh, hit }; P.moons.set(t.id, m);
        }
        m.i = i; m.n = list.length; taskTitles.set(t.id, t.id + ': ' + t.title);
      });
    }
  }

  // picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let downAt = null, hovered = null;
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [];
    agents.forEach(a => targets.push(a.hit));
    Object.values(planets).forEach(P => P.moons.forEach(m => targets.push(m.hit)));
    const hit = ray.intersectObjects(targets, false)[0];
    return hit ? hit.object.userData : null;
  }
  renderer.domElement.addEventListener('pointerdown', e => (downAt = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const h = pick(e);
    if (!h) return cb.onEmpty();
    if (h.kind === 'task') cb.onTask(h.id);
    if (h.kind === 'agent') { const a = agents.get(h.id); if (a) cb.onAgent(a.data, e.clientX, e.clientY); }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    const h = pick(e); hovered = h;
    renderer.domElement.style.cursor = h ? 'pointer' : 'grab';
    renderer.domElement.title = h ? (h.kind === 'task' ? (taskTitles.get(h.id) || '') + '  (click to open)' : (agents.get(h.id)?.data.title || '') + '  (click for details)') : '';
  });

  // sizing
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container); resize();

  // per frame
  const v = new THREE.Vector3();
  function place(id, worldPos, yOffset = 0) {
    const el = labels.get(id); if (!el) return;
    v.copy(worldPos); v.y += yOffset; v.project(camera);
    if (v.z > 1) { el.style.display = 'none'; return; }
    el.style.display = '';
    const x = (v.x * 0.5 + 0.5) * container.clientWidth, y = (-v.y * 0.5 + 0.5) * container.clientHeight;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }
  let focusId = null;
  const clock = new THREE.Clock();
  let ot = 0; // orbit time, pauses while the mouse is on a moon or agent
  const corePos = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    if (!container.offsetParent) return; // tab hidden
    const dt = Math.min(clock.getDelta(), 0.1); const t = clock.elapsedTime;
    if (!hovered) ot += dt;
    controls.autoRotateSpeed = hovered ? 0 : (compact ? 0.6 : 0.35);
    controls.update();
    coreCage.rotation.y = t * 0.25; coreCage.rotation.x = t * 0.12;
    coreRing.rotation.z = t * 0.4; coreRing2.rotation.z = -t * 0.3;
    const working = [...agents.values()].some(a => a.data.status === 'working');
    coreBall.material.emissiveIntensity = 1.2 + Math.sin(t * (working ? 4 : 1.5)) * 0.35;
    place('core', corePos, 2.6);

    for (const p of PLANETS) {
      const P = planets[p.key];
      P.group.position.y = P.base.y + Math.sin(ot * 0.8 + P.phase) * 0.25;
      P.ball.rotation.y = t * 0.2; P.ring.rotation.z = t * 0.3;
      P.moons.forEach(m => {
        const a = ot * 0.5 + (m.i / m.n) * Math.PI * 2;
        const r = P.size + 0.9;
        m.mesh.position.set(Math.cos(a) * r, Math.sin(a * 1.3) * 0.25, Math.sin(a) * r);
      });
      place('p:' + p.key, P.group.position, P.size + 1.0);
    }

    let i = 0;
    agents.forEach((rec, id) => {
      const a = rec.data;
      const P = anchorFor(a.business);
      const center = P ? P.group.position : corePos;
      const radius = (P ? P.size : 2.3) + 1.7 + (i % 3) * 0.45;
      const sp = a.status === 'working' ? rec.speed * 2.2 : rec.speed * 0.6;
      const ang = ot * sp + rec.phase;
      rec.group.position.set(center.x + Math.cos(ang) * radius, center.y + 0.9 + Math.sin(ang) * radius * rec.tilt * 0.6, center.z + Math.sin(ang) * radius);
      rec.mesh.rotation.x = t * 1.1; rec.mesh.rotation.y = t * 1.6;
      let k = 0.7;
      if (a.status === 'working') k = 0.75 + Math.sin(t * 5 + rec.phase) * 0.25;
      if (a.status === 'needs_you') k = Math.sin(t * 6) > 0 ? 1 : 0.25;
      if (a.status === 'idle') k = 0.3;
      rec.halo.material.opacity = k; rec.halo.scale.setScalar(1.6 + k * 1.2);
      rec.mesh.material.emissiveIntensity = 0.5 + k;
      // link to the core with data pulses while working
      const pts = rec.line.geometry.attributes.position;
      pts.setXYZ(0, rec.group.position.x, rec.group.position.y, rec.group.position.z); pts.setXYZ(1, 0, 0, 0); pts.needsUpdate = true;
      rec.line.material.opacity = a.status === 'working' ? 0.55 : a.status === 'idle' ? 0.08 : 0.25;
      rec.pulses.forEach((m, j) => {
        m.visible = a.status === 'working';
        if (!m.visible) return;
        const f = (t * 0.6 + j / 3 + rec.phase) % 1;
        m.position.lerpVectors(rec.group.position, corePos, f);
      });
      if (a.status !== 'idle' || focusId === id) place('a:' + id, rec.group.position, 0.5);
      else { const el = labels.get('a:' + id); if (el) el.style.display = 'none'; }
      i++;
    });
    renderer.render(scene, camera);
  }
  frame();

  return {
    // screen point of the first task moon (used for testing clicks)
    moonPoint() {
      for (const P of Object.values(planets)) for (const m of P.moons.values()) {
        m.mesh.getWorldPosition(v); v.project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
      }
      return null;
    },
    update(S) {
      // planets scale with open tasks
      for (const p of PLANETS) {
        const P = planets[p.key];
        const open = S.tasks.filter(t => t.status === 'open' && t.business === p.key);
        const now = open.filter(t => t.focus === 'now').length;
        P.size = Math.min(1.3, 0.6 + open.length * 0.055);
        P.ball.scale.setScalar(P.size); P.ring.scale.setScalar(P.size); P.halo.scale.setScalar(P.size * 4.5);
        label('p:' + p.key, 'planet').innerHTML = `<b style="color:${p.color}">${esc(p.key)}</b><small>${compact ? now + ' do now' : open.length + ' open, ' + now + ' do now'}</small>`;
      }
      syncMoons(S.tasks);
      const ids = new Set(S.agents.map(a => a.id));
      for (const id of [...agents.keys()]) if (!ids.has(id)) removeAgent(id);
      S.agents.forEach((a, idx) => {
        let rec = agents.get(a.id);
        if (!rec) rec = addAgent(a, idx);
        if (rec.data.status !== a.status) setAgentColor(rec, a.status);
        rec.data = a;
        const short = a.title.length > 30 ? a.title.slice(0, 29) + '...' : a.title;
        if (compact) return;
        const el = label('a:' + a.id, 'agent');
        el.style.setProperty('--c', '#' + STATUS_COLORS[a.status].toString(16).padStart(6, '0'));
        el.style.opacity = a.status === 'idle' ? '0.55' : '1';
        el.innerHTML = `<span class="s"></span>${esc(short)}${focusId === a.id ? `<br><small>${esc(STATUS_TEXT[a.status])}: ${esc(a.lastAction || '')}</small>` : ''}`;
      });
    },
    focusAgent(id) {
      const rec = agents.get(id); if (!rec) return;
      focusId = id;
      controls.autoRotate = false; clearTimeout(idleTimer); idleTimer = setTimeout(() => (controls.autoRotate = true), 8000);
      const r = renderer.domElement.getBoundingClientRect();
      v.copy(rec.group.position).project(camera);
      cb.onAgent(rec.data, r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height);
    },
  };
}
