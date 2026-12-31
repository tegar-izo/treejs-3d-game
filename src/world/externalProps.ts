import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { terrainHeight, WATER_LEVEL } from '../terrain/terrain';

export interface PropPlacement {
  x: number;
  z: number;
  yOffset?: number;
  useWaterLevel?: boolean;
  rotY?: number;
  scale?: number;
}

export interface ExternalPropSpec {
  id: string;
  url: string;
  targetHeight: number;
  emissiveWarm?: number;
  placements: PropPlacement[];
}

export const EXTERNAL_PROP_SPECS: ExternalPropSpec[] = [
  // ---- NVIDIA SimReady (CC-BY-4.0, mobile GLB) ----
  {
    id: 'clay_bottle',
    url: '/assets/models/simready/clay_bottle.glb',
    targetHeight: 0.42,
    placements: [
      { x: -29.4, z: -74.5, rotY: 0.4 },
      { x: -39.8, z: -75.6, rotY: 1.8 },
      { x: -43.5, z: -76.5, rotY: 2.5 },
      { x: -31.6, z: -65.2, rotY: 0.9 },
    ],
  },
  {
    id: 'open_book',
    url: '/assets/models/simready/open_book.glb',
    targetHeight: 0.16,
    placements: [
      { x: -23.8, z: -68.9, yOffset: 0.02, rotY: 0.6 },
      { x: -27.2, z: -73.6, yOffset: 0.02, rotY: -0.4 },
      { x: 24.0, z: 108.5, yOffset: 0.02, rotY: 0.15 },
    ],
  },
  {
    id: 'wood_crate',
    url: '/assets/models/simready/wood_crate.glb',
    targetHeight: 0.72,
    placements: [
      { x: -29.8, z: -73.2, rotY: 0.2 },
      { x: -29.6, z: -72.3, rotY: -0.35, scale: 0.88 },
      { x: -58.2, z: 40.8, rotY: 0.5 },
      { x: 113.0, z: 123.5, rotY: 1.1 },
    ],
  },
  {
    id: 'ceramic_bowl',
    url: '/assets/models/simready/ceramic_bowl.glb',
    targetHeight: 0.18,
    placements: [
      { x: -32.1, z: -71.5, rotY: 0.3 },
      { x: -33.9, z: -72.6, rotY: 1.4 },
      { x: -27.5, z: -74.9, rotY: 2.1 },
    ],
  },

  // ---- Poly Haven (CC0, 1K glTF with 512px textures) ----
  {
    id: 'barrel',
    url: '/assets/models/polyhaven/barrel/Barrel_01_1k.gltf',
    targetHeight: 0.92,
    placements: [
      { x: -26.2, z: -75.3, rotY: 0.3 },
      { x: -26.9, z: -75.6, rotY: 1.9, scale: 0.92 },
      { x: -44.2, z: -79.4, rotY: 0.8 },
      { x: -46.4, z: -67.8, rotY: 2.4 },
      { x: -58.0, z: 43.2, rotY: 0.2 },
      { x: 115.6, z: 123.0, rotY: 1.5 },
    ],
  },
  {
    id: 'ceramic_vase',
    url: '/assets/models/polyhaven/ceramic_vase/antique_ceramic_vase_01_1k.gltf',
    targetHeight: 0.68,
    placements: [
      { x: -44.2, z: -76.2, rotY: 0.5 },
      { x: -32.2, z: -78.8, rotY: 1.6 },
      { x: -22.2, z: -67.3, rotY: 2.2 },
      { x: 20.8, z: 104.2, rotY: 0.1, scale: 1.25 },
      { x: 27.2, z: 104.2, rotY: -0.2, scale: 1.25 },
    ],
  },
  {
    id: 'diya_lantern',
    url: '/assets/models/polyhaven/diya_lantern/brass_diya_lantern_1k.gltf',
    targetHeight: 0.22,
    emissiveWarm: 0.35,
    placements: [
      { x: 67.8, z: -42.5, rotY: 0.4 },
      { x: 64.2, z: -42.5, rotY: -0.4 },
      { x: -32.2, z: -72.8, rotY: 1.2 },
      { x: 22.6, z: 107.0, rotY: 0.2 },
      { x: 25.4, z: 107.0, rotY: -0.2 },
    ],
  },
  {
    id: 'lantern',
    url: '/assets/models/polyhaven/lantern/Lantern_01_1k.gltf',
    targetHeight: 0.48,
    emissiveWarm: 0.45,
    placements: [
      { x: -62.5, z: 42.0, useWaterLevel: true, yOffset: 0.83, rotY: 0.2 },
      { x: 117.0, z: 127.0, useWaterLevel: true, yOffset: 0.83, rotY: 1.4 },
      { x: -26.4, z: -74.0, rotY: -0.3 },
    ],
  },
  {
    id: 'wooden_stool',
    url: '/assets/models/polyhaven/wooden_stool/chinese_stool_1k.gltf',
    targetHeight: 0.48,
    placements: [
      { x: -31.6, z: -72.0, rotY: 1.9 },
      { x: -34.4, z: -71.3, rotY: 0.6 },
      { x: -33.1, z: -73.8, rotY: 2.9 },
      { x: -24.2, z: -67.6, rotY: 0.9 },
    ],
  },
];

function normalizeModel(
  root: THREE.Object3D,
  targetHeight: number,
  emissiveWarm?: number,
): THREE.Group {
  const wrapper = new THREE.Group();
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 1e-4 ? targetHeight / size.y : 1;
  root.scale.setScalar(scale);
  root.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale,
  );

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshPhysicalMaterial
      ) {
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.75);
        if (emissiveWarm && emissiveWarm > 0) {
          mat.emissive.setHex(0xff9933);
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 0, emissiveWarm);
        }
      }
    }
  });

  wrapper.add(root);
  return wrapper;
}

export function loadExternalProps(scene: THREE.Scene): void {
  const container = new THREE.Group();
  container.name = 'external-props';
  scene.add(container);

  const loader = new GLTFLoader();

  for (const spec of EXTERNAL_PROP_SPECS) {
    loader.load(
      spec.url,
      (gltf) => {
        const template = normalizeModel(
          gltf.scene,
          spec.targetHeight,
          spec.emissiveWarm,
        );
        for (const p of spec.placements) {
          const inst = template.clone(true);
          const baseY = p.useWaterLevel ? WATER_LEVEL : terrainHeight(p.x, p.z);
          inst.position.set(p.x, baseY + (p.yOffset ?? 0), p.z);
          inst.rotation.y = p.rotY ?? 0;
          if (p.scale && p.scale !== 1) {
            inst.scale.setScalar(p.scale);
          }
          container.add(inst);
        }
      },
      undefined,
      (err) => {
        console.warn('[externalProps] failed to load', spec.url, err);
      },
    );
  }
}
