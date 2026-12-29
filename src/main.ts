import './style.css';
import { buildings, outline, platform, road, stopAt } from './ground';
import { U } from './look';
import { drawSeat, plan, roomAt, routeOut, routeToSeat, seatName, seatStand, type Seat } from './plan';
import { loadPosts, meta, postsAt, renderPost, search, type Post } from './posts';
import { choose as chooseQuality, chosen, level } from './quality';
import { Stage } from './scene';
import type { When } from './sky';
import site from './site.json';
import { Walker } from './walker';
import { Vector3 } from 'three/webgpu';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), reader = $('reader'), article = $('article'), kiosk = $<HTMLDialogElement>('kiosk');
const query = new URLSearchParams(location.search), pace = Number(query.get('pace')) || 1; // pace는 화면 검사를 빨리 돌릴 때만 쓴다
const calmBox = $<HTMLInputElement>('calm');

type Step = 'ride' | 'arrive' | 'ticket' | 'seated' | 'leave' | 'done';
let step: Step = 'arrive';
let ticket: Post | null = null;
let seat: Seat = drawSeat(false);  // 표에 찍힌 자리. 표를 받을 때마다 새로 정한다
let posts: Post[] = [];
let guiding = false;
let ride = -1;        // 트램을 타고 온 거리(m), 타지 않으면 -1
let tall = 1.6;       // 눈높이
let lens = 0;         // 0 걷는 눈, 1 스크린에 맞춘 눈
let house = 1;        // 상영관 조명
let lensTo = 0, houseTo = 1;
let down = 0;         // 0 섬, 1 앉음
let looking = false;  // 앉아서 글 대신 상영관을 둘러보는 동안
let dirty = true;
let flat = false;     // 3D를 열 수 없는 기기
let here: { step: Step; ticket: Post | null } | null = null; // 건물 앞에 선 채로 읽는 동안, 읽기 전의 상태

const stage = new Stage();
const walker = new Walker(canvas, $('stick'));

calmBox.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
const calm = () => calmBox.checked;
const setCalm = () => { document.body.classList.toggle('calm', calm()); U.calm.value = calm() ? 1 : 0; dirty = true; };
calmBox.onchange = setCalm; setCalm();

const names: Record<string, string> = { outside: '섬', ...Object.fromEntries(plan.rooms.map((r) => [r.id, r.name])) };
const whereNow = () => {
  const r = roomAt(walker.pos);
  if (ride >= 0) return '수소트램';
  if (r !== 'outside') return names[r];
  const b = buildings.find((q) => Math.abs(walker.pos.x - q.at[0]) < q.half[0] + 34 && Math.abs(walker.pos.z - q.at[1]) < q.half[1] + 34);
  return b ? `${b.name} 앞` : names.outside;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));
const dist = (x: number, z: number) => Math.hypot(walker.pos.x - x, walker.pos.z - z);

// ---- 다음에 할 일을 알려 주는 카드 ----
type Btn = [label: string, run: () => void];
let cardKey = '';
function card(text: string, ...buttons: Btn[]) {
  const key = text + buttons.map((b) => b[0]).join('|');
  if (key === cardKey) return;
  const hadFocus = $('cardButtons').contains(document.activeElement);
  cardKey = key;
  $('cardText').textContent = text;
  $('cardButtons').replaceChildren(...buttons.map(([label, run], i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = run;
    if (!i) b.className = 'main';
    return b;
  }));
  if (hadFocus) $('cardButtons').querySelector('button')?.focus();
}

function updateCard() {
  if (flat) return card('이 기기에서는 3D 화면을 열 수 없어 글만 보여 드려요.', ['글 고르기', () => openKiosk()]);
  if (guiding) return card('안내를 따라 걷고 있어요. 직접 움직이면 안내가 멈춥니다.', ['멈추기', () => walker.stop()]);
  if (step === 'ride') return card('수소트램이 시네마테크 앞 정류장으로 가고 있어요. 끌어서 둘러볼 수 있어요.', ['바로 내리기', getOff]);
  if (step === 'arrive' || step === 'done') {
    const b = buildings.find((q) => q.id !== 'cinema' && Math.abs(walker.pos.x - q.at[0]) < q.half[0] + 26 && Math.abs(walker.pos.z - q.at[1]) < q.half[1] + 26);
    const n = b ? postsAt(posts, b.id).length : 0;
    if (b && n) return card(`${b.name}에 ${b.topic} 글이 ${n}편 있어요. 아직 안에는 들어갈 수 없어 문 앞에서 읽습니다.`, ['글 고르기', () => openKiosk(b.id)], ['섬 지도', openMap]);
    if (b) return card(`${b.name}, ${b.topic} 글이 놓일 건물이에요. 지금은 바깥만 볼 수 있어요.`, ['시네마테크로 가기', () => jump('cinema')], ['섬 지도', openMap]);
  }
  if (step === 'arrive') {
    const atKiosk = plan.kiosks.some((k) => dist(k.x, k.z + 1) < 1.8);
    return atKiosk ? card('키오스크에서 읽을 글을 고르세요.', ['글 고르기', () => openKiosk()])
      : card('로비의 키오스크에서 읽을 글을 고를 수 있어요.', ['키오스크까지 안내', () => toKiosk()], ['여기서 바로 고르기', () => openKiosk()]);
  }
  if (step === 'seated') return looking && card('자리에 앉아 있어요. 끌어서 상영관을 둘러볼 수 있어요.', ['글로 돌아가기', backToText], ['여운 길로 나가기', stand]);
  if (step === 'ticket') return atSeat()
    ? card(`여기가 ${seatName(seat)}, 표에 적힌 자리예요. 앉으면 불이 꺼지고 글이 시작됩니다.`, ['자리에 앉기', sit])
    : card(`「${ticket!.title}」 표를 받았어요. 자리는 ${seatName(seat)}이고, 바닥의 화살표가 이어집니다.`, ['자리까지 안내', () => guide(routeToSeat(seat), ...facing(), seat.y)], ['바로 읽기', sit]);
  if (step === 'leave') return roomAt(walker.pos) === 'outside'
    ? finishWalk()
    : card('여운 길을 지나 밖으로 나갈 수 있어요.', ['밖까지 안내', () => guide(routeOut(seat), Math.PI)], ['다른 글 고르기', () => openKiosk()]);
  if (step === 'done') return card('다 읽고 나왔어요.', ['다른 글 고르기', () => openKiosk()], ['섬 지도', openMap]);
}

function toKiosk() {
  if (Math.hypot(walker.pos.x, walker.pos.z - 20) > 70) walker.place(buildings[0].front, 0);
  guide(plan.routes.toKiosk, 0);
}

/** 자리에서 스크린 가운데를 보는 방향 */
const facing = (): [number, number] => {
  const s = plan.screen, d = seat.z - s.z;
  return [Math.atan2(seat.x, d), Math.atan2(s.y + s.h / 2 - seat.y - plan.seating.eye, Math.hypot(seat.x, d)) * 0.8];
};
const atSeat = () => { const s = seatStand(seat); return dist(s.x, s.z) < 1.1 && Math.abs((walker.pos.y ?? 0) - seat.y) < 0.4; };

async function guide(route: number[][], yaw: number, tilt = 0, y = 0) {
  if (calm()) { walker.place(route.at(-1)!, yaw, y); walker.pitch = tilt; dirty = true; return updateCard(); }
  guiding = true; updateCard();
  await walker.follow(route, yaw, tilt);
  guiding = false; updateCard();
}

// ---- 글 고르기 ----
let shelf: Post[] = [], shelfNote = '';
const find = $<HTMLInputElement>('find');
function openKiosk(place = 'cinema') {
  walker.stop();
  shelf = flat ? posts : postsAt(posts, place);
  shelfNote = flat || place !== 'cinema' ? '' : ' 고른 글이 상영관 스크린에 올라갑니다.';
  find.value = ''; $('findRow').hidden = shelf.length < 9;
  listPosts();
  kiosk.showModal();
  kiosk.scrollTop = 0;
}
find.oninput = listPosts;

function listPosts() {
  const list = search(shelf, find.value);
  $('kioskNote').textContent = !shelf.length ? '지금은 글을 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.'
    : !list.length ? '찾는 글이 없어요. 다른 말로 찾아 보세요.' : `${list.length}편이 있어요.${shelfNote}`;
  let year = '';
  $('posts').replaceChildren(...list.flatMap((p) => {
    const head = document.createElement('li'), y = p.date.slice(0, 4), first = shelf.length > 8 && y !== year;
    if (first) { year = y; head.className = 'year'; head.textContent = `${y}년`; }
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    const t = document.createElement('strong'), m = document.createElement('span');
    t.textContent = p.title; m.textContent = [meta(p), ...p.tags.slice(0, 2)].join(' · ');
    b.append(t, m); b.onclick = () => choose(p); li.append(b);
    return first ? [head, li] : [li];
  }));
}
$('kioskClose').onclick = () => kiosk.close();
kiosk.addEventListener('click', (e) => { if (e.target === kiosk) kiosk.close(); });

function choose(p: Post) {
  kiosk.close();
  if (!flat && p.place !== 'cinema') return void readHere(p);
  ticket = p;
  if (flat) return void sit();
  // 로비가 아닌 곳에서 골랐으면 키오스크 앞에서 표를 받은 것으로 한다.
  if (step === 'done' || step === 'leave' || roomAt(walker.pos) === 'outside') walker.place([plan.kioskStand.x, plan.kioskStand.z], 0);
  step = 'ticket'; houseTo = 1; dirty = true; seat = drawSeat(tall < 1.4);
  stage.cinema.showArrows(routeToSeat(seat)); stage.cinema.setScreen(p);
  const t = $('ticket');
  t.querySelector('b')!.textContent = p.title; t.querySelector('span')!.textContent = meta(p); t.querySelector('i')!.textContent = `GT관 ${seatName(seat)}`;
  t.hidden = true; void t.offsetWidth; t.hidden = false;
  updateCard();
}

// ---- 안에 들어갈 수 없는 건물 앞에서 읽기 ----
function readHere(p: Post) {
  here = { step, ticket };
  ticket = p;
  sit();
}

// ---- 앉아서 읽기 ----
function placeReader() {
  // 글을 읽기에 스크린이 너무 작으면(휴대폰) 화면 전체를 쓴다.
  const r = flat || here ? null : stage.screenRect();
  const fits = r && r.width >= 640 && r.height >= 420;
  Object.assign(reader.style, fits
    ? { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }
    : { left: '0', top: '0', width: '100%', height: '100%' });
}

async function sit() {
  if (!ticket || step === 'seated') return;
  const post = ticket;
  step = 'seated';
  walker.stop(); walker.enabled = false;
  document.body.classList.add('reading'); document.body.classList.remove('walking');
  if (!flat && !here) {
    // 자리 앞에 서 있었으면 그대로 뒤로 앉고, 멀리 있었으면 자리로 옮긴다.
    if (!atSeat()) { await veil(true); const s = seatStand(seat); walker.place([s.x, s.z], ...([facing()[0], seat.y] as const)); walker.pitch = facing()[1]; veil(false); }
    sitting = true; walker.rooted = true; walker.foot = seat.y;
    stage.cinema.dimArrows(true); stage.cinema.setScreen(post, true);
    $('ticket').hidden = true;
    lensTo = 1; houseTo = 0;
    if (calm()) { lens = down = 1; house = 0; }
    dirty = true;
  }
  article.innerHTML = renderPost(post);
  const end = document.createElement('div');
  end.className = 'end';
  const out = document.createElement('button');
  out.type = 'button'; out.className = 'main'; out.textContent = flat ? '다른 글 고르기' : here ? '다 읽었어요' : '다 읽었어요, 여운 길로'; out.onclick = stand;
  end.append(out);
  if (/^https:/.test(post.permalink)) {
    const a = document.createElement('a');
    a.href = post.permalink; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '블로그에서 열기';
    end.append(a);
  }
  article.append(end);
  try { history.replaceState(null, '', `#read-${encodeURIComponent(post.id)}`); } catch { /* 주소를 바꿀 수 없는 틀 안 */ }
  await wait(flat || here ? 0 : 2200);
  if (step !== 'seated' || looking) return;
  openReader(0);
}

function openReader(top: number) {
  placeReader();
  $('readerLook').hidden = flat || !!here;
  reader.hidden = false;
  article.scrollTop = top;
  requestAnimationFrame(() => reader.classList.add('on'));
  article.focus({ preventScroll: true });
}

// ---- 앉은 채로 둘러보기 ----
let page = 0;
function lookAround() {
  if (step !== 'seated' || looking || flat || here) return;
  looking = true; page = reader.hidden ? 0 : article.scrollTop;
  reader.classList.remove('on'); reader.hidden = true;
  document.body.classList.remove('reading');
  [walker.yaw, walker.pitch] = facing();
  walker.enabled = true; lensTo = 0; houseTo = 0.35; dirty = true;
  if (calm()) { lens = 0; house = houseTo; }
  stage.cinema.setScreen(ticket, false, '');
  updateCard();
}
async function backToText() {
  if (!looking) return;
  looking = false; walker.stop(); walker.enabled = false;
  document.body.classList.add('reading');
  stage.cinema.setScreen(ticket, true);
  lensTo = 1; houseTo = 0; dirty = true;
  if (calm()) { lens = 1; house = 0; }
  await wait(1500);
  if (step === 'seated' && !looking) openReader(page);
}
$('readerLook').onclick = () => { lookAround(); $('cardButtons').querySelector('button')?.focus({ preventScroll: true }); };
// 글 바깥의 어두운 곳을 끌어도 둘러본다.
addEventListener('pointerdown', (e) => { if (e.target === canvas && step === 'seated') lookAround(); }, true);

async function stand() {
  if (step !== 'seated') return;
  step = 'leave'; looking = false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 위와 같다 */ }
  reader.classList.remove('on');
  await wait(700);
  reader.hidden = true;
  document.body.classList.remove('reading');
  if (flat) { step = 'arrive'; updateCard(); return openKiosk(); }
  document.body.classList.add('walking');
  if (here) {
    ({ step, ticket } = here); here = null;
    walker.enabled = true; dirty = true; updateCard();
    return $('cardButtons').querySelector('button')?.focus({ preventScroll: true });
  }
  lensTo = 0; houseTo = 0.45; // 나가는 동안은 반쯤 어둡게 둔다
  if (calm()) { lens = 0; house = houseTo; }
  sitting = false; walker.rooted = false;
  { const s = seatStand(seat); walker.place([s.x, s.z], facing()[0], seat.y); }
  if (calm()) down = 0;
  stage.cinema.setScreen(null); stage.cinema.setEcho(ticket); stage.cinema.showArrows(routeOut(seat), seat.y);
  walker.enabled = true; dirty = true;
  updateCard();
  $('cardButtons').querySelector('button')?.focus({ preventScroll: true });
}
$('readerClose').onclick = stand;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && step === 'seated' && (!reader.hidden || (looking && !document.querySelector('dialog[open]')))) stand(); });

function finishWalk() { step = 'done'; ticket = null; houseTo = 1; stage.cinema.showArrows(null); updateCard(); }
let sitting = false;

const veil = async (on: boolean) => { $('veil').classList.toggle('on', on); await wait(on ? 380 : 0); };

// ---- 트램으로 도착하기 ----
const RIDE = 330;
function getOff() {
  if (step !== 'ride') return;
  step = 'arrive';
  veil(true).then(() => {
    ride = -1; stage.island.parked();
    walker.place([platform.x + 2.3, platform.z + 0.4], -1.2); dirty = true;
    veil(false); updateCard();
  });
}
const cabin = new Vector3();
function rideOn(dt: number) {
  const left = RIDE - ride, v = Math.min(19, 0.35 + Math.sqrt(2 * 1.5 * left));
  ride = Math.min(RIDE, ride + v * dt);
  stage.island.rideFrom(stopAt - RIDE + ride);
  if (ride >= RIDE) getOff();
}

// ---- 섬 지도 ----
function drawMap() {
  const pts = (l: number[][]) => l.map((p) => p.join()).join(' ');
  $('mapDrawing').innerHTML = `<svg viewBox="-335 -565 790 1330"><polygon points="${pts(outline)}" fill="#c9cfb4"/><polyline points="${pts(road)}" fill="none" stroke="#8b8a86" stroke-width="16"/>${
    buildings.map((b) => `<rect x="${b.at[0] - b.half[0]}" y="${b.at[1] - b.half[1]}" width="${b.half[0] * 2}" height="${b.half[1] * 2}" fill="${b.id === 'cinema' ? '#d9480f' : '#5e5d59'}"/>`).join('')
  }<circle cx="${walker.pos.x}" cy="${walker.pos.z}" r="17" fill="#1b1b1a" stroke="#f4f3ef" stroke-width="7"/></svg>`;
}
function openMap() {
  walker.stop(); drawMap();
  buildings.forEach((b, i) => { const n = postsAt(posts, b.id).length; $('places').children[i].querySelector('span')!.textContent = n ? `${b.topic} · ${n}편` : b.topic; });
  $<HTMLDialogElement>('map').showModal();
}
$('mapButton').onclick = openMap;
$('mapClose').onclick = () => $<HTMLDialogElement>('map').close();
$('map').addEventListener('click', (e) => { if (e.target === $('map')) $<HTMLDialogElement>('map').close(); });
$('places').replaceChildren(...buildings.map((b) => {
  const li = document.createElement('li'), k = document.createElement('button'), n = document.createElement('strong'), t = document.createElement('span');
  k.type = 'button'; n.textContent = b.name; t.textContent = b.topic; k.append(n, t); k.onclick = () => jump(b.id); li.append(k);
  return li;
}));
async function jump(id: string) {
  const b = buildings.find((q) => q.id === id)!;
  $<HTMLDialogElement>('map').close();
  await veil(true);
  if (step === 'ride') { step = 'arrive'; ride = -1; stage.island.parked(); }
  if (looking) { looking = sitting = walker.rooted = false; down = lens = lensTo = 0; step = 'leave'; try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 위와 같다 */ } }
  if (step === 'leave') { stage.cinema.setScreen(null); finishWalk(); }
  walker.place(b.front, (b.yaw * Math.PI) / 180); walker.pitch = id === 'observatory' ? 0.5 : 0.04; dirty = true;
  await veil(false);
  updateCard();
}

// ---- 3D 안에서 바로 누르기 ----
walker.onTap = (x, y) => {
  if (roomAt(walker.pos) === 'lobby' && stage.hits(x, y, stage.cinema.kioskScreens, 5)) openKiosk();
};
addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && !e.ctrlKey && !e.metaKey && walker.enabled && !document.querySelector('dialog[open]')) $('cardButtons').querySelector('button')?.click();
});

// ---- 설정 ----
$('menuButton').onclick = () => {
  const open = $('menu').hidden;
  $('menu').hidden = !open;
  $('menuButton').setAttribute('aria-expanded', String(open));
};

const when = $<HTMLSelectElement>('when'), height = $<HTMLSelectElement>('height');
when.onchange = async () => { await stage.setTime(when.value as When); dirty = true; };
height.onchange = () => { tall = Number(height.value); stage.cinema.rise = tall > 1.4 ? 0.35 : 0; dirty = true; };
const quality = $<HTMLSelectElement>('quality');
quality.value = chosen; quality.onchange = () => chooseQuality(quality.value);
$('credits').textContent = `${site.source} 하늘과 재질 사진, 나무: Poly Haven, ambientCG (CC0). 그리기: three.js, marked (MIT). 건물은 실제 있는 건물이 아니라 새로 지어 본 것입니다.`;

// ---- 매 장면 ----
let drawn = '', last = 0, cap = 2, frames = 0, since = 0, slow = 0;
const ease = (k: number) => k * k * (3 - 2 * k);
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0) * pace;
  last = now;
  if (ride >= 0) rideOn(dt); else if (walker.enabled) walker.update(dt);
  const go = (v: number, to: number, s: number) => (v < to ? Math.min(to, v + dt * s) : Math.max(to, v - dt * s));
  lens = go(lens, lensTo, 0.7);
  house = go(house, houseTo, 0.6);
  down = go(down, sitting ? 1 : 0, 0.9);
  U.house.value = 0.015 + 0.985 * house;
  const room = ride >= 0 ? 'outside' : roomAt(walker.pos);
  if (ride < 0 && room === 'outside') stage.island.idle(calm() ? 0 : dt);
  const shifting = stage.cinema.update(dt, walker.pos, room, calm());
  // 바깥에서는 물과 트램이 움직이므로 계속 그린다.
  const alive = !calm() && !here && (room !== 'hall' || (step === 'ticket' && !sitting));
  // 끌어서 돌린 것은 장면 사이에 들어오므로, 마지막으로 그린 모습과 견준다.
  const now3 = [walker.pos.x, walker.pos.z, walker.pos.y, walker.foot, walker.lookYaw, walker.lookPitch, lens, down, house].join();
  const moved = shifting || alive || drawn !== now3;
  drawn = now3;

  frames++;
  if (now - since > 1000) {
    const fps = (frames * 1000) / (now - since);
    // 느린 기기에서는 선명도를 한 단계씩 낮춘다.
    slow = moved && since && fps < 28 ? slow + 1 : 0;
    if (slow > 2 && cap > 0.75) { cap = cap > 1 ? Math.max(1, cap - 0.5) : 0.75; stage.lighten(); slow = 0; stage.resize(cap); dirty = true; }
    if (!$('menu').hidden) $('stats').textContent = `${stage.backend} · 화질 ${{ low: '가벼움', mid: '보통', high: '높음' }[level]} · 초당 ${Math.round(fps)}장 · 선명도 ${Math.min(devicePixelRatio, cap)}배`;
    frames = 0; since = now;
  }
  if (!moved && !dirty) return; // 멈춰 있으면 그리지 않아 배터리를 아낀다
  dirty = false;
  document.body.classList.toggle('riding', ride >= 0);
  const k = ease(lens);
  if (ride >= 0) {
    stage.island.seatInTram(cabin, 0, 0.35 + tall, -1.7);
    stage.aim(cabin, cabin.y, stage.island.tramYaw + walker.lookYaw, walker.lookPitch, 0);
  } else {
    const s = ease(down); // 앉으면 눈이 낮아지며 등받이 쪽으로 물러난다
    stage.aim({ x: walker.pos.x, z: walker.pos.z + 0.3 * s }, walker.foot + tall + (plan.seating.eye - tall) * s, walker.lookYaw, walker.lookPitch, k);
  }
  if (stage.render(room, calm() ? 9 : dt)) dirty = true;
  $('where').textContent = whereNow();
  if (step !== 'seated' || looking) updateCard();
}

addEventListener('resize', () => { if (!flat) { stage.resize(cap); dirty = true; } if (!reader.hidden) placeReader(); });

async function start() {
  const loading = loadPosts();
  $('textOnly').onclick = () => { location.search = 'text'; };
  try {
    if (query.has('text')) throw new Error('글만 보기');
    await stage.init(canvas);
    await stage.setTime('now');
    document.body.classList.add('walking');
    stage.renderer.setAnimationLoop(frame);
  } catch (e) {
    console.warn(e);
    flat = true;
    document.body.classList.add('flat');
    $('where').textContent = '글만 보기';
  }
  posts = await loading;
  const id = decodeURIComponent(location.hash.replace(/^#read-/, ''));
  const linked = location.hash.startsWith('#read-') && posts.find((p) => p.id === id);
  if (!flat) {
    stage.cinema.setPosts(postsAt(posts, 'cinema'));
    walker.place([platform.x + 2.3, platform.z + 0.4], -1.2);
    if (!linked && !calm() && !query.has('skip')) { step = 'ride'; ride = 0; walker.yaw = 0; }
  }
  $('loading').classList.add('off');
  updateCard();
  if (linked && !flat && linked.place !== 'cinema') {
    const b = buildings.find((q) => q.id === linked.place);
    if (b) walker.place(b.front, (b.yaw * Math.PI) / 180);
    readHere(linked);
  } else if (linked) { ticket = linked; if (!flat) stage.cinema.setScreen(linked); sit(); }
  document.body.dataset.ready = '1';
}
start().then(() => {
  if (query.has('photo')) import('./photo').then((m) => m.setup(stage, posts));
  else if (!flat) stage.rest(() => { dirty = true; });
});
