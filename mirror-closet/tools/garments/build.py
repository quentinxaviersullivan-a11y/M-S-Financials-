import sys; sys.path.insert(0,'work'); import mh,bl,bpy,bmesh,pickle,numpy as np
from mathutils import Vector; from mathutils.bvhtree import BVHTree
name=sys.argv[1]; v,f,rest=mh.body(); MV,MT=pickle.load(open('work/man.pkl','rb')); bl.reset(); C=bpy.context
KN=[1,4,5,0]; BZ=[5,2,4,9,8,7,10]; BT=list(range(11,17))+[21,22]
def ap(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active=o
def mod(o,kind,**k):
    ap(o); m=o.modifiers.new('m',kind)
    for a,b in k.items(): setattr(m,a,b)
    bpy.ops.object.modifier_apply(modifier='m')
def comp(n,c,isl=None):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    p,q,uv,fu,_=mh.garment(n,v,rest); e=np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]]]); k,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(len(p),)*2)); m=np.isin(l[q[:,0]],c); return mh.clean(p,q[m],uv,fu[m])
def obj(n,a): return bl.mesh(n,mh.toB(a[0]),a[1],a[2],a[3])
def co(o): x=np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',x); return x.reshape(-1,3)
def no(o): return np.array([x.vector for x in o.data.vertex_normals])
def put(o,x): o.data.vertices.foreach_set('co',np.asarray(x).ravel()); o.data.update()
def inflate(o,d): put(o,co(o)+no(o)*(d if np.isscalar(d) else np.asarray(d)[:,None]))
def slot(o,s): o['slot']=s; return o
def body(pad=lambda z:0*z):
    o=bl.mesh('col',MV,MT); inflate(o,pad(co(o)[:,2])); return o
def sim(o,col,frames=36,bend=.6,quality=7,shrink=-.03,pin=None,mass=.25,smooth=0):
    ap(col); col.modifiers.new('c','COLLISION'); col.collision.thickness_outer=.004; col.collision.cloth_friction=12
    m=o.modifiers.new('cl','CLOTH'); s=m.settings; s.quality=quality; s.mass=mass; s.tension_stiffness=s.compression_stiffness=18; s.shear_stiffness=6; s.bending_stiffness=bend; s.air_damping=2; s.shrink_min=shrink
    m.collision_settings.distance_min=.004; m.collision_settings.collision_quality=3
    if pin is not None:
        g=o.vertex_groups.new(name='pin'); [g.add([int(i)],float(w),'REPLACE') for i,w in enumerate(pin) if w>0]; s.vertex_group_mass='pin'
    m.point_cache.frame_end=frames
    for i in range(1,frames+1): C.scene.frame_set(i)
    ap(o); bpy.ops.object.modifier_apply(modifier='cl')
    if smooth: mod(o,'SMOOTH',iterations=smooth,factor=.5)
def bvh(o): return BVHTree.FromPolygons([tuple(x) for x in co(o)],[tuple(p.vertices) for p in o.data.polygons])
def patch(o,X,Z,lift=.004,n=(26,26),front=-1,shape=None):
    """A sewn-on panel: a grid projected on the front of o, edges pressed down."""
    b=bvh(o); V=[];uv=[];F=[];nx,nz=n
    for j in range(nz+1):
        for i in range(nx+1):
            s,t=i/nx,j/nz; x=X[0]+(X[1]-X[0])*s; z=Z[0]+(Z[1]-Z[0])*t
            if shape: x,z=shape(s,t,x,z)
            h=b.ray_cast(Vector((x,front*.6,z)),Vector((0,-front,0))); e=min(s,1-s,t,1-t); l=lift*min(1,(e*nx)/1.6)**.5+.0006 if e>0 else -.002
            p=h[0]+h[1]*(l if h[1].y*front>0 else -l); V.append(p); uv.append((s,t))
    for j in range(nz):
        for i in range(nx): a=j*(nx+1)+i; F.append((a,a+1,a+nx+2,a+nx+1))
    F=[q if front<0 else q[::-1] for q in F]
    return bl.mesh('patch',V,F,uv,F)
def tube(P,r,k=8):
    P=[Vector(p) for p in P]; V=[];F=[]
    for i,p in enumerate(P):
        t=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); a=t.orthogonal().normalized(); b=t.cross(a)
        V+=[p+(a*np.cos(q)+b*np.sin(q))*r for q in np.linspace(0,2*np.pi,k,endpoint=False)]
    for i in range(len(P)-1): F+=[(i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j) for j in range(k)]
    F+=[tuple(range(k))[::-1],tuple(range((len(P)-1)*k,len(P)*k))]; uv=[(0,0)]*len(V); return bl.mesh('tube',V,F,uv,F)
def button(o,x,z,r=.0052):
    h=bvh(o).ray_cast(Vector((x,-.6,z)),Vector((0,1,0))); bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=r,depth=.0026); b=C.object; mod(b,'BEVEL',width=.0008,segments=2); b.data.shade_smooth()
    M=h[1].to_track_quat('Z','Y').to_matrix(); 
    if h[1].y>0: M=(-h[1]).to_track_quat('Z','Y').to_matrix()
    n=h[1] if h[1].y<0 else -h[1]
    for q in b.data.vertices: q.co=M@q.co+h[0]+n*.0016
    if not b.data.uv_layers: b.data.uv_layers.new(name='UVMap')
    return slot(b,'button')
def sub(o,l): mod(o,'SUBSURF',levels=l,render_levels=l)
def rim(o,t=.0022): mod(o,'SOLIDIFY',thickness=t,offset=-1,use_rim_only=True)
def deci(o,n):
    t=sum(len(p.vertices)-2 for p in o.data.polygons)
    if t>n: mod(o,'DECIMATE',ratio=n/t)
low=lambda a,b,d:(lambda z:np.clip((b-z)/(b-a),0,1)*d)
parts=[]
if name=='shirt':
    o=obj('shirt',mh.part('male_casualsuit01',KN,v,rest)); inflate(o,.002); sub(o,1); rim(o); parts=[o]
elif name=='jeans':
    o=obj('jeans',mh.part('male_casualsuit01',[2,3],v,rest)); inflate(o,.003); sub(o,1); rim(o); parts=[o]
elif name in('trousers','shorts'):
    o=obj(name,comp('male_elegantsuit01',[0])); inflate(o,.003); sub(o,2)
    if name=='shorts':
        ap(o); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,-.265),plane_no=(0,0,-1),clear_outer=True); bm.to_mesh(o.data); bm.free()
        x=co(o); k=np.clip((.02-x[:,2])/.28,0,1); inflate(o,k*.017)
        x=co(o); x[:,2]+=.004*np.sin(x[:,0]*60)*k; put(o,x)
    rim(o,.003); parts=[o]
elif name in('tee','polo'):
    o=obj(name,comp('male_casualsuit04',[0])); sub(o,2); inflate(o,.004); sim(o,body(low(.12,.24,.014)),frames=40,bend=.25,shrink=-.045,mass=.2); mod(o,'SMOOTH',iterations=2,factor=.4); rim(o,.0018); parts=[o]
    if name=='polo':
        c=obj('collar',mh.part('male_casualsuit01',[0],v,rest)); sub(c,1); inflate(c,.005); x=co(c); print('collar',x.min(0),x.max(0)); 
        pl=patch(o,(-.0145,.0145),(.515,.665),.0025,(10,34)); parts=[o,c,pl]+[button(pl,0,z) for z in(.535,.585,.635)]
elif name in('knit','hoodie'):
    h=name=='hoodie'; o=obj(name,comp('male_casualsuit02',[1])); sub(o,2 if h else 2); inflate(o,.010 if h else .005); sim(o,body(low(.10,.24,.016)),frames=36,bend=2.2 if h else 1.1,shrink=-.05,mass=.35); mod(o,'SMOOTH',iterations=3,factor=.4); rim(o,.004); parts=[o]
    if h:
        # hood, lying down the back
        nu,nv=56,18; V=[];F=[];uv=[]; b=bvh(o)
        prof=np.array([[0,0],[.006,.022],[.016,.040],[.034,.046],[.052,.034],[.060,.010],[.058,-.03],[.050,-.07],[.036,-.10],[.014,-.112]])
        for i in range(nu+1):
            u=i/nu; th=(u-.5)*2*np.radians(187); bk=(np.cos(th)*.5+.5); w=.35+.65*bk**1.2
            cx,cy=np.sin(th)*(.066+.006*bk),-.030+np.cos(th)*(.070+.004*bk)-.012*(1-bk); cz=.655+.040*bk; d=np.array([np.sin(th),np.cos(th)])
            for j in range(nv+1):
                t=j/nv*(len(prof)-1); k=min(int(t),len(prof)-2); r,z=prof[k]*(1-t+k)+prof[k+1]*(t-k); z=z*w if z<0 else z*(.55+.45*bk); wr=.004*np.sin(th*7+j*.6)*bk*np.sin(np.pi*j/nv)
                V.append((cx+d[0]*(r*(.6+.55*bk)+wr),cy+d[1]*(r*(.6+.75*bk)+wr),cz+z)); uv.append((u*1.4,j/nv*.5))
        for i in range(nu):
            for j in range(nv): a=i*(nv+1)+j; F.append((a,a+nv+1,a+nv+2,a+1))
        hd=bl.mesh('hood',V,F,uv,F); mod(hd,'SMOOTH',iterations=2,factor=.4); sub(hd,1); rim(hd,.003); parts.append(hd)
        def tz(s,t,x,z): k=np.clip((t-.35)/.65,0,1); return x*(1-.34*k),z
        parts.append(patch(o,(-.115,.115),(.125,.275),.007,(34,26),shape=tz))
        for s in(-1,1):
            P=[]
            for t in np.linspace(0,1,22):
                q=b.ray_cast(Vector((s*(.030+.006*np.sin(t*3)),-.6,.655-.165*t)),Vector((0,1,0)))
                P.append(q[0]+Vector((0,-.0055,0)))
            parts.append(slot(tube(P,.0026),'cord'))
elif name in('blazer','coat'):
    a=mh.part('male_elegantsuit01',BZ,v,rest); o=obj(name,a); B=slot(obj('btn',mh.part('male_elegantsuit01',BT,v,rest)),'button')
    if name=='coat':
        S=co(obj('sl',mh.part('male_elegantsuit01',[9,8,7,10],v,rest))); x=co(o); from scipy.spatial import cKDTree
        sl=cKDTree(S).query(x)[0]<1e-5; z0=.135; k=np.where(sl,0,np.clip((z0-x[:,2])/.1,0,1.2)); x[:,2]-=k*.33; x[:,0]*=1+k*.10; x[:,1]=(x[:,1]+.02)*(1+k*.16)-.02; put(o,x); inflate(o,.010); inflate(B,.0); y=co(B); y[:,1]-=.011; put(B,y)
    else: inflate(o,.005); y=co(B); y[:,1]-=.005; put(B,y)
    sub(o,1); rim(o,.004 if name=='coat' else .003); parts=[o,B]
elif name=='jacket':
    o=obj(name,comp('male_casualsuit05',[1,0])); inflate(o,.005); sub(o,1); rim(o,.004); parts=[o]
elif name=='loafers':
    o=obj(name,comp('shoes01',[0,1])); sub(o,1); s=slot(obj('sock',comp('shoes01',[2,3])),'sock'); parts=[o,s]
elif name=='boots':
    o=obj(name,comp('shoes04',[0,1])); sub(o,1); s=obj('shaft',comp('shoes04',[2,3])); x=co(s); k=np.clip((x[:,2]+.78)/.05,0,1); inflate(s,.006+.006*k); x=co(s); x[:,2]=np.minimum(x[:,2],-.645); put(s,x); 
    for l in s.data.uv_layers[0].data: l.uv=(.10+.22*((l.uv[0]-.83)/.17),.38+.16*((l.uv[1]-.74)/.26))
    sub(s,1); rim(s,.004); parts=[o,s]
elif name=='sneakers':
    bpy.ops.import_scene.gltf(filepath='kh/Models/MaterialsVariantsShoe/glTF/MaterialsVariantsShoe.gltf'); g=[x for x in C.scene.objects if x.type=='MESH'][0]; bpy.ops.object.select_all(action='DESELECT'); ap(g); g.matrix_world=g.matrix_world; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(); x=co(g); print('shoe',x.min(0),x.max(0),len(x),len(g.data.polygons),[u.name for u in g.data.uv_layers])
    for c,mir in((0,1),(1,-1)):
        t=mh.toB(comp('shoes05',[c])[0]); a=np.linalg.svd((t-t.mean(0))[:,:2],full_matrices=False)[2][0]; a=a*np.sign(-a[1]); L=(t[:,:2]@a); w=g.copy(); w.data=g.data.copy(); C.collection.objects.link(w); y=co(w).copy()
        ax=int(np.argmax(np.ptp(y[:,:2],axis=0))); ln=np.ptp(y[:,ax]); lo=y.min(0); mid=(y.max(0)+lo)/2; toe=1 if y[y[:,2]>lo[2]+.8*np.ptp(y[:,2])][:,ax].mean()<mid[ax] else -1
        sc=np.ptp(L)*1.0/ln; al=(y[:,ax]-mid[ax])*toe*sc; ac=(y[:,1-ax]-mid[1-ax])*sc*1.0; up=(y[:,2]-lo[2])*sc
        n=np.array([-a[1],a[0]]); flip=(toe if ax==1 else -toe)
        base=a*(L.max()+L.min())/2+n*((t[:,:2]@n).max()+(t[:,:2]@n).min())/2; xy=base+al[:,None]*a+(ac*mir*S_ if (S_:=1) else 0)[:,None]*n
        put(w,np.c_[xy,t[:,2].min()+up]); e1=w.data
        q=np.array([p.normal for p in e1.polygons]); ctr=np.array([p.center for p in e1.polygons])
        if ((q*(ctr-ctr.mean(0))).sum(1)).mean()<0: e1.flip_normals()
        w.data.materials.clear(); parts.append(w)
    bpy.data.objects.remove(g); parts.append(slot(obj('sock',comp('shoes05',[2,3])),'sock'))
lim={'coat':16000,'jacket':15000,'blazer':15000,'sneakers':9000,'hoodie':14000}.get(name,13000)
out=[]
man=body()
for o in parts:
    if o.name.startswith(('btn','sock')): sub(o,1)
    deci(o,lim if o is parts[0] or name=='sneakers' else 3500 if o.get('slot','main')=='main' else 2400)
    mod(o,'TRIANGULATE'); o.data.shade_smooth()
# ambient occlusion per vertex, traced against the garment itself and the body
trees=[bvh(o) for o in parts]+[bvh(man)]; rng=np.random.default_rng(1); D=rng.normal(size=(56,3)); D/=np.linalg.norm(D,axis=1)[:,None]
for o in parts:
    x=co(o); n=no(o); a=np.zeros(len(x))
    for i in range(len(x)):
        d=D*np.sign(D@n[i])[:,None]; w=d@n[i]; s=0; p=Vector(x[i]+n[i]*.0025)
        for q,k in zip(d,w):
            if not any(t.ray_cast(p,Vector(q),.16)[0] is not None for t in trees): s+=k
        a[i]=s/w.sum()
    T=np.array([p.vertices for p in o.data.polygons]); U=np.empty(len(o.data.loops)*2); o.data.uv_layers[0].data.foreach_get('uv',U); out.append(dict(slot=o.get('slot','main'),V=x,N=n,T=T,U=U.reshape(-1,3,2),ao=a))
pickle.dump(out,open(f'work/{name}.pkl','wb')); print(name,[(p['slot'],len(p['V']),len(p['T'])) for p in out])
