import sys; sys.path.insert(0,'work'); import mh,bl,bpy,numpy as np
from scipy.sparse import coo_matrix,diags
v,f,rest=mh.body(); np.savez('work/pose.npz',v=v,rest=rest)
bl.reset(); o=bl.mesh('body',mh.toB(v),f); bpy.context.view_layer.objects.active=o; o.select_set(True)
# close eye and mouth holes, drop loose helpers
import bmesh; bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[x for x in bm.verts if not x.link_faces],context='VERTS'); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,.688),plane_no=(0,0,1),clear_outer=True); bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0); bm.to_mesh(o.data); bm.free()

def blob(P,F): 
    q=bl.mesh('q',P,F); q.select_set(True); return q
U=np.linspace(0,2*np.pi,48,endpoint=False); W=np.linspace(0,np.pi,30); P=[];F=[]
for w in W:
    for u in U:
        z=np.cos(w); k=1-.20*np.clip(-z,0,1)**1.5   # narrower toward the chin
        P.append((.0725*k*np.sin(w)*np.sin(u),-.052-.010*np.clip(-z,0,1)-.094*k*np.sin(w)*np.cos(u),.835+.114*z))
for i in range(29): F+=[(i*48+j,i*48+(j+1)%48,(i+1)*48+(j+1)%48,(i+1)*48+j) for j in range(48)]
blob(P,F); P=[];F=[]
for i,z in enumerate(np.linspace(.60,.82,16)):
    s=i/15; r=.0545-.006*np.sin(np.pi*min(1,s*1.2)); P+=[(r*np.sin(u),-.012-.030*s-r*1.05*np.cos(u),z) for u in U]
for i in range(15): F+=[(i*48+j,i*48+(j+1)%48,(i+1)*48+(j+1)%48,(i+1)*48+j) for j in range(48)]
F+=[tuple(range(48))[::-1],tuple(range(15*48,16*48))]; blob(P,F); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.join()
m=o.modifiers.new('r','REMESH'); m.mode='VOXEL'; m.voxel_size=.0042; bpy.ops.object.modifier_apply(modifier='r')
me=o.data; n=len(me.vertices); P=np.empty(n*3); me.vertices.foreach_get('co',P); P=P.reshape(-1,3)
E=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',E); E=E.reshape(-1,2)
# keep outer shell only
from scipy.sparse.csgraph import connected_components
c,l=connected_components(coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(n,n))); big=np.bincount(l).argmax(); print('shells',np.bincount(l)[:8])
A=coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),(n,n)).tocsr(); A=diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
top=P[:,2].max(); chin=.735
# the head becomes a plain egg: blend toward an ellipsoid fitted to the skull
Q=P.copy()
s=np.clip((P[:,2]-.63)/.06,0,1); base=.35
s=np.clip((P[:,2]-.64)/.03,0,1)*np.clip((.79-P[:,2])/.03,0,1)
for i in range(160): Q+= (A@Q-Q)*(s*.6)[:,None]
for i in range(14): Q+=(A@Q-Q)*.5
me.vertices.foreach_set('co',Q.ravel()); me.update()
bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.verts[i] for i in np.where(l!=big)[0]],context='VERTS'); bm.to_mesh(me); bm.free()
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
hi=o.copy(); hi.data=o.data.copy(); bpy.context.collection.objects.link(hi)
m=o.modifiers.new('d','DECIMATE'); m.ratio=22000/len(o.data.polygons)/2*1.0; bpy.ops.object.modifier_apply(modifier='d'); me=o.data; me.shade_smooth(); print('tris',sum(len(p.vertices)-2 for p in me.polygons))
V=np.array([x.co for x in me.vertices]); T=[tuple(p.vertices) for p in me.polygons]; import pickle; pickle.dump((V,T),open('work/man.pkl','wb'))
bpy.data.objects.remove(hi); o.data.materials.append(bl.mat('s',(.78,.76,.73),.55))
off=0
o2=o.copy(); o2.location.x=.8; o2.rotation_euler.z=.6; bpy.context.collection.objects.link(o2)
def put(n,isl,x,rz,col=None):
    q,p,uv,fu=mh.part(n,isl,v,rest); g=bl.mesh(n,mh.toB(q),p,uv,fu); g.data.materials.append(bl.mat(n,(.5,)*3,.8,mh.D+f'clothes/{n}/{n}_diffuse.png')); g.location.x=x; g.rotation_euler.z=rz
for n,i in(('male_elegantsuit01',[5,2,4,9,8,7,10]+list(range(11,17))+[21,22]),('male_casualsuit01',None),('shoes01',None)): put(n,i,.8,.6)
bl.studio(cam=(.4,-7,.4),look=(.4,0,.05),lens=100,res=(1100,1150),samples=16); bpy.context.scene.render.threads=4; bl.shot(mh.R+'/out/man.png')
