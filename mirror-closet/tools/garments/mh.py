import numpy as np, json, os
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D=R+'/deb/x/usr/share/makehuman/data/'; T=R+'/mh/makehuman/data/'
def base():
    v=[];f=[];g=''
    for l in open(T+'3dobjs/base.obj'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g=l.split()[1]
        elif l.startswith('f ') and g=='body': f.append([int(x.split('/')[0])-1 for x in l.split()[1:]])
    return np.array(v),f
def target(v,name,k=1.):
    for l in open(T+'targets/'+name+'.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); v[int(a[0])]+=k*np.array([float(x) for x in a[1:4]])
rig=json.load(open(D+'rigs/default.mhskel')); W=json.load(open(D+'rigs/default_weights.mhw'))['weights']
def subtree(b):
    s={b}; 
    while True:
        n={k for k,x in rig['bones'].items() if x['parent'] in s}|s
        if n==s: return s
        s=n
def joint(v,b,e='head'): return v[rig['joints'][rig['bones'][b][e]]].mean(0)
_n=None
def near():
    global _n
    if _n is None:
        from scipy.spatial import cKDTree
        r=REST; _n=cKDTree(r[:13380]).query(r[13380:])[1]
    return _n
def rot(v,bone,axis,deg,ref=None):
    w=np.zeros(len(v))
    for b in subtree(bone):
        for i,x in W.get(b,[]): w[i]+=x
    if len(v)==19158:
        w[13380:]=w[near()]
    w=np.clip(w,0,1); c=joint(v,bone); a=np.radians(deg)*w
    ax=np.array(axis,float); ax/=np.linalg.norm(ax); p=v-c
    return c+p*np.cos(a)[:,None]+np.cross(ax,p)*np.sin(a)[:,None]+ax*(p@ax)[:,None]*(1-np.cos(a))[:,None]
def body(arm=33,lower=0):
    v,f=base()
    target(v,'macrodetails/caucasian-male-young',1)
    target(v,'macrodetails/universal-male-young-averagemuscle-averageweight',1)
    global REST
    rest=v.copy(); REST=rest
    for s,k in(('L',-1),('R',1)):
        v=rot(v,'clavicle.'+s,(0,0,1),k*4)
        v=rot(v,'upperarm01.'+s,(0,0,1),k*arm)
        a=joint(v,'lowerarm01.'+s); b=joint(v,'wrist.'+s)
        v=rot(v,'lowerarm01.'+s,(1,0,0),16); a=joint(v,'lowerarm01.'+s); b=joint(v,'wrist.'+s); v=rot(v,'lowerarm02.'+s,b-a,-k*24); v=rot(v,'wrist.'+s,b-a,-k*16)
        v=rot(v,'upperleg01.'+s,(0,0,1),k*4.5); v=rot(v,'foot.'+s,(0,0,1),-k*4.5)
    return v,f,rest
def garment(name,v,rest=None):
    """Fit to the body; returns verts, quads, uv, face-uv index"""
    z=np.load(D+f'clothes/{name}/{name}.npz'); 
    sc=[1,1,1]; idx=[];w=[];d=[];on=False
    rest=v if rest is None else rest
    for l in open(D+f'clothes/{name}/{name}.mhclo'):
        a=l.split()
        if not a: 
            continue
        if a[0] in('x_scale','y_scale','z_scale'):
            i='xyz'.index(a[0][0]); sc[i]=abs(rest[int(a[1])][i]-rest[int(a[2])][i])/float(a[3])
        elif a[0]=='verts': on=True
        elif a[0]=='delete_verts': on=False
        elif on:
            if len(a)==1: idx.append([int(a[0])]*3); w.append([1,0,0]); d.append([0,0,0])
            elif len(a)>=9: idx.append([int(x) for x in a[:3]]); w.append([float(x) for x in a[3:6]]); d.append([float(x) for x in a[6:9]])
    idx=np.array(idx);w=np.array(w);d=np.array(d)*np.array(sc)
    # rotate each offset with its base triangle
    def frame(q):
        e1=q[:,1]-q[:,0]; n=np.cross(e1,q[:,2]-q[:,0]); l=lambda x:x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-9)
        e1=l(e1);n=l(n);return np.stack([e1,n,np.cross(e1,n)],1)
    A=frame(rest[idx]);B=frame(v[idx]); ok=(np.abs(np.linalg.det(A))>.5)&(np.abs(np.linalg.det(B))>.5)
    dl=np.einsum('nij,nj->ni',A,d); dr=np.einsum('nij,ni->nj',B,dl); d=np.where(ok[:,None],dr,d)
    p=(v[idx]*w[:,:,None]).sum(1)+d
    keys=z.files
    return p,z['fvert'],z['texco'],z[[k for k in keys if k in('fuvs','fuv','fuvert')][0]] if any(k in keys for k in('fuvs','fuv','fuvert')) else None,keys
S=0.1 # dm -> m
def toB(p): p=np.asarray(p)*S; return np.stack([p[:,0],-p[:,2],p[:,1]],1)
def part(name,isl,v,rest):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    p,q,uv,fu,_=garment(name,v,rest)
    if isl is not None:
        e=np.concatenate([fu[:,[0,1]],fu[:,[1,2]],fu[:,[2,3]]]); c,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(len(uv),)*2)); m=np.isin(l[fu[:,0]],isl); q=q[m];fu=fu[m]
    return clean(p,q,uv,fu)
def clean(p,q,uv,fu):
    u,i=np.unique(q,return_inverse=True); p=p[u]; q=i.reshape(q.shape); u,i=np.unique(fu,return_inverse=True); return p,q,uv[u],i.reshape(fu.shape)
