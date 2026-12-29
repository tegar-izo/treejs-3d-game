import * as THREE from 'three';

interface FxItem {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  tick: (k: number, dt: number) => void;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** Efek visual sementara. Semua bentuk dari kode. */
export class FX {
  private items: FxItem[] = [];

  constructor(private scene: THREE.Scene) {}

  private add(obj: THREE.Object3D, dur: number, tick: (k: number, dt: number) => void): void {
    this.scene.add(obj);
    this.items.push({ obj, t: 0, dur, tick });
  }

  private dispose(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.scene.remove(obj);
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.tick(k, dt);
      if (it.t >= it.dur) {
        this.dispose(it.obj);
        this.items.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const it of this.items) this.dispose(it.obj);
    this.items.length = 0;
  }

  private addMat(color: number, opacity = 0.9): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }

  /** Gelang cahaya di tanah yang membesar lalu hilang. */
  ring(pos: Vec3Like, color: number, rMax: number, dur = 0.5, thickness = 0.22, startScale = 0.15): void {
    const geo = new THREE.RingGeometry(1 - thickness, 1, 48).rotateX(-Math.PI / 2);
    const mat = this.addMat(color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.15, pos.z);
    mesh.scale.setScalar(0.4);
    this.add(mesh, dur, (k) => {
      const e = 1 - Math.pow(1 - k, 2);
      mesh.scale.setScalar(rMax * (startScale + (1 - startScale) * e));
      mat.opacity = 0.72 * (1 - k);
    });
  }

  /** Kilatan bola singkat. */
  flash(pos: Vec3Like, color: number, rMax: number, dur = 0.3): void {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = this.addMat(color, 0.45);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.add(mesh, dur, (k) => {
      mesh.scale.setScalar(Math.max(0.01, rMax * (0.3 + 0.7 * k)));
      mat.opacity = 0.45 * (1 - k);
    });
  }

  /** Percikan partikel ke segala arah. */
  burst(pos: Vec3Like, color: number, count = 14, speed = 6, dur = 0.6, size = 0.28, gravity = 7, upBias = 0.35): void {
    const positions = new Float32Array(count * 3);
    const vel: number[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      vel.push(Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s * 0.8 + speed * upBias, Math.sin(b) * Math.sin(a) * s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.add(pts, dur, (k, dt) => {
      for (let i = 0; i < count; i++) {
        positions[i * 3] += vel[i * 3] * dt;
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= gravity * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 1 - k * k;
    });
  }

  /** Garis petir zig-zag dari a ke b. */
  bolt(a: Vec3Like, b: Vec3Like, color: number, dur = 0.28): void {
    const segs = 9;
    const pts: THREE.Vector3[] = [];
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = dir.length();
    dir.normalize();
    const perp1 = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp1.lengthSq() < 0.01) perp1.set(1, 0, 0);
    perp1.normalize();
    const perp2 = new THREE.Vector3().crossVectors(dir, perp1).normalize();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const off = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * len * 0.16;
      const off2 = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * len * 0.16;
      pts.push(
        new THREE.Vector3(
          a.x + dir.x * len * t + perp1.x * off + perp2.x * off2,
          a.y + dir.y * len * t + perp1.y * off + perp2.y * off2,
          a.z + dir.z * len * t + perp1.z * off + perp2.z * off2,
        ),
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.add(line, dur, (k) => {
      mat.opacity = (1 - k) * (k < 0.3 ? 1 : 0.8);
    });
  }

  /** Tiang cahaya naik dari tanah. */
  pillar(pos: Vec3Like, color: number, radius: number, height: number, dur = 0.6): void {
    const geo = new THREE.CylinderGeometry(radius * 0.7, radius, height, 10, 1, true);
    const mat = this.addMat(color, 0.42);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + height / 2, pos.z);
    mesh.scale.set(0.2, 0.05, 0.2);
    this.add(mesh, dur, (k) => {
      const e = 1 - Math.pow(1 - k, 3);
      mesh.scale.set(0.6 + 0.4 * e, Math.max(0.05, e), 0.6 + 0.4 * e);
      mat.opacity = 0.42 * (1 - k * k);
    });
  }

  /** Pusaran angin berputar. */
  tornado(pos: Vec3Like, color: number, radius: number, height: number, dur: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    const rings: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const r = radius * (1 - (i / n) * 0.72);
      const mat = this.addMat(color, 0.75);
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 6, 28).rotateX(Math.PI / 2), mat);
      mesh.position.y = 0.4 + (height * i) / n;
      mesh.rotation.z = i * 0.4;
      group.add(mesh);
      rings.push(mesh);
      mats.push(mat);
    }
    this.add(group, dur, (k) => {
      for (let i = 0; i < rings.length; i++) {
        rings[i].rotation.y += 0.28 * (1 + i * 0.15);
        rings[i].position.x = Math.sin(k * 20 + i) * 0.35;
        rings[i].position.z = Math.cos(k * 20 + i) * 0.35;
      }
      const fade = k < 0.12 ? k / 0.12 : k > 0.75 ? (1 - k) / 0.25 : 1;
      for (const m of mats) m.opacity = 0.75 * fade;
    });
  }

  /** Bekas ayunan pedang di depan karakter. */
  slash(pos: Vec3Like, yaw: number, color: number, reach: number, dur = 0.22): void {
    const geo = new THREE.RingGeometry(0.5, 1, 20, 1, -Math.PI / 2 - 1.05, 2.1).rotateX(-Math.PI / 2);
    const mat = this.addMat(color, 0.9);
    const mesh = new THREE.Mesh(geo, mat);
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 1.0, pos.z);
    group.rotation.y = yaw;
    group.add(mesh);
    this.add(group, dur, (k) => {
      mesh.scale.setScalar(reach * (0.72 + 0.28 * k));
      group.rotation.z = -0.28 + 0.5 * k;
      mat.opacity = 0.85 * (1 - k);
    });
  }

  /** Garis vertikal jatuh untuk meteor. */
  fallingStreak(x: number, y: number, z: number, color: number, dur = 0.35): void {
    const geo = new THREE.CylinderGeometry(0.5, 0.15, 16, 8, 1, true);
    const mat = this.addMat(color, 0.8);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 8, z);
    this.add(mesh, dur, (k) => {
      mesh.position.y = y + 8 - k * 8;
      mat.opacity = 0.8 * (1 - k * 0.6);
    });
  }
}
