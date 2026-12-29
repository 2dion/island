// Blender가 낸 build/*.glb를 줄여 public/model/에 둔다.
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['cinema', 'town', 'props']) {
  const doc = await io.read(`build/${name}.glb`);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  await doc.transform(dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 8 }));
  await io.write(`public/model/${name}.glb`, doc);
  console.log(name, Math.round(statSync(`public/model/${name}.glb`).size / 1024), 'KB');
}
