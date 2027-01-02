# 간판에 세우는 글자의 윤곽을 글꼴에서 뽑아 src/letters.json으로 쓴다. python3 -I tools/letters.py (fonttools, brotli 필요)
import json,sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
f=TTFont('public/font/sans-700.woff2');gs=f.getGlyphSet();cm=f.getBestCmap()
def run(t):
    x=0;out=[]
    for ch in t:
        g=cm[ord(ch)];p=DecomposingRecordingPen(gs);gs[g].draw(p)
        cs=[];cur=None
        for op,a in p.value:
            if op=='moveTo': cur=[list(a[0])];cs.append(cur)
            elif op=='lineTo': cur.append(list(a[0]))
            elif op=='qCurveTo':
                pts=list(a);p0=cur[-1]
                for i in range(len(pts)-1):
                    c=pts[i];e=pts[i+1] if i==len(pts)-2 else ((c[0]+pts[i+1][0])/2,(c[1]+pts[i+1][1])/2)
                    for k in range(1,7):
                        t_=k/6;cur.append([round((1-t_)**2*p0[j]+2*t_*(1-t_)*c[j]+t_*t_*e[j],1) for j in (0,1)])
                    p0=e
        out.append({'x':x,'w':gs[g].width,'c':cs});x+=gs[g].width
    return {'w':x,'g':out}
json.dump({t:run(t) for t in ('시네마테크','컨벤션 센터','도서관','미술관','전망대','메가 아레나','웰니스 센터','여객 터미널','Cinematheque','Convention Center','Library','Art Museum','Observatory','Mega Arena','Wellness Center','Ferry Terminal')},open('src/letters.json','w'))
