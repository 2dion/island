# 섬의 소리 파일(public/sound/)을 만든다. 음악과 알림음은 여기서 직접 만들고, 현장 소리는 BigSoundBank의 CC0 녹음을 쓴다.
# 쓰는 법: python3 tools/sound.py <녹음 폴더>   (numpy, scipy, ffmpeg)
# 녹음: 0278 0410 0514 0606 0165 0904 0957 1157 1253 1448 1470 1711 1845 1859 2435 2446 2562 2573 3525 3598 을 https://bigsoundbank.com/UPLOAD/mp3/<번호>.mp3 에서 받아 둔다.
import os, sys, subprocess, wave
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
SR = 44100; SRC, OUT = sys.argv[1], 'public/sound'; rng = np.random.default_rng(7)
def load(i, a, d):
    b = subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(d),'-i',f'{SRC}/{i}.mp3','-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True,check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2).astype(float)
def calm(x):                                                                # 녹음 속의 '딱' 소리를 둘레 크기로 누른다
    n = 220; k = len(x)//n; pk = np.abs(x[:k*n]).max(1).reshape(k, n).max(1); base = np.array([np.median(pk[max(0, i-40):i+41]) for i in range(k)])
    g = np.minimum(1, 2.2*base/np.maximum(pk, 1e-9)); g = np.array([g[max(0, i-1):i+2].min() for i in range(k)])
    return x*np.interp(np.arange(len(x)), np.arange(k)*n+n/2, g)[:, None]
def filt(x, lo=None, hi=None):
    if lo: x = sosfilt(butter(2, lo, 'high', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfilt(butter(2, hi, 'low', fs=SR, output='sos'), x, axis=0)
    return x
def level(x, db): return x * 10**(db/20) / np.sqrt(np.mean(x**2))       # 평균 크기를 db에 맞춘다
def env(x, pts):                                                            # [(초, 0~1)]
    t = np.arange(len(x))/SR; k = np.interp(t, *zip(*pts)); return x * (k*k*(3-2*k))[:, None]
def add(mix, x, at=0):
    i = int(at*SR); n = min(len(x), len(mix)-i); mix[i:i+n] += x[:n]
def blank(d): return np.zeros((int(d*SR), 2))
hz = lambda m: 440*2**((m-69)/12)
def piano(m, d, v):                                                         # 펠트를 댄 피아노처럼 부드러운 소리
    t = np.arange(int(d*SR))/SR; f = hz(m); y = np.zeros_like(t)
    for n in range(1, 11):
        fn = f*n*np.sqrt(1+0.0004*n*n)
        if fn > 9000: break
        a = np.exp(-0.62*(n-1))*(1 if n > 1 else 0.9)
        y += a*(0.75*np.exp(-t*(0.55+0.45*n)*(f/260)**0.5)+0.25*np.exp(-t*0.35*n))*np.sin(2*np.pi*fn*t+rng.uniform(0, 6))
    y *= np.minimum(1, t/0.012)*np.minimum(1, (d-t)/0.3)
    p = 0.5+(m-64)/90; return v*np.stack([y*np.cos(p*np.pi/2), y*np.sin(p*np.pi/2)], 1)
def strings(m, d, v, rise=1.6, fall=2.0, hi=1700):
    t = np.arange(int(d*SR))/SR; out = np.zeros((len(t), 2))
    for k in range(6):
        f = hz(m)*2**(rng.uniform(-7, 7)/1200); ph = 2*np.pi*f*t + 0.0035*f/5*np.sin(2*np.pi*rng.uniform(4.3, 5.3)*t+rng.uniform(0, 6))*np.minimum(1, t/2)
        y = sum(np.sin(n*ph+rng.uniform(0, 6))/n**1.25 for n in range(1, 13) if n*f < 8000); p = (k+.5)/6
        out += y[:, None]*[np.cos(p*np.pi/2), np.sin(p*np.pi/2)]
    e = np.minimum(1, t/rise)*np.minimum(1, (d-t)/fall); return filt(out, 60, hi)*(v*np.sin(e*np.pi/2)**2)[:, None]
def room(x, sec=2.6, wet=0.35):
    n = int(sec*SR); t = np.arange(n)/SR; ir = filt(rng.normal(size=(n, 2))*np.exp(-t*6.9/sec)[:, None], 180, 5200); ir /= np.sqrt((ir**2).sum(0))
    return x + wet*np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1)
B, LEN = 0.85, 28.5   # src/flight.ts의 때에 맞춘다. 한 박 0.85초라 22박째(18.7초)에 이름이 뜬다
def opening_music():
    m = blank(LEN); s = blank(LEN)
    chords = [(0, 4.4, [43, 55, 62, 69]), (4, 4.4, [40, 55, 62, 66]), (8, 4.4, [36, 55, 59, 62]), (12, 4.4, [43, 55, 59, 62]), (16, 2.4, [40, 55, 59, 66]), (18, 2.4, [36, 55, 60, 64]), (20, 2.5, [38, 57, 62, 67]), (22, 8.5, [43, 55, 59, 62, 69, 74])]
    for at, d, ns in chords:
        big = 1 + 0.16*(at/4)
        for n in ns: add(s, strings(n, d*B+1.4, 0.021*big*(1.25 if n < 48 else 1), 1.9 if at == 0 else 1.0, 4.5 if at == 22 else 1.5, 1300+at*45), at*B)
    for b, n, v in [(4, 74, .8), (5.5, 71, .6), (6, 69, .65), (7, 67, .6), (8, 64, .75), (9.5, 67, .6), (10, 69, .7), (11, 71, .7),                            # 가락(솔라시레미 다섯 음)
                    (12, 74, .85), (13.5, 76, .7), (14, 74, .7), (15, 71, .65), (16, 69, .75), (17.5, 71, .65), (18, 76, .8), (19, 79, .8), (20, 74, .8), (21, 69, .7), (22, 67, 1), (22, 79, .55), (24, 74, .4), (25, 71, .35), (26, 67, .35)]:
        add(m, piano(n, 4.5, 0.11*v), b*B + rng.uniform(0, .012))
    for b0, ns in [(10, [48, 55, 62, 64]), (12, [43, 50, 59, 62]), (14, [43, 50, 57, 62]), (16, [40, 47, 55, 62]), (18, [36, 48, 55, 64]), (20, [38, 50, 57, 62])]:   # 트램이 달리는 동안의 잔걸음
        for k, n in enumerate(ns): add(m, piano(n, 2.6, 0.06*(0.8+0.03*(b0-10)+(0.25 if k == 0 else 0))), (b0+k*0.5)*B + rng.uniform(0, .01))
    for n, v in ((31, .12), (43, .12), (50, .07)): add(m, piano(n, 6, v), 22*B)
    return room(m + s*0.8, 2.8, 0.4)

EDGE = 0.1  # 되풀이하는 소리의 앞뒤에 덧붙인 길이(초). sound.ts의 EDGE와 같다
def loop(x, mix=1.5):                                                       # 끝을 앞머리와 겹쳐 이음매 없이 되풀이되게 한다
    n = int(mix*SR); k = np.linspace(0, 1, n)[:, None]; y = x[:-n].copy(); y[:n] = x[:n]*np.sqrt(k) + x[-n:]*np.sqrt(1-k)
    e = int(EDGE*SR); return np.concatenate([y[-e:], y, y[:e]])
def save(name, x, lufs, rate='96k', mono=False):
    wav = f'/tmp/island-{name}.wav'
    def put(y):
        with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y, -1, 1)*32767).astype('<i2').tobytes())
    def meter():
        r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
        t = r[r.rfind('Summary'):]; return [float(t.split(k)[1].split()[0]) for k in ('I:', 'Peak:')]
    x = x/np.abs(x).max()*0.5; put(x); i, _ = meter(); put(x*10**((lufs-i)/20)); i, pk = meter()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libmp3lame', *(['-ac', '1'] if mono else []), '-b:a', rate, f'{OUT}/{name}.mp3'], check=True); os.remove(wav)
    print(f'{name}: {len(x)/SR:.1f}초, {i} LUFS, 꼭대기 {pk} dB, {os.path.getsize(f"{OUT}/{name}.mp3")//1024} KB')

os.makedirs(OUT, exist_ok=True)
# 크기는 모두 여기서 맞추고, 자리에 따라 얼마나 줄일지는 sound.ts가 정한다.
save('opening', env(opening_music(), [(0, 0), (.6, 1), (27, 1), (28.4, 0)]), -20, '128k')
save('sea', loop(filt(calm(load('1448', 120, 21.5)), 80, 7000)), -24)
save('wind', loop(filt(calm(load('0904', 0, 17.5)), 90, 2800)), -24)
save('room', loop(filt(load('2562', 2, 17.5), 90, 3200)), -24)
save('tram', loop(filt(load('0278', 5, 6.5), 65, 5800), 1.2), -24)
save('cabin', loop(filt(load('3525', 106, 11.5), 50, 4200)), -24)
save('gull', env(filt(load('2573', 62.5, 5), 500, 5000), [(0, 0), (.6, 1), (4, 1), (5, 0)]), -24)
c = blank(4); add(c, piano(67, 3, .5)); add(c, piano(74, 3, .45), .55); save('stop', room(c, 1.2, .2), -24)
c = blank(3.5); add(c, piano(74, 2.5, .5)); add(c, piano(81, 2.5, .4), .22); save('ticket', room(c, 2.2, .45), -26)
c = blank(12)                                                               # 상영 시작: 세 음과 막이 걷히는 소리
for k, n in enumerate((55, 62, 69)): add(c, piano(n, 6, .5), k*1.3); add(c, strings(n, 7-k, .035, 1.2, 3, 1100), k*1.3)
c = level(room(c, 2.0, .35), -24); add(c, env(level(filt(rng.normal(size=(5*SR, 2)), 250, 900), -36), [(0, 0), (1.5, 1), (3.5, .8), (5, 0)]), 3.2); save('begin', c, -24)

# ---- 자리마다 다른 소리 ----
save('birds', loop(filt(calm(load('1859', 6, 33.5)), 1500, 9000)), -24, '64k', True)
low = lambda x, k: np.stack([np.interp(np.arange(0, len(x)-1, k), np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)   # 느리게 돌려 낮춘다
save('crickets', loop(low(filt(load('1470', 20, 11), 1800, 11000), .6)), -24, '64k', True)
def cafe():                                                                 # 냉장고의 낮은 웅웅거림 위에 잔 놓는 소리와 커피 내리는 소리가 드문드문
    x = level(filt(load('1157', 5, 33.5), 140, 1800), -31); cup = filt(load('0410', 0, 8), 700, 7000); cup = cup/np.abs(cup).max()
    for at, a, d, v in ((3, .2, 1.6, .09), (11, 2.2, 1.4, .07), (25.5, 4.2, 1.8, .09)): add(x, env(cup[int(a*SR):int((a+d)*SR)], [(0, 0), (.02, 1), (d-.3, 1), (d, 0)])*v, at)
    add(x, env(level(filt(load('2446', 16, 7.5), 120, 2600), -34), [(0, 0), (1, 1), (6, 1), (7.5, 0)]), 15); return x
save('cafe', loop(cafe()), -24, '64k', True)
def tune():                                                                 # 카페의 작은 스피커에서 나는 느린 피아노. 숨을 길게 둔다
    m = blank(41.5)
    for b, ns in enumerate(([43, 59, 62, 66], [48, 59, 64, 67], [45, 60, 64, 67], [50, 57, 60, 66], [43, 59, 62, 69], [40, 59, 62, 67], [45, 60, 64, 71], [50, 57, 62, 66])):
        for k, n in enumerate(ns): add(m, piano(n, 4.6, .07), b*5+k*.62+rng.uniform(0, .02))
        if b % 2 == 0: add(m, piano(ns[-1]+12, 4, .05), b*5+3.1)
        else: add(m, piano(ns[-2]+12, 4, .045), b*5+2.5); add(m, piano(ns[-1]+12, 4, .05), b*5+3.7)
    return filt(room(m, 1.2, .2), 180, 4200)
save('tune', loop(tune()), -24, '64k', True)
save('deep', loop(filt(filt(load('3598', 5, 17.5), 28, 170), None, 260)), -24, '64k', True)                 # 1관: 몸으로 느끼는 낮은 공기
save('small', loop(filt(filt(load('0957', 5, 15.5), 220, 1100), 180, 1400)), -24, '64k', True)               # 2관: 가까운 천장에서 나는 작은 바람
def glow():                                                                 # 퇴장 통로: 영화가 끝난 뒤의 여운처럼 옅게 이어지는 현
    x = blank(33.5)
    for k, ns in enumerate(((50, 57, 62), (55, 62, 66), (47, 54, 62), (52, 59, 64))):
        for n in ns: add(x, strings(n, 11, .03, 3.5, 4, 900), k*8)
    x = level(x, -24); return x + level(filt(rng.normal(size=x.shape), 90, 500), -38)
save('glow', loop(glow(), 2.5), -24, '64k', True)
save('vent', loop(filt(load('2435', .5, 11.5), 70, 2200)), -24, '64k', True)                                  # 대피 공간: 콘크리트 방의 환기구
save('lift', env(filt(load('1711', 8, 6), 50, 2600), [(0, 0), (.5, 1), (4.6, 1), (6, 0)]), -24, '64k', True)

# 발소리: 바닥 다섯 가지에 여덟 번씩, 반 초 칸에 담는다. 차례는 src/place.ts의 FLOORS와 같다
SLOT, COUNT = 0.5, 8
def steps(i, at, lo, hi, d=.42):
    x = load(i, 0, 30); out = []
    for a in at:
        y = filt(x[max(0, int((a-.04)*SR)):][:int(d*SR)], lo, hi); y = env(y, [(0, 0), (.015, 1), (d*.55, 1), (d, 0)])
        out.append(y/np.sqrt((y**2).mean())*(1+rng.uniform(-.12, .12)))
    return out
floors = [
    steps('0165', (1.12, 1.74, 2.34, 2.97, 3.58, 4.16, 6.14, 6.77), 45, 260),                                # 카펫: 높은 소리는 먹고 낮은 쿵만 남는다
    steps('0606', (.37, .71, 1.53, 2.31, 3.08, 3.79, 6.77, 8.3), 90, 7000, .36),                              # 갈아 낸 돌
    steps('0514', (.41, 1.1, 1.81, 2.5, 3.21, 4.66, 6.79, 7.53), 80, 4200, .3),                               # 바깥의 돌과 콘크리트
    steps('1253', (.13, 2.08, 2.96, 4.09, 4.87, 7.03, 9.84, 10.97), 250, 6500, .46),                          # 풀밭
    steps('1845', (.34, .99, 1.6, 2.23, 2.81, 3.39, 4.07, 5.37), 50, 1700, .46)]                              # 다리: 속이 빈 상판
x = blank(len(floors)*COUNT*SLOT)
for f, ys in enumerate(floors):
    for k, y in enumerate(ys): add(x, y*.05, (f*COUNT+k)*SLOT+.02)
save('steps', x, -30, '80k', True)
