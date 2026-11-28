# Tileable wispy smoke: black filaments on transparent, for the AD2L Wrapped opening slide.
# Usage: python scripts/gen/wrapped-smoke.py public/img/wrapped  (writes wrapped-smoke-a/b.webp, and -preview.png files to delete)
# Periodic noise (FFT, 1/f falloff) -> domain warp (periodic sampling) -> ridged filaments.
import sys
import numpy as np
from PIL import Image, ImageFilter

N = 512

def periodic_noise(rng, beta, lo=1.0):
    fx = np.fft.fftfreq(N)[:, None] * N
    fy = np.fft.fftfreq(N)[None, :] * N
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1
    amp = 1 / np.maximum(f, lo) ** beta
    amp[0, 0] = 0
    ph = rng.uniform(0, 2 * np.pi, (N, N))
    n = np.real(np.fft.ifft2(amp * np.exp(1j * ph)))
    return (n - n.mean()) / n.std()

def sample(field, x, y):
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
    tx = x - x0; ty = y - y0
    x0 %= N; y0 %= N; x1 = (x0 + 1) % N; y1 = (y0 + 1) % N
    a = field[y0, x0] * (1 - tx) + field[y0, x1] * tx
    b = field[y1, x0] * (1 - tx) + field[y1, x1] * tx
    return a * (1 - ty) + b * ty

def smoke(seed, out):
    rng = np.random.default_rng(seed)
    base = periodic_noise(rng, 1.6, 2)
    wx = periodic_noise(rng, 2.4, 1); wy = periodic_noise(rng, 2.4, 1)
    wx2 = periodic_noise(rng, 2.0, 2); wy2 = periodic_noise(rng, 2.0, 2)
    yy, xx = np.mgrid[0:N, 0:N].astype(float)
    # Two warp passes: big slow curls, then finer ones, so the lines swirl like smoke.
    x1 = xx + 60 * wx; y1 = yy + 60 * wy
    x2 = x1 + 18 * sample(wx2, x1, y1); y2 = y1 + 18 * sample(wy2, x1, y1)
    n = sample(base, x2, y2)
    ridge = np.clip(1 - np.abs(n) / 0.7, 0, 1) ** 2.2          # thin bright lines where n crosses 0
    soft = np.clip(1 - np.abs(n) / 2.2, 0, 1) ** 2 * 0.45     # a faint haze round them
    cloud = periodic_noise(rng, 2.2, 2.5)                         # where the smoke gathers
    cloud = np.clip((cloud + 0.9) / 2.2, 0, 1) ** 1.2
    a = np.clip((ridge + soft) * cloud, 0, 1)
    a = (a / a.max()) ** 0.9
    big = Image.fromarray((np.tile(a, (3, 3)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))
    a = np.asarray(big)[N:2 * N, N:2 * N] / 255.0  # blurred across the seams too
    rgba = np.zeros((N, N, 4), np.uint8)
    rgba[..., 3] = (a * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(out, "WEBP", quality=82, method=6)
    # Preview: 2x2 tiles over the image's grey, to check the seams.
    prev = np.tile(1 - a, (2, 2)) * 0.75 + 0.1
    g = (np.ones((2 * N, 2 * N)) * 214 * (1 - (1 - prev) * 0.9)).astype(np.uint8)
    Image.fromarray(g, "L").save(out.replace(".webp", "-preview.png"))

out = sys.argv[1]
smoke(48, f"{out}/wrapped-smoke-a.webp")
smoke(1948, f"{out}/wrapped-smoke-b.webp")
