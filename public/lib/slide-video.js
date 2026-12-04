// A Wrapped slide as a looping MP4 (the Video button). The slide's CSS animations and videos are
// paused and stepped one frame at a time from where they are on screen; each frame is stacked from
// the slide's layers (lib/slide-layers.js) or drawn whole, then encoded to H.264 in the browser
// (WebCodecs) and boxed by mp4-muxer. Stepping, not filming in real time: a frame can take longer
// to make than it lasts, and the video still plays at an even speed.
// Looping: when the length is a whole number of every repeating part's cycle, the last frame runs
// straight into the first. Otherwise the opening second is a crossfade from where the clip ends, so
// the jump back to the start never shows. Both libraries load on first use.
const SHOT_LIB = "https://cdn.jsdelivr.net/npm/modern-screenshot@4.7.0/dist/index.mjs";
import { layeredSource, loadLeftOut } from "./slide-layers.js";
const MUX_LIB = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs";
// High, main, then baseline profile: the first one the browser can encode at this size.
const CODECS = ["avc1.640034", "avc1.4d0034", "avc1.42003e", "avc1.42001f"];
export const MIN_SECONDS = 2, MAX_SECONDS = 15, DEFAULT_SECONDS = 6;

// Whether this browser can make the video at all (Firefox before 130 and older Safari can't).
export const canRecord = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
// H.264 wants even sides.
export const evenSize = (n) => Math.max(2, Math.round(n / 2) * 2);
// Each frame's time from the start, in ms.
export const frameTimes = (ms, fps) => Array.from({ length: Math.max(1, Math.round((ms / 1000) * fps)) }, (_, i) => (i * 1000) / fps);
// periods: each repeating part's cycle in ms. Seamless when the length fits every cycle to within
// half a frame; else a crossfade of up to a second (a third of a short clip).
export function loopPlan(periods, ms, fps) {
  const tol = 1000 / fps / 2;
  const seamless = periods.every((p) => { const r = ms % p; return r < tol || p - r < tol; });
  return { seamless, fadeMs: seamless ? 0 : Math.min(1000, ms / 3) };
}

// The shortest whole-second length that loops with no crossfade, or null when none fits the range.
export function seamlessSeconds(periods, fps = 30) {
  for (let sec = MIN_SECONDS; sec <= MAX_SECONDS; sec++) if (loopPlan(periods, sec * 1000, fps).seamless) return sec;
  return null;
}

const seek = (v, t) => new Promise((done) => {
  if (!(v.duration > 0)) return done();
  const to = t % v.duration;
  if (Math.abs(v.currentTime - to) < 0.001) return done();
  const end = () => { clearTimeout(timer); v.removeEventListener("seeked", end); done(); };
  const timer = setTimeout(end, 1500);
  v.addEventListener("seeked", end);
  v.currentTime = to;
});

async function pickCodec(width, height, fps, bitrate) {
  for (const codec of CODECS) {
    const config = { codec, width, height, bitrate, framerate: fps, avc: { format: "avc" } };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
  }
  throw new Error("this browser can't encode H.264 video");
}

// A repeating animation's cycle in ms (an alternating one takes two iterations to come back), or
// null for one that plays once.
function cycleOf(a) {
  const t = a.effect?.getComputedTiming?.();
  if (!t || t.iterations !== Infinity || !(t.duration > 0)) return null;
  return /alternate/.test(t.direction ?? "") ? t.duration * 2 : t.duration;
}

// The parts of a slide that repeat: every endless animation and looping video, not counting
// what skip leaves out. Paused ones count too: the video steps them all.
const leftOut = (el, skip) => !!skip && !!el?.closest?.(skip);
const parts = (card, skip) => ({
  anims: card.getAnimations({ subtree: true }).filter((a) => !leftOut(a.effect?.target, skip)),
  vids: [...card.querySelectorAll("video")].filter((v) => !leftOut(v, skip)),
});
export function slideCycles(card, skip = "") {
  const { anims, vids } = parts(card, skip);
  return [...anims.map(cycleOf), ...vids.filter((v) => v.loop && v.duration > 0).map((v) => v.duration * 1000)].filter(Boolean);
}

// The fallback, for a slide the layers can't stack: the whole slide drawn every frame by
// modern-screenshot, as the Image button. Slow: every frame rebuilds it as a picture (0.1–1 s).
async function domSource(card, skip, scale) {
  const [{ createContext, domToCanvas, destroyContext }] = await Promise.all([import(SHOT_LIB), loadLeftOut(card, skip)]);
  const box = card.getBoundingClientRect();
  const filter = (n) => !(n instanceof Element && skip && n.matches(skip));
  const ctx = await createContext(card, { scale, filter, timeout: 3000, width: box.width, height: box.height });
  return { kind: "dom", width: box.width * scale, height: box.height * scale, shot: () => domToCanvas(ctx), close: () => destroyContext(ctx) };
}

// card: the slide element. skip: a selector for what to leave out (the card's buttons, the Fantasy
// card). seconds: the length. layers: false draws the whole slide every frame (slow; for checks).
// onProgress(0..1). onSource(kind): "layers" or "dom", once it's known.
export async function slideVideo(card, { seconds = DEFAULT_SECONDS, fps = 30, scale = 2, skip = "", layers = true, onProgress, onSource } = {}) {
  if (!canRecord()) throw new Error("this browser can't make videos");
  const muxP = import(MUX_LIB);
  let src = null;
  const ms = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, seconds)) * 1000;
  // A slide still playing its entrance jumps to the end of it: a clip has to start from a state it
  // comes back to, and the entrance never comes back.
  card.getAnimations({ subtree: true }).forEach((a) => { if (a.playState !== "finished" && a.effect?.getComputedTiming?.().iterations !== Infinity) a.finish(); });
  const { anims, vids } = parts(card, skip);
  const moving = anims.filter((a) => a.playState !== "finished");
  const state = anims.map((a) => a.playState), from = anims.map((a) => Number(a.currentTime) || 0);
  const vPlaying = vids.map((v) => !v.paused), vFrom = vids.map((v) => v.currentTime);
  const { fadeMs } = loopPlan(slideCycles(card, skip), ms, fps);
  anims.forEach((a) => a.pause());
  vids.forEach((v) => v.pause());
  let enc = null;
  try {
    if (layers) src = await layeredSource(card, { skip, scale, moving }).catch(() => null);
    src ??= await domSource(card, skip, scale);
    onSource?.(src.kind);
    const { Muxer, ArrayBufferTarget } = await muxP;
    const width = evenSize(src.width), height = evenSize(src.height);
    const config = await pickCodec(width, height, fps, Math.round(width * height * fps * 0.15));
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: "avc", width, height, frameRate: fps }, fastStart: "in-memory" });
    let failed = null;
    enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
    enc.configure(config);
    const out = Object.assign(document.createElement("canvas"), { width, height }), g = out.getContext("2d");
    // The slide at t ms past where it was on screen, drawn onto the frame at this opacity.
    const draw = async (t, alpha) => {
      if (failed) throw failed;
      if (!card.isConnected) throw new Error("the slide changed while recording");
      anims.forEach((a, k) => { a.currentTime = from[k] + t; });
      await Promise.all(vids.map((v, k) => seek(v, vFrom[k] + t / 1000)));
      const shot = await src.shot();
      g.globalAlpha = alpha;
      g.drawImage(shot, 0, 0, width, height);
      shot.close?.();
    };
    const times = frameTimes(ms, fps), shots = times.length + times.filter((t) => t < fadeMs).length;
    let done = 0;
    for (const [i, t] of times.entries()) {
      g.globalAlpha = 1;
      g.clearRect(0, 0, width, height);
      // The crossfade: the clip's end carried on past its length, fading into the start.
      if (t < fadeMs) { await draw(ms + t, 1); onProgress?.(++done / shots); }
      await draw(t, t < fadeMs ? t / fadeMs : 1);
      onProgress?.(++done / shots);
      const frame = new VideoFrame(out, { timestamp: Math.round(t * 1000), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
    }
    await enc.flush();
    if (failed) throw failed;
    muxer.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    if (enc && enc.state !== "closed") enc.close();
    src?.close();
    anims.forEach((a, k) => { if (state[k] === "finished") a.finish(); else { a.currentTime = from[k]; if (state[k] === "running") a.play(); } });
    vids.forEach((v, k) => { v.currentTime = vFrom[k]; if (vPlaying[k]) v.play().catch(() => {}); });
  }
}
