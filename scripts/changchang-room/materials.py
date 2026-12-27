"""What each thing in the room is made of. Every surface is worked out from its place in the room, so none is a picture."""
import bpy


def linear(hexed):
    c = [int(hexed[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(q / 12.92 if q <= .04045 else ((q + .055) / 1.055) ** 2.4 for q in c) + (1,)


class Graph:
    """A material's nodes, written as sums rather than wired by hand."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.out = self.tree.nodes.new('ShaderNodeOutputMaterial')

    def add(self, kind, inputs=None, **props):
        n = self.tree.nodes.new('ShaderNode' + kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.put(n.inputs[k], v)
        return n

    def put(self, socket, v):
        if isinstance(v, bpy.types.Node):
            v = v.outputs[0]
        if isinstance(v, bpy.types.NodeSocket):
            self.tree.links.new(v, socket)
        else:
            socket.default_value = v

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        return self.add('Math', {0: a, 1: b, 2: c}, operation=op, use_clamp=clamp).outputs[0]

    def where(self, scale=(1, 1, 1), shift=None):
        place = self.add('NewGeometry').outputs['Position']
        if shift is not None:
            place = self.add('VectorMath', {0: place, 1: shift}, operation='ADD').outputs[0]
        return self.add('VectorMath', {0: place, 1: scale}, operation='MULTIPLY').outputs[0]

    def each(self):
        """A number of its own for every separate piece: no two planks came off one tree."""
        return self.add('NewGeometry').outputs['Random Per Island']

    def noise(self, at, scale, detail=6.0, rough=.55, twist=0.0):
        return self.add('TexNoise', {'Vector': at, 'Scale': scale, 'Detail': detail, 'Roughness': rough, 'Distortion': twist}).outputs[0]

    def ramp(self, value, *stops):
        n = self.add('ValToRGB', {0: value})
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(.5)
        for slot, (at, colour) in zip(e, stops):
            slot.position, slot.color = at, colour if isinstance(colour, tuple) else linear(colour)
        return n.outputs[0]

    def mix(self, amount, a, b, how='MIX'):
        n = self.add('Mix', data_type='RGBA', blend_type=how)
        self.put(n.inputs[0], amount)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def bump(self, height, strength=.2, distance=.01, over=None):
        ins = {'Height': height, 'Strength': strength, 'Distance': distance}
        if over is not None:
            ins['Normal'] = over
        return self.add('Bump', ins).outputs[0]

    def finish(self, colour, rough=.6, normal=None, **more):
        ins = {'Base Color': colour, 'Roughness': rough, **{k.replace('_', ' '): v for k, v in more.items()}}
        if normal is not None:
            ins['Normal'] = normal
        self.put(self.out.inputs[0], self.add('BsdfPrincipled', ins))
        return self.material


ALONG = dict(x=(.55, 9, 9), y=(9, .55, 9), z=(9, 9, .55))


def wood(name, along, dark, mid, light, rough=.42, coat=0.0, worn=.35):
    """Boards cut with the grain running `along` one way."""
    g = Graph(name)
    own = g.each()
    shift = g.add('CombineXYZ', {0: g.math('MULTIPLY', own, 37.0), 1: g.math('MULTIPLY', own, 53.0), 2: g.math('MULTIPLY', own, 71.0)}).outputs[0]
    at = g.where(ALONG[along], shift)
    rings = g.noise(at, 1.6, 5, .6, 1.6)
    lines = g.math('FRACT', g.math('MULTIPLY', rings, 7.0))
    lines = g.math('ABSOLUTE', g.math('SUBTRACT', g.math('MULTIPLY', lines, 2.0), 1.0))
    pores = g.noise(g.where(tuple(q * (14 if q > 1 else 2.2) for q in ALONG[along]), shift), 1.0, 3, .7)
    figure = g.math('ADD', g.math('MULTIPLY', lines, .55), g.math('MULTIPLY', pores, .55))
    colour = g.ramp(figure, (.22, dark), (.52, mid), (.86, light))
    tint = g.math('ADD', .74, g.math('MULTIPLY', own, .5))
    colour = g.mix(1.0, colour, g.add('CombineColor', {0: tint, 1: tint, 2: tint}).outputs[0], 'MULTIPLY')
    stain = g.noise(g.where((2.2, 2.2, 2.2)), 1.0, 4, .6)
    colour = g.mix(g.math('MULTIPLY', stain, worn), colour, linear(dark), 'MULTIPLY')
    normal = g.bump(figure, .16, .004)
    return g.finish(colour, g.math('ADD', rough - .1, g.math('MULTIPLY', pores, .26)), normal, Coat_Weight=coat, Coat_Roughness=.16)


def paint(name, colour, along='z', chipped=.5):
    """Old paint over wood: the brush shows, and the edges have worn through to what is under it."""
    g = Graph(name)
    brush = g.noise(g.where(tuple(q * 3 for q in ALONG[along])), 1.0, 4, .7)
    edge = g.add('Bevel', {'Radius': .012}, samples=6).outputs[0]
    flat = g.add('NewGeometry').outputs['Normal']
    corner = g.math('SUBTRACT', 1.0, g.add('VectorMath', {0: edge, 1: flat}, operation='DOT_PRODUCT').outputs[1])
    patch = g.noise(g.where((26, 26, 26)), 1.0, 5, .72)
    bare = g.math('GREATER_THAN', g.math('ADD', g.math('MULTIPLY', corner, chipped), g.math('MULTIPLY', patch, .42)), .355)
    shade = g.mix(g.math('MULTIPLY', brush, .3), linear(colour), (.42, .42, .40, 1), 'MULTIPLY')
    normal = g.bump(g.math('SUBTRACT', g.math('MULTIPLY', brush, .5), g.math('MULTIPLY', bare, .9)), .22, .004)
    return g.finish(g.mix(bare, shade, linear('#8a6440')), g.math('ADD', .4, g.math('MULTIPLY', bare, .3)), normal)


def plaster():
    """Lime plaster laid on by hand."""
    g = Graph('plaster')
    broad = g.noise(g.where((1.6, 1.6, 2.1)), 1.0, 5, .6, .6)
    trowel = g.noise(g.where((7, 7, 13)), 1.0, 7, .66, 1.1)
    grit = g.noise(g.where((120, 120, 120)), 1.0, 2, .5)
    colour = g.ramp(broad, (.28, '#e9d8b8'), (.52, '#f4e8d0'), (.76, '#fbf3e3'))
    colour = g.mix(g.math('MULTIPLY', trowel, .22), colour, linear('#cfb68e'), 'MULTIPLY')
    normal = g.bump(grit, .10, .002, g.bump(trowel, .42, .011))
    return g.finish(colour, .88, normal)


def fibre(name, dark, light, scale=90.0, sheen=.3, rough=.85):
    """Rope, jute, rattan, wicker: dull strands, no two the same."""
    g = Graph(name)
    fine = g.noise(g.where((scale, scale, scale)), 1.0, 4, .7)
    broad = g.noise(g.where((6, 6, 6)), 1.0, 3, .6)
    mixed = g.math('ADD', g.math('MULTIPLY', fine, .5), g.math('ADD', g.math('MULTIPLY', broad, .3), g.math('MULTIPLY', g.each(), .24)))
    return g.finish(g.ramp(mixed, (.28, dark), (.74, light)), rough, g.bump(fine, .35, .003), Sheen_Weight=sheen)


def printed(name, picture, scale=None, rough=.8, weave=260.0, sheen=.3, coat=0.0):
    """A picture on a thing: by the thing's own layout, or repeated through the room at `scale`."""
    g = Graph(name)
    if scale is None:
        at = g.add('UVMap', uv_map='art').outputs[0]
        image = g.add('TexImage', {'Vector': at})
    else:
        image = g.add('TexImage', {'Vector': g.where((scale, scale, scale))}, projection='BOX', projection_blend=.12)
    image.image = bpy.data.images.load(str(picture), check_existing=True)
    normal = g.bump(g.noise(g.where((weave, weave, weave)), 1.0, 2, .5), .25, .0015) if weave else None
    return g.finish(image.outputs[0], rough, normal, Sheen_Weight=sheen, Coat_Weight=coat, Coat_Roughness=.06)


def printed_plain(name, colour):
    """Plain cotton: one colour, and a weave the light can find."""
    g = Graph(name)
    weave = g.noise(g.where((230, 230, 230)), 1.0, 2, .5)
    return g.finish(g.mix(g.math('MULTIPLY', weave, .35), linear(colour), (.5, .4, .36, 1), 'MULTIPLY'), .85, g.bump(weave, .3, .002), Sheen_Weight=.35)


def woven(step=.0125):
    """Palm leaf split into strips and plaited on the slant, over one and under the next."""
    g = Graph('palm_leaf')
    x, _, z = g.add('SeparateXYZ', {0: g.add('NewGeometry').outputs['Position']}).outputs
    a, b = g.math('DIVIDE', g.math('ADD', x, z), step), g.math('DIVIDE', g.math('SUBTRACT', x, z), step)
    over = g.math('PINGPONG', g.math('ADD', g.math('FLOOR', a), g.math('FLOOR', b)), 1.0)
    curve = lambda t: g.math('SINE', g.math('MULTIPLY', g.math('FRACT', t), 3.14159))
    lift = g.math('ADD', g.math('MULTIPLY', over, curve(a)), g.math('MULTIPLY', g.math('SUBTRACT', 1.0, over), curve(b)))
    own = g.each()
    light = g.ramp(own, (0.0, '#f0d48c'), (.35, '#f3a35c'), (.6, '#7fc0c4'), (.85, '#f2d79a'))
    dark = g.ramp(own, (0.0, '#d97f3e'), (.35, '#f0dcae'), (.6, '#f4e6c2'), (.85, '#3f88b8'))
    for ramp in (light, dark):
        ramp.node.color_ramp.interpolation = 'CONSTANT'
    tone = g.mix(over, light, dark)
    tone = g.mix(g.math('POWER', g.math('SUBTRACT', 1.0, lift), 2.0), tone, linear('#5a3a1c'), 'MULTIPLY')
    return g.finish(tone, .55, g.bump(lift, .7, .004), Sheen_Weight=.1)


def linen(name='linen', colour='#f7efe0'):
    """Thin cloth the sun comes through."""
    g = Graph(name)
    at = g.where((1, 1, 1))
    warp = g.add('TexWave', {'Vector': at, 'Scale': 95.0, 'Distortion': 1.2, 'Detail': 2.0}, bands_direction='X').outputs[1]
    weft = g.add('TexWave', {'Vector': at, 'Scale': 95.0, 'Distortion': 1.2, 'Detail': 2.0}, bands_direction='Z').outputs[1]
    cloth = g.math('MULTIPLY', g.math('ADD', warp, weft), .5)
    tone = g.mix(g.math('MULTIPLY', cloth, .25), linear(colour), (.7, .62, .5, 1), 'MULTIPLY')
    normal = g.bump(cloth, .2, .002)
    front = g.add('BsdfDiffuse', {'Color': tone, 'Normal': normal})
    back = g.add('BsdfTranslucent', {'Color': tone, 'Normal': normal})
    g.put(g.out.inputs[0], g.add('MixShader', {0: .52, 1: front, 2: back}))
    return g.material


def leaf(name, dark, light):
    """A leaf: waxy on top, and lit green from behind."""
    g = Graph(name)
    vein = g.noise(g.where((30, 30, 30)), 1.0, 4, .6)
    tone = g.ramp(g.math('ADD', g.math('MULTIPLY', vein, .55), g.math('MULTIPLY', g.each(), .45)), (.25, dark), (.75, light))
    top = g.add('BsdfPrincipled', {'Base Color': tone, 'Roughness': .36, 'Normal': g.bump(vein, .2, .003)})
    through = g.add('BsdfTranslucent', {'Color': g.mix(.5, tone, linear('#b9d84a'))})
    g.put(g.out.inputs[0], g.add('MixShader', {0: .34, 1: top, 2: through}))
    return g.material


def plain(name, colour, rough=.5, metal=0.0, coat=0.0, spots=0.0):
    g = Graph(name)
    tone = linear(colour)
    if spots:
        tone = g.mix(g.math('MULTIPLY', g.noise(g.where((18, 18, 18)), 1.0, 5, .7), spots), tone, (.35, .3, .26, 1), 'MULTIPLY')
    normal = g.bump(g.noise(g.where((60, 60, 60)), 1.0, 4, .6), .12, .002)
    return g.finish(tone, rough, normal, Metallic=metal, Coat_Weight=coat, Coat_Roughness=.08)


def glass(name, colour):
    g = Graph(name)
    return g.finish(linear(colour), .04, None, Transmission_Weight=1.0, IOR=1.46)


def glow(name, colour, strength):
    g = Graph(name)
    g.put(g.out.inputs[0], g.add('Emission', {'Color': linear(colour), 'Strength': strength}))
    return g.material


def view(name, picture, strength=1.0):
    """The sea outside: already lit when it was photographed, so it only shines."""
    g = Graph(name)
    image = g.add('TexImage', {'Vector': g.add('UVMap', uv_map='art').outputs[0]}, extension='EXTEND')
    image.image = bpy.data.images.load(str(picture), check_existing=True)
    g.put(g.out.inputs[0], g.add('Emission', {'Color': image.outputs[0], 'Strength': strength}))
    return g.material


def kit(build):
    """Every material the room uses, by name."""
    return dict(
        floor=wood('floor', 'y', '#5a3318', '#9a6234', '#c68b52', .36, .35),
        teak_x=wood('teak_x', 'x', '#5b3417', '#a2683a', '#cf9759', .42, .12),
        teak_y=wood('teak_y', 'y', '#5b3417', '#a2683a', '#cf9759', .42, .12),
        teak_z=wood('teak_z', 'z', '#5b3417', '#a2683a', '#cf9759', .42, .12),
        wall=plaster(),
        boards=paint('boards', '#a9cfd0', 'z'),
        frame_x=paint('frame_x', '#fbf6ea', 'x', .35),
        frame_z=paint('frame_z', '#fbf6ea', 'z', .35),
        shutter=paint('shutter', '#4f9aa6', 'x', .45),
        rope=fibre('rope', '#8a6a3c', '#e3cb98'),
        jute=fibre('jute', '#8d6c3f', '#dcc08a', 70),
        blue_jute=fibre('blue_jute', '#1f4c86', '#5f9bcc', 70),
        rattan=fibre('rattan', '#9a6a35', '#e8bd7a', 50, .1, .55),
        wicker=fibre('wicker', '#7a4f26', '#cf9f60', 60, .1, .62),
        cloth=printed('cloth', build / 'cloth.png', 1.9),
        linen=linen(),
        linen_thick=printed_plain('linen_thick', '#f8efdc'),
        leaf=leaf('leaf', '#1c5a2f', '#5da446'),
        leaf_young=leaf('leaf_young', '#3f8a35', '#a6cf58'),
        coral=printed_plain('coral', '#e07a4c'),
        palm_leaf=woven(),
        soil=plain('soil', '#3a281a', .95, spots=.8),
        brass=plain('brass', '#c79a4b', .3, 1.0, spots=.4),
        bulb=glow('bulb', '#ffcf8a', 14.0),
    )
