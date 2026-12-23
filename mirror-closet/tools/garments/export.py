import bpy,sys; sys.path.insert(0,"work"); import mh,pickle,json,os,numpy as np
from mathutils import Vector; from mathutils.bvhtree import BVHTree; from scipy.spatial import cKDTree; from scipy.ndimage import gaussian_filter; from PIL import Image
from concurrent.futures import ProcessPoolExecutor
OUT=sys.argv[1]; R=mh.D+'clothes/'
N=['tee','shirt','polo','knit','hoodie','blazer','jacket','coat','trousers','jeans','shorts','sneakers','loafers','boots']
LV=dict(sneakers=0,loafers=0,boots=0,shirt=.5,trousers=1,jeans=1,shorts=1,tee=2,polo=2,knit=2,hoodie=2,blazer=3,jacket=3,coat=3,man=-1)
SRC=dict(shirt='male_casualsuit01',jeans='male_casualsuit01',trousers='male_elegantsuit01',shorts='male_elegantsuit01',blazer='male_elegantsuit01',coat='male_elegantsuit01',jacket='male_casualsuit05',tee='male_casualsuit04',polo='male_casualsuit04',knit='male_casualsuit02',hoodie='male_casualsuit02',loafers='shoes01',boots='shoes04')
def load(n):
    if n=='man':
        V,T=pickle.load(open('work/man.pkl','rb')); T=np.array([(t[0],t[i],t[i+1]) for t in T for i in range(1,len(t)-1)]); nn=np.zeros_like(V); c=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); [np.add.at(nn,T[:,i],c) for i in range(3)]; nn/=np.linalg.norm(nn,axis=1)[:,None]
        return [dict(slot='main',V=V,N=nn,T=T,U=np.zeros((len(T),3,2)),ao=np.ones(len(V)))]
    return pickle.load(open(f'work/{n}.pkl','rb'))
def merged(ps):
    V=np.concatenate([p['V'] for p in ps]); o=np.cumsum([0]+[len(p['V']) for p in ps[:-1]]); T=np.concatenate([p['T']+k for p,k in zip(ps,o)]); return V,T
def one(n):
    ps=load(n); V=np.concatenate([p['V'] for p in ps]); NN=np.concatenate([p['N'] for p in ps]); mask=np.zeros(len(V),int); _,T=merged(ps)
    for b,g in enumerate(N):
        if LV[g]<=LV[n]: continue
        if n!='man' and LV[n]>=2 and LV[g]<3: continue
        OV,OT=merged([p for p in load(g) if p['slot']=='main']); t=BVHTree.FromPolygons([tuple(x) for x in OV],[tuple(x) for x in OT])
        e=np.sort(np.concatenate([OT[:,[0,1]],OT[:,[1,2]],OT[:,[2,0]]]),axis=1); u,c=np.unique(e,axis=0,return_counts=True); bd=OV[np.unique(u[c==1])]; kb=cKDTree(bd)
        ray=np.zeros(len(V),bool); pk=ray.copy(); lo,hi=OV.min(0)-.03,OV.max(0)+.03
        for i in np.where(((V>lo)&(V<hi)).all(1))[0]:
            p=Vector(V[i]); q=Vector(NN[i]); h=t.ray_cast(p-q*.002,q,.075)
            if h[0] is not None: ray[i]=True; continue
            r=t.find_nearest(p,.022)
            if r[0] is not None and (p-r[0]).dot(r[1])>0 and (V[i][2]<.655 or abs(V[i][0])>.095) and kb.query(r[0])[0]>.008: pk[i]=True
        # one ring of overlap at every visible edge
        a=ray|pk; bad=~a[T]; edge=np.zeros(len(V),bool); m=bad.any(1); edge[T[m].ravel()]=True
        hid=(ray&~edge)|pk
        if n in('tee','shirt','polo','knit','hoodie') and LV[g]==3:
            # A layer is worn over the top: only the neck, the open front and the cuffs can show.
            x,y,z=V.T; ax=np.abs(x); neck=(np.hypot(x,y+.03)<(.095 if g=='jacket' else .120))&(z>.60)
            front=(y<-.02)&(ax<(.075 if g=='jacket' else np.clip((z-.27)*.30,0,.085)))
            hid=~(neck|front); hid[front]=pk[front]; hid[neck]=False
        if n=='man' and g in('shirt','knit','hoodie','blazer','jacket','coat'): hid[(np.abs(V[:,0])>.17)&(V[:,2]<.215)]=False   # whole wrists
        mask|=hid.astype(int)<<b
    # split corners on uv, group by slot
    raw=lambda s:s!='main'
    P=[];Q=[];UV=[];AO=[];MK=[];I=[];grp=[];base=0;off=0; mapped=n in SRC and n not in('sneakers',) or n=='sneakers'
    info={}
    crop=None
    if n!='man':
        U=ps[0]['U'].reshape(-1,2); two=[ps[0]]+([ps[1]] if n in('sneakers','boots') else []); U=np.concatenate([p['U'].reshape(-1,2) for p in two]); crop=(U.min(0)-.004,U.max(0)+.004)
    order={'main':0,'plain':1,'button':2,'cord':3,'sock':4}
    items=[]
    for k,p in enumerate(ps):
        items.append((('main' if k==0 or (n in('sneakers','boots') and k==1) else 'plain') if p['slot']=='main' else p['slot'],p,off)); off+=len(p['V'])
    items.sort(key=lambda x:order[x[0]]); ni=0
    for s,p,o in items:
        U=p['U'].reshape(-1,2); T=p['T']; X=p['V']
        ar3=np.linalg.norm(np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]]),axis=1); u=p['U']; e1=u[:,1]-u[:,0];e2=u[:,2]-u[:,0]; ar2=np.abs(e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0]); ok=ar2>1e-9; mpu=float(np.sqrt(np.median(ar3[ok]/ar2[ok]))) if ok.any() else 1
        if s=='main' and crop is not None: U=(U-crop[0])/(crop[1]-crop[0])
        else: U=U*mpu
        key=np.c_[T.reshape(-1),np.round(U*8192).astype(int)]; k,i=np.unique(key,axis=0,return_inverse=True); f=np.zeros(len(k),int); f[i.ravel()]=np.arange(len(i.ravel())); vi=k[:,0]
        P.append(X[vi]);Q.append(p['N'][vi]);UV.append(U[f]);AO.append(p['ao'][vi]);MK.append(mask[o+vi]);I.append(i.reshape(-1)+base); base+=len(k)
        cnt=len(i.ravel()); 
        if grp and grp[-1][0]==s: grp[-1][2]+=cnt
        else: grp.append([s,ni,cnt])
        ni+=cnt; info.setdefault('mpu',mpu)
    P=np.concatenate(P);Q=np.concatenate(Q);UV=np.concatenate(UV);AO=np.concatenate(AO);MK=np.concatenate(MK);I=np.concatenate(I)
    P=np.c_[P[:,0],P[:,2]+.83,-P[:,1]]; Q=np.c_[Q[:,0],Q[:,2],-Q[:,1]]   # y up, floor at zero, facing +z
    mn,mx=P.min(0),P.max(0); um,ux=UV.min(0),UV.max(0); ux=np.maximum(ux,um+1e-6)
    assert len(P)<65536,(n,len(P))
    data=b''.join([np.round((P-mn)/(mx-mn)*65535).astype('<u2').tobytes(),np.round((UV-um)/(ux-um)*65535).astype('<u2').tobytes(),MK.astype('<u2').tobytes(),I.astype('<u2').tobytes(),np.round(Q*127).astype('i1').tobytes(),np.round(AO*255).astype('u1').tobytes()])
    open(f'{OUT}/{n}.bin','wb').write(data)
    m=dict(vertices=len(P),indices=len(I),min=mn.round(5).tolist(),max=mx.round(5).tolist(),uvMin=um.round(5).tolist(),uvMax=ux.round(5).tolist(),groups=grp)
    # textures
    if n!='man':
        side=float((crop[1]-crop[0]).max())*info['mpu']; m['span']=[round(float(x)*info['mpu'],3) for x in crop[1]-crop[0]]
        def cr(im,size):
            W,H=im.size; b=(crop[0][0]*W,(1-crop[1][1])*H,crop[1][0]*W,(1-crop[0][1])*H); return im.crop(tuple(int(round(x)) for x in b)).resize(size,Image.LANCZOS)
        size=(1024,1024); maps=[]
        if n=='sneakers':
            K='kh/Models/MaterialsVariantsShoe/glTF/'; im=np.asarray(cr(Image.open(K+'diffuseBeach.jpg').convert('RGB'),size)).astype(float)/255; mxx=im.max(2);sat=(mxx-im.min(2))/np.maximum(mxx,.02); al=np.clip((sat-.09)/.07,0,1)*(mxx>.3); al=gaussian_filter(al,1); L=(im**2.2)@[.21,.72,.07]; mean=(L*al).sum()/al.sum(); g=np.clip(L/mean*.8,0,1)**(1/2.2); g3=np.repeat(g[:,:,None],3,2); rgb=im*(1-al[:,:,None])+g3*al[:,:,None]; a=255-al*127
            # tint strength travels in its own small image; alpha would be lost where transparent
            Image.fromarray((rgb*255).astype('u1')).save(f'{OUT}/{n}-map.webp',quality=82); Image.fromarray((al*255).astype('u1')).convert('RGB').resize((512,512)).save(f'{OUT}/{n}-tint.webp',quality=80); cr(Image.open(K+'normal.jpg').convert('RGB'),size).save(f'{OUT}/{n}-normal.webp',quality=86); maps=['map','tint','normal']
        else:
            s=SRC[n]; nm=f'{R}{s}/{s}_normal.png'
            if os.path.exists(nm): cr(Image.open(nm).convert('RGB'),size).save(f'{OUT}/{n}-normal.webp',quality=86); maps.append('normal')
            if n not in('tee','polo','knit','hoodie'):
                im=np.asarray(cr(Image.open(f'{R}{s}/{s}_diffuse.png').convert('RGB'),size)).astype(float)/255; L=(im**2.2)@[.21,.72,.07]+.002
                from PIL import ImageDraw
                M=Image.new('L',size); d=ImageDraw.Draw(M)
                for p in (ps[:2] if n in('boots',) else ps[:1]):
                    for t in (p['U']-crop[0])/(crop[1]-crop[0]): d.polygon([(x*1024,(1-y)*1024) for x,y in t],fill=255)
                M=np.asarray(M)/255.
                blur=lambda a,s:gaussian_filter(a*M,s)/np.maximum(gaussian_filter(M,s),1e-3)
                if n in('trousers','shorts','blazer','coat'): L=L/np.maximum(blur(L,14),.002); L=np.clip(L,.35,1.6)
                elif n in('shirt','jacket'): L=L/np.maximum(blur(L,90),.002)
                mean=(L*M).sum()/M.sum(); k=dict(shirt=.86,jeans=.62,loafers=.6,boots=.6).get(n,.84); L=L/mean*k; L=np.where(M>0,L,k)
                if n=='boots': L=.6+(L-.6)*.7
                Image.fromarray((np.clip(L,0,1)**(1/2.2)*255).astype('u1')).convert('RGB').save(f'{OUT}/{n}-map.webp',quality=82); maps.append('map')
        m['maps']=maps
    return n,m,bin(int(np.bitwise_or.reduce(MK))),len(data)
if __name__=='__main__':
    # fabric tiles: height fields turned into seamless normal maps
    S=256; y,x=np.mgrid[0:S,0:S]/S; t=2*np.pi; rg=np.random.default_rng(3); ns=gaussian_filter(rg.normal(size=(S,S)),1.2,mode='wrap'); ns/=ns.std()
    def weave(n): a=np.abs(np.sin(np.pi*n*x));b=np.abs(np.sin(np.pi*n*y)); c=((np.floor(x*n)+np.floor(y*n))%2); return np.where(c>0,a*.6+b*.4*0+.4*np.sqrt(a),b*.6+.4*np.sqrt(b))
    H=dict(plain=weave(16)+.12*ns, twill=np.abs(np.sin(np.pi*(16*x+16*y)))**.7*1.+.25*np.abs(np.sin(np.pi*32*y))+.12*ns,
      jersey=np.abs(np.sin(np.pi*16*x))*.7+.5*np.abs(np.sin(np.pi*(16*y+.5*np.abs(((x*16)%1)-.5)*2)))+.1*ns,
      rib=np.abs(np.sin(np.pi*8*x))**.8*2.4+.7*np.abs(np.sin(np.pi*(16*y+np.abs(((x*8)%1)-.5)*1.4)))+.1*ns,
      wool=.6*np.abs(np.sin(np.pi*(12*x+12*y)))+.7*ns)
    for k,h in H.items():
        a=1.6; h=h*S/60; dx=(np.roll(h,-1,1)-np.roll(h,1,1))*a/4; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*a/4; n=np.dstack([-dx,dy,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2)[:,:,None]; Image.fromarray(((n*.5+.5)*255).astype('u1')).save(f'{OUT}/fabric-{k}.webp',quality=90)
    with ProcessPoolExecutor(4) as ex: r=list(ex.map(one,['man']+N))
    json.dump({'order':N,'pieces':{n:m for n,m,_,_ in r}},open(f'{OUT}/index.json','w'),separators=(',',':'))
    for n,m,b,l in r: print(n,m['vertices'],m['indices']//3,b,l//1024,'KB',m.get('maps'),m['groups'])
