// A Wrapped slide drawn in layers, for the Video button (lib/slide-video.js).
// Most of a slide holds still while a few parts move, so each part is drawn the cheapest way that
// stays exact, then the parts are stacked on a canvas in the slide's own order:
// - still:  drawn once (modern-screenshot), reused every frame.
// - moved:  an element whose animations only move, turn, scale or fade it: drawn once without its
//           transform, then placed each frame with the transform the browser has for it then.
// - svg:    an SVG whose animations only move or fade its shapes: each frame, the shapes are copied
//           into a flat SVG with their full on-screen matrix (getScreenCTM) and drawn as an image.
// - redraw: anything else that moves (a sliding background, the border ring): drawn every frame.
// Containers with nothing of their own to paint are split into their children. Returns null when
// the slide has something the layers can't stack faithfully (an animated ::before/::after).
const SHOT_LIB = "https://cdn.jsdelivr.net/npm/modern-screenshot@4.7.0/dist/index.mjs";
const MOVE_PROPS = new Set(["transform", "translate", "rotate", "scale", "opacity"]);
const KF_META = new Set(["offset", "easing", "composite", "computedOffset"]);
const SHAPES = "path, circle, ellipse, rect, polygon, polyline, line, use, image, text";
const PAINT = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset", "paint-order", "font-family", "font-size", "font-weight", "text-anchor", "dominant-baseline"];
const BLENDS = new Set(["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"]);
const blendOf = (s) => (BLENDS.has(s.mixBlendMode) ? s.mixBlendMode : s.mixBlendMode === "plus-lighter" ? "lighter" : "source-over");

// Paint order among siblings (CSS stacking, simplified): negative z, in-flow, positioned, positive z.
function stackKey(el) {
  const s = getComputedStyle(el), z = parseInt(s.zIndex, 10), positioned = s.position !== "static";
  if (positioned && z < 0) return z;
  if (!positioned) return 0;
  return Number.isNaN(z) || z === 0 ? 0.5 : z;
}
// Whether an element paints nothing itself and doesn't change how its children paint, so its
// children can be stacked one by one (clipped to it when it hides overflow).
function seeThrough(el) {
  if (el instanceof SVGElement) return false;
  const s = getComputedStyle(el);
  return s.backgroundImage === "none" && /rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) && parseFloat(s.borderTopWidth) + parseFloat(s.borderRightWidth) + parseFloat(s.borderBottomWidth) + parseFloat(s.borderLeftWidth) === 0
    && s.boxShadow === "none" && s.opacity === "1" && s.transform === "none" && s.filter === "none" && s.mixBlendMode === "normal" && s.clipPath === "none" && s.maskImage === "none"
    && getComputedStyle(el, "::before").content === "none" && getComputedStyle(el, "::after").content === "none"
    && ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
}
const props = (a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => !KF_META.has(k));

// Where an element sits in the slide before its own transform, in CSS px.
function layoutBox(el, card) {
  let x = 0, y = 0;
  for (let e = el; e && e !== card; e = e.offsetParent) {
    x += e.offsetLeft; y += e.offsetTop;
    if (e.offsetParent && e.offsetParent !== card) { x += e.offsetParent.clientLeft; y += e.offsetParent.clientTop; }
    if (!e.offsetParent) return null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
const boxIn = (el, card) => { const b = el.getBoundingClientRect(), c = card.getBoundingClientRect(); return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height }; };

// The slide's layers, bottom to top.
function plan(card, skip, movers) {
  const animated = (el) => movers.some((a) => a.effect.target === el || el.contains(a.effect.target));
  const items = [];
  const walk = (parent, clip) => {
    const kids = [...parent.children].filter((el) => !(skip && el.matches(skip)));
    kids.map((el, i) => ({ el, i, k: stackKey(el) })).sort((p, q) => p.k - q.k || p.i - q.i).forEach(({ el }) => {
      if (getComputedStyle(el).display === "none") return;
      const add = (it) => items.push({ ...it, clip });
      if (!animated(el)) return add({ kind: "still", el });
      const own = movers.filter((a) => a.effect.target === el), inner = movers.filter((a) => a.effect.target !== el && el.contains(a.effect.target));
      if (!inner.length && own.every((a) => props(a).every((p) => MOVE_PROPS.has(p)))) return add({ kind: "moved", el, fades: own.some((a) => props(a).includes("opacity")) });
      if (el instanceof SVGSVGElement && !own.length && inner.every((a) => props(a).every((p) => MOVE_PROPS.has(p))) && flatSafe(el, inner)) return add({ kind: "svg", el });
      if (seeThrough(el)) return walk(el, getComputedStyle(el).overflow === "visible" ? clip : boxIn(el, card));
      add({ kind: "redraw", el });
    });
  };
  walk(card, null);
  return items;
}

// A mask or clip the flat copy keeps: on a group that holds still at the SVG's own coordinates.
const MASKED = (e) => e.hasAttribute("mask") || e.hasAttribute("clip-path");
const still = (e, svg) => { const m = svg.getScreenCTM().inverse().multiply(e.getScreenCTM()); return Math.abs(m.a - 1) + Math.abs(m.b) + Math.abs(m.c) + Math.abs(m.d - 1) + Math.abs(m.e) + Math.abs(m.f) < 1e-3; };
// Whether an SVG can be copied flat: no filters or blends inside, and any mask or clip sits on a
// group that doesn't move.
function flatSafe(svg, inner) {
  const movingEls = new Set(inner.map((a) => a.effect.target));
  return ![...svg.querySelectorAll("*")].some((e) => {
    if (e.closest("defs")) return false;
    const s = getComputedStyle(e);
    if (s.filter !== "none" || s.mixBlendMode !== "normal") return true;
    if (s.mask !== "none" || s.clipPath !== "none") return !MASKED(e) || movingEls.has(e) || !(e instanceof SVGGraphicsElement) || !still(e, svg);
    return false;
  });
}

// A flat copy of an SVG as it is right now: its <defs>, then every shape with its full matrix,
// opacity and paint written onto it. No page CSS needed.
function flatSvg(svg) {
  const inv = svg.getScreenCTM().inverse(), vb = svg.getAttribute("viewBox"), out = [];
  for (const shape of svg.querySelectorAll(SHAPES)) {
    if (shape.closest("defs, clipPath, mask, pattern, symbol, marker")) continue;
    let op = 1, hidden = false;
    for (let e = shape; e && e !== svg; e = e.parentElement) { const s = getComputedStyle(e); op *= parseFloat(s.opacity); if (s.display === "none" || s.visibility === "hidden") hidden = true; }
    if (hidden || op <= 0) continue;
    const m = inv.multiply(shape.getScreenCTM()), s = getComputedStyle(shape), c = shape.cloneNode(true);
    for (const a of [...c.attributes]) if (["class", "style", "transform", "id"].includes(a.name)) c.removeAttribute(a.name);
    c.setAttribute("transform", `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
    if (op < 1) c.setAttribute("opacity", op);
    for (const p of PAINT) { const v = s.getPropertyValue(p); if (v) c.setAttribute(p, v.replace(/url\("?#([^")]+)"?\)/, "url(#$1)").replace(/url\("?[^#")]*#([^")]+)"?\)/, "url(#$1)")); }
    // Fixed masks and clips on the way down, outermost first.
    const wraps = [];
    for (let e = shape.parentElement; e && e !== svg; e = e.parentElement) if (MASKED(e)) wraps.unshift(e);
    out.push({ wraps, html: c.outerHTML });
  }
  // Consecutive shapes under the same masks share one wrapper.
  let body = "", open = [];
  for (const { wraps, html } of out) {
    let k = 0;
    while (k < open.length && open[k] === wraps[k]) k++;
    body += "</g>".repeat(open.length - k);
    for (const w of wraps.slice(k)) body += `<g${w.hasAttribute("mask") ? ` mask="${w.getAttribute("mask")}"` : ""}${w.hasAttribute("clip-path") ? ` clip-path="${w.getAttribute("clip-path")}"` : ""}>`;
    open = wraps;
    body += html;
  }
  body += "</g>".repeat(open.length);
  const defs = [...svg.querySelectorAll("defs")].map((d) => d.outerHTML).join("");
  const { width, height } = svg.getBoundingClientRect();
  // The viewport in CSS px, the viewBox mapped onto it as on screen (getScreenCTM already is).
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"${vb ? ` viewBox="${vb}" preserveAspectRatio="${svg.getAttribute("preserveAspectRatio") ?? "xMidYMid meet"}"` : ""}>${defs}${body}</svg>`;
}
async function svgImage(text) {
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

// The screenshot library waits (up to its timeout, 3 s) for every image in an element to load, even
// in parts it leaves out. A lazy image that's off screen (the back of the Fantasy card) never does,
// so those load now, for at most half a second, and keep their setting after.
export async function loadLeftOut(card, skip) {
  if (!skip) return;
  const lazy = [...card.querySelectorAll("img")].filter((i) => !i.complete && i.closest(skip));
  const was = lazy.map((i) => i.getAttribute("loading"));
  lazy.forEach((i) => { i.loading = "eager"; });
  await Promise.race([Promise.all(lazy.map((i) => i.decode().catch(() => {}))), new Promise((done) => setTimeout(done, 500))]);
  lazy.forEach((i, k) => { if (was[k] == null) i.removeAttribute("loading"); else i.setAttribute("loading", was[k]); });
}

// The layered frame source: { kind, width, height, shot(), close(), items } or null.
// moving: the slide's animations that still play (taken before the recorder pauses them: a paused
// animation can't tell whether it had finished).
export async function layeredSource(card, { skip = "", scale = 2, moving } = {}) {
  const movers = moving.filter((a) => !(skip && a.effect?.target?.closest?.(skip)));
  if (movers.some((a) => a.effect?.pseudoElement)) return null;
  const [{ createContext, domToCanvas, destroyContext }] = await Promise.all([import(SHOT_LIB), loadLeftOut(card, skip)]);
  const items = plan(card, skip, movers);
  const filter = (n) => !(n instanceof Element && skip && n.matches(skip));
  const cardBox = card.getBoundingClientRect(), W = cardBox.width, H = cardBox.height;
  const contexts = [];
  // Fonts are fetched and embedded only for parts with text in them (most of the setup time).
  const shoot = async (el, style) => {
    const ctx = await createContext(el, { scale, filter, timeout: 3000, ...(el.textContent.trim() ? {} : { font: false }), ...(style ? { style } : {}) });
    contexts.push(ctx);
    return ctx;
  };
  // The card's own box (its background and border), without its children.
  const selfCtx = await createContext(card, { scale, timeout: 3000, font: false, filter: (n) => n === card || n.parentNode !== card });
  contexts.push(selfCtx);
  const base = await domToCanvas(selfCtx);
  for (const it of items) {
    const s = getComputedStyle(it.el);
    it.blend = blendOf(s);
    if (it.kind === "still") { it.box = boxIn(it.el, card); it.pic = await domToCanvas(await shoot(it.el)); }
    else if (it.kind === "moved") {
      it.box = layoutBox(it.el, card);
      if (!it.box) { it.kind = "redraw"; }
      else it.pic = await domToCanvas(await shoot(it.el, { transform: "none", translate: "none", rotate: "none", scale: "none", animation: "none", ...(it.fades ? { opacity: "1" } : {}) }));
    }
    if (it.kind === "redraw") { it.box = boxIn(it.el, card); it.ctx = await shoot(it.el); }
    if (it.kind === "svg") it.box = boxIn(it.el, card);
  }
  const out = Object.assign(document.createElement("canvas"), { width: Math.round(W * scale), height: Math.round(H * scale) }), g = out.getContext("2d");
  const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0;
  return {
    kind: "layers", width: W * scale, height: H * scale, items,
    close: () => contexts.forEach((c) => destroyContext(c)),
    async shot() {
      // Everything that changes is read first, then drawn in one go.
      for (const it of items) {
        if (it.kind === "redraw") it.now = await domToCanvas(it.ctx);
        else if (it.kind === "svg") it.now = await svgImage(flatSvg(it.el));
        else if (it.kind === "moved") {
          const s = getComputedStyle(it.el), [ox, oy] = s.transformOrigin.split(" ").map(parseFloat);
          // translate / rotate / scale, then transform, as CSS applies them.
          let m = new DOMMatrix();
          if (s.translate !== "none") { const [tx = 0, ty = 0] = s.translate.split(" ").map(parseFloat); m = m.translate(tx, ty); }
          if (s.rotate !== "none") m = m.multiply(new DOMMatrix(`rotate(${s.rotate})`));
          if (s.scale !== "none") { const [sx, sy = sx] = s.scale.split(" ").map(parseFloat); m = m.scale(sx, sy); }
          if (s.transform !== "none") m = m.multiply(new DOMMatrix(s.transform));
          it.m = m; it.origin = [ox || 0, oy || 0]; it.alpha = it.fades ? parseFloat(s.opacity) : 1;
        }
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, out.width, out.height);
      g.save();
      g.scale(scale, scale);
      g.beginPath(); g.roundRect(0, 0, W, H, radius); g.clip();
      g.drawImage(base, 0, 0, W, H);
      for (const it of items) {
        g.save();
        if (it.clip) { g.beginPath(); g.rect(it.clip.x, it.clip.y, it.clip.w, it.clip.h); g.clip(); }
        g.globalCompositeOperation = it.blend;
        const { x, y, w, h } = it.box;
        if (it.kind === "moved") {
          g.globalAlpha = it.alpha;
          g.translate(x + it.origin[0], y + it.origin[1]);
          g.transform(it.m.a, it.m.b, it.m.c, it.m.d, it.m.e, it.m.f);
          g.translate(-it.origin[0], -it.origin[1]);
          g.drawImage(it.pic, 0, 0, w, h);
        } else {
          const pic = it.kind === "still" ? it.pic : it.now;
          if (it.kind === "svg") { const s = getComputedStyle(it.el); g.globalAlpha = parseFloat(s.opacity); }
          g.drawImage(pic, x, y, w, h);
        }
        g.restore();
      }
      g.restore();
      return out;
    },
  };
}
