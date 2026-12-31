"""섬의 글자(OFL)를 웹용으로 줄인다. 필요: fonttools, brotli
  쓰는 법: python3 -I tools/fonts.py 꾸러미폴더   (npm의 @ibm/plex-sans-kr, @ibm/plex-mono를 푼 폴더 둘이 든 곳)
  public/font/sans-400.woff2, sans-700.woff2       지금 섬과 글에 쓰인 글자. 언제나 받는다
  public/font/sans-400-more.woff2, ...-more.woff2  그 밖의 상용 한글(KS X 1001). 새 글에 그 글자가 나올 때만 받는다
  public/font/mono-400.woff2                       글 속의 코드. 코드가 있는 글에서만 받는다
  src/font.css                                     어느 글자가 어느 파일에 있는지
줄인 폰트는 고친 폰트라서 라이선스에 따라 원래 이름(Plex) 대신 Island Sans, Island Mono라고 부른다.
"""
import glob, os, shutil, sys
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'font')

def find(name):
    return glob.glob(os.path.join(sys.argv[1], '**', 'complete', 'woff2', '**', name + '.woff2'), recursive=True)[0]

def ranges(chars):
    out, run = [], []
    for c in sorted(chars) + [None]:
        if run and (c is None or c != run[-1] + 1):
            out.append(f'U+{run[0]:X}' + (f'-{run[-1]:X}' if len(run) > 1 else '')); run = []
        run.append(c)
    return ','.join(out)

def make(source, chars, file, family, weight):
    font = TTFont(find(source))
    chars = chars & set(font.getBestCmap())
    o = Options(); o.flavor = 'woff2'; o.hinting = False; o.layout_features = ['*']; o.name_IDs = ['*']; o.name_languages = ['*']; o.notdef_outline = True
    s = Subsetter(o); s.populate(unicodes=chars); s.subset(font)
    style = 'Bold' if weight == 700 else 'Regular'
    for n in list(font['name'].names):
        new = {1: family, 2: style, 3: f'{family} {style}', 4: f'{family} {style}', 6: f'{family.replace(" ", "")}-{style}', 16: family, 17: style}.get(n.nameID)
        if new: font['name'].setName(new, n.nameID, n.platformID, n.platEncID, n.langID)
        elif n.nameID == 7: font['name'].names.remove(n)
    font.flavor = 'woff2'; font.save(os.path.join(OUT, file))
    print(file, len(chars), '글자', round(os.path.getsize(os.path.join(OUT, file)) / 1024), 'KB')
    return f'@font-face {{ font-family: "{family}"; font-weight: {weight}; font-display: swap; src: url("/font/{file}") format("woff2"); unicode-range: {ranges(chars)}; }}'

os.makedirs(OUT, exist_ok=True)
text = ''.join(open(f, encoding='utf8').read() for f in sorted(glob.glob(os.path.join(ROOT, 'src', '*'))) + [os.path.join(ROOT, 'index.html')] if not f.endswith('font.css'))
latin = set(range(0x20, 0x7f)) | set(range(0xa0, 0x100)) | {ord(c) for c in '–—‘’“”…·•←→↑↓×「」『』〈〉《》'}
core = {ord(c) for c in text if ord(c) > 31} | latin
hangul = {c for c in range(0xac00, 0xd7a4) if len(chr(c).encode('euc-kr', 'ignore')) == 2}
css = ['/* tools/fonts.py가 만든다 */']
for w, s in ((400, 'Regular'), (700, 'Bold')):
    css.append(make(f'IBMPlexSansKR-{s}', core, f'sans-{w}.woff2', 'Island Sans', w))
    css.append(make(f'IBMPlexSansKR-{s}', hangul - core, f'sans-{w}-more.woff2', 'Island Sans', w))
css.append(make('IBMPlexMono-Regular', latin | set(range(0x2500, 0x2580)), 'mono-400.woff2', 'Island Mono', 400))
open(os.path.join(ROOT, 'src', 'font.css'), 'w', encoding='utf8').write('\n'.join(css) + '\n')
shutil.copy(glob.glob(os.path.join(sys.argv[1], '*sans-kr*', '**', 'LICENSE.txt'), recursive=True)[0], os.path.join(OUT, 'OFL.txt'))
