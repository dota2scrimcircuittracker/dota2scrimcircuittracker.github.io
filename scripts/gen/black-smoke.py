# The Black Smoke finish's two tiles: the Wrapped opening's smoke (wrapped-smoke.py) with a pale haze round
# each wisp, so the black still reads over dark card art.
# Usage: python scripts/gen/wrapped-smoke.py <tmp>   then   python scripts/gen/black-smoke.py <tmp> public/img/cosmetics
import sys
import numpy as np
from PIL import Image, ImageFilter

HALO = 6        # blur radius of the haze, in texture pixels
HALO_ALPHA = .5  # the haze's strength against the wisps' own
GREY = 200      # the haze's colour

def tile(src, out):
    a = np.asarray(Image.open(src).convert("RGBA"))[..., 3] / 255.0
    n = a.shape[0]
    big = Image.fromarray((np.tile(a, (3, 3)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(HALO))
    halo = np.asarray(big)[n:2 * n, n:2 * n] / 255.0  # blurred across the seams, so it still tiles
    halo = np.clip(halo * HALO_ALPHA * 1.6, 0, 1)
    # Black wisps over the grey haze ("over" compositing).
    alpha = a + halo * (1 - a)
    grey = np.where(alpha > 0, GREY * halo * (1 - a) / np.maximum(alpha, 1e-6), 0)
    rgba = np.zeros((n, n, 4), np.uint8)
    rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = grey.astype(np.uint8)
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(out, "WEBP", quality=82, method=6)

src, out = sys.argv[1], sys.argv[2]
tile(f"{src}/wrapped-smoke-a.webp", f"{out}/black-smoke-a.webp")
tile(f"{src}/wrapped-smoke-b.webp", f"{out}/black-smoke-b.webp")
