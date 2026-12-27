"""The places people come for, modelled from photographs of them.

Every shape here is real metres; scene.py enlarges it and stands it on its real
coordinate. FROM PHOTOGRAPHS: the green house, Ruean Wattana, the bridge, the
round temple, the red shrine, the footprint mondop's white pillars, the yellow
Buddha, the pier's shops and tower, the hospital, Koniix. The rest are quiet stand-ins of the right kind, and
docs/76 lists which: nobody should learn a building's shape from those.
"""
import math

import numpy as np

from build import Build

WHITE, CREAM, STONE, SHADE = '#f4f1e8', '#e9dfc6', '#cfc8b8', '#5d5a52'
GLASS, TEAK, GOLD, RED = '#3d4a4f', '#7a4a2c', '#d9a62e', '#b5291f'
TILE, TILE_LIT, ZINC = '#c2552f', '#d9713f', '#b9c0c2'


def green_house():
    """Ruean Mai Rim Thale: green teak, white lace eaves, white roofs."""
    b, green, dark = Build(), '#1f7a58', '#155a41'
    b.box(0, 0, -4, 22, 9.4, 5.2, WHITE)
    b.box(-7, 0, 1.2, 7.4, 8.4, 7.6, green)
    b.box(3.6, .8, 1.2, 13.8, 6.8, 3.9, green)
    b.hip(-7, 0, 8.8, 7.4, 8.4, 2.6, '#eceae4', .9, 0)
    b.lathe(-7, 0, [(.18, 11.2), (.10, 12.4), (0, 13.6)], WHITE, 6)
    b.gable(3.6, .8, 5.1, 13.8, 6.8, 2.9, '#e6e4de', green, .9)
    porch = Build().gable(0, 0, 0, 6.4, 6.4, 2.9, '#eceae4', dark, .7)
    b.place(porch, (-1.0, -1.6, 5.1), 90)
    for x in (-3.4, -1.0, 1.4):
        b.lathe(x, -5.0, [(1.25, 4.0), (1.1, 4.6), (.6, 5.0), (0, 5.15)], '#dfe7ec', 8)
    b.box(3.2, -4.0, 1.05, 14.4, 2.8, .2, TEAK)
    b.posts([(x, -5.2) for x in (-3.9, -1.9, -.1, 1.9, 4.9, 7.5, 10.1)], 1.2, 3.8, .24, WHITE)
    b.rail((2.0, -5.2), (10.1, -5.2), 1.2, 1.1, '#2c8d68', 1.6)
    b.panes(7.4, 8.4, 5.8, 1.9, 3, WHITE, 1.1, x=-7)
    b.panes(7.4, 8.4, 2.1, 1.9, 3, WHITE, 1.1, x=-7)
    b.panes(13.8, 6.8, 1.6, 2.5, 5, '#e9ece7', 1.1, x=3.6, y=.8)
    for i in range(5):
        b.box(-1, -5.9 - i * .45, -4, 2.8, .45, 5.0 - i * .24, '#8b5a3a')
    return b


def white_mansion():
    """Ruean Wattana: two white storeys of arches under an orange hipped roof."""
    b = Build()
    b.box(0, 0, -4, 15.4, 13.4, 4.8, STONE)
    b.box(0, 0, .8, 14, 12, 8.4, WHITE)
    b.box(0, 0, 4.9, 14.7, 12.7, .35, '#ddd6c4')
    b.hip(0, 0, 9.2, 14, 12, 3.6, TILE_LIT, 1.0, 4)
    b.box(0, 0, 11.6, 4.6, 4.2, 1.8, WHITE)
    b.hip(0, 0, 13.4, 4.6, 4.2, 2.0, TILE_LIT, .7, 0)
    b.panes(14, 12, 1.2, 2.9, 5, '#51625f', 1.35)
    b.panes(14, 12, 5.6, 2.6, 5, '#51625f', 1.35)
    return b


def round_house():
    """Ruean Phongsi: one round storey, a cone of orange tile."""
    b = Build()
    b.lathe(0, 0, [(9.4, -4), (9.4, .9)], STONE, 20).lathe(0, 0, [(9.4, .9), (0, 1.0)], CREAM, 20)
    b.lathe(0, 0, [(6.4, .9), (6.4, 5.2)], WHITE, 20)
    b.lathe(0, 0, [(9.2, 4.8), (3.0, 7.6)], TILE_LIT, 20).lathe(0, 0, [(3.0, 7.6), (3.0, 8.9)], WHITE, 12)
    b.lathe(0, 0, [(3.9, 8.7), (.3, 10.9), (0, 12.2)], TILE_LIT, 12)
    b.posts([(8.6 * math.cos(a), 8.6 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)], .9, 4, .34, WHITE)
    for a in np.linspace(0, 360, 8, endpoint=False):
        b.place(Build().pane(0, -6.42, 1.4, 1.4, 2.8, '#51625f'), turn=a)
    return b


def long_house():
    """Ruean Aphirom: a long house with a veranda on both floors."""
    b = Build()
    b.box(0, 0, -4, 24, 11.5, 4.6, STONE).box(0, .8, .6, 22, 8, 7.4, WHITE)
    b.hip(0, 0, 8.0, 22.6, 10.2, 3.4, TILE_LIT, .9)
    b.box(0, -4.6, 4.1, 23, 2.8, .25, '#ddd6c4')
    b.posts([(x, -5.7) for x in np.linspace(-11, 11, 9)], .6, 7.4, .32, WHITE)
    b.rail((-11, -5.7), (11, -5.7), 4.3, 1.0, WHITE, 2.75)
    b.panes(22, 8, 1.0, 2.6, 7, '#51625f', 1.3, y=.8).panes(22, 8, 4.8, 2.4, 7, '#51625f', 1.3, y=.8)
    return b


def pavilion(w=8.0, d=7.0, roof='#a9a79e'):
    """One of the bridge's open white pavilions."""
    b = Build()
    b.box(0, 0, -.4, w + .8, d + .8, .4, '#6b4738')
    b.posts([(x * w / 2, y * d / 2) for x in (-1, 0, 1) for y in (-1, 1)], 0, 3.5, .3, WHITE)
    b.box(0, 0, 3.4, w + .5, d + .5, .3, WHITE)
    b.hip(0, 0, 3.7, w, d, 2.5, roof, 1.0)
    for x in (-(w - d) / 2, (w - d) / 2):
        b.lathe(x, 0, [(.14, 6.1), (0, 7.3)], WHITE, 5)
    for s in (-1, 1):
        b.rail((-w / 2, s * d / 2), (w / 2, s * d / 2), 0, 1.0, WHITE, w)
    return b


def bridge(length=117.0, wide=3.0):
    """Atsadang Bridge along +y from the shore: brown planks, white crossed rails.

    `wide` widens the deck only. The bridge is as long as it is.
    """
    b, w = Build(), 3.2 * wide
    b.box(0, length / 2, 2.0, w, length, .5, '#6b4738')
    for y in np.arange(4, length, 7.5):
        for s in (-1, 1):
            b.box(s * w * .4, y, -5, .8, .8, 7.0, STONE)
    for s in (-1, 1):
        b.rail((s * w / 2, 0), (s * w / 2, length), 2.5, 2.6, WHITE, 5.2, .34)
    for y, k in ((5, 2.1), (length * .62, 2.0), (length - 6, 2.3)):
        b.place(pavilion(), (0, y, 2.6), 90 if k == 2.0 else 0, k)
    return b


def round_temple():
    """Wat Atsadang Nimit: a round white hall with a ringed chedi for a roof."""
    b = Build()
    b.lathe(0, 0, [(15.5, -9), (14.6, 1.6)], '#dcd6c8', 28).lathe(0, 0, [(14.6, 1.6), (0, 1.62)], '#a9a294', 28)
    for i, a in enumerate(np.linspace(0, 2 * math.pi, 28, endpoint=False)):
        b.place(Build().box(0, 0, 0, .7, .5, 1.3, WHITE), (14 * math.cos(a), 14 * math.sin(a), 1.6), math.degrees(a))
    b.lathe(0, 0, [(14.35, 2.7), (14.35, 3.0), (13.6, 3.0)], WHITE, 28)
    b.lathe(0, 0, [(8.0, 1.6), (7.8, 2.6), (7.5, 2.7), (7.5, 7.0), (8.3, 7.5), (8.3, 8.1), (7.3, 8.7), (4.9, 8.9)], WHITE, 28)
    rings = [(4.9, 8.9), (4.7, 9.8), (4.2, 10.0), (4.1, 10.8), (3.6, 11.0), (3.4, 11.8), (2.8, 12.4), (2.6, 14.2), (2.1, 14.9), (2.1, 15.7)]
    rings += [(1.55, 15.9), (1.35, 17.2), (1.1, 18.6), (.8, 20.2), (.5, 21.8), (.22, 23.4), (.1, 25.6), (0, 26.2)]
    b.lathe(0, 0, rings, '#fbf9f2', 18)
    for a in np.arange(0, 360, 30):
        door = a % 90 == 0
        w = Build().pane(0, -7.55, 2.7 if door else 3.4, 1.7 if door else 1.3, 3.2 if door else 2.3, '#6b3322')
        w.pane(0, -7.55, 5.9 if door else 5.7, 1.0, .7, GLASS)
        b.place(w, turn=a)
    for i in range(6):
        b.box(0, -14.6 - i * .8, -9, 5.5, .8, 10.4 - i * .7, WHITE)
    return b


def chinese_roof(w, d, h=2.6, colour=TILE, lift=1.1):
    """Curved tile with the ridge ends turned up."""
    b = Build().gable(0, 0, 0, w, d, h, colour, RED, .9, .10)
    b.box(0, 0, h - .1, w * .92, .55, .6, '#e8dcc0')
    for s in (-1, 1):
        x = s * (w / 2 + .5)
        b.add([(x - s * 2.2, -.3, h + .3), (x - s * 2.2, .3, h + .3), (x, .3, h + lift + .7), (x, -.3, h + lift + .7)], [(0, 1, 2, 3), (3, 2, 1, 0)], GOLD)
    return b


def red_shrine():
    """Chao Pho Khao Yai: a long red terrace on the hillside, white-ridged roofs."""
    b = Build()
    b.box(0, 0, -16, 62, 17, 16.5, '#a63a2c', '#c9bba4')
    b.rail((-31, -8.4), (31, -8.4), .5, 1.6, '#f0e6d2', 3.1, .3)
    for x in np.linspace(-29, 29, 14):
        b.pane(x, -8.5, -6.5, 2.2, 3.8, '#5a211a')
    b.box(-12, 2.5, .5, 34, 9, 5.2, RED, '#c9bba4').box(17, 2, .5, 18, 11, 7.0, '#c4342a')
    b.place(chinese_roof(34, 10), (-12, 2.5, 5.7)).place(chinese_roof(19, 12.5, 3.6), (17, 2, 7.5))
    b.place(chinese_roof(9, 7, 2.4), (17, 2, 11.6))
    b.posts([(x, -4.2) for x in np.linspace(-28, 25, 12)], .5, 5.2, .55, GOLD)
    b.box(-3, -3.4, 5.6, 55, 2.4, .4, '#e8dcc0')
    b.panes(34, 9, 1.0, 3.4, 8, '#6d1d16', 2.2, '-y', x=-12, y=2.5).panes(18, 11, 1.0, 4.4, 4, '#6d1d16', 2.6, '-y', x=17, y=2)
    b.box(-30, 0, .5, 6, 6, 6.5, WHITE)
    b.hip(-30, 0, 7, 6, 6, 2, TILE, .9, 0).box(-30, 0, 8.4, 3.4, 3.4, 2.4, WHITE).hip(-30, 0, 10.8, 3.4, 3.4, 2.2, TILE, .7, 0)
    return b


def kuan_yin():
    """A small Chinese hall with the white standing figure before it."""
    b = Build()
    b.box(0, 0, -8, 24, 22, 8.4, STONE).box(0, 4.5, .4, 15, 9, 4.8, RED)
    b.place(chinese_roof(16, 10.5, 3.2), (0, 4.5, 5.2))
    b.posts([(x, -1) for x in (-6.5, -2.2, 2.2, 6.5)], .4, 4.8, .5, GOLD).panes(15, 9, .8, 3.4, 4, '#6d1d16', 2.0, '-y', y=4.5)
    b.lathe(0, -6, [(2.6, .4), (2.6, 1.3), (1.9, 1.5), (2.2, 2.2), (1.5, 2.4)], '#e6d9bd', 12)
    b.lathe(0, -6, [(1.35, 2.4), (1.2, 4.6), (1.3, 6.2), (.95, 7.4), (.45, 7.9), (.62, 8.4), (.55, 9.1), (.2, 9.8), (0, 10.1)], '#fbfaf5', 10)
    return b


def mondop():
    """The footprint's square white mondop: four pillars and a tiered spire."""
    b = Build()
    b.box(0, 0, -10, 13, 13, 11, STONE, '#dcd5c6')
    for s in (-1, 1):
        b.rail((-6.2, s * 6.2), (6.2, s * 6.2), 1, 1.2, WHITE, 2, .26).rail((s * 6.2, -6.2), (s * 6.2, 6.2), 1, 1.2, WHITE, 2, .26)
    b.posts([(x, y) for x in (-3.1, 3.1) for y in (-3.1, 3.1)], 1, 5.4, 1.5, WHITE)
    b.box(0, 0, 1, 3.4, 4.6, .8, '#9a8a55')
    b.box(0, 0, 6.2, 8.4, 8.4, 1.0, WHITE)
    size, z = 7.6, 7.2
    for _ in range(5):
        b.hip(0, 0, z, size, size, 1.15, '#efe9da', .45, 0).box(0, 0, z + .5, size * .74, size * .74, .95, WHITE)
        size, z = size * .74, z + 1.35
    b.lathe(0, 0, [(.8, z), (.5, z + 1.4), (.2, z + 3.4), (0, z + 5.4)], GOLD, 8)
    return b


def seated_buddha():
    """Phra Lueang: a great yellow Buddha on a lotus base, one hand to the ground."""
    b, y0, robe = Build(), '#e2bd1c', '#cda715'
    b.box(0, 0, -9, 17, 14, 10.4, '#c9c3b4')
    b.lathe(0, 0, [(7.2, 1.4), (7.6, 2.4), (6.7, 3.6)], '#a59a86', 20)
    legs = Build().lathe(0, 0, [(5.9, 0), (6.4, .8), (5.9, 1.9), (3.4, 2.7), (2.6, 2.8)], y0, 16)
    b.place(legs, (0, -.5, 3.5), scale=(1, .74, 1))
    torso = Build().lathe(0, 0, [(2.7, 0), (2.35, 1.6), (2.75, 3.4), (2.95, 4.5), (1.9, 5.5), (.85, 5.8)], y0, 14)
    b.place(torso, (0, .5, 5.9), scale=(1, .72, 1))
    for s in (-1, 1):
        arm = Build().lathe(0, 0, [(.55, 0), (.85, 2.2), (.9, 4.4), (.5, 5.2)], y0 if s > 0 else robe, 8)
        b.place(arm, (s * 3.2, -.2, 5.4))
        b.lathe(s * 1.3, .3, [(.0, 13.0), (.24, 13.2), (.2, 14.7), (0, 15.0)], y0, 5)
    b.lathe(0, .3, [(.8, 11.5), (.95, 12.2), (1.32, 13.2), (1.36, 14.2), (1.15, 15.0)], y0, 12)
    b.lathe(0, .3, [(1.4, 14.2), (1.25, 15.2), (.7, 15.8), (.55, 16.4), (.2, 17.3), (0, 18.4)], '#b8930f', 12)
    return b


def ubosot(w=24.0, d=11.0, wall=CREAM):
    """A Thai hall: stacked orange roofs, gold finials."""
    b = Build()
    b.box(0, 0, -8, w + 7, d + 7, 9.2, STONE, '#ded6c4').box(0, 0, 1.2, w, d, 5.6, wall)
    b.posts([(x, s * (d / 2 + 1.5)) for x in np.linspace(-w / 2, w / 2, 7) for s in (-1, 1)], 1.2, 4.8, .5, WHITE)
    b.gable(0, 0, 5.6, w + 2, d + 4.4, 2.3, TILE, wall, .5, .08)
    b.gable(0, 0, 7.2, w - 2, d, 4.6, TILE_LIT, '#d3b25a', .6, .10).gable(0, 0, 8.4, w - 9, d * .92, 4.8, TILE, '#d3b25a', .6, .10)
    for e, z in ((w / 2 - 1, 11.8), (w / 2 - 4.5, 13.2)):
        for s in (-1, 1):
            b.add([(s * e, 0, z - .4), (s * (e - .5), 0, z - .4), (s * (e + .9), 0, z + 2.0)], [(0, 1, 2), (2, 1, 0)], GOLD)
    b.panes(w, d, 2.1, 2.8, 6, '#7d2a1c', 1.2, '-y+y').panes(w, d, 1.3, 3.6, 2, '#7d2a1c', 1.6, '+x-x')
    return b


def chedi(colour=WHITE, tip=GOLD):
    """A plain Thai bell chedi."""
    b = Build()
    b.box(0, 0, -7, 9, 9, 8, STONE).box(0, 0, 1, 7, 7, 1.2, colour).box(0, 0, 2.2, 5.8, 5.8, 1.1, colour)
    b.lathe(0, 0, [(2.7, 3.3), (2.6, 4.2), (2.2, 4.4), (2.1, 6.4), (1.5, 7.5), (.8, 7.9)], colour, 14)
    b.box(0, 0, 7.8, 1.5, 1.5, .8, colour)
    b.lathe(0, 0, [(.75, 8.6), (.5, 10.2), (.24, 12.2), (0, 15.2)], tip, 10)
    return b


def royal_temple():
    """Wat Chuthathit: the hall, two smaller red roofs and a gold chedi."""
    b = Build().place(ubosot(), (0, 0, 0))
    b.place(ubosot(15, 8, WHITE), (-3, 19, 0), scale=.8).place(ubosot(15, 8, WHITE), (24, 6, 0), 90, .75)
    return b.place(chedi('#d8b040', '#e8c65a'), (21, 23, 0), scale=1.25)


def cave_temple():
    """Wat Tham Yai Prik: hall and white chedi among trees."""
    return Build().place(ubosot(17, 9, WHITE), (0, 0, 0), scale=.9).place(chedi(), (17, 5, 0), scale=1.15)


def tower():
    """Tha Lang's white tower with its red Chinese pavilion."""
    b = Build()
    b.lathe(0, 0, [(5.2, -6), (5.2, 2.6), (3.4, 3.2), (2.5, 5.0), (2.15, 17.0), (2.6, 18.6), (5.9, 20.4), (6.1, 21.3)], '#f3efe3', 18)
    b.lathe(0, 0, [(6.1, 21.3), (0, 21.32)], '#d9d3c4', 18)
    for a in np.linspace(0, 360, 8, endpoint=False):
        t = math.radians(a)
        b.box(5.4 * math.cos(t), 5.4 * math.sin(t), 21.3, .3, .3, 1.3, RED)
    size, z = 6.4, 21.3
    for k in range(3):
        b.box(0, 0, z, size, size, 2.4, '#e9dcc0').panes(size, size, z + .4, 1.5, 3, '#6d2a20', size * .2)
        b.hip(0, 0, z + 2.3, size, size, 1.2, '#c8392b', 1.3, 0)
        for sx in (-1, 1):
            for sy in (-1, 1):
                e = size / 2 + 1.3
                b.add([(sx * (e - 1.2), sy * (e - 1.2), z + 2.6), (sx * e, sy * (e - .5), z + 2.35), (sx * (e + .7), sy * (e + .7), z + 3.5), (sx * (e - .5), sy * e, z + 2.35)], [(0, 1, 2, 3), (3, 2, 1, 0)], '#c8392b')
        size, z = size * .72, z + 3.1
    return b.lathe(0, 0, [(.35, z - .6), (.16, z + 1.4), (0, z + 2.6)], GOLD, 6)


def hospital():
    """Four white floors and the green cross."""
    b = Build()
    b.box(0, 0, -3, 44, 15, 17, '#efece3', '#c8c4b8').box(12, 1, 14, 11, 10, 4.6, '#ead9cf')
    for z in (1.6, 5.0, 8.4, 11.4):
        b.panes(44, 15, z, 1.6, 9, GLASS, 3.0)
    b.box(-6, -9.5, 0, 14, 5, 4.4, '#7fc7b4', '#4aa58e').pane(12, -4.0, 15.2, .9, 2.8, '#2f9e63', out=.1).pane(12, -4.0, 16.15, 2.8, .9, '#2f9e63', out=.12)
    return b


def museum():
    """Cholatassathan: a modern white hall with a sea-blue drum."""
    b, blue = Build(), '#2f86ad'
    b.box(0, 0, -5, 34, 22, 5.4, STONE).box(4, 1, .4, 24, 16, 7.2, WHITE, '#d9d6cc')
    b.lathe(-9, -2, [(8, .4), (8, 9.2)], WHITE, 22).lathe(-9, -2, [(8.5, 9.2), (8.5, 10.0), (0, 11.4)], blue, 22)
    b.lathe(-9, -2, [(8.06, 3.4), (8.06, 6.6)], GLASS, 22)
    b.panes(24, 16, 1.6, 4.4, 6, GLASS, 2.7, x=4, y=1).box(6, -10, 4.4, 14, 5, .5, blue)
    b.posts([(0, -12), (12, -12)], .4, 4, .5, WHITE)
    return b


def pass_pavilion():
    """Chong Khao Khat: the open white throne hall and its balustrade."""
    b = Build()
    b.box(0, 0, -9, 13, 13, 9.8, STONE, '#ded6c4')
    b.posts([(x, y) for x in (-3.6, 0, 3.6) for y in (-3.6, 3.6)], .8, 4.4, .5, WHITE)
    b.box(0, 0, 5.1, 8.6, 8.6, .5, WHITE).hip(0, 0, 5.6, 8.4, 8.4, 2.2, '#dfe3e2', .8, 0)
    b.box(0, 0, 6.9, 3.6, 3.6, 1.3, WHITE).hip(0, 0, 8.2, 3.6, 3.6, 1.8, '#dfe3e2', .6, 0)
    b.lathe(0, 0, [(.2, 9.8), (0, 12)], GOLD, 6)
    for s in (-1, 1):
        b.rail((-6.2, s * 6.2), (6.2, s * 6.2), .8, 1.2, WHITE, 2, .26)
    return b


def cottage(wall='#f1ede2', roof='#a3372c'):
    b = Build()
    b.box(0, 0, -4, 14, 10, 4.5, STONE).box(1, 1, .5, 10, 7, 6.2, wall)
    b.gable(1, 1, 6.7, 10, 7, 2.7, roof, wall, .8)
    b.box(-3, -4.2, 3.6, 9, 4.2, .3, WHITE).posts([(-7, -6), (1, -6)], .5, 3.2, .35, WHITE)
    b.rail((-7.4, -6.2), (1.4, -6.2), 3.9, 1.0, '#a3372c', 2.2, .18)
    return b.panes(10, 7, 1.2, 1.9, 3, GLASS, 1.3, x=1, y=1).panes(10, 7, 4.4, 1.6, 3, GLASS, 1.3, x=1, y=1)


def shop(k):
    """A shophouse with its awning out."""
    roofs, walls, cloth = ('#8d959a', TILE, '#4c7f9e', '#9b4a35'), ('#efe5cf', '#dfe6e3', '#f0d9a8', '#e6cfc2'), ('#c8392b', '#2f86ad', '#d9a62e', '#3f8f5f')
    b = Build().box(0, 0, -3, 7, 9, 9.4, walls[k % 4]).gable(0, 0, 6.4, 7, 9, 1.9, roofs[k % 4], walls[k % 4], .5)
    b.add([(-3.5, -4.5, 3.4), (3.5, -4.5, 3.4), (3.5, -7.2, 2.6), (-3.5, -7.2, 2.6)], [(3, 2, 1, 0), (0, 1, 2, 3)], cloth[(k * 3 + 1) % 4])
    return b.pane(0, -4.5, .1, 5.6, 2.7, '#4a3b30').panes(7, 9, 4.0, 1.4, 2, GLASS, 1.5, '-y')


def beach_set(rng):
    """Umbrellas and beds: what makes a strip of sand read as a beach."""
    b, cloth = Build(), ('#e8503a', '#f4c13d', '#3c8fc4', '#f4f1e8')
    for i in range(12):
        x, y = (i - 5.5) * 5.4, rng.uniform(-1.6, 1.6)
        b.box(x, y, 0, .16, .16, 2.4, WHITE).lathe(x, y, [(2.0, 2.1), (0, 2.9)], cloth[i % 4], 8)
        b.box(x + 1.1, y - 1.2, 0, .8, 2.0, .45, '#e9dcc0')
    return b


def ferry(hull='#b5442c', stripe='#1f6b58'):
    """The island's wooden passenger boat."""
    b, L, W = Build(), 15.0, 4.2
    deck = [(-L / 2, -W * .42), (L * .22, -W / 2), (L * .5, 0), (L * .22, W / 2), (-L / 2, W * .42)]
    low = [(x * .9, y * .7, -.6) for x, y in deck]
    v = low + [(x, y, 1.5 + (.9 if x > L * .4 else 0)) for x, y in deck]
    b.add(v, [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], hull).add(v[5:], [(0, 1, 2, 3, 4)], '#c9a878')
    b.box(-1.5, 0, 1.5, 9, 3.2, .7, stripe).posts([(x, y) for x in (-5.8, -1.5, 2.8) for y in (-1.5, 1.5)], 1.5, 2.6, .18, WHITE)
    return b.box(-1.5, 0, 4.1, 10, 3.9, .28, '#2f5f7d')


def cargo():
    """One of the bulk carriers that always lie at anchor off Ko Sichang."""
    b, L, W = Build(), 120.0, 20.0
    deck = [(-L / 2, -W / 2), (L * .36, -W / 2), (L / 2, 0), (L * .36, W / 2), (-L / 2, W / 2)]
    v = [(x * .97, y * .9, -1) for x, y in deck] + [(x, y, 7) for x, y in deck]
    b.add(v, [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], '#7d2f26').add(v[5:], [(0, 1, 2, 3, 4)], '#8d5a45')
    for x in np.linspace(-26, 38, 5):
        b.box(x, 0, 7, 10, 13, 1.8, '#4f6f63')
    return b.box(-48, 0, 7, 14, 17, 13, WHITE, '#d9d6cc').panes(14, 17, 16, 1.6, 6, GLASS, 1.6, x=-48).box(-53, 0, 20, 4, 5, 6, '#3c5f8d')
