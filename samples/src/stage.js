// 画布、灯光和可平移 / 旋转 / 缩放的镜头
import * as THREE from 'three';
export const host = document.getElementById('view'), labels = document.getElementById('labels');
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
host.appendChild(renderer.domElement);

export function makeScene(bg, sunRange, fog) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg); if (fog) scene.fog = new THREE.Fog(bg, ...fog);
  scene.add(new THREE.HemisphereLight(0xf4f7ff, 0xb5a684, 2.6));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  const c = sun.shadow.camera; c.left = c.bottom = -sunRange; c.right = c.top = sunRange; c.near = 1; c.far = sunRange * 6;
  scene.add(sun, sun.target);
  return { scene, aim: (t) => { sun.target.position.copy(t); sun.position.set(t.x - sunRange * 0.9, t.y + sunRange * 1.6, t.z + sunRange * 0.7); } };
}

// near / far：[距离, 俯角]；越近越低
export class Rig {
  constructor({ near, far, fov = 38, bounds, target, zoom = 0.5, yaw = 0, speed = 1 }) { Object.assign(this, { near, far, bounds, zoom, yaw, speed }); this.camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 500); this.target = new THREE.Vector3(...target); this.goal = this.target.clone(); this.z = zoom; }
  update(dt, keys) {
    const k = Math.min(1, dt * 9); this.z += (this.zoom - this.z) * k;
    const dist = this.near[0] * (this.far[0] / this.near[0]) ** this.z, pitch = THREE.MathUtils.degToRad(this.near[1] + (this.far[1] - this.near[1]) * this.z);
    if (keys.has('q')) this.yaw += dt * 1.6; if (keys.has('e')) this.yaw -= dt * 1.6;
    const mx = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), mz = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
    if (mx || mz) this.pan(mx * dt * dist * 0.8, mz * dt * dist * 0.8);
    this.target.lerp(this.goal, k);
    const h = Math.cos(pitch) * dist; this.camera.position.set(this.target.x + Math.sin(this.yaw) * h, this.target.y + Math.sin(pitch) * dist, this.target.z + Math.cos(this.yaw) * h); this.camera.lookAt(this.target);
    this.dist = dist;
  }
  pan(x, z) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), b = this.bounds; this.goal.x = THREE.MathUtils.clamp(this.goal.x + x * c + z * s, b[0], b[2]); this.goal.z = THREE.MathUtils.clamp(this.goal.z - x * s + z * c, b[1], b[3]); }
}

export function label(html, cls) { const e = document.createElement('div'); e.className = `label ${cls ?? ''}`; e.innerHTML = html; labels.appendChild(e); return e; }
const v = new THREE.Vector3();
export function placeLabel(e, pos, camera, show = true) { v.copy(pos).project(camera); const ok = show && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; e.style.display = ok ? '' : 'none'; if (ok) e.style.transform = `translate(${((v.x + 1) / 2) * host.clientWidth}px, ${((1 - v.y) / 2) * host.clientHeight}px) translate(-50%, -100%)`; }
