// tools/look.mjs가 정한 자리에서 사진을 찍을 때만 불러온다(주소에 ?photo).
import { U } from './look';
import { Opening } from './opening';
import { floorAt, isHall, lift, roomAt } from './plan';
import { nextOf } from './posts';
import type { Post } from './posts';
import type { Stage } from './scene';
import type { When } from './sky';

export async function setup(stage: Stage, posts: Post[]) {
  stage.renderer.setAnimationLoop(null);
  await stage.rest(() => {});
  document.querySelectorAll<HTMLElement>('header, #mapButton, #card, #loading, #stick').forEach((e) => { e.style.display = 'none'; });
  const { info } = stage.renderer;
  info.autoReset = false;
  (window as unknown as Record<string, unknown>).photo = async (when: When, [x, z, yaw, pitch, eye, screen = 0, house = 1, aim = 0, open = 1, up = 0]: number[]) => {
    await stage.setTime(when); U.house.value = house;
    const room = roomAt({ x, z }), hall = isHall(room) ? room : 'hall'; lift.y = up;
    stage.cinema.setScreen(hall, screen ? posts[0] : null, screen > 1, ''); stage.cinema.setEcho(posts[0], nextOf(posts[0], posts)); stage.cinema.curtain(open > 0);
    let out = '';
    for (let i = 0; i < 3; i++) {
      stage.cinema.update(9, { x, z, y: floorAt(x, z, eye - 1.2) }, room, true);
      stage.aim({ x, z }, eye, (yaw * Math.PI) / 180, pitch, aim, hall);
      info.reset(); stage.render(room, 9);
      out = `삼각형 ${info.render.triangles}, 그리기 ${info.render.drawCalls}`;
      await new Promise(requestAnimationFrame);
    }
    return out;
  };
  let show: Opening | null = null;
  /** 오프닝의 t초 장면 */
  (window as unknown as Record<string, unknown>).opening = async (when: When, t: number) => {
    await stage.setTime(when); show ??= new Opening(stage);
    for (let i = 0; i < 2; i++) { show.hold(t); info.reset(); stage.render('outside', 9, show.focus); await new Promise(requestAnimationFrame); }
    return `삼각형 ${info.render.triangles}, 그리기 ${info.render.drawCalls}`;
  };
  (window as unknown as Record<string, unknown>).stage = stage;
  document.body.dataset.photo = '1';
}
