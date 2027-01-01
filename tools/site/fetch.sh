#!/usr/bin/env bash
# 섬 지형의 원본을 받는다. 결과는 저장소에 넣지 않는다(build/raw). 그다음 tools/site/make.py와 dotseom.py를 돌린다.
set -euo pipefail
out="$(cd "$(dirname "$0")/../.." && pwd)/build/raw"; mkdir -p "$out"
for b in 128.556,35.178,128.5745,35.190 128.556,35.190,128.566,35.203 128.566,35.190,128.580,35.203 128.580,35.190,128.594,35.203 128.566,35.203,128.580,35.216 128.580,35.203,128.594,35.216; do
  [ -s "$out/$b.osm" ] || curl -sf -m 90 -o "$out/$b.osm" "https://api.openstreetmap.org/api/0.6/map?bbox=$b"
done
[ -s "$out/dotseom.osm" ] || curl -sf -m 90 -o "$out/dotseom.osm" "https://api.openstreetmap.org/api/0.6/map?bbox=128.573,35.170,128.590,35.184" # dotseom.py
[ -s "$out/dem.tif" ] || curl -sf -m 120 -o "$out/dem.tif" "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N35_00_E128_00_DEM/Copernicus_DSM_COG_10_N35_00_E128_00_DEM.tif"
