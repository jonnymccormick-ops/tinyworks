import json,sys,numpy as np
from PIL import Image, ImageFilter
items=json.load(open(sys.argv[1])); outdir=sys.argv[2]
L=np.array([-3,10,7.]); L/=np.linalg.norm(L); L2=np.array([4,3,6.]); L2/=np.linalg.norm(L2)
texc={}
def tex(p):
    if p not in texc: texc[p]=np.asarray(Image.open(p).convert('RGB'),dtype=float)/255
    return texc[p]
for d in items:
    W,H=d['w'],d['h']; vp=np.array(d['vp']).reshape(4,4).T
    img=np.zeros((H,W,3)); zb=np.full((H,W),np.inf)
    for m in d['meshes']:
        P=np.array(m['P']).reshape(-1,3)
        idx=np.array(m['idx']).reshape(-1,3) if m['idx'] else np.arange(len(P)).reshape(-1,3)
        h=np.c_[P,np.ones(len(P))]@vp.T; w=h[:,3]
        sx=(h[:,0]/w+1)/2*W; sy=(1-h[:,1]/w)/2*H; sz=h[:,2]/w
        base=np.array([(m['color']>>16)&255,(m['color']>>8)&255,m['color']&255])/255
        T=tex(m['tex']) if m['tex'] else None
        uv=np.array(m['uv']).reshape(-1,2) if m['uv'] else None
        for a,b,c in idx:
            x0,x1=int(max(0,min(sx[a],sx[b],sx[c]))),int(min(W-1,max(sx[a],sx[b],sx[c])+1))
            y0,y1=int(max(0,min(sy[a],sy[b],sy[c]))),int(min(H-1,max(sy[a],sy[b],sy[c])+1))
            if x0>x1 or y0>y1: continue
            n=np.cross(P[b]-P[a],P[c]-P[a]); nn=np.linalg.norm(n)
            if nn<1e-12: continue
            n/=nn; col=base.copy()
            if T is not None and uv is not None:
                u=(uv[a]+uv[b]+uv[c])/3; th,tw=T.shape[:2]
                col=col*T[int(np.clip(u[1],0,0.999)*th)%th,int(np.clip(u[0],0,0.999)*tw)%tw]
            col=np.clip(col*(0.62+0.38*abs(np.dot(n,L))+0.12*abs(np.dot(n,L2))),0,1)
            xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
            d0=(sx[b]-sx[a])*(sy[c]-sy[a])-(sx[c]-sx[a])*(sy[b]-sy[a])
            if abs(d0)<1e-9: continue
            l1=((sx[b]-xs)*(sy[c]-ys)-(sx[c]-xs)*(sy[b]-ys))/d0; l2=((sx[c]-xs)*(sy[a]-ys)-(sx[a]-xs)*(sy[c]-ys))/d0; l3=1-l1-l2
            ins=(l1>=-1e-6)&(l2>=-1e-6)&(l3>=-1e-6)
            if not ins.any(): continue
            z=l1*sz[a]+l2*sz[b]+l3*sz[c]; reg=zb[y0:y1+1,x0:x1+1]; upd=ins&(z<reg)
            reg[upd]=z[upd]; img[y0:y1+1,x0:x1+1][upd]=col
    alpha=(zb<np.inf).astype(float)
    rgba=np.dstack([img,alpha]); im=Image.fromarray((rgba*255).astype(np.uint8),'RGBA')
    # a soft dark outline so it reads on any tag
    a=im.split()[3].filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))
    sh=Image.new('RGBA',im.size,(58,35,64,0)); sh.putalpha(a.point(lambda v: int(v*0.55)))
    out=Image.alpha_composite(sh,im).resize((128,128),Image.LANCZOS)
    out.save(f"{outdir}/{d['icon']}.png"); print(d['icon'],end=' ')
