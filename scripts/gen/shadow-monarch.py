"""The Shadow Monarch background (lib/living-art.js), from the picture Rene sent.

    python scripts/gen/shadow-monarch.py <source picture>

Writes the card-shaped picture to img/loading-screens/shadow-monarch.webp and the layers its effects use to
img/cosmetics/: -sky (alpha: where the sky shows, so clouds and stars pass behind the figure), -glow (the
picture's own purple light, pulsed over it) and -cloud (a cloud bank that tiles sideways).
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2] / "public" / "img"
W, H, HEAD = 728, 1019, 36  # 5:7; HEAD rows of sky added over the hair, which touched the top edge


def blur(a, r):
    return np.asarray(Image.fromarray(a.astype("uint8")).filter(ImageFilter.GaussianBlur(r))).astype(float)


def picture(src):
    im = np.asarray(Image.open(src).convert("RGB").crop((0, 0, W, H - HEAD)))
    # The sky is one flat tone up there: each side's top rows, carried up and joined across the hair.
    row = im[:6].mean(0)
    x = np.arange(W)
    far = (x < 300) | (x > 440)
    row = np.stack([np.interp(x, x[far], row[far, c]) for c in range(3)], 1)
    k = np.ones(61) / 61
    row = np.stack([np.convolve(np.pad(row[:, c], 30, "edge"), k, "valid") for c in range(3)], 1)
    noise = np.random.default_rng(3).normal(0, 1.2, (HEAD, W, 1))
    return np.vstack([np.clip(row[None] + noise, 0, 255).astype("uint8"), im])


def sky_alpha(im):
    a = blur(im, 1)
    lum, chroma = a @ [.3, .59, .11], a.max(2) - a.min(2)
    sky = (lum > 38) & (lum < 185) & (chroma < 62)
    # Thin leaks (a bolt crossing an arm) close before the sky is filled in from the edges.
    s = Image.fromarray((sky * 255).astype("uint8")).filter(ImageFilter.MinFilter(7))
    sky = np.asarray(s) > 0
    seen, q = np.zeros_like(sky), deque()
    for y, x in [(y, x) for y in range(H) for x in (0, W - 1)] + [(0, x) for x in range(W)]:
        if sky[y, x] and not seen[y, x]:
            seen[y, x] = True
            q.append((y, x))
    while q:
        y, x = q.popleft()
        for Y, X in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= Y < H and 0 <= X < W and sky[Y, X] and not seen[Y, X]:
                seen[Y, X] = True
                q.append((Y, X))
    m = Image.fromarray((seen * 255).astype("uint8")).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(5))
    return blur(np.asarray(m), 3)


def glow(im):
    a = im.astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    purple = np.clip((b - g - 45) / 70, 0, 1) * np.clip((b - 120) / 90, 0, 1)
    core = np.clip((np.minimum(r, b) - 190) / 50, 0, 1) * np.clip((b - g + 12) / 24, 0, 1)
    v = np.maximum(purple, core) * 255
    return np.clip(blur(v, 1.2) * .75 + blur(v, 9) * .7, 0, 255)


def cloud(w=1024, h=512):
    """A soft cloud bank from 1/f noise, which wraps left to right by construction; it thins out above and below."""
    fy, fx = np.meshgrid(np.fft.fftfreq(h) * h, np.fft.fftfreq(w) * w * .5, indexing="ij")
    f = np.hypot(fy, fx * 1.9)  # wider than tall
    spec = np.fft.fft2(np.random.default_rng(21).normal(size=(h, w))) / np.maximum(f, 2.2) ** 1.95
    spec[0, 0] = 0
    v = np.fft.ifft2(spec).real
    lo, hi = np.percentile(v, (35, 99))
    v = np.clip((v - lo) / (hi - lo), 0, 1)
    v = v * v * (3 - 2 * v)
    t = np.linspace(0, 1, h)[:, None]
    ease = lambda u: np.clip(u, 0, 1) ** 2 * (3 - 2 * np.clip(u, 0, 1))
    return v * ease(t / .4) * ease((1 - t) / .35) * 235


def alpha_image(alpha, rgb):
    out = np.zeros((*alpha.shape, 4), "uint8")
    out[..., :3], out[..., 3] = rgb, np.clip(alpha, 0, 255)
    return Image.fromarray(out)


if __name__ == "__main__":
    im = picture(sys.argv[1])
    Image.fromarray(im).save(ROOT / "loading-screens" / "shadow-monarch.webp", quality=88, method=6)
    fx = ROOT / "cosmetics"
    half = (W // 2, H // 2)
    alpha_image(sky_alpha(im), (255, 255, 255)).resize(half, Image.LANCZOS).save(fx / "shadow-monarch-sky.webp", quality=60, method=6)
    alpha_image(glow(im), (214, 150, 255)).resize(half, Image.LANCZOS).save(fx / "shadow-monarch-glow.webp", quality=50, method=6)
    alpha_image(cloud(), (206, 190, 232)).resize((640, 320), Image.LANCZOS).save(fx / "shadow-monarch-cloud.webp", quality=50, method=6)
