// tools/trees.py가 나눈 판과 줄기를 모아 public/model/trees.glb로 만든다. 줄기는 수십만 면을 이천 면 남짓으로 줄인다.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), sizes = {};
for (const name of ['zelkova', 'ash', 'pine', 'pine2', 'shrub']) {
  const mesh = doc.createMesh(name), t = JSON.parse(readFileSync(`build/tree-${name}.json`));
  const add = (mat, pos, uv, idx, nor, seen) => {
    const p = doc.createPrimitive().setMaterial(doc.createMaterial(mat)).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buf)).setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buf));
    if (nor) p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(buf));
    if (seen) p.setAttribute('_SEEN', doc.createAccessor().setType('SCALAR').setArray(seen).setBuffer(buf));
    mesh.addPrimitive(p);
  };
  const c = t.cards;
  add('leaf', new Float32Array(c.flatMap((q) => q.p.flat())), new Float32Array(c.flatMap((q) => q.uv.flat())), new Uint32Array(c.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => k + i * 4))), new Float32Array(c.flatMap((q) => q.n.flat())), new Float32Array(c.flatMap((q) => q.v)));
  let left = 0;
  if (existsSync(`build/trunk-${name}.npz`)) {
    const py = `import numpy as np,sys;z=np.load('build/trunk-${name}.npz');sys.stdout.buffer.write(np.array([len(z['p']),z['f'].size],np.uint32).tobytes()+z['p'].astype(np.float32).tobytes()+z['u'].astype(np.float32).tobytes()+z['f'].astype(np.uint32).tobytes())`;
    const raw = execFileSync('python3', ['-I', '-c', py], { maxBuffer: 1 << 30 }), ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [n, k] = new Uint32Array(ab, 0, 2);
    const p = new Float32Array(ab, 8, n * 3), u = new Float32Array(ab, 8 + n * 12, n * 2), f = new Uint32Array(ab, 8 + n * 20, k);
    let [idx] = MeshoptSimplifier.simplifyWithAttributes(f, p, 3, u, 2, [0.05, 0.05], null, 2200 * 3, 0.08, ['Permissive']);
    if (idx.length > 9000) [idx] = MeshoptSimplifier.simplifySloppy(f, p, 3, null, 2600 * 3, 0.05);
    const map = new Map(), P = [], Q = [], I = [];
    for (const i of idx) { if (!map.has(i)) { map.set(i, map.size); P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); Q.push(u[i * 2], u[i * 2 + 1]); } I.push(map.get(i)); }
    const N = new Float32Array(P.length); // 이어진 자리끼리 방향을 고르게 한다
    const key = (i) => `${P[i * 3].toFixed(3)},${P[i * 3 + 1].toFixed(3)},${P[i * 3 + 2].toFixed(3)}`, sum = new Map();
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, d] = [I[i], I[i + 1], I[i + 2]].map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), e = b.map((v, j) => v - a[j]), g = d.map((v, j) => v - a[j]);
      const x = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
      for (const v of [I[i], I[i + 1], I[i + 2]]) { const s = sum.get(key(v)) ?? [0, 0, 0]; sum.set(key(v), s.map((q, j) => q + x[j])); }
    }
    for (let i = 0; i < P.length / 3; i++) { const s = sum.get(key(i)) ?? [0, 1, 0], l = Math.hypot(...s) || 1; N.set(s.map((q) => q / l), i * 3); }
    add('bark', new Float32Array(P), new Float32Array(Q), new Uint32Array(I), N); left = I.length / 3;
  }
  scene.addChild(doc.createNode(name).setMesh(mesh)); sizes[name] = { r: t.r, h: t.h };
  console.log(name, '판', c.length, '줄기 면', left, '반지름', t.r, '높이', t.h);
}
await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 8 }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }).write('public/model/trees.glb', doc);
writeFileSync('src/trees.json', JSON.stringify(sizes));
console.log(Math.round(statSync('public/model/trees.glb').size / 1024), 'KB');
