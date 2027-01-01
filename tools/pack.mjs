// Blender가 낸 build/*.glb를 줄여 public/model/에 둔다.
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync, statSync } from 'node:fs';

const table = JSON.parse(readFileSync('src/materials.json', 'utf8'));
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['cinema', 'town', 'props', 'tram', 'bridge', 'shuttle', 'rest', 'iron']) {
  const doc = await io.read(`build/${name}.glb`);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  // 트램은 사진을 입히지 않는 재질이 많아 쓰지 않는 무늬 좌표를 버린다.
  for (const m of doc.getRoot().listMeshes()) if (['tram', 'bridge', 'shuttle'].includes(name) || m.getName() === 'machang') for (const p of m.listPrimitives()) { const n = p.getMaterial().getName(); if (!table[n]?.tex && !/^(tram(sign|info|body)|tactile)/.test(n)) p.setAttribute('TEXCOORD_0', null); }
  await doc.transform(dedup({ keepUniqueNames: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 8 }));
  await io.write(`public/model/${name}.glb`, doc);
  console.log(name, Math.round(statSync(`public/model/${name}.glb`).size / 1024), 'KB');
}
