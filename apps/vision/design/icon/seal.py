# /// script
# requires-python = ">=3.9,<3.13"
# dependencies = ["numpy==2.0.2", "pillow==11.3.0", "scipy==1.13.1"]
# ///
# なりたい自分のアイコン「ひのめ」（朱の落款に、彫った夜明け）を手続きで描く。使い方は README.md

import numpy as np, sys, json, os
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

OUT = os.path.dirname(os.path.abspath(__file__))

def srgb_to_lin(c): return np.where(c<=0.04045, c/12.92, ((c+0.055)/1.055)**2.4)
def lin_to_srgb(c):
    c=np.clip(c,0,1); return np.where(c<=0.0031308, c*12.92, 1.055*c**(1/2.4)-0.055)
def hexc(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16)/255 for i in (0,2,4)],np.float32)

def smoothstep(a,b,x):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)

class Field:
    def __init__(s,N,span=108.0,seed=0):
        s.N=N; s.span=span; s.px=N/span  # px per dp
        c=(np.arange(N,dtype=np.float32)+0.5)/s.px - span/2
        s.X=c[None,:].repeat(N,0); s.Y=-c[:,None].repeat(N,1)   # dp, y up, origin at centre
        s.rng=np.random.default_rng(seed)
    def lowfreq(s,cells,seed):
        r=np.random.default_rng(seed).standard_normal((cells,cells)).astype(np.float32)
        im=Image.fromarray(r,'F').resize((s.N,s.N),Image.BICUBIC)
        a=np.asarray(im); return (a-a.mean())/(a.std()+1e-6)
    def fbm(s,cells0,octs,seed,gain=0.55):
        tot=0;amp=1;norm=0
        for o in range(octs):
            tot=tot+amp*s.lowfreq(int(cells0*2**o),seed*31+o); norm+=amp; amp*=gain
        tot/=norm; return (tot-tot.mean())/(tot.std()+1e-6)
    def grain(s,sigma_dp,seed):
        w=np.random.default_rng(seed).standard_normal((s.N,s.N)).astype(np.float32)
        g=ndi.gaussian_filter(w,max(0.6,sigma_dp*s.px))
        return (g-g.mean())/(g.std()+1e-6)
    def fibers(s,count,seed):
        im=Image.new('L',(s.N,s.N),0); d=ImageDraw.Draw(im); rng=np.random.default_rng(seed)
        for i in range(count):
            x,y=rng.uniform(0,s.N,2); ang=rng.uniform(0,np.pi*2); L=rng.uniform(1.5,9)*s.px
            n=12; pts=[]; a=ang
            for k in range(n):
                pts.append((x,y)); a+=rng.normal(0,0.18); x+=np.cos(a)*L/n; y+=np.sin(a)*L/n
            w=max(1,int(rng.uniform(0.04,0.11)*s.px)); v=int(rng.uniform(40,255))
            d.line(pts,fill=v,width=w,joint='curve')
        a=np.asarray(im.filter(ImageFilter.GaussianBlur(0.03*s.px)),np.float32)/255
        return a

def sd_rbox(X,Y,hx,hy,r):
    qx=np.abs(X)-hx+r; qy=np.abs(Y)-hy+r
    return np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r
def sd_capsule(X,Y,ax,ay,bx,by,r):
    px,py=X-ax,Y-ay; dx,dy=bx-ax,by-ay
    h=np.clip((px*dx+py*dy)/(dx*dx+dy*dy),0,1)
    return np.hypot(px-dx*h,py-dy*h)-r

# ---------------------------------------------------------------- paper
def make_paper(F,P):
    base=hexc(P.get('paper','#F3EDE2'))
    lo=F.fbm(3,3,11)      # cloudiness
    mid=F.fbm(14,3,12)
    fine=F.grain(0.07,13)
    fib=F.fibers(int(P.get('fibers',2600)*(F.span/108)**2),14)
    h=0.45*mid+0.55*fine            # height map for ink pickup
    h=(h-h.mean())/h.std()
    tone = 1 + 0.012*lo + 0.007*mid + 0.008*fine + P.get('fibtone',0.035)*fib
    col=srgb_to_lin(base)[None,None,:]*tone[...,None]
    # fibres slightly whiter / cooler
    col=col+fib[...,None]*np.array([0.004,0.004,0.006],np.float32)
    # soft top-left light + vignette
    X,Y=F.X/54,F.Y/54
    light=1+0.035*np.clip((-X+Y)/2.8,-1,1)
    vig=1-0.06*np.clip((X**2+Y**2)/2-0.15,0,1)
    col=col*(light*vig)[...,None]
    # optional dawn warmth near seal
    dw=P.get('dawn',0.0)
    if dw:
        rr=np.hypot(F.X,F.Y-2)
        glow=np.exp(-(rr/30)**2)*dw
        col=col*(1+glow[...,None]*np.array([0.02,0.0,-0.035],np.float32))
    return col.astype(np.float32), h, fib

# ---------------------------------------------------------------- seal geometry (dp)
def seal_geom(F,P,clean=False):
    S=P['size']/2   # half side in dp
    rot=np.deg2rad(P.get('rot',0)); cx,cy=P.get('cx',0),P.get('cy',0)
    X0,Y0=F.X-cx,F.Y-cy
    X=np.cos(rot)*X0+np.sin(rot)*Y0; Y=-np.sin(rot)*X0+np.cos(rot)*Y0
    u,v=X/S,Y/S     # normalised seal coords [-1,1]
    shape=P.get('shape','square')
    if shape=='circle':
        d=(np.hypot(u,v)-1)*S
    elif shape=='quad':
        # irregular quadrilateral: per-side offsets via bilinear warp
        k=P.get('quad',[0.03,-0.02,0.025,-0.03])
        uu=u*(1+k[0]*v); vv=v*(1+k[1]*u)
        d=sd_rbox(uu,vv+k[2]*uu*uu,1,1,P.get('corner',0.12))*S
    else:
        d=sd_rbox(u,v,1,1,P.get('corner',0.14))*S
    if not clean:
        d=d+P.get('wob',0.22)*F.lowfreq(9,101)*1.0 + P.get('wob2',0.07)*F.lowfreq(60,102) + P.get('rough',0.035)*F.grain(0.05,103)
        for (cu,cv,cr) in P.get('chips',[]):
            cd=(np.hypot(u-cu,v-cv)-cr)*S + 0.6*cr*S*F.lowfreq(40,int(cu*1000+cv*77)%9999)
            d=np.maximum(d,-cd)
    # ---- carve (normalised units)
    sc=P.get('sc',1.0); oy=P.get('oy',0.0)
    cu_,cv_=u/sc, (v-oy)/sc
    comp=P.get('comp','sun2')
    hy=P.get('hy',-0.06); R=P.get('R',0.50); t=P.get('t',0.17); g=P.get('g',0.17)
    parts=[]
    sun=np.maximum(np.hypot(cu_,cv_-hy)-R, hy-cv_)
    parts.append(sun)
    if comp in ('sun2','rays','sun1'):
        nlines=2 if comp=='sun2' else 1
        widths=P.get('widths',[0.70,0.40])
        y=hy-g-t/2
        for i in range(nlines):
            parts.append(sd_capsule(cu_,cv_,-widths[i],y,widths[i],y,t/2)); y-=g+t
    if comp=='rays':
        rr0=R+g; rl=P.get('rl',0.18)
        for a in P.get('angles',[90,50,130]):
            a=np.deg2rad(a); ca,sa=np.cos(a),np.sin(a)
            parts.append(sd_capsule(cu_,cv_,ca*(rr0+t/2),hy+sa*(rr0+t/2),ca*(rr0+rl),hy+sa*(rr0+rl),t/2))
    if comp=='full':  # full disc rising over horizon line, horizon line breaks it
        pass
    cd=np.minimum.reduce(parts)*sc*S
    if not clean:
        cd=cd+P.get('cwob',0.06)*F.lowfreq(30,201)+0.02*F.grain(0.04,202)
    ink_d=np.maximum(d,-cd)
    return ink_d, d, cd, (u,v)

# ---------------------------------------------------------------- ink
def make_ink(F,P,h,fib):
    ink_d,seal_d,cd,(u,v)=seal_geom(F,P)
    aa=1.0/F.px
    cov=smoothstep(0.5*aa*1.2,-0.5*aa*1.2,ink_d)
    # bleed: a faint, slightly larger halo following fibres
    bleed=smoothstep(0.10+0.06*fib,-0.02,ink_d)*0.18*P.get('bleed',1.0)
    inside=-ink_d
    pool=np.exp(-np.clip(inside,0,None)/P.get('poolw',0.55))     # edge pooling
    press=P.get('press',0.96)+P.get('pvar',0.035)*F.fbm(4,3,301)+0.012*F.lowfreq(25,302)
    press=press+0.10*pool
    # paper grain pick-up: threshold on paper height
    thr=-2.6+(1-press)*7.5
    for (vu,vv,vr,vs) in P.get('voids',[]):
        vd=np.hypot(u-vu,v-vv)/vr + 0.45*F.lowfreq(50,int(vu*500+vv*900)%9999)
        thr=thr+vs*4.0*smoothstep(1.0,0.35,vd)
    # edge wear: raise threshold near the outer border inside given zones
    edge=np.exp(-np.clip(-seal_d,0,None)/P.get('wearw',0.9))
    for (wu,wv,wr,ws) in P.get('wear',[]):
        wd=np.hypot(u-wu,v-wv)/wr + 0.5*F.lowfreq(35,int(wu*300+wv*700+5)%9999)
        thr=thr+ws*5.0*edge*smoothstep(1.0,0.3,wd)
    pick=smoothstep(thr-0.35,thr+0.35,h)
    pick=P.get('pickmin',0.10)+(1-P.get('pickmin',0.10))*pick
    vm=1.0
    dens=P.get('dens',1.0)*(0.86+0.045*F.fbm(8,2,303)+P.get('poolk',0.26)*pool+0.05*h-P.get('fibk',0.12)*fib)
    a=cov*pick*vm
    a=np.maximum(a,bleed*pick)
    return a.astype(np.float32), dens.astype(np.float32), ink_d

def composite(paper,a,dens,P):
    ink=srgb_to_lin(hexc(P.get('ink','#C9412E')))
    # Beer-Lambert-ish: transmittance ink^(a*dens)
    T=np.power(ink[None,None,:], (a*dens)[...,None])
    return paper*T

def to_img(lin): return Image.fromarray((lin_to_srgb(lin)*255+0.5).astype(np.uint8))

def down(lin,size,alpha=None):
    """linear-light lanczos downsample; with alpha -> premultiplied"""
    chans=[]
    if alpha is not None:
        pm=lin*alpha[...,None]
        A=np.asarray(Image.fromarray(alpha.astype(np.float32),'F').resize((size,size),Image.LANCZOS))
        for c in range(3): chans.append(np.asarray(Image.fromarray(pm[...,c].astype(np.float32),'F').resize((size,size),Image.LANCZOS)))
        A=np.clip(A,0,1); rgb=np.stack(chans,-1)/np.maximum(A[...,None],1e-6)
        s=(lin_to_srgb(rgb)*255+0.5).astype(np.uint8); a8=(A*255+0.5).astype(np.uint8)
        return Image.fromarray(np.dstack([s,a8]),'RGBA')
    flt=Image.LANCZOS if size>=512 else Image.BOX
    for c in range(3): chans.append(np.asarray(Image.fromarray(lin[...,c].astype(np.float32),'F').resize((size,size),flt)))
    return to_img(np.stack(chans,-1))

def render(P,N,name,assets=False):
    """N = px for full 108dp canvas. master = centre 72dp crop."""
    F=Field(N,108,P.get('seed',1))
    paper,h,fib=make_paper(F,P)
    a,dens,ink_d=make_ink(F,P,h,fib)
    full=composite(paper,a,dens,P)
    c0=N//6; c1=N-N//6
    master=full[c0:c1,c0:c1]
    os.makedirs(f'{OUT}/out',exist_ok=True)
    down(master,1024).save(f'{OUT}/out/{name}-1024.png')
    for s in (512,192,96,48,32):
        down(master,s).save(f'{OUT}/out/{name}-{s}.png')
    if assets:
        ink=srgb_to_lin(hexc(P.get('ink','#C9412E')))
        # foreground: ink colour where deposited; alpha = 1-T (luminance-ish)
        T=np.power(ink[None,None,:],(a*dens)[...,None])
        alpha=np.clip((1-T).max(-1)/ (1-ink).max(),0,1)
        # colour so that over paper it approximates the multiply
        fg=np.broadcast_to(ink*np.array([0.93,0.92,0.92],np.float32),T.shape)
        for s in (1024,432): down(fg,s,alpha).save(f'{OUT}/out/{name}-fg-{s}.png')
        for s in (1024,432): down(paper,s).save(f'{OUT}/out/{name}-bg-{s}.png')
        # monochrome clean silhouette
        ink_d2,_,_,_=seal_geom(F,P,clean=True)
        m=smoothstep(0.6/F.px,-0.6/F.px,ink_d2)
        white=np.ones(paper.shape,np.float32)
        for s in (1024,432): down(white,s,m).save(f'{OUT}/out/{name}-mono-{s}.png')
        down(master,512).save(f'{OUT}/out/{name}-play-512.png')
    return name

if __name__=='__main__':
    V=json.load(open(sys.argv[1])); N=int(sys.argv[2]); names=sys.argv[3].split(',') if len(sys.argv)>3 else list(V)
    assets='--assets' in sys.argv
    for n in names: print(render(V[n],N,n,assets),flush=True)
