"""From light to pictures: the same film for every layer, and the pictures the phone lights ChangChang with.

    blender -b -P scripts/changchang-room/develop.py -- <build dir>
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np
import OpenImageIO as oiio
import PyOpenColorIO as ocio

sys.path.insert(0, str(Path(__file__).parent))
from light import EXPOSURE  # noqa: E402

VEIL = .06                  # shade too faint to be one thing's shadow: the whole wall a hair darker
BRIGHTEST = 2.0             # the open window is 1.3; only the bulb is over this
SHELF_WALL = (.36, .92, .62, 1.30)  # left, right, low, high
LUMA = np.array([.2126, .7152, .0722])


def read(path):
    """(picture as premultiplied light, distance or None)."""
    f, out = oiio.ImageInput.open(str(path)), {}
    part = 0
    while f.seek_subimage(part, 0):
        s = f.spec()
        a = f.read_image(part, 0, 0, s.nchannels, 'float')
        for k, name in enumerate(s.channelnames):
            out[name.split('ViewLayer.')[-1] if 'ViewLayer.' in name else f'{s.getattribute("name")}.{name}'.split('ViewLayer.')[-1]] = a[:, :, k]
        part += 1
    f.close()
    pick = lambda end: next(v for k, v in out.items() if k.endswith(end))
    depth = [v for k, v in out.items() if 'Depth' in k]
    return np.stack([pick(f'Combined.{c}') for c in 'RGBA'], -1), depth[0] if depth else None


def film():
    """Blender's own AgX, so a layer looks exactly as it did in the room's one picture."""
    where = Path(bpy.utils.system_resource('DATAFILES')) / 'colormanagement' / 'config.ocio'
    config = ocio.Config.CreateFromFile(str(where))
    group = ocio.GroupTransform()
    group.appendTransform(ocio.ExposureContrastTransform(exposure=EXPOSURE, style=ocio.EXPOSURE_CONTRAST_LINEAR))
    look = ocio.LookTransform(src='Linear Rec.709', dst='Linear Rec.709', looks='AgX - Medium High Contrast')
    group.appendTransform(look)
    group.appendTransform(ocio.DisplayViewTransform(src='Linear Rec.709', display='sRGB', view='AgX'))
    cpu = config.getProcessor(group).getDefaultCPUProcessor()

    def develop(light):
        flat = np.ascontiguousarray(np.maximum(light, 0).reshape(-1, 3).astype(np.float32))
        cpu.applyRGB(flat)
        return np.clip(flat.reshape(light.shape), 0, 1)
    return develop


def straight(rgba):
    a = rgba[:, :, 3:]
    return np.where(a > 1e-4, rgba[:, :, :3] / np.maximum(a, 1e-4), 0), np.clip(a, 0, 1)


def save(path, a):
    a = np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
    s = oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], 'uint8')
    s.attribute('oiio:UnassociatedAlpha', 1)
    f = oiio.ImageOutput.create(str(path))
    f.open(str(path), s)
    f.write_image(np.ascontiguousarray(a))
    f.close()


def behind(full, frame, spread, shape):
    """The part of the walls that a smaller picture was taken in front of."""
    h, w = shape
    left, right, low, high = spread
    x = (frame[0] + (np.arange(w) + .5) / w * (frame[1] - frame[0]) - left) / (right - left) * full.shape[1] - .5
    y = (high - (frame[3] - (np.arange(h) + .5) / h * (frame[3] - frame[2]))) / (high - low) * full.shape[0] - .5
    x, y = np.clip(x, 0, full.shape[1] - 1.001), np.clip(y, 0, full.shape[0] - 1.001)
    i, j = y.astype(int), x.astype(int)
    v, u = (y - i)[:, None, None], (x - j)[None, :, None]
    row = lambda k: full[k][:, j] * (1 - u) + full[k][:, j + 1] * u
    return row(i) * (1 - v) + row(i + 1) * v


def with_shade(rgba, a, back, develop):
    """A thing and the shade it throws, as one picture to lay over `back`.

    Taking light away and then developing is not the same as developing and laying black on top: that turned a
    coral cushion black. So both are developed, and the picture is whatever makes the one into the other.
    """
    light = rgba[:, :, :3] * np.where(rgba[:, :, 3:] > 1e-4, a / np.maximum(rgba[:, :, 3:], 1e-4), 0)
    before, after = develop(back), develop(light + back * (1 - a))
    least = np.clip((1 - after / np.maximum(before, .004)).max(-1, keepdims=True), 0, 1)
    solid = np.clip(((light @ LUMA)[:, :, None] / np.maximum(a, 1e-3) - .004) / .012, 0, 1)
    cover = np.maximum(least, solid * a)
    colour = np.clip(after - before * (1 - cover), 0, None)
    return np.concatenate([np.where(cover > .002, colour / np.maximum(cover, .002), 0), cover], -1)


def surroundings(rgba):
    """The room round ChangChang, dark enough to fit in an ordinary picture. The app multiplies it back."""
    c = np.clip(rgba[:, :, :3] / BRIGHTEST, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def main():
    build = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
    develop = film()
    said = json.loads((build / 'layers.json').read_text())
    nest = json.loads((build / 'egg.json').read_text())['frame']
    walls, cushion = read(build / 'shell.exr')[0], read(build / 'cushion.exr')[0]
    full, seen = straight(cushion + walls * (1 - cushion[:, :, 3:]))
    palm = straight(read(build / 'front.exr')[0])[1]
    # What the keepsakes stand in front of. One colour for all nine places: the wall there is one wall.
    wall = np.median(behind(full, SHELF_WALL, said['spread'], (60, 60)).reshape(-1, 3), 0)
    for path in sorted(build.glob('*.exr')):
        if path.stem in ('sunshine', 'around', 'dapple'):
            continue
        rgba, depth = read(path)
        light, a = straight(rgba)
        if path.stem == 'nest' or path.stem.startswith('keepsake'):
            veiled = np.clip((a - VEIL) / (1 - VEIL), 0, 1)
            back = behind(full, nest, said['spread'], a.shape[:2]) if path.stem == 'nest' else np.broadcast_to(wall, light.shape)
            shown = with_shade(rgba, veiled, back, develop)
            if path.stem == 'nest':
                # The palm is laid down first, and the nest is nowhere near it: no shade on what the palm covers.
                shown[:, :, 3:] *= 1 - behind(palm, nest, said['spread'], a.shape[:2])
            save(build / f'{path.stem}.png', shown)
        else:
            save(build / f'{path.stem}.png', np.concatenate([develop(light), a], -1))
        if depth is not None:
            np.save(build / f'{path.stem}-z.npy', depth)
    sun = straight(read(build / 'sunshine.exr')[0])[0]
    lit, shaded = develop(full), develop(np.maximum(full - sun, full * .04))
    taken = np.clip(1 - shaded / np.maximum(lit, .02), 0, 1) * (seen > .5)
    save(build / 'sunlit.png', taken)
    dapple = 1 - np.clip(read(build / 'dapple.exr')[0][:, :, 3], 0, 1)
    save(build / 'dapple.png', np.repeat(dapple[:, :, None], 3, -1))
    save(build / 'around.png', surroundings(read(build / 'around.exr')[0]))
    (build / 'developed.json').write_text(json.dumps(dict(brightest=BRIGHTEST)))
    print('sunlit', round(float(taken.mean()), 3))


main()
