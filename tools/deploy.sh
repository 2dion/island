#!/usr/bin/env bash
# dist/를 gh-pages 브랜치에 올린다. GitHub Pages가 그 브랜치를 https://2dion.github.io/island/ 로 보여 준다.
# 쓰는 법: npm run deploy (먼저 검사와 빌드를 돌린다)
set -euo pipefail
cd "$(dirname "$0")/.."
src=$(git rev-parse --short HEAD)
url=$(git remote get-url origin)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git clone -q --depth 1 --branch gh-pages "$url" "$work" 2>/dev/null || { git init -q -b gh-pages "$work"; git -C "$work" remote add origin "$url"; }
# 지금 올라가 있는 판이 이 커밋에 들어 있지 않으면 남의 배포를 덮게 되므로 멈춘다. 확인한 뒤에 다른 배포가 끼어들면 아래의 push가 거절된다.
if [ -f "$work/version.txt" ]; then
  read -r live _ < "$work/version.txt"
  git fetch -q origin
  if ! git merge-base --is-ancestor "$live" HEAD; then
    echo "배포를 멈췄다. 지금 올라간 $live 가 $src 에 들어 있지 않다. 먼저 합친 뒤 다시 검사하고 올린다: git merge $live" >&2
    exit 1
  fi
fi
find "$work" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r dist/. "$work"/
rm -f "$work/draft.html"
touch "$work/.nojekyll"
echo "$src $(date -u +%FT%TZ)" > "$work/version.txt" # 지금 열린 주소가 어느 판인지 확인하고, 대기열에서 멈춘 배포를 다시 걸 수 있게 한다
cd "$work"
git add -A
git diff --cached --quiet && { echo "바뀐 것이 없다"; exit 0; }
git commit -qm "배포: $src"
git push -q origin gh-pages
echo "gh-pages에 $src 를 올렸다"
