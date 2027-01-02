import './font.css';
import './style.css';
import { deckAt, quay, strips } from './bridge';
import { findWay } from './way';
import { buildings, halts, inPolygon, landing, lanes, outline, loop, restFace, rests, restSpot, road, shuttleStops, SIT, square, type Rest } from './ground';
import { BACK, besideStop, doorSpot, platformNear, Trip, type Kind } from './trip';
import { Minimap } from './minimap';
import { phase, ready } from './progress';
import { U } from './look';
import { lobbySeats, type LobbySeat, drawSeat, gait, LIP, hallOf, isHall, LIFT, lift, liftTop, onLift, plan, refugeOut, restBenches, roomAt, routeOut, routeToSeat, seatName, seatStand, type HallId, type Seat } from './plan';
import { hallFor, loadPosts, meta, nextOf, postsAt, renderPost, search, type Post } from './posts';
import { ease as eased } from './ease';
import { melt, Opening, seen } from './opening';
import { choose as chooseQuality, chosen, level } from './quality';
import { Stage } from './scene';
import type { When } from './sky';
import site from './site.json';
import { sound, type Ear } from './sound';
import { floorOf } from './place';
import { Walker } from './walker';
import { Vector3 } from 'three/webgpu';
import { fontFor } from './type';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), reader = $('reader'), article = $('article'), kiosk = $<HTMLDialogElement>('kiosk');
const query = new URLSearchParams(location.search), pace = Number(query.get('pace')) || 1; // pace는 화면 검사를 빨리 돌릴 때만 쓴다
const calmBox = $<HTMLInputElement>('calm');

type Step = 'open' | 'ride' | 'arrive' | 'ticket' | 'seated' | 'leave' | 'done';
let step: Step = 'arrive';
let ticket: Post | null = null;
let seat: Seat = drawSeat('hall', false);  // 표에 찍힌 자리. 표를 받을 때마다 새로 정한다
let posts: Post[] = [];
let guiding = false;
let show: Opening | null = null; // 처음 온 사람에게 보여 주는 오프닝
let gotOff = () => {}; // 트램에서 내렸음을 알린다. 무거운 준비는 그때 한다
let ride = -1;        // 트램을 타고 온 거리(m), 타지 않으면 -1
let tall = 1.6;       // 눈높이
const wheels = () => eased.height === 'wheel';
let lens = 0;         // 0 걷는 눈, 1 스크린에 맞춘 눈
let house = 1;        // 상영관 조명
let lensTo = 0, houseTo = 1;
let down = 0;         // 0 섬, 1 앉음
let next: ReturnType<typeof nextOf> = null; // 퇴장 통로에 걸린 이어 읽을 글
const read = new Set<string>();
let bench = -1;       // 앉아 있는 퇴장 통로의 의자
let perch: { x: number; z: number; yaw: number; out: number[]; inside: boolean } | null = null; // 앉아 있는 바깥의 쉴 자리나 로비의 의자
let liftTo = 0, riding = false;
let looking = false;  // 앉아서 글 대신 상영관을 둘러보는 동안
let dirty = true;
let flat = false;     // 3D를 열 수 없는 기기
let here: { step: Step; ticket: Post | null } | null = null; // 건물 앞에 선 채로 읽는 동안, 읽기 전의 상태

const stage = new Stage();
const walker = new Walker(canvas, $('stick'));
const mini = new Minimap($<HTMLCanvasElement>('mini'));

calmBox.checked = eased.calm;
const calm = () => calmBox.checked;
const setCalm = () => { document.body.classList.toggle('calm', calm()); U.calm.value = calm() ? 1 : 0; dirty = true; };
calmBox.onchange = () => { eased.set('calm', calmBox.checked); setCalm(); if (calm() && trip) void arriveNow(); }; // 움직임을 멈추면 타고 있던 차도 서므로 바로 도착한다
 setCalm();

const names: Record<string, string> = { outside: '섬', ...Object.fromEntries(plan.rooms.map((r) => [r.id, r.name])) };
const whereNow = () => {
  const r = roomAt(walker.pos);
  if (ride >= 0) return '수소트램';
  if (trip && trip.stage !== 'wait') return trip.kind === 'tram' ? '수소트램' : '무인 셔틀';
  if (r !== 'outside') return names[r];
  if (walker.pos.x < -340 && inPolygon(walker.pos.x, walker.pos.z, quay) && (walker.pos.y ?? 0) < -2) return '건너편 물가 광장';
  { const y = walker.pos.y ?? 0, h = deckAt(walker.pos.x, walker.pos.z, y); if (h !== null && Math.abs(h - y) < 0.3) return walker.pos.z > 280 || walker.pos.z < -300 ? '둘레길 육교' : '보도교'; }
  if (Math.hypot(walker.pos.x - square.x, walker.pos.z - square.z) < 34) return '중앙광장';
  for (const h of halts) if (Math.hypot(walker.pos.x - h.east.x, walker.pos.z - h.east.z) < 30 && walker.pos.x < h.east.x + 14) return `${h.name} 정류장`;
  const b = buildings.find((q) => Math.abs(walker.pos.x - q.at[0]) < q.half[0] + 34 && Math.abs(walker.pos.z - q.at[1]) < q.half[1] + 34);
  return b ? `${b.name} 앞` : names.outside;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));
const dist = (x: number, z: number) => Math.hypot(walker.pos.x - x, walker.pos.z - z);

// ---- 다음에 할 일을 알려 주는 카드 ----
type Btn = [label: string, run: () => void];
let cardKey = '', more = '';
/** 작은 화면(휴대폰)에서는 짧은 말과 단추 두 개까지만 보이고, 나머지는 '더 보기'에 넣는다. */
const slim = matchMedia('(max-width: 560px), (max-height: 460px)');
slim.onchange = () => { cardKey = ''; updateCard(); };
function card(says: string | [long: string, short: string], ...all: Btn[]) {
  const text = typeof says === 'string' ? says : says[slim.matches ? 1 : 0], list = text + all.map((b) => b[0]).join('|'), key = list + (more === list);
  if (key === cardKey) return;
  const fold = slim.matches && all.length > 2 && more !== list, buttons: Btn[] = fold ? [all[0], ['더 보기', () => { more = list; updateCard(); }]] : all;
  if (more !== list) more = '';
  const spot = [...$('cardButtons').children].indexOf(document.activeElement as Element);
  cardKey = key;
  $('cardText').textContent = text;
  $('cardButtons').replaceChildren(...buttons.map(([label, run], i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = run;
    if (!i) b.className = 'main';
    return b;
  }));
  // 오프닝에서 소리를 켠 뒤 같은 단추에 머문다. 첫 단추로 옮기면 한 번 더 눌렀을 때 건너뛰게 된다.
  if (spot >= 0) ($('cardButtons').children[step === 'open' ? spot : 0] as HTMLElement | undefined)?.focus();
}

function updateCard() {
  if (flat) return card('이 기기에서는 3D 화면을 열 수 없어 글만 보여 드려요.', ['글 고르기', () => openKiosk()]);
  if (step === 'open') { const v = !sound.audible; return card('트램을 타고 섬으로 들어가고 있어요.', ['건너뛰기', getOff], [v ? '소리 켜기' : '소리 끄기', () => mute(v)]); }
  const near = step === 'leave' && bench < 0 && roomAt(walker.pos) === 'after' ? restBenches.findIndex((b) => dist(b.x, b.z) < 2.8) : -1;
  if (guiding && !riding && near >= 0) return card('퇴장 통로를 걷고 있어요. 의자에 앉아 쉴 수 있어요.', ['의자에 앉기', () => rest(near)], ['멈추기', () => walker.stop()]);
  if (guiding && !riding) return card(['안내를 따라 걷고 있어요. 직접 움직이면 안내가 멈춥니다.', '안내를 따라 걷고 있어요.'], ['멈추기', () => walker.stop()]);
  if (step === 'ride') return card([`무인 수소트램이 ${halts[0].name} 정류장으로 가고 있어요. 끌어서 둘러볼 수 있어요.`, `${halts[0].name} 정류장으로 가고 있어요.`], ['바로 내리기', getOff]);
  if (trip) return tripCard(trip);
  if (perch) return card(perch.inside ? (wheels() ? '탁자 앞에서 쉬고 있어요.' : '로비 의자에 앉아 쉬고 있어요.') : wheels() ? '쉴 자리 가운데에 멈춰 쉬고 있어요.' : '바깥 의자에 앉아 쉬고 있어요.', [wheels() ? '다시 가기' : '일어서기', getUp], perch.inside && (step === 'arrive' || step === 'done') ? ['글 고르기', () => { getUp(); openKiosk(); }] : ['섬 지도', openMap]);
  if (riding) return card(liftTo ? '승강기로 뒤쪽 휠체어석에 올라가고 있어요.' : '승강기로 내려가고 있어요.');
  if (rideCard()) return;
  // 승강기와 대피 공간의 단추는 글을 골랐는지와 상관없이 늘 나온다
  if (step !== 'seated' && bench < 0) {
    if (roomAt(walker.pos) === 'refuge') return card(['불이 나면 방화문을 닫고 경사로로 나가요. 도움이 필요하면 여기서 기다리며 인터폰으로 직원을 불러요.', '불이 났을 때 나가거나 기다리는 곳이에요.'], ['경사로로 나가기', () => guide(refugeOut, Math.PI)]);
    if (roomAt(walker.pos) === 'hall' && onLift(walker.pos)) return card('휠체어 승강기예요.', lift.y ? ['내려가기', () => ride2(0)] : ['올라가기', () => ride2(liftTop)]);
    const up = (walker.pos.y ?? 0) > 1, here = up ? liftTop : 0;
    if (byLift() && (up ? !(step === 'ticket' && atSeat()) : step === 'arrive' || step === 'done')) return lift.y === here
      ? card(up ? '휠체어 승강기 앞이에요. 아래층 통로로 내려가요.' : '휠체어 승강기 앞이에요. 뒤쪽 휠체어석으로 올라가요.', [up ? '타고 내려가기' : '타고 올라가기', () => boardLift(up ? 0 : liftTop)])
      : liftTo === here ? card('승강기가 오고 있어요.') : card('승강기가 아래층에 있어요.', ['승강기 부르기', () => { liftTo = here; sound.lift(); updateCard(); }]);
  }
  if (step === 'arrive' || step === 'done') {
    const r = roomAt(walker.pos) === 'outside' && nearRest();
    if (r) return card(wheels() ? ['쉴 자리예요. 가운데가 휠체어 자리로 비어 있어요.', '가운데가 휠체어 자리예요.'] : ['쉴 자리예요. 앉아서 둘러볼 수 있어요.', '쉴 자리예요.'], [wheels() ? '휠체어 자리에 멈추기' : '의자에 앉기', () => settle(r)], ['섬 지도', openMap]);
    const b = buildings.find((q) => q.id !== 'cinema' && Math.abs(walker.pos.x - q.at[0]) < q.half[0] + 26 && Math.abs(walker.pos.z - q.at[1]) < q.half[1] + 26);
    const n = b ? postsAt(posts, b.id).length : 0;
    if (b && n) return card([`${b.name}에 ${b.topic} 글이 ${n}편 있어요. 아직 안에는 들어갈 수 없어 문 앞에서 읽습니다.`, `${b.name}에 ${b.topic} 글이 ${n}편 있어요.`], ['글 고르기', () => openKiosk(b.id)], ['섬 지도', openMap]);
    if (b) return card([`${b.name}, ${b.topic} 글이 놓일 건물이에요. 지금은 바깥만 볼 수 있어요.`, `${b.name} 앞이에요. 지금은 바깥만 볼 수 있어요.`], ['시네마테크로 가기', () => jump('cinema')], ['섬 지도', openMap]);
  }
  const chair = bench < 0 && ['arrive', 'done', 'ticket'].includes(step) ? nearChair() : undefined, sit2: Btn[] = chair ? [[wheels() ? '탁자 앞에 멈추기' : '의자에 앉기', () => settle(chair)]] : [];
  if (chair && step !== 'ticket') return card(wheels() ? ['휠체어 자리로 비워 둔 탁자예요. 쉬어 갈 수 있어요.', '휠체어 자리로 비워 둔 탁자예요.'] : ['앉아서 쉬어 갈 수 있어요.', '앉을 수 있는 의자예요.'], ...sit2, ['키오스크까지 안내', () => toKiosk()]);
  if (step === 'arrive' || (step === 'done' && roomAt(walker.pos) === 'lobby')) {
    if (back && walker.pos.x > 12) return card('다 읽고 로비로 돌아왔어요.', ['다른 글 고르기', () => openKiosk()], ['키오스크까지 안내', () => toKiosk()], ['섬 지도', openMap]);
    const atKiosk = plan.kiosks.some((k) => dist(k.x, k.z + 1) < 1.8);
    // 트램에서 내린 승강장에서는 섬 안을 도는 트램을 어디서 타는지도 알린다. 작은 화면에는 섬 지도에 있다
    const tram: Btn[] = !slim.matches && platformNear(walker.pos)?.i === 0 ? [['트램 타러 가기', () => toTram(0)]] : [];
    return atKiosk ? card('키오스크에서 읽을 글을 고르세요.', ['글 고르기', () => openKiosk()])
      : card(['시네마테크 로비의 키오스크에서 읽을 글을 고를 수 있어요.', '시네마테크에서 읽을 글을 골라 보세요.'], ['키오스크까지 안내', () => toKiosk()], ['여기서 바로 고르기', () => openKiosk()], ...tram);
  }
  if (step === 'seated') return looking && card(['자리에 앉아 있어요. 끌어서 상영관을 둘러볼 수 있어요.', '끌어서 상영관을 둘러보세요.'], ['글로 돌아가기', backToText], ['퇴장 통로로 나가기', stand]);
  if (bench >= 0) return next
    ? card(`이어 읽을 글은 「${next.post.title}」예요(${next.why}).`, ['이 글 표 뽑기', () => again(next!.post)], ['일어서기', getUp])
    : card('퇴장 통로의 의자에 앉아 있어요.', ['일어서기', getUp]);
  if (step === 'ticket') return atSeat()
    ? card([`여기가 ${seatName(seat)}, 표에 적힌 자리예요. 앉으면 불이 꺼지고 글이 시작됩니다.`, `${seatName(seat)}, 표에 적힌 자리예요.`], ['자리에 앉기', sit])
    : card([`「${ticket!.title}」 표를 받았어요. 자리는 ${hallName(seat.hall)} ${seatName(seat)}이고, 바닥의 화살표가 이어집니다.`, `표를 받았어요. 자리는 ${hallName(seat.hall)} ${seatName(seat)}이에요.`], ['자리까지 안내', () => guide(routeToSeat(seat, from), ...facing(), seat.y)], ...sit2, ['바로 읽기', sit]);
  if (step === 'leave') {
    if (roomAt(walker.pos) === 'lobby' || roomAt(walker.pos) === 'outside') return finishWalk();
    const sitDown: Btn[] = near >= 0 ? [['의자에 앉기', () => rest(near)]] : [], out: Btn = ['로비까지 안내', stroll];
    if (near === 2 && next) return card([`벽에 이어 읽을 글이 걸려 있어요. 「${next.post.title}」(${next.why}).`, '벽에 이어 읽을 글이 걸려 있어요.'], ['이 글 표 뽑기', () => again(next!.post)], ...sitDown, out);
    return card('퇴장 통로를 지나 로비로 돌아갈 수 있어요.', out, ...sitDown, ['다른 글 고르기', () => openKiosk()]);
  }
  if (step === 'done') return card('다 읽고 나왔어요.', ['다른 글 고르기', () => openKiosk()], ['섬 지도', openMap]);
}

// ---- 퇴장 통로의 의자 ----
function rest(i: number) {
  bench = i; walker.stop(); walker.place([restBenches[i].x, restBenches[i].z], Math.PI / 2); walker.pitch = 0.09; walker.rooted = true; sitting = true;
  if (calm()) down = 1;
  dirty = true; updateCard();
}
/** 바깥의 쉴 자리에 앉는다. 휠체어로는 비어 있는 가운데에 선다. */
const nearRest = () => rests.find((r) => { const [x, z] = restSpot(r, 0, 1); return dist(x, z) < 3.4; });
/** 가까이 있는 로비의 의자. 휠체어로는 의자를 빼 둔 탁자만 고른다. */
const nearChair = () => (roomAt(walker.pos) !== 'lobby' ? undefined : lobbySeats.filter((s) => s.wheel === wheels()).map((s) => ({ s, d: Math.min(dist(s.x, s.z), dist(s.out[0], s.out[1])) })).filter((q) => q.d < 1.15).sort((a, b) => a.d - b.d)[0]?.s);
function settle(r: Rest | LobbySeat) {
  if ('out' in r) perch = { ...r, inside: true };
  else { const [u, d] = wheels() ? SIT.wheel : SIT.seat, [x, z] = restSpot(r, u, d); perch = { x, z, yaw: restFace(r, u), out: restSpot(r, u, 1.1), inside: false }; }
  walker.stop(); walker.place([perch.x, perch.z], perch.yaw); walker.rooted = true; sitting = !wheels();
  if (calm() && sitting) down = 1;
  dirty = true; updateCard();
}
function getUp() {
  if (perch) {
    const [x, z] = perch.out; perch = null; sitting = walker.rooted = false; walker.place([x, z], walker.yaw);
    if (calm()) down = 0;
    dirty = true; return updateCard();
  }
  if (bench < 0) return;
  const b = restBenches[bench]; bench = -1; sitting = walker.rooted = false; walker.place([b.x - 1.1, b.z], walker.yaw);
  if (calm()) down = 0;
  dirty = true; updateCard();
}
async function again(p: Post) { walker.stop(); getUp(); if (!calm()) await veil(true); choose(p); veil(false); }

/** 퇴장 통로를 천천히 걸어 로비로 돌아간다. 이어 읽을 글이 걸린 마지막 벽 앞에서 한 번 멈춘다. */
function stroll() {
  const route = routeOut(seat), wall = restBenches[2].z, i = route.findIndex((p) => p[0] === 21.4) + 1;
  if (next && !(roomAt(walker.pos) === 'after' && walker.pos.z > wall - 1.5)) return guide([...route.slice(0, i), [21.8, wall]], Math.PI / 2);
  return guide(route.slice(i), 1.1);
}

// ---- 휠체어 승강기 ----
let landed: (() => void) | null = null;
/** 승강기 문 앞에 서 있는지 */
const byLift = () => roomAt(walker.pos) === 'hall' && walker.pos.x < plan.lift.x0 && dist(plan.lift.x0, LIFT[1]) < 1.7 && [0, liftTop].some((y) => Math.abs((walker.pos.y ?? 0) - y) < 0.1);
/** 문 앞에서 타고, 다른 층에 내려 문 앞에 선다. */
async function boardLift(to: number) {
  const out = [-hallOf('hall').side[0], LIFT[1]];
  if (calm()) { lift.y = liftTo = to; walker.place(out, walker.yaw, to); dirty = true; return updateCard(); }
  guiding = true; updateCard();
  if (await walker.follow([[walker.pos.x, walker.pos.z], LIFT], Math.PI / 2) && onLift(walker.pos)) { await ride2(to); await walker.follow([[walker.pos.x, walker.pos.z], out], Math.PI / 2); }
  guiding = false; updateCard();
}
function ride2(to: number): Promise<void> {
  if (lift.y === to) return Promise.resolve();
  if (calm()) { lift.y = liftTo = to; walker.pos.y = walker.foot = to; dirty = true; return Promise.resolve(); }
  liftTo = to; riding = true; walker.rooted = true; sound.lift(); updateCard();
  return new Promise((r) => { landed = r; });
}
function moveLift(dt: number) {
  if (!riding && liftTo && !onLift(walker.pos) && (walker.pos.y ?? 0) < 1) liftTo = 0; // 아무도 쓰지 않으면 내려와 기다린다
  lift.going = lift.y !== liftTo;
  if (lift.going && Math.max(...lift.open) > 0) return; // 문이 다 닫혀야 움직인다
  if (!lift.going) { if (riding && lift.open[liftTo ? 1 : 0] > 0.8) { riding = walker.rooted = false; landed?.(); landed = null; updateCard(); } return; }
  const was = lift.y; lift.y = was < liftTo ? Math.min(liftTo, was + dt * 0.6) : Math.max(liftTo, was - dt * 0.6);
  if (riding) walker.pos = { ...walker.pos, y: lift.y };
  else if (lift.y === liftTo) updateCard();
}

function toKiosk() {
  if (Math.hypot(walker.pos.x, walker.pos.z - 20) > 190) walker.place(buildings[0].front, 0);
  guide(plan.routes.toKiosk, 0);
}

const hallName = (h: HallId) => plan.rooms.find((r) => r.id === h)!.name;
/** 자리에서 스크린 가운데를 보는 방향 */
const facing = (): [number, number] => {
  const S = hallOf(seat.hall), s = S.screen, d = seat.z - s.z, x = seat.x - S.cx;
  return [Math.atan2(x, d), Math.atan2(s.y + s.h / 2 - seat.y - S.eye, Math.hypot(x, d)) * 0.8];
};
const atSeat = () => { const s = seatStand(seat); return dist(s.x, s.z) < 1.1 && Math.abs((walker.pos.y ?? 0) - seat.y) < 0.4; };

/** 벽과 건물을 돌아 안내 길을 따라 걷는다. 걸어서 닿을 수 없는 자리에 있으면 안내 길의 끝으로 옮겨 준다. */
async function walkWay(route: number[][], yaw: number, tilt = 0, y = 0): Promise<boolean> {
  const way = findWay(walker.pos, route); if (way) return walker.follow([[walker.pos.x, walker.pos.z], ...way], yaw, tilt);
  walker.stop(); await veil(true); walker.place(route.at(-1)!, yaw, y); walker.pitch = tilt; dirty = true; await veil(false);
  return true;
}
async function guide(route: number[][], yaw: number, tilt = 0, y = 0) {
  if (perch) getUp();
  if (calm()) { if (y > liftTop - 0.1 && seat.rear) lift.y = liftTo = liftTop; walker.place(route.at(-1)!, yaw, y); walker.pitch = tilt; dirty = true; return updateCard(); }
  guiding = true; document.body.classList.add('steered'); updateCard();
  // 뒤쪽 휠체어석은 승강기까지 걸어가 타고, 내려서 마저 걷는다.
  const at = route.findIndex((p) => p === LIFT), up = y > 1;
  if (at >= 0 && (up ? (walker.pos.y ?? 0) < 1 : (walker.pos.y ?? 0) > 1)) {
    const there = await walkWay(route.slice(0, at + 1), up ? Math.PI : 0);
    if (!there || !onLift(walker.pos)) { guiding = false; return updateCard(); }
    await ride2(up ? liftTop : 0);
    await walker.follow([[walker.pos.x, walker.pos.z], ...route.slice(at + 1)], yaw, tilt);
  } else await walkWay(route, yaw, tilt, y);
  guiding = false; updateCard();
}

// ---- 글 고르기 ----
let stock: Post[] = [], stockNote = '';
const find = $<HTMLInputElement>('find');
function openKiosk(place = 'cinema') {
  walker.stop();
  stock = flat ? posts : postsAt(posts, place);
  stockNote = flat || place !== 'cinema' ? '' : ' 1분이면 읽는 글은 2관, 나머지는 1관에서 상영해요.';
  find.value = ''; $('findRow').hidden = stock.length < 9;
  listPosts();
  kiosk.showModal();
  kiosk.scrollTop = 0;
}
find.oninput = listPosts;

function listPosts() {
  const list = search(stock, find.value);
  $('kioskNote').textContent = !stock.length ? '지금은 글을 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.'
    : !list.length ? '찾는 글이 없어요. 다른 말로 찾아 보세요.' : `${list.length}편이 있어요.${stockNote}`;
  let year = '';
  $('posts').replaceChildren(...list.flatMap((p) => {
    const head = document.createElement('li'), y = p.date.slice(0, 4), first = stock.length > 8 && y !== year;
    if (first) { year = y; head.className = 'year'; head.textContent = `${y}년`; }
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    const t = document.createElement('strong'), m = document.createElement('span');
    t.textContent = p.title; m.textContent = [meta(p), ...(stock[0]?.place === 'cinema' ? [hallName(hallFor(p))] : []), ...p.tags.slice(0, 2)].join(' · ');
    b.append(t, m); b.onclick = () => choose(p); li.append(b);
    return first ? [head, li] : [li];
  }));
}
$('kioskClose').onclick = () => kiosk.close();
kiosk.addEventListener('click', (e) => { if (e.target === kiosk) kiosk.close(); });

let from: number[] = [plan.kioskStand.x, plan.kioskStand.z]; // 표를 받은 자리
function choose(p: Post) {
  kiosk.close();
  if (!flat && p.place !== 'cinema') return void readHere(p);
  ticket = p;
  if (flat) return void sit();
  // 로비가 아닌 곳에서 골랐으면 키오스크 앞에서 표를 받은 것으로 한다.
  if (roomAt(walker.pos) !== 'lobby') { getUp(); walker.place([plan.kioskStand.x, plan.kioskStand.z], 0); }
  from = [plan.kioskStand.x, plan.kioskStand.z];
  step = 'ticket'; houseTo = 1; dirty = true; seat = drawSeat(hallFor(p), wheels()); sound.ticket();
  stage.cinema.showArrows(routeToSeat(seat, from)); stage.cinema.setScreen(seat.hall, null); stage.cinema.curtain(false, true);
  const t = $('ticket');
  t.querySelector('b')!.textContent = p.title; t.querySelector('span')!.textContent = meta(p); t.querySelector('i')!.textContent = `${hallName(seat.hall)} ${seatName(seat)}`;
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
  const r = flat || here ? null : stage.screenRect(seat.hall);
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
    if (!atSeat()) { await veil(true); if (seat.rear) lift.y = liftTo = liftTop; const s = seatStand(seat); walker.place([s.x, s.z], ...([facing()[0], seat.y] as const)); walker.pitch = facing()[1]; veil(false); }
    sitting = true; walker.rooted = true; walker.foot = seat.y;
    stage.cinema.dimArrows(true); stage.cinema.setScreen(seat.hall, post); stage.cinema.curtain(true); sound.begin();
    $('ticket').hidden = true;
    lensTo = 1; houseTo = 0;
    if (calm()) { lens = down = 1; house = 0; }
    dirty = true;
  }
  article.innerHTML = renderPost(post);
  const end = document.createElement('div');
  end.className = 'end';
  const out = document.createElement('button');
  out.type = 'button'; out.className = 'main'; out.textContent = flat ? '다른 글 고르기' : here ? '다 읽었어요' : '다 읽었어요, 퇴장 통로로'; out.onclick = stand;
  end.append(out);
  if (/^https:/.test(post.permalink)) {
    const a = document.createElement('a');
    a.href = post.permalink; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '블로그에서 열기';
    end.append(a);
  }
  article.append(end);
  try { history.replaceState(null, '', `#read-${encodeURIComponent(post.id)}`); } catch { /* 주소를 바꿀 수 없는 틀 안 */ }
  if (flat || here) return openReader(0);
  // 불이 꺼지며 막이 걷히고, 제목이 잠깐 비친 뒤에 글이 시작된다.
  await wait(4200 / pace);
  if (step !== 'seated' || looking || ticket !== post) return;
  stage.cinema.setScreen(seat.hall, post, true); dirty = true;
  await wait(500 / pace);
  if (step !== 'seated' || looking || ticket !== post) return;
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
  stage.cinema.setScreen(seat.hall, ticket);
  updateCard();
}
async function backToText() {
  if (!looking) return;
  looking = false; walker.stop(); walker.enabled = false;
  document.body.classList.add('reading');
  stage.cinema.setScreen(seat.hall, ticket, true);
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
  lensTo = 0; houseTo = 0.85; // 나가는 길이 잘 보이게 불을 켠다
  if (calm()) { lens = 0; house = houseTo; }
  sitting = false; walker.rooted = false;
  { const s = seatStand(seat); walker.place([s.x, s.z], facing()[0], seat.y); if (wheels() && !seat.bay) toFlat(); }
  if (calm()) down = 0;
  read.add(ticket!.id); next = nextOf(ticket!, postsAt(posts, 'cinema'), read);
  stage.cinema.setScreen(seat.hall, ticket); stage.cinema.curtain(false);
  stage.cinema.setEcho(ticket, next); stage.cinema.showArrows(routeOut(seat), seat.y);
  walker.enabled = true; dirty = true;
  updateCard();
  $('cardButtons').querySelector('button')?.focus({ preventScroll: true });
}
$('readerClose').onclick = stand;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && step === 'seated' && (!reader.hidden || looking) && !document.querySelector('dialog[open]')) stand(); });

function finishWalk() { if (bench >= 0) getUp(); step = 'done'; back = roomAt(walker.pos) === 'lobby'; next = null; stage.cinema.setScreen('hall', null); stage.cinema.curtain(false, true); ticket = null; houseTo = 1; stage.cinema.showArrows(null); updateCard(); }
let sitting = false, back = false; // back: 퇴장 통로를 지나 로비로 돌아왔다

const veil = async (on: boolean) => { $('veil').classList.toggle('on', on); await wait(on ? 380 : 0); };

// ---- 트램으로 도착하기 ----
const RIDE = 330;
function getOff() {
  if (step !== 'ride' && step !== 'open') return;
  if (step === 'open') sound.skip();
  step = 'arrive';
  veil(true).then(() => {
    endShow(); ride = -1; stage.island.parked(); gotOff();
    walker.place(landing.at, landing.yaw); dirty = true;
    veil(false); updateCard();
  });
}
/** 오프닝을 마친다. 끝까지 보면 객실로 이어지고, 건너뛰면 바로 정류장에 선다. */
function endShow() { if (!show) return; show.end(); show = null; walker.enabled = true; }
const cabin = new Vector3();
let cruise = 0; // 타고 있는 트램의 빠르기
function rideOn(dt: number) {
  const left = RIDE - ride, v = Math.min(19, 0.35 + Math.sqrt(2 * 1.5 * left));
  if (left > 30 && left - v * dt <= 30) sound.stop();
  cruise = v; ride = Math.min(RIDE, ride + v * dt);
  stage.island.ride(RIDE - ride, dt);
  if (ride >= RIDE) getOff();
}

// ---- 트램과 무인 셔틀 타기 ----
let trip: Trip | null = null;
const carriage = (kind: Kind, i: number) => (kind === 'shuttle' ? stage.island.van : stage.island.tramOn(BACK[i].track));
/** 받침에 맞춰 '로'나 '으로'를 붙인다. */
const toward = (name: string) => { const k = (name.charCodeAt(name.length - 1) - 0xac00) % 28; return name + (k && k !== 8 ? '으로' : '로'); };
const nameOf = (kind: Kind, i: number) => (kind === 'tram' ? `${halts[i].name} 정류장` : shuttleStops[i].name);
/** i에서 타서 to까지 간다. 부른 차가 서면 문으로 걸어 들어가 자리를 잡는다. 동작 줄이기를 켠 사람은 바로 도착한 자리에 선다. */
async function board(kind: Kind, i: number, to: number) {
  const c = carriage(kind, i); if (!c) return;
  if (perch) getUp();
  const t = trip = new Trip(kind, i, to, c, wheels());
  if (calm()) return arriveNow();
  t.call(); updateCard();
  if (dist(t.door[0], t.door[1]) > 0.6) { document.body.classList.add('steered'); await walkWay([[...t.door]], t.face, 0, 0); }
}
function tripCard(t: Trip) {
  const to = nameOf(t.kind, t.to), what = t.kind === 'tram' ? '트램' : '셔틀';
  if (t.stage === 'wait') return card(t.ready ? `문이 열렸어요. ${what}에 올라타요.` : [`${what}이 오고 있어요. 서서 문이 열리면 올라탑니다.`, `${what}이 오고 있어요.`], ['그만두기', () => endTrip()]);
  if (t.stage === 'out') return card(`${to}에 도착했어요.`);
  card([`${toward(to)} 가고 있어요. 끌어서 둘러볼 수 있어요.`, `${toward(to)} 가고 있어요.`], ['바로 도착하기', arriveNow], ...(t.other ? [[t.other, () => { t.swap(); updateCard(); }] as Btn] : []));
}
/** 타기를 그만두거나, 지도에서 다른 곳으로 떠날 때. 차는 제 갈 길을 간다. */
function endTrip() { if (!trip) return; trip.release(); trip = null; walker.stop(); walker.rooted = false; dirty = true; updateCard(); }
async function arriveNow() {
  const t = trip; if (!t) return;
  walker.stop(); await veil(true); if (trip !== t) return void veil(false);
  const [x, z, yaw] = t.arrive(); trip = null; walker.rooted = false; walker.place([x, z], yaw); dirty = true; updateCard(); veil(false);
}
/** 매 장면: 기다리고, 오르고, 달리고, 내린다. */
function rideTrip(t: Trip, dt: number) {
  const was = t.stage, done = t.update(dt, walker, tall); dirty = true;
  if (done === 'gone') return endTrip();
  if (done === 'off') { trip = null; walker.rooted = false; walker.place(t.landed, walker.yaw); updateCard(); }
  else if (t.stage !== was) updateCard();
  if (t.opened) { t.opened = false; sound.door(); }
}
/** 정류장에 서 있을 때의 안내. 해당하지 않으면 false */
function rideCard(): boolean {
  if (here || bench >= 0 || !['arrive', 'done', 'ticket'].includes(step) || roomAt(walker.pos) !== 'outside') return false;
  const p = platformNear(walker.pos), s = besideStop(walker.pos);
  if (p?.boards) { card([`${toward(nameOf('tram', 1 - p.i))} 가는 트램을 타는 곳이에요.`, `${halts[1 - p.i].name}으로 가는 트램이 서요.`], ['트램 타기', () => void board('tram', p.i, 1 - p.i)], ['섬 지도', openMap]); return true; }
  if (p && p.i === 1) { card([`여기 서는 트램은 섬 밖으로 나가요. ${halts[0].name} 정류장으로 가는 트램은 맞은편에서 타요.`, '북쪽으로 가는 트램은 맞은편에서 타요.'], ['맞은편 승강장까지 안내', () => toTram(1)], ['섬 지도', openMap]); return true; }
  if (s >= 0 && stage.island.van) { card([`${nameOf('shuttle', s)} 앞 셔틀 정류장이에요. 가고 싶은 건물까지 타고 갈 수 있어요.`, '무인 셔틀 정류장이에요.'], ['셔틀 타기', () => openStops(s)], ['섬 지도', openMap]); return true; }
  return false;
}
function toTram(i: number) { const [x, z] = doorSpot('tram', i, 1); void guide([[x, z]], BACK[i].face); }
const stops = $<HTMLDialogElement>('stops');
function openStops(from: number) {
  walker.stop();
  $('stopList').replaceChildren(...shuttleStops.flatMap((s, i) => {
    if (i === from) return [];
    const li = document.createElement('li'), k = document.createElement('button'), n = document.createElement('strong');
    k.type = 'button'; n.textContent = s.name; k.append(n); k.onclick = () => { stops.close(); void board('shuttle', from, i); }; li.append(k); return [li];
  }));
  stops.showModal();
}
$('stopsClose').onclick = () => stops.close();
stops.addEventListener('click', (e) => { if (e.target === stops) stops.close(); });
/** 지도에서 고르면 가까운 정류장의 타는 자리로 간다. */
function toStop(kind: Kind) {
  const list = kind === 'tram' ? [0, 1] : shuttleStops.map((_, i) => i), far = (i: number) => { const [x, z] = doorSpot(kind, i, 1); return dist(x, z); }, i = list.reduce((a, b) => (far(b) < far(a) ? b : a));
  void leap(doorSpot(kind, i, 1), kind === 'tram' ? BACK[i].face : walker.yaw);
}

// ---- 섬 지도 ----
function drawMap() {
  const pts = (l: number[][]) => l.map((p) => p.join()).join(' ');
  $('mapDrawing').innerHTML = `<svg viewBox="-375 -565 790 1330"><polygon points="${pts(outline)}" fill="#c9cfb4"/><polyline points="${pts(loop)}" fill="none" stroke="#a3a19c" stroke-width="8"/><polyline points="${pts(road)}" fill="none" stroke="#8b8a86" stroke-width="16"/>${strips.map((s) => `<polyline points="${s.pts.map((p) => `${p[0]},${p[2]}`).join(' ')}" fill="none" stroke="#e6dfce" stroke-width="7"/>`).join('')}<circle cx="${square.x}" cy="${square.z}" r="${square.r}" fill="#e6dfce"/><text x="${square.x}" y="${square.z + 9}" text-anchor="middle" font-size="24" font-weight="700" fill="#1b1b1a">광장</text>${lanes.map((l) => `<polyline points="${pts(l.filter((_, i) => i % 8 === 0 || i === l.length - 1))}" fill="none" stroke="#a3a19c" stroke-width="6"/>`).join('')}${shuttleStops.map((s) => `<circle cx="${s.x}" cy="${s.z}" r="8" fill="#f4f3ef" stroke="#5e5d59" stroke-width="5"/>`).join('')}${halts.map((h) => `<circle cx="${h.east.x}" cy="${h.east.z}" r="9" fill="#f4f3ef" stroke="#2a86e8" stroke-width="6"/><text x="${h.east.x - 38}" y="${h.east.z + 8}" text-anchor="end" font-size="24" font-weight="700" fill="#1b1b1a">${h.name}</text>`).join('')}${
    buildings.map((b) => `<rect x="${b.at[0] - b.half[0]}" y="${b.at[1] - b.half[1]}" width="${b.half[0] * 2}" height="${b.half[1] * 2}" fill="${b.id === 'cinema' ? '#d9480f' : '#5e5d59'}"/>`).join('')
  }<circle cx="${walker.pos.x}" cy="${walker.pos.z}" r="17" fill="#1b1b1a" stroke="#f4f3ef" stroke-width="7"/></svg>`;
}
const closeMenu = () => { $('menu').hidden = true; $('menuButton').setAttribute('aria-expanded', 'false'); };
function openMap() {
  closeMenu();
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
}), ...([['tram', '수소트램 타러 가기', '북쪽과 남쪽 정류장'], ['shuttle', '무인 셔틀 타러 가기', '건물 사이 여덟 곳']] as const).map(([kind, a, c]) => {
  const li = document.createElement('li'), k = document.createElement('button'), n = document.createElement('strong'), t = document.createElement('span');
  k.type = 'button'; n.textContent = a; t.textContent = c; k.append(n, t); k.onclick = () => toStop(kind); li.append(k);
  return li;
}));
const jump = (id: string) => { const b = buildings.find((q) => q.id === id)!; return leap(b.front, (b.yaw * Math.PI) / 180, id === 'observatory' ? 0.5 : 0.04); };
async function leap(at: number[], yaw: number, pitch = 0) {
  if (perch) getUp();
  endTrip();
  $<HTMLDialogElement>('map').close();
  await veil(true);
  if (step === 'ride') { step = 'arrive'; ride = -1; stage.island.parked(); gotOff(); }
  if (looking) { looking = sitting = walker.rooted = false; down = lens = lensTo = 0; step = 'leave'; try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 위와 같다 */ } }
  if (riding) { riding = walker.rooted = false; landed = null; } lift.y = liftTo = 0;
  if (step === 'leave') finishWalk();
  walker.place(at, yaw); walker.pitch = pitch; dirty = true;
  await veil(false);
  updateCard();
}

// ---- 3D 안에서 바로 누르기 ----
walker.onTap = (x, y) => {
  if (roomAt(walker.pos) !== 'lobby') return;
  if (stage.hits(x, y, stage.cinema.kioskScreens, 5)) return openKiosk();
};

// ---- 설정 ----
$('menuButton').onclick = () => {
  const open = $('menu').hidden;
  $('menu').hidden = !open;
  $('menuButton').setAttribute('aria-expanded', String(open));
};

$('replay').onclick = () => { const q = new URLSearchParams(location.search); q.delete('skip'); q.set('opening', ''); location.href = `${location.pathname}?${q}`; };

const noisy = $<HTMLInputElement>('sound');
/** 소리를 켜고 끈다. 위의 단추, 설정, 오프닝의 단추가 늘 같은 상태를 보인다. */
function mute(v: boolean) { sound.set(v); showSound(); updateCard(); }
const showSound = () => { noisy.checked = sound.on; $('soundButton').textContent = sound.on ? '소리 끄기' : '소리 켜기'; };
showSound(); noisy.onchange = () => mute(noisy.checked); $('soundButton').onclick = () => mute(!sound.on);
for (const b of ['music', 'place'] as const) { const s = $<HTMLSelectElement>(`${b}Level`); s.value = String(sound.level(b)); s.onchange = () => sound.setLevel(b, Number(s.value)); }
let cueTimer = 0;
const tramComes = (x: number, z: number) => {
  if (dist(x, z) > 40 || here || (trip && trip.stage !== 'wait') || (walker.pos.y ?? 0) > 3) return;
  sound.stop(); $('cue').textContent = '트램이 들어오고 있어요'; $('cue').hidden = false; // 소리를 끈 사람과 듣지 못하는 사람에게도 보인다
  clearTimeout(cueTimer); cueTimer = window.setTimeout(() => { $('cue').hidden = true; }, 5000);
};
const ear = (): Ear => {
  const { x, z } = walker.pos, room = roomAt(walker.pos);
  return { film: () => (show?.running ? show.time : -1), riding: ride >= 0 ? cruise : trip && trip.stage !== 'wait' ? trip.car.v : -1, room, reading: !reader.hidden, x, y: walker.pos.y ?? 0, z, tram: room === 'outside' ? stage.island.nearTram(x, z) : null, trees: room === 'outside' || room === 'lobby' ? stage.island.treesNear(x, z) : 0, night: U.night.value };
};
stage.cinema.onDoor = () => sound.door();

const when = $<HTMLSelectElement>('when'), height = $<HTMLSelectElement>('height'), pad = $('pad');
when.onchange = async () => { await stage.setTime(when.value as When); dirty = true; };
const stature = () => { tall = eased.height === 'stand' ? 1.6 : 1.2; gait.lip = wheels() ? LIP.wheel : LIP.walk; stage.cinema.rise = tall > 1.4 ? 0.35 : 0; dirty = true; };
height.value = eased.height; stature();
height.onchange = () => {
  if (perch) getUp();
  const seated = trip && trip.stage !== 'wait' ? trip : null;
  walker.stop(); eased.set('height', height.value as typeof eased.height); stature(); if (seated) { seated.sit(wheels()); return updateCard(); }
  if (!wheels()) return;
  // 계단으로만 닿는 자리에 있었으면 평평한 통로로 옮기고, 받은 표는 휠체어석으로 바꾼다.
  if (step === 'ticket' && !seat.bay) { seat = drawSeat(seat.hall, true); stage.cinema.showArrows(routeToSeat(seat, from)); $('ticket').querySelector('i')!.textContent = `${hallName(seat.hall)} ${seatName(seat)}`; }
  if (step !== 'seated') toFlat();
  cardKey = ''; updateCard();
};
/** 휠체어로 내려올 수 없는 객석의 단에 있으면 같은 방의 평평한 곳으로 옮긴다. */
function toFlat() {
  const r = roomAt(walker.pos), y = walker.pos.y ?? 0; if (y < 0.05 || onLift(walker.pos)) return;
  if (isHall(r) && !(r === 'hall' && walker.pos.x < LIFT[0] + 1 && Math.abs(y - liftTop) < 0.02)) { const S = hallOf(r); walker.place([S.cx + S.side[1] * (r === 'hall' ? 1 : -1), S.z0 - 1.5], walker.yaw); }
  dirty = true;
}
const speed = $<HTMLSelectElement>('speed'), text = $<HTMLSelectElement>('text'), sharp = $<HTMLInputElement>('sharp'), padOn = $<HTMLInputElement>('padOn');
speed.value = String(eased.speed); walker.brisk = eased.speed; speed.onchange = () => { eased.set('speed', Number(speed.value)); walker.brisk = eased.speed; };
text.value = String(eased.text); text.onchange = () => { eased.set('text', Number(text.value)); cardKey = ''; updateCard(); if (!reader.hidden) placeReader(); };
sharp.checked = eased.sharp; sharp.onchange = () => eased.set('sharp', sharp.checked);
padOn.checked = eased.pad; pad.hidden = !eased.pad; padOn.onchange = () => { eased.set('pad', padOn.checked); pad.hidden = !padOn.checked; if (padOn.checked) closeMenu(); };
for (const b of pad.querySelectorAll('button')) {
  const code = b.dataset.go!;
  b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); walker.press(code); };
  b.onpointerup = b.onpointercancel = () => walker.release(code);
  b.onclick = (e) => { if (!e.detail) { walker.press(code); walker.release(code); } }; // 키보드나 보조 기기로 누름
  b.oncontextmenu = (e) => e.preventDefault();
}
$('toText').onclick = () => { location.search = 'text'; };
// 설정이 열려 있으면 Esc는 설정만 닫고, 글은 그대로 둔다.
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('menu').hidden && !document.querySelector('dialog[open]')) { closeMenu(); $('menuButton').focus(); e.stopImmediatePropagation(); } }, true);
const quality = $<HTMLSelectElement>('quality');
quality.value = chosen; quality.onchange = () => chooseQuality(quality.value);
$('credits').textContent = `${site.source} 하늘과 재질 사진, 나무: Poly Haven, ambientCG (CC0). 그리기: three.js, marked (MIT). 글자: IBM Plex Sans KR, IBM Plex Mono (OFL). 소리: Joseph SARDIN, BigSoundBank.com (CC0), 음악은 이 섬을 위해 만듦. 건물은 실제 있는 건물이 아니라 새로 지어 본 것입니다.`;

// ---- 매 장면 ----
const foot = { x: 0, z: 0, run: 0 };
let steered = -1e4;
// 밀어 걷는 법은 처음 온 사람에게 잠깐만 알린다. 한 번 밀거나 5초가 지나면 사라지고, 밀어 본 기기에서는 다시 나오지 않는다.
const HINT = 'island-hint';
let hintTimer = 0;
const endHint = () => document.body.classList.add('steered');
try { if (localStorage.getItem(HINT)) endHint(); } catch { /* 저장할 수 없으면 올 때마다 5초 보인다 */ }
walker.onPush = () => { if (ride >= 0 || document.body.classList.contains('riding')) return; endHint(); try { localStorage.setItem(HINT, '1'); } catch { /* 위와 같다 */ } };
let drawn = '', last = 0, cap = 2, frames = 0, since = 0, slow = 0;
const ease = (k: number) => k * k * (3 - 2 * k);
function frame(now: number) {
  const real = (now - last) / 1000 || 0, dt = Math.min(0.05, real) * pace;
  last = now;
  walker.trams = stage.island.parkedWalls;
  if (show) { /* 카메라가 스스로 난다 */ } else if (ride >= 0) { rideOn(dt); walker.rooted = true; walker.update(dt); walker.rooted = false; } else if (walker.enabled) walker.update(dt);
  const go = (v: number, to: number, s: number) => (v < to ? Math.min(to, v + dt * s) : Math.max(to, v - dt * s));
  moveLift(dt);
  // 휴대폰에서 화면을 미는 동안에는 안내와 단추를 치운다.
  if (!hintTimer && ride < 0 && !show && document.body.dataset.ready) hintTimer = window.setTimeout(endHint, 5000);
  if (walker.steering) { steered = now; if (more) { more = ''; updateCard(); } if (!$('menu').hidden) closeMenu(); }
  document.body.classList.toggle('steering', now - steered < 450);
  { // 걸은 만큼 발소리를 낸다
    const d = Math.hypot(walker.pos.x - foot.x, walker.pos.z - foot.z); foot.x = walker.pos.x; foot.z = walker.pos.z;
    if (d < 1 && !walker.rooted) foot.run += d;
    if (foot.run > 0.6 + (0.2 * d) / Math.max(dt, 0.004)) { foot.run = 0; /* 빨리 걸으면 보폭이 넓다 */ sound.step(floorOf(walker.pos.x, walker.pos.y ?? 0, walker.pos.z, roomAt(walker.pos)), wheels()); }
  }
  sound.hear(now, ear);
  lens = go(lens, lensTo, 0.7);
  house = go(house, houseTo, 0.6);
  down = go(down, sitting ? 1 : 0, 0.9);
  U.house.value = 0.015 + 0.985 * house;
  const room = ride >= 0 || show ? 'outside' : roomAt(walker.pos);
  if (ride < 0 && !show && room === 'outside') stage.island.idle(calm() ? 0 : dt, trip && trip.stage !== 'wait' ? undefined : walker.pos);
  if (trip) rideTrip(trip, dt);
  const aboard = trip && trip.stage !== 'wait' ? trip : null;
  const shifting = stage.cinema.update(dt, walker.pos, room, calm());
  // 바깥에서는 물과 트램이 움직이므로 계속 그린다.
  const alive = !calm() && !here && (!isHall(room) || (step === 'ticket' && !sitting));
  // 끌어서 돌린 것은 장면 사이에 들어오므로, 마지막으로 그린 모습과 견준다.
  const now3 = [walker.pos.x, walker.pos.z, walker.pos.y, walker.foot, walker.lookYaw, walker.lookPitch, lens, down, house, lift.y].join();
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
  document.body.classList.toggle('riding', ride >= 0 || !!show || !!aboard);
  const board = show?.update(Math.min(0.1, real) * pace);
  const k = ease(lens);
  if (show) { /* 오프닝이 카메라를 이미 놓았다 */ } else if (ride >= 0) {
    stage.island.seatInTram(cabin, 0, 0.35 + tall, -1.9);
    stage.aim(cabin, cabin.y, stage.island.tramYaw + walker.lookYaw, walker.lookPitch, 0);
  } else if (aboard) stage.aim(aboard.eye, aboard.eye.y, walker.lookYaw, walker.lookPitch, 0);
  else {
    const s = ease(down); // 앉으면 눈이 낮아지며 등받이 쪽으로 물러난다
    stage.aim({ x: walker.pos.x, z: walker.pos.z + (bench < 0 && isHall(room) ? 0.3 * s : 0) }, walker.foot + tall + (hallOf(seat.hall).eye - tall) * s, walker.lookYaw, walker.lookPitch, k, seat.hall);
  }
  if (stage.render(room, calm() ? 9 : dt, show?.focus)) dirty = true;
  if (board && step === 'open') { melt(canvas); endShow(); step = 'ride'; ride = RIDE - 32; walker.yaw = walker.pitch = 0; }
  { const w = whereNow(); if ($('where').textContent !== w) $('where').textContent = w; } // 바뀔 때만 적어야 낭독기가 한 번만 읽는다
  { const t = stage.island.tramAt, on = ride >= 0; mini.draw({ x: on ? t[0] : walker.pos.x, z: on ? t[1] : walker.pos.z, yaw: walker.lookYaw + (on ? stage.island.tramYaw : 0), inside: room !== 'outside', route: stage.cinema.route, trams: stage.island.tramsAt }); }
  if (step !== 'seated' || looking) updateCard();
}

addEventListener('resize', () => { if (!flat) { stage.resize(cap); dirty = true; } if (!reader.hidden) placeReader(); });

/** 첫 장면을 실제로 그린 뒤에 가림막을 걷는다. 가려진 탭에서는 그리지 않으므로 오래 기다리지 않는다. */
const firstFrames = () => Promise.race([new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))), wait(3000)]);

async function start() {
  const loading = loadPosts();
  $('textOnly').onclick = () => { location.search = 'text'; };
  try {
    if (query.has('text')) throw new Error('글만 보기');
    await stage.init(canvas);
    stage.island.onTram(tramComes);
    await phase('sky');
    await stage.setTime('now');
    await phase('last');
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
    await fontFor(posts.map((p) => p.title).join(''), posts.map((p) => p.body).join(''));
    stage.cinema.setPosts(postsAt(posts, 'cinema'));
    walker.place(landing.at, landing.yaw);
    if (!linked && (query.has('opening') || !calm()) && !query.has('skip')) { // 직접 다시 보기를 고른 사람에게는 동작 줄이기를 켰어도 보여 준다
      walker.yaw = 0;
      if (query.has('opening') || !seen()) { await stage.grow(); step = 'open'; walker.enabled = false; show = new Opening(stage); if (query.has('opening')) void sound.tryNow(); } else { step = 'ride'; ride = 0; }
    }
  }
  const at = query.get('at')?.split(',').map(Number); if (at && !flat) walker.place(at, ((at[2] ?? 0) * Math.PI) / 180, at[3]); // 정한 자리에서 시작: x,z,방향,높이
  if (!flat) await firstFrames();
  await show?.warm(firstFrames);
  ready(); if (show) show.running = true;
  updateCard();
  if (linked && !flat && linked.place !== 'cinema') {
    const b = buildings.find((q) => q.id === linked.place);
    if (b) walker.place(b.front, (b.yaw * Math.PI) / 180);
    readHere(linked);
  } else if (linked) { ticket = linked; seat = drawSeat(hallFor(linked), wheels()); sit(); }
  document.body.dataset.ready = '1';
}
start().then(() => {
  if (query.has('photo')) import('./photo').then((m) => m.setup(stage, posts));
  else if (!flat) stage.rest(() => { dirty = true; }, step === 'open' || step === 'ride' ? new Promise((r) => { gotOff = r; }) : undefined);
});
