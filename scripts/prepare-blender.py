"""Import the complete GLB, validate it, pack textures, and save a native Blender file.
Run with: blender --background --factory-startup --python scripts/prepare-blender.py
"""
import bpy
import json
import math
import struct
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parent.parent
folder = root / 'exports' / 'TNUT_Blender'
manifest = json.loads((folder / 'manifest.json').read_text(encoding='utf-8'))
glb = (folder / 'TNUT_Campus.glb').read_bytes()
json_length = struct.unpack_from('<I', glb, 12)[0]
gltf = json.loads(glb[20:20 + json_length].decode('utf-8'))
bin_offset = 20 + json_length + 8

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.app.debug_value = 1
bpy.ops.import_scene.gltf(filepath=str(folder / 'TNUT_Campus.glb'), import_pack_images=True,
                          merge_vertices=False, import_shading='NORMALS')
bpy.app.debug_value = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0
scene.unit_settings.length_unit = 'METERS'
meshes = [obj for obj in scene.objects if obj.type == 'MESH']
triangles = sum(sum(len(poly.vertices) - 2 for poly in obj.data.polygons) for obj in meshes)
assert len(meshes) == manifest['gltfMeshNodes'], (len(meshes), manifest['gltfMeshNodes'])
assert triangles == manifest['gltfTriangles'], (triangles, manifest['gltfTriangles'])

points = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
minimum = [min(p[axis] for p in points) for axis in range(3)]
maximum = [max(p[axis] for p in points) for axis in range(3)]
source_min = manifest['bounds']['min']
source_max = manifest['bounds']['max']
expected_min = [source_min[0], -source_max[2], source_min[1]]
expected_max = [source_max[0], -source_min[2], source_max[1]]
assert max(abs(a-b) for a,b in zip(minimum+maximum, expected_min+expected_max)) < .002
landmark_ids = {obj.get('tnut_id'): obj for obj in scene.objects if obj.get('tnut_id')}
for landmark in manifest['landmarks']:
    obj = landmark_ids[landmark['id']]
    x, y, z = landmark['position']
    assert (obj.matrix_world.translation - Vector((x, -z, y))).length < .002, landmark['id']

# Blender's glTF importer does not read EXT_materials_bump. Restore the original
# retaining-wall bump texture as native Blender nodes, retaining UV transforms.
bump_materials = 0
for definition in gltf['materials']:
    bump = definition.get('extensions', {}).get('EXT_materials_bump')
    if not bump:
        continue
    material = bpy.data.materials.get(definition['name'])
    assert material is not None
    info = bump['bumpTexture']
    image_def = gltf['images'][gltf['textures'][info['index']]['source']]
    view = gltf['bufferViews'][image_def['bufferView']]
    start = bin_offset + view.get('byteOffset', 0)
    image_file = folder / 'textures' / 'retaining-wall-height.png'
    image_file.parent.mkdir(exist_ok=True)
    image_file.write_bytes(glb[start:start + view['byteLength']])
    image = bpy.data.images.load(str(image_file), check_existing=True)
    image.colorspace_settings.name = 'Non-Color'
    image.pack()
    nodes, links = material.node_tree.nodes, material.node_tree.links
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    texture.label = 'Original stone height texture'
    texture.location = (-650, -250)
    uv = nodes.new('ShaderNodeTexCoord')
    uv.location = (-1050, -250)
    mapping = nodes.new('ShaderNodeMapping')
    mapping.location = (-850, -250)
    transform = info.get('extensions', {}).get('KHR_texture_transform', {})
    mapping.inputs['Scale'].default_value = (*transform.get('scale', [1, 1]), 1)
    mapping.inputs['Location'].default_value = (*transform.get('offset', [0, 0]), 0)
    mapping.inputs['Rotation'].default_value[2] = transform.get('rotation', 0)
    links.new(uv.outputs['UV'], mapping.inputs['Vector'])
    links.new(mapping.outputs['Vector'], texture.inputs['Vector'])
    bump_node = nodes.new('ShaderNodeBump')
    bump_node.location = (-330, -150)
    bump_node.inputs['Distance'].default_value = bump.get('bumpFactor', 1)
    links.new(texture.outputs['Color'], bump_node.inputs['Height'])
    for node in nodes:
        if node.type == 'BSDF_PRINCIPLED':
            links.new(bump_node.outputs['Normal'], node.inputs['Normal'])
    bump_materials += 1

# Collections simplify the Outliner without joining meshes or altering transforms.
categories = ['Tòa nhà', 'Đường và sân', 'Cổng và hàng rào', 'Nhà để xe', 'Cây xanh',
              'Công trình khác', 'Hạ tầng và cảnh quan']
collections = {}
for index, category in enumerate(categories, 1):
    collection = bpy.data.collections.new(f'{index:02d} - {category}')
    scene.collection.children.link(collection)
    collections[category] = collection
for obj in list(scene.objects):
    ancestor = obj
    category = 'Hạ tầng và cảnh quan'
    while ancestor:
        if ancestor.get('tnut_category'):
            category = ancestor['tnut_category']
            break
        ancestor = ancestor.parent
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    collections[category].objects.link(obj)
    if obj.type == 'EMPTY':
        obj.empty_display_type = 'PLAIN_AXES'
        obj.empty_display_size = .5
for collection in list(bpy.data.collections):
    if collection not in collections.values() and not collection.objects and not collection.children:
        bpy.data.collections.remove(collection)

presentation = bpy.data.collections.new('08 - Camera và ánh sáng')
scene.collection.children.link(presentation)
center = (Vector(minimum) + Vector(maximum)) * .5
camera_data = bpy.data.cameras.new('Toàn cảnh khuôn viên')
camera = bpy.data.objects.new('Camera toàn cảnh', camera_data)
presentation.objects.link(camera)
camera.location = center + Vector((650, -800, 730))
camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera_data.type = 'ORTHO'
camera_data.clip_start = .1
camera_data.clip_end = 4000
scene.camera = camera
scene.render.resolution_x = 1600
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
inverse_rotation = camera.rotation_euler.to_matrix().transposed()
projected = [inverse_rotation @ (p - center) for p in points]
extent_x = max(p.x for p in projected) - min(p.x for p in projected)
extent_y = max(p.y for p in projected) - min(p.y for p in projected)
camera_data.ortho_scale = max(extent_x, extent_y * 4 / 3) * 1.08
sun_data = bpy.data.lights.new('Nắng', 'SUN')
sun_data.energy = 2.2
sun_data.angle = math.radians(18)
sun = bpy.data.objects.new('Nắng', sun_data)
presentation.objects.link(sun)
sun.rotation_euler = (math.radians(25), math.radians(-30), math.radians(-25))
world = bpy.data.worlds.new('Ánh sáng ban ngày')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.65, .78, .95, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .6
scene.world = world
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 8
scene.view_settings.view_transform = 'AgX'
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = str(folder / 'TNUT_ToanCanh.png')
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.clip_end = 4000
            space.region_3d.view_location = center
            space.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
            space.region_3d.view_distance = 900
            space.region_3d.view_perspective = 'ORTHO'
            space.shading.type = 'MATERIAL'
            space.overlay.show_extras = False
            space.overlay.show_floor = False
            space.overlay.show_axis_x = False
            space.overlay.show_axis_y = False
scene['source_note'] = manifest['source']
scene['layout_version'] = manifest['layoutVersion']
scene['geometry_note'] = 'Meshes retain game topology; no modifiers or rigged animations are reconstructed.'
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.file.pack_all()
unpacked = [image.name for image in bpy.data.images if image.source == 'FILE' and not image.packed_file]
assert not unpacked, unpacked
report = {'meshes': len(meshes), 'triangles': triangles, 'landmarks_verified': len(manifest['landmarks']),
          'bounds_min': minimum, 'bounds_max': maximum, 'materials': len(bpy.data.materials),
          'packed_images': sum(bool(image.packed_file) for image in bpy.data.images),
          'restored_bump_materials': bump_materials, 'unpacked_images': unpacked}
(folder / 'blender-validation.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(folder / 'TNUT_Campus.blend'), compress=True)
print('BLENDER_VALIDATION', json.dumps(report, ensure_ascii=False))
bpy.ops.render.render(write_still=True)
