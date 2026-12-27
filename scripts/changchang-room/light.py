"""How the room is lit and photographed: one low sun through the side windows, and the sky's own light for the rest."""
import math

import bpy

SUN = dict(from_left=math.radians(60), height=math.radians(21), strength=13.0, colour=(1.0, .78, .52), softness=.012)


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = kind
            p.get_devices()
            for d in p.devices:
                d.use = d.type == kind
            bpy.context.scene.cycles.device = 'GPU'
            return
        except TypeError:
            continue


EXPOSURE = .35


def look(exposure=EXPOSURE):
    v = bpy.context.scene.view_settings
    v.view_transform = 'AgX'
    v.look = 'AgX - Medium High Contrast'
    v.exposure = exposure


def sun_direction():
    """From the sun toward the room."""
    a, h = SUN['from_left'], SUN['height']
    return math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), -math.sin(h)


def sun():
    from mathutils import Vector
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy, d.color, d.angle = SUN['strength'], SUN['colour'], SUN['softness']
    o = bpy.data.objects.new('sun', d)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector(sun_direction()).to_track_quat('-Z', 'Y')
    return o


def sky(strength=.9):
    w = bpy.data.worlds.new('sky')
    bpy.context.scene.world = w
    w.use_nodes = True
    b = w.node_tree.nodes['Background'] if 'Background' in w.node_tree.nodes else w.node_tree.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value, b.inputs[1].default_value = (.78, .88, 1.0, 1), strength
    return w
