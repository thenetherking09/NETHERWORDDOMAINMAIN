import argparse
import math
import os
import sys
import bpy
from mathutils import Vector

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

parser = argparse.ArgumentParser()
parser.add_argument("--asset", required=True)
parser.add_argument("--output", required=True)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
args = parser.parse_args(argv)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.asset))

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("Imported asset contains no mesh objects")

for obj in meshes:
    bpy.context.view_layer.update()
    obj.select_set(False)

corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
mins = Vector((min(v.x for v in corners), min(v.y for v in corners), min(v.z for v in corners)))
maxs = Vector((max(v.x for v in corners), max(v.y for v in corners), max(v.z for v in corners)))
center = (mins + maxs) * 0.5
extent = maxs - mins
span = max(extent.x, extent.y, extent.z)
if span <= 0:
    raise RuntimeError("Imported asset has invalid bounds")

# A dark, neutral presentation plinth keeps the source geometry readable.
bpy.ops.mesh.primitive_plane_add(size=span * 3.2, location=(center.x, mins.y - span * 0.012, center.z))
ground = bpy.context.object
ground.name = "Preview Ground"
mat = bpy.data.materials.new("Charcoal stone ground")
mat.diffuse_color = (0.025, 0.028, 0.035, 1)
mat.use_nodes = True
bs = mat.node_tree.nodes.get("Principled BSDF")
bs.inputs["Base Color"].default_value = (0.025, 0.028, 0.035, 1)
bs.inputs["Roughness"].default_value = 0.88
ground.data.materials.append(mat)

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version >= (4, 2, 0) else "BLENDER_EEVEE"
if hasattr(scene, "eevee"):
    scene.eevee.taa_render_samples = 64
scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
scene.world.color = (0.012, 0.012, 0.018)

# Three-quarter architectural view, looking slightly down into the assembled kit.
direction = Vector((1.55, 1.12, 1.7)).normalized()
distance = span * 2.25
bpy.ops.object.camera_add(location=center + direction * distance)
camera = bpy.context.object
camera.name = "Castle Asset Preview Camera"
aim(camera, center)
camera.data.lens = 52
scene.camera = camera

def area_light(name, location, energy, size, color, target=center):
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.shape = "DISK"
    light.data.size = size
    light.data.color = color
    aim(light, target)

area_light("Cool moon key", center + Vector((span, span * 1.4, span * 0.8)), 5200, span * 0.9, (0.62, 0.72, 1.0))
area_light("Warm torch fill", center + Vector((-span * 0.9, span * 0.55, -span * 0.4)), 2600, span * 0.65, (1.0, 0.55, 0.28))
area_light("Blue rim", center + Vector((0, span * 0.75, -span)), 3800, span * 0.7, (0.38, 0.52, 1.0))

scene.render.image_settings.color_depth = "8"
scene.render.filepath = os.path.abspath(args.output)
scene.camera.data.dof.use_dof = False
scene.render.resolution_percentage = 100
bpy.ops.render.render(write_still=True)
print("PREVIEW_RENDERED", scene.render.filepath, "mesh_count", len(meshes), "bounds", tuple(extent))
