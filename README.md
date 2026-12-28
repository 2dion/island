# 2dion Island

이디온섬(理知蘊島). 글 목록 대신, 걸어 들어가 자리에 앉아 글을 읽는 블로그입니다.
첫 공개판은 시네마테크 한 동입니다. 로비에서 글을 고르고, 상영관에서 읽고, 여운 길로 나옵니다.

아직 배포하지 않습니다. 배포 설정은 공개가 정해진 뒤에 넣습니다.

## 쓰는 법

```bash
npm install
npm run dev         # 고치면서 보기
npm test            # 도면 검사: 모든 문과 안내 길을 양쪽에서 지나간다 (1초)
npm run build && npm run test:flow   # 화면에서 글 고르기부터 나오기까지 (Playwright 필요, 1분 남짓)
npm run draft       # 비공개 링크용 HTML 한 장
```

주소 끝에 `?gl`을 붙이면 WebGPU 대신 WebGL 2로 연다.

## 어디에 무엇이 있나

| 파일 | 내용 |
| --- | --- |
| `src/plan.json` | 도면. 벽, 문, 좌석, 안내 길의 치수가 모두 여기에만 있다 |
| `src/plan.ts` | 도면에서 벽과 부딪히는 자리를 만든다. 보이는 벽과 막히는 벽이 같은 상자다 |
| `src/scene.ts` | 3D 장면과 눈(카메라) |
| `src/walker.ts` | 걷기, 둘러보기, 안내 따라가기 |
| `src/posts.ts` | 2dion.com의 `index.island.json`에서 글을 읽는다. `src/feed.json`은 미리보기용 사본 |
| `src/main.ts` | 글 고르기, 표, 앉기, 읽기, 나가기의 흐름 |

지금은 1단계 회색 모형이다. 모양, 재질, 섬, 트램은 다음 단계에서 만든다.
