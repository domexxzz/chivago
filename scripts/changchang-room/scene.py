"""Builds ChangChang's room in Blender and photographs it in layers, each as deep as it really stands.

    blender -b -P scripts/changchang-room/scene.py -- <build dir> look|layers|egg|keepsakes|light [--fast] [--visitor]

`look` is one ordinary picture, to judge by. The others are what the phone gets; `pack.py` turns them into its files.
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import egg  # noqa: E402
import furniture  # noqa: E402
import keepsakes  # noqa: E402
import light  # noqa: E402
import materials  # noqa: E402
import room  # noqa: E402
from kit import new_mesh  # noqa: E402

# A window onto the room. The eye looks straight ahead and the frame is set off-centre, so every upright stays upright
# and moving the eye slides the walls behind ChangChang without bending them. The app builds the same camera from these.
VIEW = dict(eye=(0.0, -2.95, 1.25), frame=(-.93, .93, -.20, 1.80), spare=(.075, .03), wide=1170)
OUTLOOK = dict(centre=(-.80, 4.25), wide=3.5, horizon=1.25, tall=3.5 * 936 / 1152)
VISITOR = 1.2
LAYERS = ('shell', 'cushion', 'near', 'front')
NEST_FRAME = (-.80, .93, -.20, .80)


def camera(frame, wide, percent=100):
    """`frame`: left, right, low, high, where it crosses the place ChangChang stands (y = 0)."""
    s, (left, right, low, high) = bpy.context.scene, frame
    away = -VIEW['eye'][1]
    c = bpy.data.cameras.new('view')
    c.sensor_fit, c.angle, c.clip_start = 'HORIZONTAL', 2 * math.atan((right - left) / 2 / away), .05
    c.shift_x, c.shift_y = (left + right) / 2 / (right - left), ((low + high) / 2 - VIEW['eye'][2]) / (right - left)
    o = bpy.data.objects.new('view', c)
    s.collection.objects.link(o)
    o.location, o.rotation_euler = VIEW['eye'], (math.radians(90), 0, 0)
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = wide, round(wide * (high - low) / (right - left))
    s.render.resolution_percentage = percent


def spread():
    """The frame, and a little more on every side for when the eye moves."""
    (left, right, low, high), (sx, sy) = VIEW['frame'], VIEW['spare']
    w, h = (right - left) * sx, (high - low) * sy
    return (left - w, right + w, low - h, high + h), round(VIEW['wide'] * (1 + 2 * sx))


def outlook(build):
    """The sea, hung far enough beyond the window to slide behind its bars."""
    (x, y), w, h = OUTLOOK['centre'], OUTLOOK['wide'], OUTLOOK['tall']
    z0 = OUTLOOK['horizon'] - .40 * h
    v = [(x - w / 2, y, z0), (x + w / 2, y, z0), (x + w / 2, y, z0 + h), (x - w / 2, y, z0 + h)]
    return new_mesh('outlook', v, [(0, 1, 2, 3)], materials.view('outlook', build / 'sea.png', 1.25), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])


def build_room(build):
    m = materials.kit(build)
    parts = furniture.furniture(m)
    parts['shell'] = room.shell(m, build) + parts['shell']
    parts['near'] = room.shelf(m) + parts['near']
    return m, dict(**parts, side=room.side_wall(m), ceiling=[room.ceiling(m)], outside=furniture.outside(m), outlook=[outlook(build)])


def only(shown):
    """The camera sees `shown`. Everything else still stands there, blocking light and throwing colour."""
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.visible_camera = o in shown


def as_backdrop(objects):
    """The room as it would be in a photograph something is added to: it shows only the shade that thing throws."""
    for o in objects:
        o.is_shadow_catcher = o.visible_camera = True


def take(path, samples, denoise=True, deep=False):
    """One picture as light (EXR, premultiplied), and how far away each pixel is."""
    s = bpy.context.scene
    s.view_layers[0].use_pass_z = deep
    s.cycles.samples, s.cycles.use_denoising, s.cycles.denoiser = samples, denoise, 'OPENIMAGEDENOISE'
    f = s.render.image_settings
    f.media_type, f.file_format, f.color_depth = 'MULTI_LAYER_IMAGE', 'OPEN_EXR_MULTILAYER', '32'
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def visitor():
    """ChangChang, for judging the picture by. Never in a layer: the app brings the real one."""
    bpy.ops.import_scene.gltf(filepath=str(Path('apps/mobile/public/media/mascots/changchang.glb').resolve()))
    for o in bpy.context.selected_objects:
        if o.type == 'MESH':
            g = materials.Graph('coat')
            g.finish(g.add('VertexColor', layer_name=o.data.color_attributes[0].name).outputs[0], .72)
            o.data.materials.clear()
            o.data.materials.append(g.material)
        if o.parent is None:
            o.scale = [q * VISITOR for q in o.scale]
            o.location = (o.location.x * VISITOR + furniture.STAND[0], o.location.y * VISITOR + furniture.STAND[1], o.location.z * VISITOR + .017)


def look(build, m, parts, fast, args):
    if '--visitor' in args:
        visitor()
    if '--egg' in args:
        egg.egg(), egg.hat(m), egg.nest(m)
    if '--full' in args:
        for k in range(9):
            keepsakes.stand(keepsakes.KINDS[k % 8], keepsakes.materials(build, m), slot(k))
    camera(VIEW['frame'], VIEW['wide'], 50 if fast else 100)
    s = bpy.context.scene
    s.cycles.samples, s.cycles.use_denoising, s.cycles.denoiser = 64 if fast else 400, True, 'OPENIMAGEDENOISE'
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = str(build / 'look.png')
    bpy.ops.render.render(write_still=True)


def slot(k):
    """Where the k-th keepsake stands, left to right and from the top board down."""
    (x0, x1), n = room.SHELF['x'], room.SHELF['slots']
    return x0 + (k % n + .5) * (x1 - x0) / n, room.BACK - .03 - room.SHELF['deep'] / 2 - .015, room.SHELF['tops'][::-1][k // n]


def layers(build, parts, samples, percent, names):
    frame, wide = spread()
    camera(frame, wide, percent)
    for name in names:
        only(parts[name])
        take(build / f'{name}.exr', samples, deep=True)
    # The sun's own share of the walls and floor, with nothing bounced: what a shadow falling there takes away.
    s = bpy.context.scene
    only(parts['shell'] + parts['cushion'])
    s.cycles.max_bounces, s.world.node_tree.nodes['Background'].inputs[1].default_value = 0, 0
    for o in s.objects:
        o.hide_render = o.type == 'LIGHT' and o.name.startswith('lamp') or o.name.startswith('bulb')
    take(build / 'sunshine.exr', max(32, samples // 8), denoise=False)


def egg_pictures(build, m, samples, percent):
    """The nest with every shadow the egg throws, then the egg, then the rim that stands in front of it."""
    around = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    body, bed = [egg.egg(), *egg.hat(m)], egg.nest(m)
    left, right = NEST_FRAME[:2]
    camera(NEST_FRAME, round((right - left) / 1.86 * VIEW['wide']), percent)
    only(body)
    take(build / 'egg.exr', samples, deep=True)
    rim = egg.front_half(bed)
    for o in bed:
        o.hide_render = True
    only(rim)
    take(build / 'rim.exr', samples, deep=True)
    for o in rim:
        o.hide_render = True
    for o in bed:
        o.hide_render = False
    only(bed)
    as_backdrop(around)
    take(build / 'nest.exr', samples, deep=True)


def keepsake_pictures(build, m, parts, samples, percent):
    """Each on the middle of the shelf, with the shadow it leaves on the board."""
    more = keepsakes.materials(build, m)
    x, y, z = slot(4)
    near = -VIEW['eye'][1] / (y - VIEW['eye'][1])
    flat = lambda q, c: c + (q - c) * near
    wide, low, high = .29, -.022, .27
    camera((flat(x - wide / 2, 0), flat(x + wide / 2, 0), flat(z + low, VIEW['eye'][2]), flat(z + high, VIEW['eye'][2])), 300, percent)
    # One picture has to do for nine places, so it gets even sun rather than one window bar's shadow.
    for o in parts['side'] + parts['outside']:
        o.hide_render = True
    bpy.data.lights['sun'].energy *= .5
    boards = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render]
    for kind in keepsakes.KINDS:
        made = keepsakes.stand(kind, more, (x, y, z))
        only(made)
        as_backdrop(boards)
        take(build / f'keepsake-{kind}.exr', samples)
        for o in made:
            bpy.data.objects.remove(o)
    return dict(wide=wide, low=low, high=high)


def light_for_changchang(build, parts):
    """What the room looks like from where ChangChang stands, and what the sun sees of it."""
    from mathutils import Vector
    s = bpy.context.scene
    only([o for o in s.objects])
    here = Vector((*furniture.STAND, .62))
    c = bpy.data.cameras.new('around')
    c.type, c.panorama_type = 'PANO', 'EQUIRECTANGULAR'
    o = bpy.data.objects.new('around', c)
    s.collection.objects.link(o)
    o.location, o.rotation_euler, s.camera = here, (math.radians(90), 0, 0), o
    s.render.film_transparent = False
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 256, 128, 100
    take(build / 'around.exr', 512)
    c = bpy.data.cameras.new('sun')
    c.type, c.ortho_scale, c.clip_end = 'ORTHO', 3.0, 40
    o = bpy.data.objects.new('sunview', c)
    s.collection.objects.link(o)
    way = Vector(light.sun_direction())
    o.location, o.rotation_mode = here - way * 9, 'QUATERNION'
    o.rotation_quaternion = way.to_track_quat('-Z', 'Y')
    s.camera, s.render.film_transparent = o, True
    s.render.resolution_x = s.render.resolution_y = 256
    only(parts['side'] + parts['outside'])
    take(build / 'dapple.exr', 32, denoise=False)
    bpy.context.view_layer.update()
    axes = o.matrix_world.to_3x3()
    return dict(right=list(axes.col[0]), up=list(axes.col[1]), centre=list(here), size=3.0, way=list(way))


def numbers(build):
    """Everything the app must agree with, in Blender's axes; `pack.py` turns them."""
    frame, wide = spread()
    return dict(
        view=VIEW, spread=frame, outlook=OUTLOOK, stand=[*furniture.STAND, .017],
        slots=[slot(k) for k in range(9)], back=room.BACK, left=room.LEFT, right=room.RIGHT, window=room.WINDOW,
        sun=dict(strength=light.SUN['strength'], colour=light.SUN['colour']), exposure=light.EXPOSURE,
    )


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    build, mode, fast = Path(args[0]).resolve(), args[1], '--fast' in args
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.transparent_max_bounces, s.cycles.transmission_bounces = 10, 5, 8, 8
    s.render.film_transparent = mode != 'look'
    light.gpu()
    light.look()
    light.sun()
    light.sky()
    m, parts = build_room(build)
    samples, percent = (48, 40) if fast else (288, 100)
    said = {}
    if mode == 'look':
        look(build, m, parts, fast, args)
    if mode == 'layers':
        layers(build, parts, samples, percent, next((a[7:].split(',') for a in args if a.startswith('--only=')), LAYERS))
        said = numbers(build)
    if mode == 'egg':
        egg_pictures(build, m, samples, percent)
        said = dict(frame=NEST_FRAME)
    if mode == 'keepsakes':
        said = keepsake_pictures(build, m, parts, samples, percent)
    if mode == 'light':
        said = light_for_changchang(build, parts)
    if said:
        (build / f'{mode}.json').write_text(json.dumps(said))


main()
