// WebGPU로 그린 화면을 확인한다. 이 컨테이너의 크롬은 WebGPU 화면 출력에서 멈추므로, 화면 대신 따로 만든 그림에 그려 꺼낸다.
// 쓰는 법: npm run build && NODE_PATH=$(npm root -g) node tools/look-webgpu.mjs  (shots/g1~g14.jpg. 이름을 적으면 그것만)
import { createRequire } from 'node:module'; import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const s = await preview({ preview: { port:4966, host: '127.0.0.1' }, logLevel: 'error' });
const b = await chromium.launch({ args: ['--enable-unsafe-webgpu','--enable-features=Vulkan,WebGPU','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog','--disable-gpu-process-crash-limit'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 } });
const seen=new Set();const say=t=>{t=t.slice(0,900);if(!seen.has(t)&&seen.size<8){seen.add(t);console.log(t)}};
p.on('pageerror',e=>say('ERR '+e.message));p.on('console',m=>['error','warning'].includes(m.type())&&say(m.type()+' '+m.text()+' @'+Math.round(performance.now())));
await p.addInitScript(() => { let dev, fmt, tex; const C = GPUCanvasContext.prototype;
 C.configure = function (o) { dev = o.device; fmt = o.format; };
 C.getCurrentTexture = function () { const w=this.canvas.width,h=this.canvas.height; if(!tex||tex.width!==w||tex.height!==h) tex = dev.createTexture({ size:[w,h], format:fmt, usage: 16|1|4 }); window.__tex=tex; window.__dev=dev; return tex; };
 const D=GPUDevice.prototype, m=D.createShaderModule; window.__mods=0; D.createShaderModule=function(o){const r=m.call(this,o);window.__mods++; r.getCompilationInfo().then(i=>{for(const x of i.messages) if(x.type==='error') console.error('WGSL', x.message, o.code.split('\n').slice(x.lineNum-2,x.lineNum+1).join('|'))}); return r;};
});
await p.goto(`http://127.0.0.1:4966/?skip&photo&q=${process.env.Q ?? 'high'}`); await p.waitForSelector('body[data-photo]',{timeout:200000}).catch(()=>say('no ready'));
console.log(await p.evaluate(async()=>[!!navigator.gpu, window.stage?.backend]));
for (const [n,w,a] of [['g1','night',[-20,44,-15,0.06,1.6]],['g2','day',[1,12.5,-35,0.02,1.6]],['g3','night',[4,-8,10,0.08,8.5,1,0.12]],['g4','day',[31.2,-14.5,180,0.08,1.6,0,1]],['g5','day',[21.5,-5,0,0,1.6]],['g6','day',[-60.5,134,20,0,1.6]],['g7','night',[-61.4,127.3,347,-0.05,2]],['g8','day',[-250,151,60,0.02,2.6]],['g9','day',[-287,440,20,-0.03,7.3]],['g10','day',[-52,118,20,-0.35,1.9]],['g11','day',[-29.7,-105,-104,-0.08,1.6]],['g12','day',[250,300,-125,0,1.6]],['g13','day',[-60.6,-138,0,-0.05,1.65]],['g14','night',[-103.5,128.5,167,-0.2,1.65]]].filter(([n])=>!process.argv[2]||process.argv.includes(n))) { console.log(await p.evaluate(([w,a])=>window.photo(w,a),[w,a])); 
 const r = await p.evaluate(async()=>{const d=window.__dev,t=window.__tex,bpr=Math.ceil(t.width*4/256)*256,buf=d.createBuffer({size:bpr*t.height,usage:1|8});const e=d.createCommandEncoder();e.copyTextureToBuffer({texture:t},{buffer:buf,bytesPerRow:bpr},[t.width,t.height]);d.queue.submit([e.finish()]);await buf.mapAsync(1);const a=new Uint8Array(buf.getMappedRange());const c=document.createElement('canvas');c.width=t.width;c.height=t.height;const x=c.getContext('2d'),im=x.createImageData(t.width,t.height);const bgra=t.format.startsWith('bgra');for(let j=0;j<t.height;j++)for(let i=0;i<t.width;i++){const q=j*bpr+i*4,o=(j*t.width+i)*4;im.data[o]=a[q+(bgra?2:0)];im.data[o+1]=a[q+1];im.data[o+2]=a[q+(bgra?0:2)];im.data[o+3]=255}x.putImageData(im,0,0);return [c.toDataURL('image/jpeg'),window.__mods,t.format]});
 (await import('node:fs')).writeFileSync(`shots/${n}.jpg`,Buffer.from(r[0].split(',')[1],'base64'));console.log(r[1],r[2]); }
await b.close(); process.exit(0)
