"""Turns the developed pictures into what the phone downloads, and the numbers the app builds the room from.

    python scripts/changchang-room/pack.py <build dir> <public room dir> <room-numbers.ts>
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

VERSION = 'v1'
QUALITY = dict(shell=86, cushion=86, sea=84, near=84, front=84, nest=82, egg=88, rim=84)
CELLS = dict(shell=(72, 72), cushion=(20, 20), near=(48, 48), front=(56, 56), nest=(36, 28), egg=(28, 28), rim=(28, 14))
FAR = 50.0                 # farther than any wall: nothing was hit


def app(p):
    """Blender's x, y, z to the app's x, up, toward the viewer."""
    return [round(float(p[0]), 5), round(float(p[2]), 5), round(float(-p[1]), 5)]


def bled(a):
    """Colour carried out past each edge, so a phone blending two pixels never blends in black."""
    solid = a[:, :, 3] > 8
    near = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    rgb = a[:, :, :3][near[0], near[1]]
    return np.dstack([rgb, a[:, :, 3]])


def box_of(alpha, room=6):
    ys, xs = np.nonzero(alpha > 4)
    h, w = alpha.shape
    return max(0, xs.min() - room), max(0, ys.min() - room), min(w, xs.max() + room + 1), min(h, ys.max() + room + 1)


def shade_let_go(a):
    """A keepsake's shadow leaves the picture before the thing does: faded out, or its end would be a straight cut."""
    h, w = a.shape[:2]
    x, y = np.arange(w) / w, np.arange(h)[:, None] / h
    fade = np.clip((1 - x) / .20, 0, 1) * np.clip(x / .06, 0, 1) * np.clip(y / .10, 0, 1)
    cover = a[:, :, 3].astype(float)
    thin = np.clip((250 - nd.maximum_filter(cover, 3)) / 40, 0, 1)
    return np.dstack([a[:, :, :3], np.uint8(np.round(cover * (1 - thin * (1 - fade ** 1.5))))])


def held_whole(z, tall, wide):
    """Every corner of the grid next to something nearer moves up to it.

    Between two corners the picture is stretched like rubber. Without this the stretch fell on the edge of the
    nearer thing, and it tore as the eye moved; now it falls beside it, where there is nothing to tear.
    """
    reach = (2 * tall + 1, 2 * wide + 1)
    nearest = nd.minimum_filter(z, reach)
    calm = (4 * tall + 1, 4 * wide + 1)
    slope = nd.uniform_filter(np.minimum(np.abs(np.gradient(z, axis=0)), .01), calm) * tall
    slope += nd.uniform_filter(np.minimum(np.abs(np.gradient(z, axis=1)), .01), calm) * wide
    return np.where(z - nearest > 2 * slope + .05, nearest, z)


def depths(z, alpha, cells):
    """How far away the layer is at each corner of a grid laid over it. Nothing there is nothing stored."""
    cols, rows = cells
    h, w = z.shape
    held = (alpha > 24) & (z < FAR)
    index = nd.distance_transform_edt(~held, return_distances=False, return_indices=True)
    whole = nd.median_filter(z[index[0], index[1]], 5)
    ys, xs = np.linspace(0, h - 1, rows + 1).round().astype(int), np.linspace(0, w - 1, cols + 1).round().astype(int)
    tall, wide = int(h / rows) + 2, int(w / cols) + 2
    grid = held_whole(whole, tall, wide)[np.ix_(ys, xs)]
    close = nd.maximum_filter((alpha > 4).astype(np.uint8), (2 * tall + 1, 2 * wide + 1))[np.ix_(ys, xs)] > 0
    near, far = float(grid[close].min()), float(grid[close].max())
    steps = np.where(close, 1 + np.round((grid - near) / max(far - near, 1e-6) * 254), 0).astype(np.uint8)
    return dict(cols=cols, rows=rows, near=round(near, 4), far=round(far, 4), steps=base64.b64encode(steps.tobytes()).decode())


def webp(image, path, quality):
    image.save(path, 'WEBP', quality=quality, method=6, alpha_quality=90, exact=True)
    print(f'{path.name}: {path.stat().st_size // 1024} KB, {image.size[0]}x{image.size[1]}')


def layer(build, out, name, frame):
    """Crops a layer to what is in it, and says where in the frame that was."""
    a = np.asarray(Image.open(build / f'{name}.png').convert('RGBA'))
    z = np.load(build / f'{name}-z.npy')
    x0, y0, x1, y1 = box_of(a[:, :, 3])
    h, w = a.shape[:2]
    left, right, low, high = frame
    a, z = bled(a[y0:y1, x0:x1]), z[y0:y1, x0:x1]
    webp(Image.fromarray(a), out / f'{name}-{VERSION}.webp', QUALITY[name])
    at = [left + x0 / w * (right - left), left + x1 / w * (right - left), high - y1 / h * (high - low), high - y0 / h * (high - low)]
    return dict(frame=[round(float(q), 5) for q in at], depth=depths(z, a[:, :, 3], CELLS[name]))


def light_file(build, out):
    """How much of the walls' light is sun, how the sun arrives through the leaves, and the room as ChangChang sees it."""
    sunlit = Image.open(build / 'sunlit.png').convert('RGB').resize((640, 640), Image.LANCZOS)
    dapple = Image.open(build / 'dapple.png').convert('L')
    soft = Image.fromarray(np.uint8(nd.gaussian_filter(np.asarray(dapple, float), 1.1)))
    webp(soft, out / f'dapple-{VERSION}.webp', 78)
    webp(sunlit, out / f'sunlit-{VERSION}.webp', 72)
    # Blender's picture has the back wall in the middle; three looks for it a quarter of the way in.
    around = np.asarray(Image.open(build / 'around.png').convert('RGB'))
    webp(Image.fromarray(np.roll(around, -around.shape[1] // 4, 1)), out / f'around-{VERSION}.webp', 90)


def main():
    build, out, numbers = map(Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    said = {k: json.loads((build / f'{k}.json').read_text()) for k in ('layers', 'egg', 'keepsakes', 'light', 'developed')}
    room = said['layers']
    layers = {n: layer(build, out, n, room['spread']) for n in ('shell', 'cushion', 'near', 'front')}
    layers |= {n: layer(build, out, n, said['egg']['frame']) for n in ('nest', 'egg', 'rim')}
    webp(Image.open(build / 'sea.png').convert('RGB').resize((864, 702), Image.LANCZOS), out / f'sea-{VERSION}.webp', QUALITY['sea'])
    for path in sorted(build.glob('keepsake-*.png')):
        a = np.asarray(Image.open(path).convert('RGBA'))
        webp(Image.fromarray(shade_let_go(bled(a))).resize((232, round(232 * a.shape[0] / a.shape[1])), Image.LANCZOS), out / f'{path.stem}-{VERSION}.webp', 84)
    light_file(build, out)
    sea, eye, sun = room['outlook'], room['view']['eye'], said['light']
    z0 = sea['horizon'] - .40 * sea['tall']
    facts = dict(
        version=VERSION, eye=app(eye), frame=room['view']['frame'], spread=[round(q, 5) for q in room['spread']], stand=app(room['stand']),
        slots=[app(s) for s in room['slots']], keepsake=said['keepsakes'], back=-room['back'], left=room['left'], right=room['right'], window=room['window'],
        sea=dict(left=sea['centre'][0] - sea['wide'] / 2, right=sea['centre'][0] + sea['wide'] / 2, low=z0, high=z0 + sea['tall'], z=-sea['centre'][1], waterline=.40),
        layers=layers,
        light=dict(brightest=said['developed']['brightest'], strength=room['sun']['strength'], colour=room['sun']['colour'], exposure=round(2 ** room['exposure'], 4),
                   way=app(sun['way']), right=app(sun['right']), up=app(sun['up']), centre=app(sun['centre']), size=sun['size']),
    )
    numbers.write_text('/** Written by `scripts/changchang-room/pack.py` from the Blender room. Run it again rather than editing this. */\n\n'
                       f'export const ROOM = {json.dumps(facts, indent=1)} as const;\n', encoding='utf-8', newline='\n')
    print('all', sum(p.stat().st_size for p in out.glob('*.webp')) // 1024, 'KB; numbers', numbers.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
