import * as THREE from 'three';
import { loadAll } from './kit.js';
import { renderer, host, labels } from './stage.js';
import { createMap } from './map.js';
import { createUnitView, createBattleView } from './unit.js';

const panel = document.getElementById('panel'), hint = document.getElementById('hint'), tabs = document.getElementById('tabs');
hint.textContent = '正在读取模型…'; panel.hidden = true;
const ui = { panel, current: null, openUnit: (t) => { views.unit.setSpec(t); open('unit'); } };
await loadAll();
const views = { map: await createMap(ui), unit: await createUnitView(ui), battle: await createBattleView(ui) };
function open(k) { ui.current = k; labels.hidden = k !== 'map'; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.view === k)); hint.textContent = views[k].hint; views[k].enter(); resize(); history.replaceState(null, '', `#${k}`); }
tabs.addEventListener('click', (e) => e.target.dataset.view && open(e.target.dataset.view));

const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase())); addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
let drag = null;
const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointermove', (e) => { if (!drag) return; const v = views[ui.current], dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); if (drag.moved < 5) return; if (v.orbit) v.rig.yaw -= dx * 0.01; else { const k = (v.rig.dist * 0.7) / host.clientHeight; v.rig.pan(-dx * k, -dy * k * 1.3); } });
el.addEventListener('pointerup', (e) => { if (drag && drag.moved < 5) views[ui.current].click?.(new THREE.Vector2((e.clientX / host.clientWidth) * 2 - 1, 1 - (e.clientY / host.clientHeight) * 2)); drag = null; });
el.addEventListener('wheel', (e) => { e.preventDefault(); const r = views[ui.current].rig; r.zoom = THREE.MathUtils.clamp(r.zoom + e.deltaY * 0.0008, 0, 1); }, { passive: false });
function resize() { renderer.setSize(host.clientWidth, host.clientHeight); for (const v of Object.values(views)) { v.rig.camera.aspect = host.clientWidth / host.clientHeight; v.rig.camera.updateProjectionMatrix(); } }
addEventListener('resize', resize);
open(views[location.hash.slice(1)] ? location.hash.slice(1) : 'map');
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; const v = views[ui.current]; v.rig.update(dt, keys); v.tick(dt); renderer.render(v.scene, v.rig.camera); });
window.__sample = { views, renderer };
