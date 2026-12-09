"""
Compares every out/web-<name>.png with out/unity-<name>.png (needs numpy and Pillow).

The shader panels hold raw values, so they are expected to match to the last bit or close to it.
The lit showcase renders also carry each engine's lighting, and are expected to be close.
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).parent / "out"


def load(path):
    return np.asarray(Image.open(path).convert("RGB")).astype(int)


panels = {"pixels": 0, "differ": 0, "max": 0}
print(f"{'image':36} {'mean':>7} {'max':>4} {'identical %':>12} {'within 4 %':>11}")
for web in sorted(OUT.glob("web-*.png")):
    unity = OUT / web.name.replace("web-", "unity-", 1)
    if not unity.exists():
        print(f"{web.stem[4:]:36} no Unity image")
        continue
    a, b = load(web), load(unity)
    if a.shape != b.shape:
        print(f"{web.stem[4:]:36} sizes differ: {a.shape[1]}x{a.shape[0]} and {b.shape[1]}x{b.shape[0]}")
        continue
    difference = np.abs(a - b)
    worst = difference.max(axis=2)
    print(
        f"{web.stem[4:]:36} {difference.mean():7.4f} {worst.max():4d} "
        f"{(worst == 0).mean() * 100:12.4f} {(worst <= 4).mean() * 100:11.2f}"
    )
    if "showcase" not in web.name:
        panels["pixels"] += worst.size
        panels["differ"] += int((worst > 0).sum())
        panels["max"] = max(panels["max"], int(worst.max()))

if panels["pixels"]:
    share = panels["differ"] / panels["pixels"] * 100
    print(
        f"\nshader panels: {panels['pixels']} pixels, {panels['differ']} differ ({share:.4f}%), "
        f"largest difference {panels['max']}/255"
    )
