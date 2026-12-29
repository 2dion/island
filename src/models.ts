import { InstancedMesh, Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface Part { mat: string; geo: BufferGeometry; at: Matrix4 }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** GLB에서 이름마다 조각(재질 이름, 모양, 자리)을 꺼낸다. 재질은 look.ts에서 새로 입힌다. */
export async function loadParts(name: string): Promise<Record<string, Part[]>> {
  const { scene } = await loader.loadAsync(`./model/${name}.glb`);
  scene.updateMatrixWorld(true);
  const out: Record<string, Part[]> = {};
  for (const node of scene.children as Object3D[]) {
    const list: Part[] = out[node.name] = [];
    node.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      const m = o as Mesh;
      list.push({ mat: (m.material as Material).name, geo: m.geometry, at: m.matrixWorld.clone() });
    });
  }
  return out;
}

export function put(to: Object3D, parts: Part[], look: (mat: string) => Material | null, shadow = false): Mesh[] {
  const made: Mesh[] = [];
  for (const p of parts) {
    const mat = look(p.mat);
    if (!mat) continue;
    const m = new Mesh(p.geo, mat);
    m.matrixAutoUpdate = false; m.matrix.copy(p.at);
    m.castShadow = m.receiveShadow = shadow;
    m.name = p.mat;
    to.add(m); made.push(m);
  }
  return made;
}

/** 같은 모형을 여러 자리에 한 번에 그린다. */
export function scatter(to: Object3D, parts: Part[], places: Matrix4[], look: (mat: string) => Material, shadow = false): InstancedMesh[] {
  const m4 = new Matrix4();
  return parts.map((p) => {
    const m = new InstancedMesh(p.geo, look(p.mat), places.length);
    places.forEach((q, i) => m.setMatrixAt(i, m4.multiplyMatrices(q, p.at)));
    m.castShadow = m.receiveShadow = shadow;
    m.frustumCulled = false;
    to.add(m);
    return m;
  });
}
