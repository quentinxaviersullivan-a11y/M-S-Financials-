import bpy, numpy as np, math
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name,v,f,uv=None,fuv=None,smooth=True):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(x) for x in v],[],[tuple(int(i) for i in q) if len(set(q))==len(q) else tuple(dict.fromkeys(int(i) for i in q)) for q in f]); 
    if uv is not None:
        l=m.uv_layers.new(name='UVMap'); k=0
        for q,fq in zip(f,fuv):
            u=[]; seen=set()
            for a,b in zip(q,fq):
                if a in seen: continue
                seen.add(a); u.append(uv[b])
            for c in u: l.data[k].uv=c; k+=1
    if smooth: m.shade_smooth()
    m.update(); o=bpy.data.objects.new(name,m); bpy.context.collection.objects.link(o); return o
def mat(name,col,rough=.8,img=None,sheen=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough
    if sheen: b.inputs['Sheen Weight'].default_value=sheen
    if img:
        t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    return m
def studio(cam=(0,-6,.95),look=(0,0,.88),lens=85,res=(500,1000),samples=24,bg=(.93,.93,.94)):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.render.threads_mode='FIXED'; sc.render.threads=2
    sc.render.resolution_x,sc.render.resolution_y=res; sc.view_settings.view_transform='AgX'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(*bg,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55
    from mathutils import Vector
    def aim(o,t): o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
    for loc,e,s in[((-2.5,-2.5,3),110,1.6),((3,-1.5,1.8),30,2),((1.5,3,2.6),90,1.5)]:
        l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; o=bpy.data.objects.new('a',l); o.location=loc; bpy.context.collection.objects.link(o); aim(o,(0,0,1))
    c=bpy.data.cameras.new('c'); c.lens=lens; o=bpy.data.objects.new('c',c); o.location=cam; bpy.context.collection.objects.link(o); aim(o,look); sc.camera=o
def shot(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)
