// 정문 앞에서 글을 고르고, 걸어가 앉아 읽고, 퇴장 통로로 나올 때까지를 실제 화면에서 끝까지 해 본다.
// 쓰는 법: npm run build && npm run test:flow   (그림은 shots/에 남는다)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import plan from '../src/plan.json' with { type: 'json' };

const { chromium, devices } = createRequire(import.meta.url)('playwright');
mkdirSync('shots', { recursive: true });
const port = 4100 + (process.pid % 90), server = await preview({ preview: { port,  host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${port}/?pace=6`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

async function visit(name, options, hash = '', fresh = false, before = null) { // fresh: 처음 온 사람(오프닝이 나온다)
  const page = await (await browser.newContext(options)).newPage();
  if (!fresh) await page.addInitScript(() => localStorage.setItem('island-opened', '1'));
  if (before) await page.addInitScript(before);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto((url + hash).replace('pace=6&pace', 'pace'));
  await page.waitForSelector('body[data-ready]', { timeout: 180000 });
  const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: `shots/${name}-${n}.jpg`, type: 'jpeg', quality: 85 }); };
  // 끌면 화면이 정말 바뀌는지 본다. seated면 앉아서 둘러본 뒤 글로 돌아온다.
  const looks = async (what, seated) => {
    if (seated) { await press('둘러보기'); await page.waitForTimeout(2500); }
    const { width: w, height: h } = page.viewportSize(), box = { x: 0, y: Math.round(h * 0.12), width: w, height: Math.round(h * 0.4) };
    const a = await page.screenshot({ clip: box });
    await page.waitForTimeout(600);
    await page.mouse.move(w * 0.6, h * 0.4); await page.mouse.down(); await page.mouse.move(w * 0.3, h * 0.42, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(900);
    const b = await page.screenshot({ clip: box });
    assert.ok(!a.equals(b), `${what}: 끌어도 시선이 움직이지 않는다`);
    if (seated) { await page.screenshot({ path: `shots/${name}-6-around.jpg`, type: 'jpeg', quality: 85 }); await press('글로 돌아가기'); await page.waitForSelector('#reader.on', { timeout: 30000 }); await page.waitForTimeout(1200); }
  };
  // 휴대폰에서는 셋째 단추부터 '더 보기' 안에 있다.
  const press = async (label) => {
    const button = page.getByRole('button', { name: label }).first(), fold = page.getByRole('button', { name: '더 보기' });
    if (!(await button.isVisible()) && await fold.isVisible()) await fold.click();
    await button.click({ timeout: 90000 });
  };
  return { page, shot, press, errors, looks };
}

async function whole(name, options) {
  const { page, shot, press, errors, looks } = await visit(name, options);
  await shot('1-start');
  await press('바로 내리기');
  await page.waitForFunction(() => document.querySelector('#where').textContent === '이디온섬 북쪽 정류장', null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  await shot('1-stop');
  await press('키오스크까지 안내');
  await page.getByText('키오스크에서 읽을 글을 고르세요.').waitFor({ timeout: 180000 });
  await shot('2-kiosk');
  await press('글 고르기');
  await shot('3-choose');
  await page.locator('#posts button').first().click();
  await shot('4-ticket');
  await press('자리까지 안내');
  await page.getByText('표에 적힌 자리예요').waitFor({ timeout: 90000 });
  await shot('5-seat');
  await press('자리에 앉기');
  await page.waitForSelector('#reader.on', { timeout: 30000 });
  await page.waitForTimeout(3500);
  await shot('6-read');
  const layout = await page.evaluate(() => {
    const r = document.querySelector('#reader').getBoundingClientRect(), a = document.querySelector('#article');
    return { w: r.width, h: r.height, font: getComputedStyle(a).fontSize, over: a.scrollWidth > a.clientWidth + 1, title: document.querySelector('#articleTitle').textContent };
  });
  assert.ok(layout.title && !layout.over, '글이 스크린 밖으로 넘친다');
  await looks('안내가 끝난 자리', true);
  await press('다 읽었어요, 퇴장 통로로');
  await page.waitForTimeout(2500);
  await looks('일어난 뒤');
  await shot('7-leave');
  await press('로비까지 안내');
  await page.waitForFunction(() => document.querySelector('#where').textContent === '퇴장 통로', null, { timeout: 90000 });
  await page.getByText(/이어 읽을 글이 걸려/).waitFor({ timeout: 90000 });
  await shot('8-after');
  await press('로비까지 안내');
  await page.getByText('다 읽고 로비로 돌아왔어요.').waitFor({ timeout: 90000 });
  await shot('9-out');
  assert.deepEqual(errors, []);
  console.log(`✔ ${name}: 처음부터 끝까지`, JSON.stringify(layout));
}

async function details() {
  // 글 주소로 바로 열기, 동작 줄이기, Esc로 나가기
  const { page, press, errors } = await visit('link', { viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }, '#read-cinema-19');
  await page.waitForSelector('#reader.on', { timeout: 30000 });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'article');
  await page.keyboard.press('Escape'); await page.waitForSelector('#reader', { state: 'hidden' });
  await press('로비까지 안내');
  await page.getByText(/이어 읽을 글이 걸려/).waitFor({ timeout: 10000 });
  await press('로비까지 안내');
  await page.getByText('다 읽고 로비로 돌아왔어요.').waitFor({ timeout: 10000 });
  assert.deepEqual(errors, []);
  console.log('✔ 글 주소로 바로 열기, 동작 줄이기, Esc로 나가기');

  // 시네마테크 밖의 글: 주소로 열면 그 건물 앞에서 읽고, 닫으면 그 자리에 남는다
  const l = await visit('library', { viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }, '#read-blog-hello-world');
  await l.page.waitForSelector('#reader.on', { timeout: 30000 });
  await l.press('다 읽었어요');
  await l.page.getByText(/도서관에 .* 글이 \d+편 있어요/).waitFor({ timeout: 30000 });
  await l.press('글 고르기');
  await l.shot('choose');
  await l.press('닫기');
  await l.press('섬 지도');
  await l.shot('map');
  assert.deepEqual(l.errors, []);
  console.log('✔ 도서관 글을 건물 앞에서 읽기');

  // 방에 놓인 것이 벽을 뚫고 나가지 않는다(막이 두 배로 늘어나 옆방과 바깥에 보인 적이 있다)
  const b = await browser.newPage(); await b.goto(`http://127.0.0.1:${port}/?gl&skip&photo&q=low`); await b.waitForSelector('body[data-photo]', { timeout: 60000 });
  const stray = await b.evaluate((plan) => {
    const { cinema } = window.stage, out = [];
    for (const open of [false, true]) {
      cinema.curtain(open); cinema.update(9, { x: 0, z: -30 }, 'hall', true); cinema.group.updateMatrixWorld(true);
      for (const r of plan.rooms) cinema.rooms[r.id]?.traverse((m) => {
        if (!m.isMesh || m.isInstancedMesh) return;
        m.geometry.computeBoundingBox(); const q = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
        if (q.max.y < 0.01 && q.min.y < -0.3) return; // 바닥에 비친 방
        if (q.min.x < r.x0 - 0.5 || q.max.x > r.x1 + 0.5 || q.min.z < r.z0 - 0.5 || q.max.z > r.z1 + 0.5 || q.max.y > r.h + 0.5) out.push([r.id, m.name, q.min.toArray(), q.max.toArray()].join(' '));
      });
    }
    return out;
  }, plan);
  assert.deepEqual(stray, []); await b.close();
  console.log('✔ 방에 놓인 것이 벽 안에 있다');

  // 글 찾기: 감독 이름으로 찾아 고른다
  const f = await visit('find', { ...phone, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await f.press('여기서 바로 고르기');
  const all = await f.page.locator('#posts button').count();
  await f.shot('all');
  await f.page.getByLabel('글 찾기').fill('고레에다');
  const some = await f.page.locator('#posts button').count();
  assert.ok(all > 70 && some > 0 && some < 10, `찾기 결과 ${some}/${all}`);
  await f.shot('some');
  assert.deepEqual(f.errors, []);
  console.log(`✔ 글 찾기 ${some}/${all}`);

  // 휴대폰: 왼쪽을 밀면 걷고, 미는 동안 안내가 사라졌다가 손을 떼면 돌아온다
  const t = await visit('touch', { ...phone, deviceScaleFactor: 1 });
  await t.press('바로 내리기');
  const hint = (p) => p.evaluate(() => getComputedStyle(document.querySelector('#hint')).display);
  await t.page.waitForFunction(() => getComputedStyle(document.querySelector('#hint')).display === 'flex', null, { timeout: 20000 });
  await t.page.waitForTimeout(7000); assert.equal(await hint(t.page), 'none', '밀지 않아도 5초 뒤에는 조작 안내가 사라져야 한다');
  const { height: high } = t.page.viewportSize(), covered = await t.page.evaluate(() => document.querySelector('#card').offsetHeight);
  assert.ok(covered < high * 0.18, `안내 카드가 화면을 너무 가린다(${covered}/${high})`);
  await t.shot('1-idle');
  assert.deepEqual(await t.page.locator('#cardButtons button:visible').allTextContents(), ['키오스크까지 안내', '여기서 바로 고르기'], '첫 안내의 단추는 둘이다');
  const cdp = await t.page.context().newCDPSession(t.page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const opacity = () => t.page.evaluate(() => Number(getComputedStyle(document.querySelector('#card')).opacity));
  await touch('touchStart', 90, 400); await touch('touchMove', 90, 370); await touch('touchMove', 95, 310);
  await t.page.waitForFunction(() => getComputedStyle(document.querySelector('#card')).opacity === '0', null, { timeout: 20000 });
  await t.shot('3-steer');
  assert.ok(await t.page.evaluate(() => document.querySelector('#stick').className === 'on rush'), '끝까지 밀어도 빨라지지 않는다');
  await touch('touchEnd');
  assert.ok(await t.page.evaluate(() => localStorage.getItem('island-hint')), '밀어 본 것을 기억하지 않는다');
  await t.page.waitForFunction(() => getComputedStyle(document.querySelector('#card')).opacity === '1', null, { timeout: 20000 });
  assert.equal(await opacity(), 1); await t.shot('4-after');
  await t.press('메뉴'); await t.shot('5-menu');
  assert.deepEqual(t.errors, []);
  console.log('✔ 휴대폰에서 밀어 걷기');

  // 키보드로 걷기: 앞으로 가면 북쪽(시네마테크 쪽)으로 간다
  const k = await visit('keys', { viewport: { width: 640, height: 400 } });
  await k.press('섬 지도');
  await k.shot('map');
  await k.page.locator('#places button').first().click();
  await k.page.waitForTimeout(1500);
  await k.page.keyboard.down('KeyW');
  await k.page.waitForFunction(() => document.querySelector('#where').textContent === '로비', null, { timeout: 90000 });
  await k.page.keyboard.up('KeyW');
  console.log('✔ 키보드로 정문을 지나 로비까지');
}

/** 키오스크에서 1분짜리 글을 골라 2관에서 읽고, 퇴장 통로 의자에 앉아 이어 읽을 글의 표를 뽑는다. */
async function hall2() {
  const { page, shot, press, errors } = await visit('hall2', { viewport: { width: 900, height: 560 } });
  await press('바로 내리기'); await page.waitForTimeout(1200);
  await press('키오스크까지 안내');
  await page.getByText('키오스크에서 읽을 글을 고르세요.').waitFor({ timeout: 180000 }); await page.waitForTimeout(800); await shot('1-kiosk');
  await press('글 고르기'); await page.locator('#posts button', { hasText: '2관' }).first().click(); await shot('2-ticket');
  await press('자리까지 안내');
  await page.getByText('표에 적힌 자리예요').waitFor({ timeout: 90000 });
  assert.equal(await page.textContent('#where'), '2관'); await shot('5-hall2');
  await press('자리에 앉기'); await page.waitForTimeout(700); await shot('6-title');
  await page.waitForSelector('#reader.on', { timeout: 30000 }); await page.waitForTimeout(1500); await shot('7-read');
  await press('다 읽었어요, 퇴장 통로로'); await press('로비까지 안내');
  await page.getByText(/이어 읽을 글이 걸려/).waitFor({ timeout: 90000 });
  await press('의자에 앉기'); await page.getByText(/이어 읽을 글은/).waitFor({ timeout: 10000 }); await page.waitForTimeout(1200); await shot('8-bench');
  await press('이 글 표 뽑기');
  await page.getByText(/표를 받았어요/).waitFor({ timeout: 30000 });
  assert.equal(await page.textContent('#where'), '로비');
  assert.deepEqual(errors, []);
  console.log('✔ 2관, 퇴장 통로 의자, 이어 읽을 글');
}

/** 표가 없어도 승강기를 쓸 수 있다: 문 앞에서 타기, 안에서 누르기, 위층에서 부르기. 마우스, 키보드, 터치로 한 번씩. */
async function ride() {
  const l = plan.lift, z = (l.z0 + l.z1) / 2, top = l.row * plan.halls.hall.rise, view = { viewport: { width: 720, height: 480 } };
  const one = async (name, options, at, first, steps, how, wheel) => {
    const { page, shot, errors } = await visit(name, options, `&skip&at=${at}`);
    if (wheel) { await page.evaluate(() => { const h = document.querySelector('#height'); h.value = 'wheel'; h.dispatchEvent(new Event('change', { bubbles: true })); }); }
    await page.getByText(first).waitFor({ timeout: 30000 }); await shot('1');
    for (const [label, then] of steps) {
      const b = page.getByRole('button', { name: label, exact: true });
      if (how === 'key') { await b.focus(); await page.keyboard.press('Enter'); } else if (how === 'tap') await b.tap(); else await b.click();
      await page.getByText(then).waitFor({ timeout: 60000 });
    }
    await shot('2'); assert.deepEqual(errors, []); console.log(`✔ 승강기 단추: ${name}`);
  };
  await Promise.all([
    one('ride-mouse', view, `-16.9,${z},-90,0`, '휠체어 승강기 앞이에요', [['타고 올라가기', '아래층 통로로 내려가요'], ['타고 내려가기', '뒤쪽 휠체어석으로 올라가요']], 'mouse', false),
    one('ride-key', view, `-14.9,${z},-90,0`, '휠체어 승강기예요', [['올라가기', '휠체어 승강기예요'], ['내려가기', '휠체어 승강기예요']], 'key', true),
    one('ride-touch', { ...phone, deviceScaleFactor: 1 }, `-17,${z},-90,${top}`, '승강기가 아래층에 있어요', [['승강기 부르기', '아래층 통로로 내려가요'], ['타고 내려가기', '뒤쪽 휠체어석으로 올라가요']], 'tap', true),
  ]);
}
/** 트램과 무인 셔틀: 지도에서 타는 곳으로 가서 타고, 자리를 바꾸고, 달려서 내린다. 휠체어와 휴대폰, 동작 줄이기로도 탄다. */
async function travel(ease = false) {
  const view = { viewport: { width: 600, height: 400 } }, small = { ...phone, deviceScaleFactor: 1 };
  const one = async (name, options, wheel, kind, steps) => {
    const { page, shot, press, errors } = await visit(name, options, '&pace=12&skip&q=low'); let n = 0;
    const choose = (id, v) => page.evaluate(([a, b]) => { const h = document.querySelector(a); h.value = b; h.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
    if (wheel) await choose('#height', 'wheel');
    await press('섬 지도'); await page.locator('#places button', { hasText: kind }).click();
    for (const [label, then] of steps) {
      if (label) await press(label);
      await (then[0] === '#' ? page.locator(then) : page.getByText(then).first()).waitFor({ timeout: 100000 }); await shot(++n);
    }
    assert.deepEqual(errors, []); console.log(`✔ 타고 내리기: ${name}`);
  };
  if (!ease) return Promise.all([
    one('travel-tram', view, false, '수소트램', [['트램 타기', '트램이 오고 있어요'], ['', '가고 있어요'], ['창가에 앉기', '앞 유리 쪽에 서기'], ['', '도착했어요'], ['', /섬 밖으로 나가요|맞은편에서 타요/]]),
    one('travel-shuttle', view, false, '무인 셔틀', [['셔틀 타기', '#stops'], ['시네마테크와 컨벤션 센터', '셔틀이 오고 있어요'], ['', '가고 있어요'], ['앞쪽에 서기', '의자에 앉기'], ['', '도착했어요'], ['', /셔틀 정류장이에요/]]),
  ]);
  await Promise.all([
    one('travel-wheel', small, true, '무인 셔틀', [['셔틀 타기', '#stops'], ['메가 아레나', '셔틀이 오고 있어요'], ['', '가고 있어요'], ['바로 도착하기', /셔틀 정류장이에요/]]),
    one('travel-calm', { ...view, reducedMotion: 'reduce' }, true, '수소트램', [['트램 타기', /섬 밖으로 나가요|맞은편에서 타요/], ['맞은편 승강장까지 안내', /가는 트램(을 타|이 서)/]]),
  ]);
}
/** 휠체어 눈높이로 자리를 받아 승강기를 타고 오르내린다. */
async function lift() {
  const { page, shot, press, errors } = await visit('lift', { viewport: { width: 720, height: 480 } });
  await press('바로 내리기'); await page.waitForTimeout(1200);
  await press('설정'); await page.locator('#height').selectOption('wheel'); await page.locator('#sound').check(); await press('설정');
  for (let i = 0; ; i++) { // 뒤쪽 자리(H열)가 나올 때까지 표를 다시 뽑는다
    assert.ok(i < 80, '뒤쪽 휠체어석이 나오지 않는다');
    if (await page.getByText(/표를 받았어요/).count()) { await press('섬 지도'); await page.locator('#places button').first().click(); await page.waitForTimeout(700); }
    await page.evaluate(() => document.querySelector('#kiosk').showModal());
    if (!(await page.locator('#posts button').count())) { await page.evaluate(() => document.querySelector('#kiosk').close()); await press('여기서 바로 고르기'); }
    await page.locator('#posts button').first().click();
    if (/1관 H열/.test(await page.textContent('#cardText'))) break;
  }
  await press('자리까지 안내');
  await page.getByText(/올라가고 있어요/).waitFor({ timeout: 90000 }); await page.waitForTimeout(3600); await shot('1-up');
  await page.getByText('표에 적힌 자리예요').waitFor({ timeout: 90000 }); await shot('2-seat');
  await press('자리에 앉기'); await page.waitForSelector('#reader.on', { timeout: 30000 });
  await press('다 읽었어요, 퇴장 통로로'); await press('로비까지 안내');
  await page.getByText(/내려가고 있어요/).waitFor({ timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('#where').textContent === '퇴장 통로', null, { timeout: 90000 });
  assert.deepEqual(errors, []);
  console.log('✔ 휠체어 승강기로 오르내리기');
}

/** 저마다 다른 쓰는 법: 키보드만으로 설정을 바꾸고, 묶지 않은 키는 움직이지 않고, 화살표로 둘러보고, 화면 단추로 돌아보고 걷고, 글자를 키우고, 고른 값이 남는지 */
async function ease() {
  const { page, press, shot, errors } = await visit('ease', { viewport: { width: 900, height: 600 }, reducedMotion: 'reduce' }, '');
  const value = (id) => page.inputValue(`#${id}`), frame = () => page.screenshot({ clip: { x: 300, y: 80, width: 300, height: 200 } });
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.focus('#when'); await page.keyboard.press('ArrowDown');
  assert.equal(await value('when'), 'day', '설정의 선택 칸이 화살표로 바뀌지 않는다');
  await page.locator('#height').selectOption('wheel'); await page.locator('#text').selectOption('1.5'); await page.locator('#sharp').check();
  await page.keyboard.press('Escape'); assert.ok(await page.isHidden('#menu'), 'Esc로 설정이 닫히지 않는다');
  await page.keyboard.press('Enter'); await page.locator('#padOn').check(); assert.ok(await page.isHidden('#menu'));
  const words = await page.textContent('#card'); await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(800); const a = await frame();
  for (const k of ['KeyE', 'PageUp', 'PageDown']) await page.keyboard.press(k, { delay: 250 });
  await page.waitForTimeout(500); assert.equal(await page.textContent('#card'), words, '지운 키가 카드를 누른다'); assert.ok(a.equals(await frame()), '지운 키로 화면이 움직인다');
  let last = a; for (const k of ['ArrowUp', 'ArrowLeft']) { await page.keyboard.press(k, { delay: 400 }); await page.waitForTimeout(600); const f = await frame(); assert.ok(!last.equals(f), `${k}로 둘러볼 수 없다`); last = f; }
  await page.locator('#pad [data-go=right]').press('Enter'); await page.waitForTimeout(900); const b = await frame(); assert.ok(!last.equals(b), '화면 단추로 돌아볼 수 없다');
  await page.locator('#pad [data-go=KeyS]').press('Enter'); await page.waitForTimeout(900); assert.ok(!b.equals(await frame()), '화면 단추로 걸을 수 없다');
  await shot('1-walk'); await press('여기서 바로 고르기'); await shot('2-list'); await page.locator('#posts button').first().click();
  assert.match(await page.locator('#ticket i').textContent(), /휠체어석/); await shot('3-ticket');
  await press('바로 읽기'); await page.waitForSelector('#reader.on'); await page.waitForTimeout(600); await shot('4-read');
  await page.reload(); await page.waitForSelector('body[data-ready]', { timeout: 90000 });
  assert.deepEqual([await value('height'), await value('text'), await page.isChecked('#sharp'), await page.isVisible('#menu')], ['wheel', '1.5', true, false], '고른 값이 남지 않는다');
  assert.deepEqual(errors, []);
  const z = await visit('ease-zoom', { viewport: { width: 320, height: 256 }, reducedMotion: 'reduce' }); // 1280 너비에서 400%로 키운 화면
  const cut = await z.page.evaluate(() => [...document.querySelectorAll('#cardButtons button')].filter((q) => q.scrollWidth > q.clientWidth + 1).map((q) => q.textContent));
  await z.shot('1'); assert.deepEqual(cut, [], '크게 키우면 단추의 글자가 잘린다');
  console.log('✔ 키보드, 화면 단추, 큰 글자, 휠체어');
}

/** 바깥의 쉴 자리: 길에서 다가가 앉고 일어서고, 휠체어로는 가운데에 멈춘다. 앉은 채 다른 곳으로 가도 몸이 묶이지 않는다. */
async function bench() {
  const { page, press, shot, errors } = await visit('bench', { viewport: { width: 720, height: 480 }, reducedMotion: 'reduce' });
  const go = async () => { await press('섬 지도'); await page.locator('#places button', { hasText: '전망대' }).first().click(); await page.waitForFunction(() => document.querySelector('#where').textContent === '전망대 앞'); await page.waitForTimeout(500); };
  const near = async () => { await page.keyboard.press('KeyA', { delay: 350 }); const r = page.getByText(/^쉴 자리예요/); for (let i = 0; i < 60 && !(await r.isVisible()); i++) { await page.keyboard.press('KeyS', { delay: 60 }); await page.waitForTimeout(250); } await r.waitFor({ timeout: 5000 }); }; // 짧게 끊어 걸어야 그리는 빠르기에 따라 의자를 지나치지 않는다
  await go(); await near(); await shot('1-near'); await press('의자에 앉기'); await page.getByText('앉아 쉬고 있어요').waitFor(); await shot('2-sit');
  await press('일어서기'); await page.getByText(/^쉴 자리예요/).waitFor(); await press('의자에 앉기');
  await press('설정'); await page.locator('#height').selectOption('wheel'); await press('설정'); // 앉은 채 눈높이를 바꾸면 먼저 일어선다
  await press('휠체어 자리에 멈추기'); await page.getByText('멈춰 쉬고 있어요').waitFor(); await shot('3-wheel');
  await go(); await near(); // 쉬던 자리를 떠나 다른 곳으로 가서 다시 걷는다
  assert.deepEqual(errors, []);
  console.log('✔ 바깥의 쉴 자리');
}

/** 처음 온 사람에게만 오프닝이 나오고, 끝까지 보거나 건너뛰면 정류장에 선다. 동작 줄이기를 켠 사람에게는 나오지 않는다. */
async function opening() {
  const stop = (page) => page.waitForFunction(() => document.querySelector('#where').textContent === '이디온섬 북쪽 정류장' && !document.body.matches('.opening, .riding'), null, { timeout: 150000 });
  const view = { viewport: { width: 640, height: 400 } }, phones = { ...phone, deviceScaleFactor: 1 };
  const through = async () => {
    const { page, press, errors } = await visit('opening', view, '', true, () => new MutationObserver(() => { if (document.querySelector('#melt')) window.melted = true; }).observe(document, { childList: true, subtree: true })); // 겹치는 장면은 짧아, 그림을 찍는 사이에 지나갈 수 있다
    assert.ok(await page.isHidden('#menuButton')); assert.ok(await page.isHidden('#mapButton'));
    await page.waitForSelector('#title.on', { timeout: 90000 }); await page.screenshot({ path: 'shots/opening-title.jpg', type: 'jpeg', quality: 85 });
    await page.waitForFunction(() => window.melted, null, { timeout: 60000 });
    await page.waitForFunction(() => document.body.matches('.riding:not(.opening)')); await page.screenshot({ path: 'shots/opening-cabin.jpg', type: 'jpeg', quality: 85 });
    await stop(page); await page.waitForSelector('#melt', { state: 'detached' }); await page.screenshot({ path: 'shots/opening-stop.jpg', type: 'jpeg', quality: 85 });
    await press('키오스크까지 안내'); await press('멈추기');
    await page.reload(); await page.waitForSelector('body[data-ready]', { timeout: 180000 });
    assert.ok(await page.isVisible('#menuButton'), '두 번째 방문에도 오프닝이 나온다'); assert.deepEqual(errors, []); await page.close();
  };
  const skip = async () => {
    const { page, errors } = await visit('opening-phone', phones, '', true), b = page.getByRole('button', { name: '건너뛰기' });
    await page.screenshot({ path: 'shots/opening-phone.jpg', type: 'jpeg', quality: 85 });
    await b.tap(); await stop(page); assert.equal(await page.evaluate(() => localStorage.getItem('island-opened')), '1'); assert.deepEqual(errors, []); await page.close();
    const c = await visit('opening-calm', { ...view, reducedMotion: 'reduce' }, '', true);
    assert.equal(await c.page.textContent('#where'), '이디온섬 북쪽 정류장'); assert.ok(await c.page.isVisible('#menuButton'));
    await c.page.click('#menuButton'); await c.page.screenshot({ path: 'shots/opening-menu.jpg', type: 'jpeg', quality: 85 }); await c.page.click('#replay');
    await c.page.waitForSelector('body.opening[data-ready]', { timeout: 180000 }); assert.deepEqual(c.errors, []);
  };
  await Promise.all([through(), skip()]);
  console.log('✔ 오프닝: 끝까지 보기, 건너뛰기, 두 번째 방문, 동작 줄이기, 다시 보기');
}

/** 소리: 처음에는 받지도 내지도 않고, 오프닝의 단추로 켜면 음악이 장면에 맞춰 나오고, 끄면 그치고, 고른 것이 남는다. 나가는 소리의 크기를 직접 잰다. */
async function sounds() {
  const { page, press, errors } = await visit('sounds', { viewport: { width: 640, height: 400 } }, '&pace=1', true, () => {
    const join = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...r) { if (to === this.context.destination) { const a = this.context.createAnalyser(); a.fftSize = 32768; join.call(this, a); window.ears = { a, c: this.context }; } return join.call(this, to, ...r); };
    const start = AudioBufferSourceNode.prototype.start; window.starts = [];
    AudioBufferSourceNode.prototype.start = function (...r) { window.starts.push([Math.round(this.buffer.duration * 10) / 10, r[1] ?? 0, !!this.loop]); return start.apply(this, r); };
  });
  const got = []; page.on('request', (r) => { if (r.url().includes('.mp3')) got.push(r.url().match(/(\w+)\.mp3/)[1]); });
  const loud = () => page.evaluate(() => { const { a } = window.ears, d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.round(10 * Math.log10(d.reduce((s, v) => s + v * v, 0) / d.length + 1e-12)); });
  const most = async (n) => { let m = -120; for (let i = 0; i < n; i++) { await page.waitForTimeout(400); m = Math.max(m, await loud()); } return m; };
  assert.deepEqual(got, [], '켜기 전에 소리 파일을 받는다'); assert.ok(!(await page.evaluate(() => !!window.ears)));
  const card = page.locator('#cardButtons');
  await card.getByRole('button', { name: '소리 켜기' }).focus(); await page.keyboard.press('Enter');
  await card.getByRole('button', { name: '소리 끄기' }).waitFor(); assert.equal(await page.evaluate(() => document.activeElement.textContent), '소리 끄기', '소리를 켜면 초점이 건너뛰기로 옮겨 간다');
  await page.waitForFunction(() => window.starts.some((s) => s[0] > 28), null, { timeout: 30000 });
  const film = await most(6); assert.ok(film > -45, `오프닝 소리가 들리지 않는다(${film})`);
  await press('건너뛰기'); await page.waitForFunction(() => document.querySelector('#where').textContent === '이디온섬 북쪽 정류장', null, { timeout: 90000 });
  await page.waitForTimeout(2500); const stop = await most(6); assert.ok(stop > -60 && stop < -15, `정류장의 소리(${stop})`);
  await page.locator('#soundButton').click(); await page.waitForTimeout(1500); const off = await page.evaluate(() => window.ears.c.state); assert.equal(off, 'suspended', '끄면 그쳐야 한다');
  await page.locator('#menuButton').click(); assert.equal(await page.isChecked('#sound'), false); await page.locator('#sound').check(); assert.equal(await page.textContent('#soundButton'), '소리 끄기');
  await page.locator('#placeLevel').selectOption('0'); await page.waitForTimeout(2000); const mute = await most(3); assert.ok(mute < -70, `현장 소리를 꺼도 들린다(${mute})`);
  await page.locator('#placeLevel').selectOption('1');
  await page.locator('#replay').click(); await page.waitForSelector('body.opening[data-ready]', { timeout: 180000 }); // 켜 둔 채 다시 보면 바로 들리거나, 막혔으면 단추가 '소리 켜기'로 남아 누르면 들린다
  const again = card.getByRole('button', { name: '소리 켜기' }); if (await again.isVisible()) await again.click();
  await card.getByRole('button', { name: '소리 끄기' }).waitFor({ timeout: 20000 }); await page.waitForFunction(() => window.starts.some((s) => s[0] > 28), null, { timeout: 20000 });
  await page.goto(url.replace('pace=6', 'pace=20')); await page.waitForSelector('body[data-ready]', { timeout: 180000 });
  assert.equal(await page.textContent('#soundButton'), '소리 끄기', '고른 것이 남지 않는다'); assert.ok(!(await page.evaluate(() => !!window.ears)), '누르기 전에 소리를 연다');
  await press('바로 내리기'); await page.waitForFunction(() => document.querySelector('#where').textContent === '이디온섬 북쪽 정류장'); await page.waitForFunction(() => window.starts.some((s) => s[2]), null, { timeout: 30000 });
  await page.waitForSelector('#cue:not([hidden])', { timeout: 90000 }); await page.screenshot({ path: 'shots/sounds-tram.jpg', type: 'jpeg', quality: 85 });
  await press('여기서 바로 고르기'); await page.locator('#posts button').first().click(); await page.waitForTimeout(2500); const lobby = await most(4);
  for (const f of ['room', 'steps']) assert.ok(got.includes(f), `로비에서 ${f}을 받지 않는다`);
  await press('바로 읽기'); await page.waitForSelector('#reader.on', { timeout: 30000 }); await page.waitForTimeout(15000); const reading = await most(3);
  assert.ok(lobby > -60, `로비의 소리(${lobby})`); assert.ok(reading < -60, `글을 읽는 동안 소리가 난다(${reading})`);
  assert.deepEqual(errors, []);
  console.log(`✔ 소리: 오프닝 ${film}, 정류장 ${stop}, 로비 ${lobby}, 읽는 동안 ${reading} dB`);
}

let failed = false;
// 소프트웨어로 그려서 느리다. 긴 두 흐름은 함께, 나머지는 그 뒤에 돌린다. 이름을 붙이면 그것만 돌린다: npm run test:flow -- details
const runs = {
  pc: () => whole('pc', { viewport: { width: 1280, height: 720 } }), phone: () => whole('phone', { ...phone, deviceScaleFactor: 1 }), details, hall2, lift, ride, travel, travelEase: () => travel(true), ease, bench, opening, sounds,
};
const only = process.argv.slice(2);
for (const group of [['pc', 'phone'], ['hall2', 'lift'], ['details', 'ease'], ['bench', 'ride'], ['travel'], ['travelEase'], ['opening'], ['sounds']]) {
  // 다 본 화면을 열어 두면 뒤의 화면이 그 그리기에 밀려 끝내 뜨지 못한다.
  for (const c of browser.contexts()) await c.close();
  for (const r of await Promise.allSettled(group.filter((n) => !only.length || only.includes(n)).map((n) => runs[n]())))
    if (r.status === 'rejected') { failed = true; console.error('✖', r.reason); }
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
