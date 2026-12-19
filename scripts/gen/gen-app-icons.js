// App icons for public/manifest.json (install on Android/desktop, Add to Home Screen on iPhone).
// The favicon's brand mark (public/favicon.svg) on the site's dark background (theme-color).
// Re-run after changing the favicon: node scripts/gen/gen-app-icons.js
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const pub = new URL('../../public/', import.meta.url);
const BG = '#0c0b0a';
// The favicon's own drawing, without its <svg> wrapper and comments.
const mark = (await readFile(new URL('favicon.svg', pub), 'utf8'))
  .replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');

// scale: the mark's share of the icon. rounded: corners drawn here ("any" icons);
// maskable and Apple icons stay square, the phone cuts their shape.
const icon = (scale, rounded) => {
  const pad = (64 / scale - 64) / 2, side = 64 + 2 * pad;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${side} ${side}">
  <rect x="${-pad}" y="${-pad}" width="${side}" height="${side}" rx="${rounded ? side * 0.22 : 0}" fill="${BG}"/>${mark}</svg>`);
};

const out = [
  ['icon-192.png', 192, icon(0.78, true)],
  ['icon-512.png', 512, icon(0.78, true)],
  // Maskable: launchers crop to a circle or squircle, so the mark keeps inside the middle 80%.
  ['icon-maskable-512.png', 512, icon(0.6, false)],
  ['apple-touch-icon.png', 180, icon(0.7, false)],
];
await mkdir(new URL('img/app/', pub), { recursive: true });
for (const [name, size, svg] of out) {
  await sharp(svg, { density: 72 * size / 64 }).resize(size, size).png().toFile(fileURLToPath(new URL(`img/app/${name}`, pub)));
  console.log(name, size);
}
