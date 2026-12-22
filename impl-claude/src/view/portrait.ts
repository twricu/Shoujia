// 士兵详情里的 3D 人物，可以拖动旋转。单独一块小画布，打开时才画。
import * as THREE from 'three';
import { Figure, type FigureSpec } from './kit';
import { makeRenderer, makeScene } from './stage';

export class Portrait {
  readonly element = document.createElement('div');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly lit = makeScene('#d9d0bb', 4);
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private figure: Figure | null = null;
  private key = '';
  private yaw = 0.5;

  constructor() {
    this.element.className = 'portrait';
    this.renderer = makeRenderer(this.element);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.12, 40), new THREE.MeshStandardMaterial({ color: '#8f8468', roughness: 1 }));
    disc.position.y = -0.06;
    disc.receiveShadow = true;
    this.lit.scene.add(disc);
    this.lit.aim(new THREE.Vector3(0, 1, 0));
    let last: number | null = null;
    const el = this.element;
    el.addEventListener('pointerdown', (e) => { last = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (last !== null) { this.yaw += (e.clientX - last) * 0.012; last = e.clientX; } });
    el.addEventListener('pointerup', () => { last = null; });
    el.addEventListener('pointercancel', () => { last = null; });
  }
  set(spec: FigureSpec): void {
    const key = JSON.stringify(spec);
    if (key === this.key) return;
    this.key = key;
    this.figure?.dispose();
    this.figure = new Figure(spec);
    this.lit.scene.add(this.figure.object);
  }
  tick(dt: number): void {
    const w = this.element.clientWidth;
    const h = this.element.clientHeight;
    if (!this.element.isConnected || !this.figure || !w || !h) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) { this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    const mounted = this.figure.mounted;
    const d = mounted ? 8.6 : 5.6;
    this.camera.position.set(0, mounted ? 2.4 : 1.7, d);
    this.camera.lookAt(0, mounted ? 1.25 : 1, 0);
    this.figure.object.rotation.y = this.yaw;
    this.figure.tick(dt);
    this.renderer.render(this.lit.scene, this.camera);
  }
}
