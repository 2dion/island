// 섬의 글자. 화면은 style.css가, 간판과 지도처럼 그림으로 그리는 글자는 여기의 FONT가 정한다. 파일은 tools/fonts.py가 만든다.
export const FONT = '"Island Sans", -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

/** 그림으로 그리는 글자는 나중에 폰트가 와도 바뀌지 않으므로, 그리기 전에 그 글자가 든 파일을 받아 둔다. 받지 못하면 기기의 글자로 그린다. */
export async function fontFor(bold: string, plain = bold): Promise<void> {
  const late = new Promise((r) => setTimeout(r, 6000));
  await Promise.race([late, Promise.allSettled([document.fonts.load('700 16px "Island Sans"', bold), document.fonts.load('400 16px "Island Sans"', plain)])]);
}
