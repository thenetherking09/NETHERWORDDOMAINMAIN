"""Create a first-pass, exportable Grand Hall environment for Netherworld Castle.

Run with:
  blender --background --python scripts/blender/create_grand_hall.py

This is an offline Blender asset-authoring script, not runtime Three.js geometry.
It creates a reviewable architectural first pass. It is NOT the final hand-sculpted
hero environment: replace/refine the generated stonework, tracery, statues and props
during the art pass before marking the asset production-ready.
"""
import bpy
import math
import os
from mathutils import Vector

# ---------------------------------------------------------------------------
# Scene setup
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.materials, bpy.data.curves, bpy.data.meshes):
    # Leave datablocks cleanup to Blender's orphan purge after scene creation.
    pass

SCENE_NAME = "Netherworld Castle - Grand Hall"
bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT"
bpy.context.scene.render.resolution_x = 1600
bpy.context.scene.render.resolution_y = 900
bpy.context.scene.render.resolution_percentage = 100
bpy.context.scene.render.image_settings.file_format = "PNG"
bpy.context.scene.world.color = (0.012, 0.014, 0.022)
bpy.context.scene.view_settings.view_transform = "AgX"

# Hall dimensions in meters. X = width, Y = depth, Z = height.
WIDTH, LENGTH, HEIGHT = 24.0, 42.0, 18.0
WALL = 1.25
BAY_COUNT = 6
BAY_LENGTH = LENGTH / BAY_COUNT

def material(name, color, metallic=0.0, roughness=0.82):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat

STONE = material("Basalt | weathered charcoal limestone", (0.105, 0.112, 0.12), 0.0, 0.93)
STONE_LIGHT = material("Limestone | worn arris", (0.19, 0.185, 0.17), 0.0, 0.9)
FLOOR = material("Floor | dark polished slate", (0.055, 0.061, 0.07), 0.12, 0.36)
WOOD = material("Doors | aged black oak", (0.045, 0.025, 0.018), 0.0, 0.72)
IRON = material("Ironwork | forged black iron", (0.025, 0.03, 0.035), 0.78, 0.3)
BRONZE = material("Metal | tarnished bronze", (0.22, 0.12, 0.045), 0.72, 0.34)
GLASS_RED = material("Glass | deep garnet", (0.22, 0.018, 0.028), 0.18, 0.22)
GLASS_BLUE = material("Glass | midnight blue", (0.018, 0.045, 0.19), 0.2, 0.2)
GLASS_GOLD = material("Glass | muted amber", (0.28, 0.12, 0.018), 0.15, 0.24)
BANNER = material("Banners | oxblood velvet", (0.12, 0.012, 0.022), 0.0, 0.95)
EMISSIVE = material("Flame | warm amber", (0.9, 0.23, 0.035), 0.0, 0.35)
bsdf = EMISSIVE.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Emission Color"].default_value = (1.0, 0.16, 0.025, 1.0)
bsdf.inputs["Emission Strength"].default_value = 2.4

def assign(obj, mat):
    obj.data.materials.append(mat)
    return obj

def bevel(obj, width=0.08, segments=2):
    mod = obj.modifiers.new("Softly worn stone edges", "BEVEL")
    mod.width = width
    mod.segments = segments
    obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj

def cube(name, loc, scale, mat, bevel_width=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, mat)
    if bevel_width:
        bevel(obj, bevel_width)
    return obj

def mesh_object(name, verts, faces, mat):
    mesh = bpy.data.meshes.new(name + " Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj

def arch_ring(name, x, y, z, radius, thickness, height, mat, segments=32, depth=0.7):
    # A pointed Gothic arch ring extruded through depth, built as one mesh.
    left = []
    right = []
    spring = z + height * 0.52
    apex = z + height
    for i in range(segments + 1):
        t = i / segments
        angle = math.pi * t
        px = math.cos(angle) * radius
        pz = spring + math.sin(angle) * (height * 0.48)
        # Raise the central apex into a pointed profile.
        pz += (height * 0.12) * (1.0 - abs(2.0 * t - 1.0))
        left.append((x + px, y, pz))
        inner = max(0.15, radius - thickness)
        ix = math.cos(angle) * inner
        iz = spring + math.sin(angle) * (height * 0.48)
        iz += (height * 0.12) * (1.0 - abs(2.0 * t - 1.0))
        right.append((x + ix, y, iz))
    verts = []
    for yy in (y - depth/2, y + depth/2):
        verts.extend([(a, yy, c) for a, _, c in left])
        verts.extend([(a, yy, c) for a, _, c in right])
    n = segments + 1
    faces = []
    for i in range(segments):
        faces += [(i, i+1, n+i+1, n+i),
                  (2*n+i, 3*n+i, 3*n+i+1, 2*n+i+1),
                  (i, 2*n+i, 2*n+i+1, i+1),
                  (n+i, n+i+1, 3*n+i+1, 3*n+i)]
    faces += [(0, n, 3*n, 2*n), (segments, 2*n+segments, 3*n+segments, n+segments)]
    obj = mesh_object(name, verts, faces, mat)
    bevel(obj, 0.035, 2)
    return obj

def column(name, x, y, base_z=0.0, height=13.8):
    # Layered octagonal pier with broad plinth and carved capital profile.
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.92, depth=1.15, location=(x,y,base_z+0.575))
    plinth = assign(bpy.context.object, STONE_LIGHT); plinth.name = name + " | plinth"; bevel(plinth,0.07)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.58, depth=height-2.0, location=(x,y,base_z+height/2+0.55))
    shaft = assign(bpy.context.object, STONE); shaft.name = name + " | shaft"; bevel(shaft,0.045)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.92, depth=1.0, location=(x,y,base_z+height-0.45))
    cap = assign(bpy.context.object, STONE_LIGHT); cap.name = name + " | capital"; bevel(cap,0.09)
    cube(name + " | abacus", (x,y,base_z+height+0.12), (2.0,2.0,0.34), STONE_LIGHT, 0.09)

# ---------------------------------------------------------------------------
# Main architectural shell
# ---------------------------------------------------------------------------
cube("Continuous slate floor", (0,0,-0.35), (WIDTH+4,LENGTH+4,0.7), FLOOR, 0.12)
# Side walls and rear apse wall; front remains open for the camera.
cube("North wall", (0,LENGTH/2,HEIGHT/2), (WIDTH+2,WALL,HEIGHT), STONE, 0.16)
cube("West wall", (-WIDTH/2,0,HEIGHT/2), (WALL,LENGTH,HEIGHT), STONE, 0.16)
cube("East wall", (WIDTH/2,0,HEIGHT/2), (WALL,LENGTH,HEIGHT), STONE, 0.16)

# Side wall pilasters and repeating tall lancet windows.
for side in (-1,1):
    x = side * (WIDTH/2 - 0.35)
    for bay in range(BAY_COUNT):
        y = -LENGTH/2 + (bay + 0.5) * BAY_LENGTH
        column("Wall pier %s %02d" % (side,bay+1), x, y, height=14.2)
        cube("Window recess shadow", (side*(WIDTH/2-0.88),y,9.2), (0.12,3.1,6.3), IRON, 0.02)
        # Stained glass panels set behind the pointed stone surround.
        cube("Lancet glass | garnet", (side*(WIDTH/2-0.98),y-0.72,9.15), (0.08,0.82,5.25), GLASS_RED, 0.015)
        cube("Lancet glass | blue", (side*(WIDTH/2-0.98),y+0.0,9.15), (0.08,0.62,5.25), GLASS_BLUE, 0.015)
        cube("Lancet glass | amber", (side*(WIDTH/2-0.98),y+0.68,9.15), (0.08,0.68,5.25), GLASS_GOLD, 0.015)
        arch_ring("Pointed window surround", side*(WIDTH/2-0.78), y, 6.0, 1.55, 0.24, 6.4, STONE_LIGHT, depth=0.48)
        # Heavy sill and tracery crossbar.
        cube("Window sill", (side*(WIDTH/2-0.72),y,6.0), (0.8,3.55,0.34), STONE_LIGHT, 0.07)
        cube("Window transom", (side*(WIDTH/2-0.76),y,9.0), (0.38,3.0,0.18), IRON, 0.025)

# Rear monumental entrance doors and portal.
cube("Portal recess", (0,LENGTH/2-0.72,7.0), (10.5,0.45,14.0), WOOD, 0.12)
cube("Left oak door leaf", (-2.25,LENGTH/2-1.05,5.6), (4.35,0.32,10.8), WOOD, 0.12)
cube("Right oak door leaf", (2.25,LENGTH/2-1.05,5.6), (4.35,0.32,10.8), WOOD, 0.12)
arch_ring("Great pointed portal", 0,LENGTH/2-0.8,0.3,5.3,0.65,14.4,STONE_LIGHT,segments=48,depth=1.0)
for x in (-3.7,-2.1,-0.5,0.5,2.1,3.7):
    cube("Door iron strap", (x,LENGTH/2-1.24,5.5), (0.12,0.09,9.2), IRON, 0.025)
for z in (1.0,3.0,8.0,10.0):
    cube("Door cross strap", (0,LENGTH/2-1.26,z), (8.6,0.1,0.16), IRON, 0.025)
for x in (-0.65,0.65):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.18, location=(x,LENGTH/2-1.4,5.3))
    assign(bpy.context.object, BRONZE).name = "Door pull | bronze"

# ---------------------------------------------------------------------------
# Vaults: pointed transverse ribs and longitudinal spine.
# ---------------------------------------------------------------------------
def rib_curve(name, y, mat, radius=0.19):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    spline = curve.splines.new("POLY")
    pts = []
    # Two Gothic half-vault arcs meet at a high pointed crown.
    for i in range(25):
        t = i/24
        x = -WIDTH/2 + t*WIDTH/2
        z = 13.8 + math.sin(t*math.pi/2)*4.0
        pts.append((x,y,z))
    for i in range(25):
        t = i/24
        x = WIDTH/2 - t*WIDTH/2
        z = 13.8 + math.sin(t*math.pi/2)*4.0
        pts.append((x,y,z))
    spline.points.add(len(pts)-1)
    for p,co in zip(spline.points,pts):
        p.co = (*co,1)
    obj = bpy.data.objects.new(name,curve); bpy.context.collection.objects.link(obj); assign(obj,mat)
    return obj

for bay in range(BAY_COUNT+1):
    y = -LENGTH/2 + bay*BAY_LENGTH
    rib_curve("Vault rib | bay %02d" % bay,y,STONE_LIGHT,0.24)
    for side in (-1,1):
        cube("Rib spring corbel", (side*(WIDTH/2-1.0),y,13.7), (2.1,1.2,1.0), STONE_LIGHT, 0.16)

# Subtle ceiling infill panels between ribs.
for bay in range(BAY_COUNT):
    y = -LENGTH/2 + (bay+0.5)*BAY_LENGTH
    cube("Vault bay shadow panel", (0,y,16.35), (WIDTH-2.0,BAY_LENGTH-0.6,0.22), STONE, 0.12)

# Central aisle floor inlays.
for i in range(18):
    y = -LENGTH/2 + 2.0 + i*2.2
    cube("Central aisle bronze inlay", (0,y,0.02), (0.12,1.2,0.035), BRONZE, 0.01)
    for side in (-1,1):
        cube("Slate floor tile seam", (side*5.0,y,0.015), (0.035,1.5,0.025), STONE_LIGHT)

# ---------------------------------------------------------------------------
# Banners, braziers, chandeliers and light sources.
# ---------------------------------------------------------------------------
for side in (-1,1):
    for bay in range(1,BAY_COUNT,2):
        y = -LENGTH/2 + bay*BAY_LENGTH
        cube("Banner crossbar", (side*9.5,y,13.2), (0.22,2.6,0.22), BRONZE, 0.05)
        cube("Oxblood royal banner", (side*9.5,y,11.3), (0.12,2.2,3.5), BANNER, 0.035)
        cube("Banner lower point", (side*9.5,y,9.42), (0.12,1.45,0.6), BANNER, 0.02)
        # Wall torches with a small emissive flame and warm point light.
        cube("Torch wall bracket", (side*10.2,y,6.4), (0.9,0.45,0.18), IRON, 0.06)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.22, location=(side*10.2,y,7.0))
        assign(bpy.context.object,EMISSIVE).name = "Torch flame"
        light_data=bpy.data.lights.new("Torch amber glow","POINT"); light_data.energy=480; light_data.color=(1.0,0.32,0.11); light_data.shadow_soft_size=1.2
        light=bpy.data.objects.new("Torch light",light_data); bpy.context.collection.objects.link(light); light.location=(side*9.8,y-0.35,7.2)

# Three suspended iron chandeliers on the central nave.
for y in (-12.0,0.0,12.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=1.65, depth=0.18, location=(0,y,13.0))
    assign(bpy.context.object,IRON).name = "Chandelier iron ring"
    for i in range(8):
        a=2*math.pi*i/8
        x=math.cos(a)*1.35; yy=y+math.sin(a)*1.35
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.16, location=(x,yy,12.45))
        assign(bpy.context.object,EMISSIVE).name = "Chandelier candle"
    light_data=bpy.data.lights.new("Chandelier warm pool","AREA"); light_data.energy=700; light_data.shape="DISK"; light_data.size=4.0
    light=bpy.data.objects.new("Chandelier area light",light_data); bpy.context.collection.objects.link(light); light.location=(0,y,11.8)

# Camera for review render.
camera_data=bpy.data.cameras.new("Grand Hall review camera")
camera=bpy.data.objects.new("Grand Hall review camera",camera_data)
bpy.context.collection.objects.link(camera)
camera.location=(0,-LENGTH/2-4,7.2)
target=Vector((0,5,8.0))
camera.rotation_euler=(target-Vector(camera.location)).to_track_quat("-Z","Y").to_euler()
camera_data.lens=24
bpy.context.scene.camera=camera

# Cool moonlight from the window side and warm torch pools.
area_data=bpy.data.lights.new("Moonlight through lancets","AREA"); area_data.energy=2400; area_data.color=(0.42,0.52,0.78); area_data.shape="RECT"; area_data.size=14; area_data.size_y=22
area=bpy.data.objects.new("Moonlight through lancets",area_data); bpy.context.collection.objects.link(area); area.location=(-9,0,13); area.rotation_euler=(math.radians(18),0,math.radians(-35))

# Exportable asset collection. Camera and review lights are retained in the .blend,
# but the GLB exporter exports selected scene objects only.
bpy.ops.object.select_all(action="SELECT")
for obj in bpy.context.selected_objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = bpy.context.selected_objects[0] if bpy.context.selected_objects else None

os.makedirs("public/assets/castle/environments", exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath("public/assets/castle/environments/first-grand-hall.glb"),
    export_format="GLB",
    use_selection=True,
    export_apply=True,
)
bpy.context.scene.render.filepath=os.path.abspath("grand-hall-review.png")
bpy.ops.render.render(write_still=True)
print("Exported first-pass Grand Hall GLB and review render.")
