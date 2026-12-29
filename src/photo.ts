// tools/look.mjs가 정한 자리에서 사진을 찍을 때만 불러온다(주소에 ?photo).
import { U } from './look';
import { roomAt } from './plan';
import type { Post } from './posts';
import type { Stage } from './scene';
import type { When } from './sky';

export async function setup(stage: Stage, posts: Post[]) {
  stage.renderer.setAnimationLoop(null);
  await stage.rest(() => {});
  document.querySelectorAll<HTMLElement>('header, #card, #loading, #stick').forEach((e) => { e.style.display = 'none'; });
  const { info } = stage.renderer;
  info.autoReset = false;
  (window as unknown as Record<string, unknown>).photo = async (when: When, [x, z, yaw, pitch, eye, screen = 0, house = 1, aim = 0]: number[]) => {
    await stage.setTime(when); U.house.value = house;
    stage.cinema.setScreen(screen ? posts[0] : null, screen > 1); stage.cinema.setEcho(posts[0]);
    let out = '';
    for (let i = 0; i < 3; i++) {
      stage.cinema.update(9, { x, z }, roomAt({ x, z }), true);
      stage.aim({ x, z }, eye, (yaw * Math.PI) / 180, pitch, aim);
      info.reset(); stage.render(roomAt({ x, z }), 9);
      out = `삼각형 ${info.render.triangles}, 그리기 ${info.render.drawCalls}`;
      await new Promise(requestAnimationFrame);
    }
    return out;
  };
  (window as unknown as Record<string, unknown>).stage = stage;
  document.body.dataset.photo = '1';
}
