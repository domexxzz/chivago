"""Pictures printed on things in the room: the cloth, the plate, the ticket, the carved panel's outline.

    python scripts/changchang-room/paint.py <build dir>

All of them are drawn here. Nothing is downloaded, and none carries words a reader would have to translate.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

INK = dict(deep=(28, 74, 160), blue=(46, 104, 196), pale=(150, 200, 236), white=(250, 250, 246), coral=(242, 112, 62), sun=(250, 188, 84), leaf=(70, 140, 92))


def canvas(w, h, colour):
    return np.full((h, w, 3), colour, np.uint8)


def flower(a, x, y, r, turn, petal, heart):
    """Five petals, printed again over each edge so the cloth repeats."""
    h, w = a.shape[:2]
    for ox in (-w, 0, w):
        for oy in (-h, 0, h):
            for k in range(5):
                t = turn + k * 2 * np.pi / 5
                c = (int(x + ox + np.cos(t) * r * .62), int(y + oy + np.sin(t) * r * .62))
                cv2.ellipse(a, c, (int(r * .5), int(r * .36)), np.degrees(t), 0, 360, petal, -1, cv2.LINE_AA)
            cv2.circle(a, (int(x + ox), int(y + oy)), max(2, int(r * .2)), heart, -1, cv2.LINE_AA)


def cloth(size=1024):
    """ChangChang's own print: white flowers and rolling waves on sea blue."""
    rng = np.random.default_rng(7)
    a = canvas(size, size, INK['blue'])
    x = np.arange(size)
    for row, colour in ((.30, 'deep'), (.80, 'deep')):
        for k, ink in enumerate((colour, 'pale', 'white', colour)):
            y = size * row + k * 17 + 26 * np.sin(x / size * 2 * np.pi * 4 + k * .35)
            cv2.polylines(a, [np.stack([x, y], 1).astype(np.int32)], False, INK[ink], (30, 11, 5, 9)[k], cv2.LINE_AA)
    placed = []
    while len(placed) < 26:
        p, r = rng.uniform(0, size, 2), rng.uniform(26, 58)
        gap = lambda q: np.hypot(*(np.abs((p - q[0] + size / 2) % size - size / 2)))
        if all(gap(q) > (r + q[1]) * 1.02 for q in placed):
            placed.append((p, r))
    for (px, py), r in placed:
        flower(a, px, py, r, rng.uniform(0, 6), INK['white'], INK['sun'])
    return a


def plate(size=768):
    """A glazed plate from above: a rim of waves and one fish."""
    a = canvas(size, size, (246, 247, 242))
    c, y, x = size // 2, *np.mgrid[0:size, 0:size]
    r, t = np.hypot(x - c, y - c) / c, np.arctan2(y - c, x - c)
    a[(r > .93)] = INK['deep']
    wave = .80 + .035 * np.sin(t * 22)
    a[np.abs(r - wave) < .018] = INK['blue']
    a[np.abs(r - wave + .06) < .009] = INK['pale']
    body = np.array([[c - 170 + 150 * (1 - np.cos(k)), c + 92 * np.sin(k) * (1 - .22 * np.cos(k))] for k in np.linspace(0, 2 * np.pi, 80)], np.int32)
    cv2.fillPoly(a, [np.array([[c + 90, c], [c + 210, c - 96], [c + 176, c], [c + 210, c + 96]], np.int32)], INK['coral'], cv2.LINE_AA)
    cv2.fillPoly(a, [body], INK['coral'], cv2.LINE_AA)
    for k in range(4):
        cv2.ellipse(a, (c - 40 + k * 44, c), (26, 52), 0, 100, 260, INK['sun'], 7, cv2.LINE_AA)
    cv2.circle(a, (c - 112, c - 20), 15, (30, 40, 60), -1, cv2.LINE_AA)
    return a


def ticket(w=768, h=430):
    """A boat ticket's stub: a boat on a wave, and the holes it tears along."""
    a = canvas(w, h, (252, 226, 170))
    cv2.rectangle(a, (18, 18), (w - 18, h - 18), INK['deep'], 6)
    hull = np.array([[120, 250], [450, 250], [404, 322], [170, 322]], np.int32)
    cv2.fillPoly(a, [hull], INK['deep'], cv2.LINE_AA)
    cv2.rectangle(a, (200, 196), (350, 250), INK['white'], -1)
    for k in range(3):
        cv2.rectangle(a, (214 + k * 46, 210), (244 + k * 46, 236), INK['blue'], -1)
    cv2.rectangle(a, (190, 176), (362, 198), INK['coral'], -1)
    x = np.arange(80, 500)
    cv2.polylines(a, [np.stack([x, 342 + 10 * np.sin(x / 17)], 1).astype(np.int32)], False, INK['blue'], 9, cv2.LINE_AA)
    for y in range(34, h - 24, 26):
        cv2.circle(a, (560, y), 6, (120, 90, 50), -1, cv2.LINE_AA)
    cv2.circle(a, (660, h // 2), 62, INK['coral'], 9, cv2.LINE_AA)
    cv2.circle(a, (660, h // 2), 40, INK['coral'], 5, cv2.LINE_AA)
    return a


def carved(cells=6, cell=260, h=236):
    """The fretwork over the window, as outlines: the wooden lace of the island's old seaside pavilions."""
    a = np.zeros((h, cell * cells), np.uint8)
    cv2.rectangle(a, (0, 0), (a.shape[1], 24), 255, -1)
    cv2.rectangle(a, (0, h - 24), (a.shape[1], h), 255, -1)
    for k in range(cells + 1):
        x = k * cell
        cv2.rectangle(a, (x - 10, 0), (x + 10, h), 255, -1)
    for k in range(cells):
        x, y = k * cell + cell // 2, h // 2
        cv2.ellipse(a, (x, y), (30, 76), 0, 0, 360, 255, -1)
        cv2.ellipse(a, (x, y), (13, 46), 0, 0, 360, 0, -1)
        for s in (-1, 1):
            for up in (-1, 1):
                cv2.ellipse(a, (x + s * 64, y + up * 44), (42, 38), 0, 0, 360, 255, 15)
                cv2.circle(a, (x + s * 64, y + up * 44), 14, 255, -1)
                cv2.line(a, (x + s * 64, y + up * 44), (x + s * 98, y + up * 20), 255, 12)
            cv2.circle(a, (x + s * 104, y), 20, 255, -1)
            cv2.line(a, (x + s * 20, y), (x + s * 104, y), 255, 13)
    found, _ = cv2.findContours(a, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    lines = [cv2.approxPolyDP(c, 1.1, True)[:, 0].tolist() for c in found if cv2.contourArea(c) > 30]
    return dict(width=a.shape[1], height=h, outlines=lines)


def main():
    build = Path(sys.argv[1])
    build.mkdir(parents=True, exist_ok=True)
    for name, art in (('cloth', cloth()), ('plate', plate()), ('ticket', ticket())):
        cv2.imwrite(str(build / f'{name}.png'), art[:, :, ::-1])
    (build / 'carved.json').write_text(json.dumps(carved()))


if __name__ == '__main__':
    main()
