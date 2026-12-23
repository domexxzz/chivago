"""
Turn heavy pictures into WebP, which holds the same drawing in about a tenth.

    python scripts/lighten-pictures.py apps/mobile/assets/some-hero.png
    python scripts/lighten-pictures.py --longest 768 apps/mobile/assets/some-badge.png

Writes `some-hero.webp` beside each file and removes the original, so it only
takes a picture git already has as it stands. The import in the code has to
follow the new name by hand.

--longest is for a picture that is only ever drawn small: three times its
size on the page is all a phone can show. Without it no pixel is dropped.
"""

import argparse
import subprocess
from pathlib import Path

from PIL import Image, ImageOps

# Judged by eye on the mascots' fur, the medals and the painted seas, zoomed in
# beside the originals. 92 weighed a quarter more and looked the same.
QUALITY = 86


def committed(picture: Path) -> bool:
    """Whether git can give this exact file back once it is gone."""
    asked = ["git", "-C", str(picture.resolve().parent)]
    known = subprocess.run([*asked, "ls-files", "--error-unmatch", picture.name], capture_output=True)
    same = subprocess.run([*asked, "diff", "--quiet", "HEAD", "--", picture.name], capture_output=True)
    return known.returncode == 0 and same.returncode == 0


parser = argparse.ArgumentParser()
parser.add_argument("--longest", type=int, help="longest side, in pixels")
parser.add_argument("pictures", nargs="+", type=Path)
args = parser.parse_args()

for source in args.pictures:
    target = source.with_suffix(".webp")
    if target == source or target.exists():
        raise SystemExit(f"{target} is already there")
    if not committed(source):
        raise SystemExit(f"{source} is not committed as it stands, and this removes it")
    with Image.open(source) as opened:
        has_alpha = "A" in opened.getbands() or "transparency" in opened.info
        # WebP is saved without the tag that says which way up a photo goes.
        picture = ImageOps.exif_transpose(opened).convert("RGBA" if has_alpha else "RGB")
    if args.longest and max(picture.size) > args.longest:
        picture.thumbnail((args.longest, args.longest), Image.Resampling.LANCZOS)
    picture.save(target, "WEBP", quality=QUALITY, method=6)
    before, after = source.stat().st_size, target.stat().st_size
    if after >= before:
        target.unlink()
        print(f"{source.name}: left alone, WebP would be {after // 1024} KB against {before // 1024} KB")
        continue
    source.unlink()
    print(f"{target.name}: {before // 1024} KB -> {after // 1024} KB, {picture.width}x{picture.height}")
