import './style.css';
import { plan, roomAt } from './plan';
import { cinemaPosts, loadPosts, meta, renderPost, type Post } from './posts';
import { Stage } from './scene';
import { Walker } from './walker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), reader = $('reader'), article = $('article'), kiosk = $<HTMLDialogElement>('kiosk');
const calmBox = $<HTMLInputElement>('calm');

type Step = 'arrive' | 'ticket' | 'seated' | 'leave' | 'done';
let step: Step = 'arrive';
let ticket: Post | null = null;
let posts: Post[] = [];
let guiding = false;
let lens = 0;         // 0 걷는 눈, 1 스크린에 맞춘 눈
let house = 1;        // 상영관 조명
let lensTo = 0, houseTo = 1;
let dirty = true;
let flat = false;     // 3D를 열 수 없는 기기

const stage = new Stage();
const walker = new Walker(canvas, $('stick'));

calmBox.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
const calm = () => calmBox.checked;
const setCalm = () => document.body.classList.toggle('calm', calm());
calmBox.onchange = setCalm; setCalm();

const names: Record<string, string> = { outside: '시네마테크 앞', ...Object.fromEntries(plan.rooms.map((r) => [r.id, r.name])) };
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
  if (flat) return card('이 기기에서는 3D 화면을 열 수 없어 글만 보여 드려요.', ['글 고르기', openKiosk]);
  if (guiding) return card('안내를 따라 걷고 있어요. 직접 움직이면 안내가 멈춥니다.', ['멈추기', () => walker.stop()]);
  if (step === 'arrive') {
    const atKiosk = plan.kiosks.some((k) => dist(k.x, k.z + 1) < 1.8);
    return atKiosk ? card('키오스크에서 읽을 글을 고르세요.', ['글 고르기', openKiosk])
      : card('로비의 키오스크에서 읽을 글을 고를 수 있어요.', ['키오스크까지 안내', () => guide(plan.routes.toKiosk, 0)], ['여기서 바로 고르기', openKiosk]);
  }
  if (step === 'ticket') return dist(plan.seat.x, plan.seat.z) < 1.6
    ? card('여기가 자리예요. 앉으면 불이 꺼지고 글이 시작됩니다.', ['자리에 앉기', sit])
    : card(`「${ticket!.title}」 표를 받았어요. 바닥의 화살표가 자리까지 이어집니다.`, ['자리까지 안내', () => guide(plan.routes.toSeat, 0)], ['바로 읽기', sit]);
  if (step === 'leave') return roomAt(walker.pos) === 'outside'
    ? finishWalk()
    : card('여운 길을 지나 밖으로 나갈 수 있어요.', ['밖까지 안내', () => guide(plan.routes.toOutside, Math.PI)], ['다른 글 고르기', openKiosk]);
  if (step === 'done') return card('다 읽고 나왔어요.', ['다른 글 고르기', openKiosk], ['처음 자리로', restart]);
}

async function guide(route: number[][], yaw: number) {
  if (calm()) { walker.place(route.at(-1)!, yaw); dirty = true; return updateCard(); }
  guiding = true; updateCard();
  await walker.follow(route, yaw);
  guiding = false; updateCard();
}

// ---- 글 고르기 ----
function openKiosk() {
  walker.stop();
  const { posts: list, hasCinema } = cinemaPosts(posts);
  $('kioskNote').textContent = hasCinema ? '고른 글이 상영관 스크린에 올라갑니다.' : '아직 영화 글이 없어 블로그의 모든 글을 보여 드려요.';
  $('posts').replaceChildren(...list.map((p) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    const t = document.createElement('strong'), m = document.createElement('span');
    t.textContent = p.title; m.textContent = meta(p);
    b.append(t, m); b.onclick = () => choose(p); li.append(b);
    return li;
  }));
  if (!list.length) $('kioskNote').textContent = '지금은 글을 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.';
  kiosk.showModal();
}
$('kioskClose').onclick = () => kiosk.close();
kiosk.addEventListener('click', (e) => { if (e.target === kiosk) kiosk.close(); });

function choose(p: Post) {
  kiosk.close();
  ticket = p;
  if (flat) return void sit();
  // 로비가 아닌 곳에서 골랐으면 키오스크 앞에서 표를 받은 것으로 한다.
  if (step === 'done' || step === 'leave' || roomAt(walker.pos) === 'outside') walker.place(plan.routes.toSeat[0], 0);
  step = 'ticket'; houseTo = 1; dirty = true;
  stage.showArrows(plan.routes.toSeat);
  updateCard();
}

// ---- 앉아서 읽기 ----
function placeReader() {
  // 글을 읽기에 스크린이 너무 작으면(휴대폰) 화면 전체를 쓴다.
  const r = flat ? null : stage.screenRect();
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
  if (!flat) {
    walker.place([plan.seat.x, plan.seat.z], 0);
    stage.showArrows(null); stage.setScreen(true);
    lensTo = 1; houseTo = 0;
    if (calm()) { lens = 1; house = 0; }
    dirty = true;
  }
  article.innerHTML = renderPost(post);
  const end = document.createElement('div');
  end.className = 'end';
  const out = document.createElement('button');
  out.type = 'button'; out.className = 'main'; out.textContent = flat ? '다른 글 고르기' : '다 읽었어요, 여운 길로'; out.onclick = stand;
  end.append(out);
  if (/^https:/.test(post.permalink)) {
    const a = document.createElement('a');
    a.href = post.permalink; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '블로그에서 열기';
    end.append(a);
  }
  article.append(end);
  try { history.replaceState(null, '', `#read-${encodeURIComponent(post.id)}`); } catch { /* 주소를 바꿀 수 없는 틀 안 */ }
  await wait(flat ? 0 : 2200);
  if (step !== 'seated') return;
  placeReader();
  reader.hidden = false;
  article.scrollTop = 0;
  requestAnimationFrame(() => reader.classList.add('on'));
  article.focus({ preventScroll: true });
}

async function stand() {
  if (step !== 'seated') return;
  step = 'leave';
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 위와 같다 */ }
  reader.classList.remove('on');
  await wait(700);
  reader.hidden = true;
  document.body.classList.remove('reading');
  if (flat) { step = 'arrive'; updateCard(); return openKiosk(); }
  document.body.classList.add('walking');
  lensTo = 0; houseTo = 0.45; // 나가는 동안은 반쯤 어둡게 둔다
  if (calm()) { lens = 0; house = houseTo; }
  stage.setScreen(false); stage.showArrows(plan.routes.toOutside);
  walker.enabled = true; dirty = true;
  updateCard();
  $('cardButtons').querySelector('button')?.focus({ preventScroll: true });
}
$('readerClose').onclick = stand;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && step === 'seated' && !reader.hidden) stand(); });

function finishWalk() { step = 'done'; ticket = null; houseTo = 1; stage.showArrows(null); updateCard(); }
function restart() { step = 'arrive'; walker.place([plan.start.x, plan.start.z], 0); dirty = true; updateCard(); }

// ---- 설정 ----
$('menuButton').onclick = () => {
  const open = $('menu').hidden;
  $('menu').hidden = !open;
  $('menuButton').setAttribute('aria-expanded', String(open));
};

// ---- 매 장면 ----
let last = 0, cap = 2, frames = 0, since = 0, slow = 0;
const ease = (k: number) => k * k * (3 - 2 * k);
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  const before = [walker.pos.x, walker.pos.z, walker.yaw, walker.pitch, lens, house].join();
  if (walker.enabled) walker.update(dt);
  const go = (v: number, to: number, s: number) => (v < to ? Math.min(to, v + dt * s) : Math.max(to, v - dt * s));
  lens = go(lens, lensTo, 0.7);
  house = go(house, houseTo, 0.6);
  const moved = before !== [walker.pos.x, walker.pos.z, walker.yaw, walker.pitch, lens, house].join();

  frames++;
  if (now - since > 1000) {
    const fps = (frames * 1000) / (now - since);
    // 느린 기기에서는 선명도를 한 단계씩 낮춘다.
    slow = moved && since && fps < 28 ? slow + 1 : 0;
    if (slow > 2 && cap > 1) { cap = Math.max(1, cap - 0.5); slow = 0; stage.resize(cap); dirty = true; }
    if (!$('menu').hidden) $('stats').textContent = `${stage.backend} · 초당 ${Math.round(fps)}장 · 선명도 ${Math.min(devicePixelRatio, cap)}배`;
    frames = 0; since = now;
  }
  if (!moved && !dirty) return; // 멈춰 있으면 그리지 않아 배터리를 아낀다
  dirty = false;
  stage.setHouse(house);
  stage.aim(walker.pos, 1.6 + (plan.seat.eye - 1.6) * ease(lens), walker.yaw, walker.pitch, ease(lens));
  stage.render();
  $('where').textContent = names[roomAt(walker.pos)];
  if (step !== 'seated') updateCard();
}

addEventListener('resize', () => { if (!flat) { stage.resize(cap); dirty = true; } if (!reader.hidden) placeReader(); });

async function start() {
  const loading = loadPosts();
  try {
    await stage.init(canvas);
    document.body.classList.add('walking');
    stage.renderer.setAnimationLoop(frame);
  } catch (e) {
    console.warn(e);
    flat = true;
    document.body.classList.add('flat');
    $('where').textContent = '글만 보기';
  }
  posts = await loading;
  updateCard();
  const id = decodeURIComponent(location.hash.replace(/^#read-/, ''));
  const linked = location.hash.startsWith('#read-') && posts.find((p) => p.id === id);
  if (linked) { ticket = linked; sit(); }
  document.body.dataset.ready = '1';
}
start();
