# 2dion Island

이디온섬(理知蘊島). 글 목록 대신, 걸어 들어가 자리에 앉아 글을 읽는 블로그입니다. https://2dion.github.io/island/

처음 오면 하늘에서 마창대교를 지나 다리를 건너는 트램을 따라 섬으로 들어오는 오프닝(약 28초, 건너뛸 수 있다)이 한 번 나옵니다. 무인 수소트램으로 이디온섬 북쪽 정류장에 도착해 시네마테크 로비의 키오스크에서 글을 고르고, 표를 받아 바닥의 화살표를 따라 상영관에 앉으면 불이 꺼지고 스크린이 글을 읽는 화면이 됩니다. 1분이면 읽는 글은 작은 2관에서, 나머지는 1관에서 상영합니다. 다 읽으면 퇴장 통로로 나와 의자에 앉거나 이어 읽을 글을 고릅니다. 도서관, 미술관, 컨벤션 센터, 메가 아레나, 웰니스 센터, 전망대, 여객 터미널은 지금 바깥 모습만 있습니다.

## 쓰는 법

```bash
npm install
npm run dev         # 고치면서 보기
npm test            # 도면 검사: 문, 안내 길, 건물 자리, 물가, 해의 높이 (1초)
npm run build && npm run test:flow   # 트램 도착부터 퇴장 통로까지 화면에서 (Playwright 필요, 7분. `node tests/flow.mjs hall2 lift`처럼 골라 돌릴 수 있다)
npm run deploy      # 검사하고 빌드해서 gh-pages 브랜치에 올린다
```

주소 끝에 붙이는 것: `?gl` WebGPU 대신 WebGL 2(아이폰과 아이패드는 처음부터 WebGL 2, `?gpu`로 WebGPU 시험), `?text` 글만 보기, `?opening` 이미 본 기기에서도 오프닝 다시 보기(설정의 단추와 같다), `?skip` 트램을 건너뛰고 정류장에서 시작, `?skip&at=x,z,방향,높이` 정한 자리에서 시작(검사용), `#read-글id` 그 글을 바로 읽기, `?q=low|mid|high` 화질 정하기(설정 창에서도 고른다).

화질은 기기의 메모리와 코어 수를 보고 셋 가운데 하나로 시작한다. 가벼움은 작은 재질 사진과 나무 그림만, 보통은 가까운 나무 모형과 요철을 더하고, 높음은 틈의 그늘과 빛 번짐까지 더한다. 화면이 느리면 스스로 한 단계씩 덜어 낸다.

## 어디에 무엇이 있나

| 파일 | 내용 |
| --- | --- |
| `src/plan.json`, `plan.ts` | 시네마테크 도면. 벽, 문, 창, 좌석, 처마, 안내 길의 치수가 여기에만 있고 보이는 벽과 막히는 벽이 같은 상자다 |
| `src/places.json`, `ground.ts` | 여덟 건물의 자리, 섬의 길과 광장, 도로의 단면과 교차로와 건널목, 땅의 높이, 복선 트램 선로와 두 정류장, 무인 셔틀의 길과 정류장 여덟 곳(`lanes`, `shuttleStops`), 광장에서 마창대교까지 비워 두는 시야(`sight`) |
| `src/rests.json` | 바깥의 쉴 자리 53곳. 걷는 길에는 곧은 의자(A), 정류장 앞마당과 광장 둘레에는 둥근 의자(B). 부딪히는 상자와 앉는 자리는 `ground.ts`, 모형은 `models/rest.py`. 길이나 건물을 옮기면 `npm test`가 막힌 자리를 알려 준다 |
| `src/markers.ts`, `signs.ts` | 섬의 표지 11개와 건물 간판 8개. 크기는 셋(이름 표지 0.7×2.1 m, 길 안내 1.4×2.1 m, 이름 표지를 세 배로 키운 건물 간판 2.1×6.3 m)뿐이고 자리는 규칙 셋으로 정한다. 새 표지는 `markers.ts`에 더하고 `npm test`의 "표지" 검사로 자리를 확인한다 |
| `src/tactile.ts` | 바깥의 점자블록. 정류장에서 건널목과 갈림길을 지나 `places.json`의 문(`door`) 앞까지 잇는다. 시네마테크 안과 앞의 줄은 `plan.json`의 `tactile` |
| `src/trip.ts` | 정류장에서 트램이나 셔틀을 기다려 타고, 앉거나 서서 가다가 내리는 한 번의 길. 섬 안의 다른 정류장으로 가는 트램은 북쪽에서는 남행, 남쪽에서는 북행뿐이다(`BACK`) |
| `src/way.ts` | 안내를 받은 자리에서 벽과 건물을 돌아가는 길 찾기 |
| `src/shape.ts` | 섬의 윤곽선과, 그 선에서 안팎으로 물린 선을 구하는 셈 |
| `src/bridge.ts` | 보도교와 둘레길 육교 둘. 상판의 선과 높이, 난간, 다리 위에서 걷는 자리. 모형(`models/bridge.py`)도 이 자료를 읽는다 |
| `src/progress.ts` | 처음 불러올 때의 진행 막대 |
| `src/site.json` | 실제 섬 윤곽, 도로, 해안선, 육지 건물, 산 (`tools/site/`가 만든다) |
| `src/dotseom.json`, `dotseom.ts` | 광장에서 마창대교 왼쪽에 보이는 돝섬. 물가와 땅 높이는 `tools/site/dotseom.py`가 만들고, 숲과 선착장과 지붕은 `dotseom.ts`가 세운다. 걸어갈 수 없다 |
| `src/materials.json`, `look.ts` | 재질과 하늘, 바다, 유리, 구운 방에 비치는 빛 |
| `src/quality.ts` | 화질 셋과 기기에 맞춘 처음 값 |
| `src/green.ts` | 나무(가까우면 잎 판, 멀면 열여섯 방향 그림)와 잔디 |
| `src/cinema.ts` | 문, 키오스크, 게시판, 스크린, 화살표, 막과 영사기의 빛, 비상구 표지, 퇴장 통로의 벽 |
| `src/place.ts` | 자리마다 들리는 소리의 종류와 크기, 벽에 막히는 바깥 소리, 방의 울림, 밟는 바닥. 자리를 더하면 `tests/plan.test.ts`의 "자리마다" 검사에도 적는다 |
| `src/sound.ts` | 소리(처음에는 꺼짐). 오프닝의 음악과 자리마다 깔리는 소리는 `public/sound`, 문은 그 자리에서 만든다. 오프닝의 때(`flight.ts`)가 바뀌면 `tools/sound.py`의 박자와 `FILM`도 맞춘다 |
| `src/flight.ts`, `opening.ts` | 처음 온 사람에게 한 번 보여 주는 오프닝. 카메라 길과 때, 물가의 빛과 이름. 건물이나 다리를 옮기면 `npm test`가 길이 막히는지 알려 준다. 한 장면만 찍기: `node tools/look.mjs o9:dusk:t9` |
| `src/island.ts`, `sky.ts` | 섬의 바깥, 트램과 셔틀의 움직임(부르기, 문, 정류장에서 기다리기), 한국 시간으로 구한 해 |
| `src/ease.ts` | 사람마다 다른 쓰는 법: 눈높이와 휠체어, 글자 크기, 또렷한 화면, 걷는 빠르기, 화면 단추. 고른 값은 기기에 남는다. 글자 크기를 바꾸면 모두 따라 커지게 `style.css`의 글자는 rem으로 적는다 |
| `src/scene.ts`, `walker.ts` | 눈(카메라)과 빛, 걷기와 안내 |
| `src/main.ts`, `posts.ts` | 읽는 흐름. 글은 2dion.com의 `index.island.json`에서 읽고, 다른 주소에서는 `src/feed.json` 사본을 쓴다 |
| `src/archive.json` | 예전 블로그(티스토리, 워드프레스)에서 옮겨 온 영화와 영상 글. `place` 칸이 글을 둘 건물이다. 이미지는 넣지 않았다 |
| `src/type.ts`, `font.css` | 섬의 글자. `font.css`는 `tools/fonts.py`가 만든다 |
| `models/*.py` | Blender로 만드는 모형과 방마다 굽는 빛 |

좌표는 시네마테크 정문 안쪽이 원점이고 x가 동쪽, z가 남쪽(m)이다. 시네마테크를 섬에서 옮길 때는 시네마테크 대신 섬의 나머지 자료를 민다. 그래야 구운 빛과 도면을 그대로 쓴다.

## 모형을 다시 만들기

Python 3.11에 `bpy`가 필요하다.

```bash
node tools/plan-out.ts                 # 도면을 Blender가 읽을 모양으로
python3.11 models/cinema.py --draft    # 30초. 모양과 밝기를 볼 때
python3.11 models/cinema.py            # 약 20분. 올릴 품질. --rooms hall2 --layer lamp 처럼 하나만 구울 수도 있다. 메모리가 모자라면 끊기니 다른 무거운 일과 함께 돌리지 않는다
python3.11 models/town.py && python3.11 models/props.py && python3.11 models/tram.py && python3.11 models/bridge.py && python3.11 models/shuttle.py && python3.11 models/rest.py
node tools/pack.mjs                    # build/*.glb를 줄여 public/model/로
NODE_PATH=$(npm root -g) node tools/look.mjs plaza:day:-20,44,-15,0.06,1.6   # 정한 자리에서 사진 찍기
```

새 글이나 안내에 새 글자가 많이 들어오면 `python3 -I tools/fonts.py 꾸러미폴더`로 글자 파일을 다시 만든다. 다시 만들지 않아도 빠진 한글은 따로 받아 그린다.

하늘, 재질 사진, 나무는 Python(numpy, pillow)으로 다시 만든다. 나무만 모형을 미리 받아 두어야 한다.

```bash
python3 tools/sky.py && python3 tools/textures.py
python3 -I tools/trees.py 모형폴더 && node tools/trees.mjs
```

로비 루버의 살에는 빛을 굽지 않는다. 가는 살마다 구우면 물결무늬가 생겨서, 뒤판에만 굽고 살이 같은 자리의 빛을 읽는다.

벽이나 가구의 크기를 바꾸면 그 방의 빛을 다시 구워야 한다. 자리만 조금 옮긴 것은 `--rooms none`으로 모양만 다시 내보낸다.

## 자료 출처

- 섬 윤곽, 도로, 해안선, 육지 건물: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). `src/site.json`과 `src/dotseom.json`도 ODbL을 따른다.
- 산: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- 재질 사진: [Poly Haven](https://polyhaven.com), [ambientCG](https://ambientcg.com) (CC0)
- 하늘 사진과 나무 모형: [Poly Haven](https://polyhaven.com) (CC0). 나무는 jacaranda_tree, tree_small_02, pine_tree_01, searsia_lucida를 줄이고 다시 색을 입혔다
- 글자: [IBM Plex Sans KR, IBM Plex Mono](https://github.com/IBM/plex) (OFL 1.1, `public/font/OFL.txt`). 섬에 쓰인 글자만 남긴 고친 폰트라서 Island Sans, Island Mono라고 부른다
- 소리: Joseph SARDIN, [BigSoundBank.com](https://bigsoundbank.com/licenses.html) (CC0). 쓴 녹음은 0165, 0278, 0410, 0514, 0606, 0904, 0957, 1157, 1253, 1448, 1470, 1711, 1845, 1859, 2435, 2446, 2562, 2573, 3525, 3598이다. 음악과 알림음은 `tools/sound.py`가 만든다
- [three.js](https://threejs.org), [marked](https://marked.js.org) (MIT)

섬의 건물은 실제로 있는 건물이 아니다. OpenStreetMap에 건물이 없는 육지의 주택가는 길을 따라 놓은 가상의 집이다.
