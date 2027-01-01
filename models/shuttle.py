"""무인 셔틀. 섬 안쪽 도로로 두 정류장과 여객 터미널을 잇는다. 길이 5 m, 너비 2 m, 높이 2.8 m이고 앞뒤가 같은 모양이다.
모양을 만드는 도구와 재질은 트램(models/tram.py)의 것을 그대로 쓴다. 앞은 -z, shuttle_open은 +x 쪽 문을 열고 경사판을 내린 모습이다.
쓰는 법: python3.11 models/shuttle.py && node tools/pack.mjs shuttle
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tram
from tram import *
tram.PROF[:] = [(.2,.95,.55),(.3,.97,.6),(.5,1.,.66),(.8,1.,.72),(1.,1.,.72),(1.4,1.,.69),(1.8,1.,.62),(2.1,1.,.55),(2.3,.985,.49),(2.42,.95,.44),(2.52,.885,.36),(2.58,.8,.27),(2.61,.7,.16),(2.62,0,0)]
tram.YS[:] = [p[0] for p in tram.PROF]
FLOOR = tram.FLOOR = .28; ZS = tram.ZS = -1.75; tram.TOPN = 2.615; V = Vector
Y=[.2,.3,.45,.62,.8,.95,1.2,1.5,1.8,2.1,2.24,2.36,2.46,2.54,2.59,2.61,2.62]
A=[0,.2,.4,.52,.6,.66,.72,.785,.85,.92,1.,1.15,1.35,math.pi/2]
def turn(m,k):
    """세로축으로 반 바퀴 돌린 것을 더한다."""
    f=lambda p:(-p[0],p[1],-p[2])
    for i,q in enumerate(k.f):
        m.quad([f(k.v[j]) for j in q],k.m[i],k.uv[i],[f(n) for n in k.nor[i]] if i in k.nor else None)
def half(front,opened):
    m=Mesh('h')
    for s in (-1,1):
        cols=[(('z',a),('z',b),k) for a,b,k in ((-.70,-.78,'post'),(-.78,-1.2,'win'),(-1.2,-1.62,'win'),(-1.62,ZS,'post'))]
        cols+=[(('a',a),('a',b),'post' if a<.52 or .52<=a<.785 else 'win') for a,b in zip(A,A[1:])]
        for u0,u1,k in cols:
            for y0,y1 in zip(Y,Y[1:]):
                g=k=='win' and .94<y0<2.2
                mt='tramglass' if g else 'tramskirt' if y1<.31 else 'tramblack' if .61<y0<2.35 else 'tramwhite'
                cell(m,s,u0,u1,y0,y1,mt)
                if not g and .29<y0<2.35:cell(m,s,u0,u1,y0,y1,'cabin',-.06,True)
            for a,b in ((.632,.65),(2.325,2.343)):cell(m,s,u0,u1,a,b,'tramblue',.005)
        # 문 위와 문턱
        for y0,y1 in zip(Y,Y[1:]):
            if y0>2.2 or y1<.31:cell(m,s,('z',0),('z',-.7),y0,y1,'tramskirt' if y1<.31 else 'tramblack' if y0<2.35 else 'tramwhite')
        m.rect('y',2.24,*sorted((s*.94,s*1.)),-.7,0,'tramskirt',-1);m.rect('z',-.7,*sorted((s*.94,s*1.)),.3,2.24,'tramskirt',1)
        cell(m,s,('z',0),('z',-.7),2.325,2.343,'tramblue',.005)
        # 문짝: 검은 틀과 통유리
        d=-.69 if opened and s>0 else 0;X=1.035 if opened and s>0 else .985;a,b=-.695+d,-.006+d
        for x,mt,n in ((X,'tramblack',s),(X-.035,'cabin',-s)):
            for y0,y1 in ((.31,.42),(2.12,2.23)):m.rect('x',s*x,a,b,y0,y1,mt,n)
            for z0,z1 in ((a,a+.05),(b-.05,b)):m.rect('x',s*x,z0,z1,.42,2.12,mt,n)
        m.rect('x',s*(X-.015),a+.05,b-.05,.62,2.12,'tramglass',s);m.rect('x',s*(X+.002),a,b,.31,.62,'tramwhite',s);m.rect('x',s*(X-.034),a,b,.31,.62,'cabin',-s);m.rect('x',s*(X+.004),a,b,.632,.65,'tramblue',s)
        for z,n in ((a,-1),(b,1)):m.rect('z',z,*sorted((s*X,s*(X-.035))),.31,2.23,'tramblack',n)
        cyl(m,(s*(X-.06),.9,b-.09),(s*(X-.06),1.5,b-.09),.014,'tramorange',10)
        cyl(m,(s*.86,FLOOR,-.8),(s*.86,2.34,-.8),.017,'tramorange',12)
        # 바퀴
        cyl(m,(s*.80,.3,-1.38),(s*1.006,.3,-1.38),.3,'tramblack',32);cyl(m,(s*.80,.3,-1.38),(s*1.012,.3,-1.38),.265,'tramskirt',32);cyl(m,(s*.80,.3,-1.38),(s*1.018,.3,-1.38),.17,'tramsteel',24)
        soft(m,*sorted((s*.74,s*.96)),.28,.68,-1.74,-1.02,'cabin',.03,2)
        # 등: 흰 앞등, 붉은 뒷등, 기둥을 따라 선 빛 줄, 자율주행 청록 등
        patch(m,s,.99,1.22,.72,.79,'headlamp' if front else 'taillamp',.008,5)
        patch(m,s,.795,.815,.66,2.31,'tramsig' if front else 'taillamp',.007,1,12)
        patch(m,s,1.32,math.pi/2-.0005,2.385,2.405,'tramauto',.007,3)
        patch(m,s,.93,.975,.72,.79,'tramturn',.008,1)
        soft(m,*sorted((s*.80,s*.92)),2.5,2.62,-2.02,-1.88,'tramblack',.03,3)      # 모퉁이 감지기
    # 앞 행선판
    x=.44;m.quad([tuple(on(p,y,.008)) for p,y in ((x,2.03),(-x,2.03),(-x,2.17),(x,2.17))],'tramblack')
    x=.42;m.quad([tuple(on(p,y,.014)) for p,y in ((x,2.04),(-x,2.04),(-x,2.16),(x,2.16))],'tramsign',[(0,0),(1,0),(1,1),(0,1)])
    sheet(m,-.93,.93,-1.75,0,FLOOR+.02,'tramfloor');sheet(m,-.72,.72,-2.3,-1.75,FLOOR+.02,'tramfloor')
    sheet(m,-.93,.93,-1.75,0,2.355,'cabin',-1);sheet(m,-.8,.8,-2.15,-1.75,2.355,'cabin',-1)
    m.quad([(-.26,2.35,-1.7),(.26,2.35,-1.7),(.26,2.35,0),(-.26,2.35,0)],'tramlamp')
    m.box(-.9,.9,.16,.27,-2.15,0,'tramskirt')
    return m
def inside():
    """뒤쪽 끝에서 가운데를 보는 세 자리와, 문 옆의 짐 선반"""
    m=Mesh('i');soft(m,-.8,.8,.29,.45,1.52,2.1,'cabin',.03,2)
    for x in (-.5,0,.5):seat(m,x,1.78,.44)
    for y in (.69,):soft(m,.42,.93,y,y+.03,.82,1.42,'tramrail',.012,2)
    for z in (.84,1.40):cyl(m,(.44,.3,z),(.44,1.5,z),.014,'tramrail',10)
    cyl(m,(.44,1.5,.84),(.44,1.5,1.40),.014,'tramrail',10)
    soft(m,.50,.90,.72,1.25,.88,1.12,'tramblue',.045,3);soft(m,.52,.88,.72,1.15,1.16,1.37,'tramorange',.04,3)
    return m
def whole(name,opened):
    m=Mesh(name);h=half(True,opened)
    for i,q in enumerate(h.f):m.quad([h.v[j] for j in q],h.m[i],h.uv[i],h.nor.get(i))
    turn(m,half(False,False))
    if opened:   # 여는 쪽(+x)의 다른 문짝은 앞뒤를 뒤집어 짝을 맞춘다: 뒤 반쪽의 -x 문이 +x로 온 자리
        keep=[i for i,q in enumerate(m.f) if not(all(.93<m.v[j][0]<1.0 and .305<m.v[j][1]<2.235 and .0<m.v[j][2]<.697 for j in q))]
        n=Mesh(name)
        for i in keep:n.quad([m.v[j] for j in m.f[i]],m.m[i],m.uv[i],m.nor.get(i))
        m=n;a,b,X=.695,1.385,1.035
        for x,mt,s in ((X,'tramblack',1),(X-.035,'cabin',-1)):
            for y0,y1 in ((.31,.42),(2.12,2.23)):m.rect('x',x,a,b,y0,y1,mt,s)
            for z0,z1 in ((a,a+.05),(b-.05,b)):m.rect('x',x,z0,z1,.42,2.12,mt,s)
        m.rect('x',X-.015,a+.05,b-.05,.62,2.12,'tramglass',1);m.rect('x',X+.002,a,b,.31,.62,'tramwhite',1);m.rect('x',X-.034,a,b,.31,.62,'cabin',-1);m.rect('x',X+.004,a,b,.632,.65,'tramblue',1)
        for z,s in ((a,-1),(b,1)):m.rect('z',z,X-.035,X,.31,2.23,'tramblack',s)
        # 접이 경사판: 바닥에서 연석(15 cm) 위 승강장까지 1/10
        P=[V((.95,.30,-.55)),V((.95,.30,.55)),V((2.25,.165,.55)),V((2.25,.165,-.55))];face(m,P,[V((.1,1,0)).normalized()]*4,'tramfloor')
        for z in (-.55,.55):cyl(m,(.95,.30,z),(2.25,.165,z),.018,'tramyellow',10)
    k=inside()
    for i,q in enumerate(k.f):m.quad([k.v[j] for j in q],k.m[i],k.uv[i],k.nor.get(i))
    turn(m,k)
    soft(m,-.36,.36,2.6,2.68,-.6,.6,'tramwhite',.035,3);cyl(m,(0,2.68,0),(0,2.76,0),.1,'tramblack',24);cyl(m,(0,2.705,0),(0,2.735,0),.103,'tramauto',24)
    return m
out=[whole('shuttle',False),whole('shuttle_open',True)]
for m in out:shade(m,60)
export(os.path.join(ROOT, 'build/shuttle.glb'), [m.make() for m in out])
for m in out: print(m.name, sum(len(f) - 2 for f in m.f))
